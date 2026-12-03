import fs from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { db, connectToMongo } from "../server/db";
import { uploadBucket, findStoredUpload } from "../server/core/uploadStorage";

// Explicit, repeatable migration. Originals are never modified or deleted.
const apply = process.argv.includes("--apply");
const sources = [
  { directory: "uploads", prefix: "" },
  { directory: "client/public/uploads/cases", prefix: "cases/" },
];
const mimeTypes: Record<string, string> = {
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".gif": "image/gif", ".webp": "image/webp", ".svg": "image/svg+xml",
  ".pdf": "application/pdf", ".mp4": "video/mp4", ".webm": "video/webm",
  ".apk": "application/vnd.android.package-archive",
};

async function walk(directory: string, prefix: string): Promise<void> {
  if (!fs.existsSync(directory)) return;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const absolute = path.join(directory, entry.name);
    const filename = prefix + entry.name;
    if (entry.isDirectory()) await walk(absolute, filename + "/");
    else if (entry.isFile()) {
      if (!apply) { console.log(`Would copy: ${filename}`); continue; }
      if (await findStoredUpload(filename)) { console.log(`Already stored: ${filename}`); continue; }
      const upload = uploadBucket.openUploadStream(filename, {
        metadata: { contentType: mimeTypes[path.extname(filename).toLowerCase()] || "application/octet-stream" },
      });
      try {
        await pipeline(fs.createReadStream(absolute), upload);
        console.log(`Copied: ${filename}`);
      } catch (error) {
        await uploadBucket.delete(upload.id).catch(() => {});
        throw error;
      }
    }
  }
}

try {
  if (apply) await connectToMongo();
  for (const source of sources) await walk(source.directory, source.prefix);
  if (!apply) console.log("Dry run only. Add -- --apply to copy files to the configured MongoDB.");
} finally {
  await db.client.close();
}
