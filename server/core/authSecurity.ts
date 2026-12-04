import bcrypt from "bcryptjs";
import { createHmac, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify(scrypt);

export function normalizeMobileNumber(value: unknown): string {
  let digits = String(value ?? "").replace(/\D/g, "");
  if (digits.startsWith("966")) digits = digits.slice(3);
  if (digits.startsWith("0")) digits = digits.slice(1);
  return digits;
}

export function hashPasswordResetCode(mobile: string, code: string, secret: string): string {
  return createHmac("sha256", secret).update(`${mobile}\0${code}`).digest("hex");
}

export function timingSafeHexEqual(candidate: string, expected: string): boolean {
  if (!/^[a-f0-9]{64}$/i.test(candidate) || !/^[a-f0-9]{64}$/i.test(expected)) return false;
  const candidateBuffer = Buffer.from(candidate, "hex");
  const expectedBuffer = Buffer.from(expected, "hex");
  return candidateBuffer.length === expectedBuffer.length && timingSafeEqual(candidateBuffer, expectedBuffer);
}

export function toPublicUser(user: any): any {
  if (!user || typeof user !== "object") return user;
  const plain = typeof user.toObject === "function" ? user.toObject() : user;
  const result = { ...plain };
  result.requiresCredentialUpdate = plain.mustChangePassword === true;

  for (const key of Object.keys(result)) {
    if (/password|token|secret/i.test(key) || key === "__v" || key === "webauthnCredentials") {
      delete result[key];
    }
  }

  const id = result.id?.toString?.() || result._id?.toString?.();
  if (id) {
    result.id = id;
    if (result._id !== undefined) result._id = id;
  }

  return result;
}

export async function verifyStoredPassword(candidate: string, stored: string): Promise<boolean> {
  if (/^\$2[aby]\$\d\d\$/.test(stored)) {
    return bcrypt.compare(candidate, stored);
  }

  const [hash, salt] = stored.split(".");
  if (!/^[a-f0-9]{128}$/i.test(hash || "") || !/^[a-f0-9]{32}$/i.test(salt || "")) {
    return false;
  }
  const expected = Buffer.from(hash, "hex");
  const actual = (await scryptAsync(candidate, salt, 64)) as Buffer;
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
