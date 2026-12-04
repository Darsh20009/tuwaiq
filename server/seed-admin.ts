import { MongoClient } from "mongodb";
import { scrypt, randomBytes } from "crypto";
import { promisify } from "util";
import { normalizeMobileNumber } from "./core/authSecurity";

const scryptAsync = promisify(scrypt);
const MONGODB_URI = process.env.MONGODB_URI;

async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const buf = (await scryptAsync(password, salt, 64)) as Buffer;
  return `${buf.toString("hex")}.${salt}`;
}

async function seedAdmin() {
  const mobile = normalizeMobileNumber(process.env.ADMIN_SEED_MOBILE);
  const password = process.env.ADMIN_SEED_PASSWORD;
  if (!MONGODB_URI) throw new Error("MONGODB_URI must be set.");
  if (!/^5\d{8}$/.test(mobile) || !password || password.length < 8 || password.length > 128) {
    throw new Error("Set a valid ADMIN_SEED_MOBILE and ADMIN_SEED_PASSWORD (8–128 characters).");
  }

  const client = new MongoClient(MONGODB_URI);
  await client.connect();
  const db = client.db();

  try {
    const matches = await db.collection("users").find({ mobile: { $in: [mobile, `0${mobile}`, `966${mobile}`, `+966${mobile}`] } }).limit(2).toArray();
    if (matches.length > 1) throw new Error("Multiple matching accounts found; refusing to change any account.");
    const existing = matches[0];
    if (existing && (!process.argv.includes("--reset-existing") || existing.role !== "admin")) {
      throw new Error("Existing account is not an admin or explicit --reset-existing is missing.");
    }

    const hashedPassword = await hashPassword(password);
    const account = {
      name: "مدير النظام",
      mobile,
      password: hashedPassword,
      role: "admin",
      status: "active",
      isActive: true,
      mustChangePassword: true,
      temporaryPasswordExpiresAt: new Date(Date.now() + 30 * 60 * 1000),
      updatedAt: new Date(),
    };
    if (existing) {
      const result = await db.collection("users").updateOne(
        { _id: existing._id, role: "admin", password: existing.password },
        { $set: account, $inc: { credentialVersion: 1 }, $unset: { setupToken: "", setupTokenExpiry: "" } },
      );
      if (result.modifiedCount !== 1) throw new Error("Account changed concurrently; no temporary access was configured.");
    } else {
      await db.collection("users").insertOne({ ...account, credentialVersion: 1,
      isPublicDonor: false,
      totalDonations: "0",
      createdAt: new Date()
      });
    }
    console.log("Admin temporary access configured. Expires in 30 minutes and requires password change. No credentials were logged.");
  } finally {
    await client.close();
  }
}

seedAdmin().catch((error) => {
  console.error("[Admin seed] Failed:", error.message);
  process.exitCode = 1;
});
