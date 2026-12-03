import { MongoClient } from "mongodb";
import { scrypt, randomBytes } from "crypto";
import { promisify } from "util";

const scryptAsync = promisify(scrypt);
const MONGODB_URI = process.env.MONGODB_URI;

async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const buf = (await scryptAsync(password, salt, 64)) as Buffer;
  return `${buf.toString("hex")}.${salt}`;
}

async function seedAdmin() {
  const mobile = process.env.ADMIN_SEED_MOBILE?.trim();
  const password = process.env.ADMIN_SEED_PASSWORD;
  if (!MONGODB_URI) throw new Error("MONGODB_URI must be set.");
  if (!mobile || !password || password.length < 12) {
    throw new Error("Set ADMIN_SEED_MOBILE and an ADMIN_SEED_PASSWORD of at least 12 characters.");
  }

  const client = new MongoClient(MONGODB_URI);
  await client.connect();
  const db = client.db();

  try {
    const existing = await db.collection("users").findOne({ mobile });
    if (existing) {
      throw new Error("An account with ADMIN_SEED_MOBILE already exists; refusing to overwrite it.");
    }

    const hashedPassword = await hashPassword(password);
    await db.collection("users").insertOne({
      name: "مدير النظام",
      mobile,
      password: hashedPassword,
      role: "admin",
      isPublicDonor: false,
      totalDonations: "0",
      createdAt: new Date()
    });
    console.log("Admin user created. Password and mobile were not logged.");
  } finally {
    await client.close();
  }
}

seedAdmin().catch((error) => {
  console.error("[Admin seed] Failed:", error.message);
  process.exitCode = 1;
});
