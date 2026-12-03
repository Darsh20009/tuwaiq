import { randomUUID } from "node:crypto";
import path from "node:path";
import { pipeline } from "node:stream";
import type { RequestHandler } from "express";
import type { StorageEngine } from "multer";
import { GridFSBucket, type ObjectId } from "mongodb";
import { db } from "../db";

// Reuse the application's MongoDB; never write durable uploads to function disk.
export const uploadBucket = new GridFSBucket(db, { bucketName: "media" });
export const uploadFileLimit = process.env.VERCEL === "1"
  ? 4 * 1024 * 1024
  : 200 * 1024 * 1024;

export function mongoUploadStorage(
  prefix = "",
  name: (file: Express.Multer.File) => string = file =>
    `${randomUUID()}${path.extname(file.originalname).toLowerCase()}`,
): StorageEngine {
  const pending = new WeakMap<Express.Multer.File, ObjectId>();
  return {
    _handleFile(_req, file, callback) {
      const filename = name(file);
      const storedName = prefix + filename;
      const stream = uploadBucket.openUploadStream(storedName, {
        metadata: {
          contentType: file.mimetype,
          originalName: file.originalname,
        },
      });
      pending.set(file, stream.id);
      pipeline(file.stream, stream, async error => {
        if (error || ("truncated" in file.stream && file.stream.truncated)) {
          await uploadBucket.delete(stream.id).catch(() => {});
          callback(error || new Error("Upload exceeds the file size limit"));
          return;
        }
        callback(null, {
          filename,
          path: storedName,
          size: stream.length,
          destination: prefix,
        });
      });
    },
    _removeFile(_req, file, callback) {
      const id = pending.get(file);
      if (!id) { callback(null); return; }
      uploadBucket.delete(id).then(() => callback(null), callback);
    },
  };
}

export async function findStoredUpload(filename: string) {
  return uploadBucket.find({ filename }).sort({ uploadDate: -1 }).limit(1).next();
}

export async function deleteStoredUpload(filename: string) {
  const files = await uploadBucket.find({ filename }).toArray();
  await Promise.all(files.map(file => uploadBucket.delete(file._id)));
}

/** Handles new persistent uploads; next() preserves existing local files in Replit. */
export const serveStoredUpload: RequestHandler = async (req, res, next) => {
  if (req.method !== "GET" && req.method !== "HEAD") { next(); return; }
  try {
    const filename = decodeURIComponent(req.path).replace(/^\/+/, "");
    const file = await findStoredUpload(filename);
    if (!file) {
      if (process.env.VERCEL === "1") res.status(404).end();
      else next();
      return;
    }
    res.setHeader("Content-Type", file.metadata?.contentType || "application/octet-stream");
    res.setHeader("Content-Length", file.length);
    res.setHeader("X-Content-Type-Options", "nosniff");
    const safeInline = /^(image\/(png|jpeg|gif|webp)|video\/(mp4|webm)|application\/pdf)$/;
    if (!safeInline.test(file.metadata?.contentType || "")) {
      res.setHeader("Content-Disposition", "attachment");
    }
    // Private documents and receipts must not be cached by a shared CDN.
    res.setHeader("Cache-Control", "private, no-store");
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    pipeline(uploadBucket.openDownloadStream(file._id), res, error => {
      if (error && !res.headersSent) next(error);
    });
  } catch (error) {
    next(error);
  }
};
