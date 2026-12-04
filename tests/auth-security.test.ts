import assert from "node:assert/strict";
import { test } from "node:test";
import bcrypt from "bcryptjs";
import { randomBytes, scrypt } from "node:crypto";
import { promisify } from "node:util";
import {
  hashPasswordResetCode,
  normalizeMobileNumber,
  timingSafeHexEqual,
  toPublicUser,
  verifyStoredPassword,
} from "../server/core/authSecurity";
import { UserModel } from "../server/models/User.model";
import { authService } from "../server/modules/auth/auth.service";
import { enforceCredentialUpdate } from "../server/core/credentialUpdate";

const scryptAsync = promisify(scrypt);

test("public user responses remove credential and setup fields", () => {
  const source = {
    _id: "user-123",
    name: "Test User",
    role: "admin",
    password: "stored-hash",
    setupToken: "setup-token",
    passwordResetTokenHash: "reset-hash",
    refreshToken: "refresh-token",
    webauthnCredentials: [{ id: "credential-id", publicKey: "public-key" }],
    __v: 1,
  };

  const result = toPublicUser(source);

  assert.equal(result.id, "user-123");
  assert.equal(result.name, "Test User");
  assert.equal(result.role, "admin");
  assert.equal("password" in result, false);
  assert.equal("setupToken" in result, false);
  assert.equal("passwordResetTokenHash" in result, false);
  assert.equal("refreshToken" in result, false);
  assert.equal("webauthnCredentials" in result, false);
  assert.equal("__v" in result, false);
  assert.equal(source.password, "stored-hash");
});

test("mongoose user JSON serialization never returns password fields", () => {
  const user = new UserModel({
    name: "Test User",
    role: "admin",
    password: "stored-hash",
    setupToken: "setup-token",
  });
  const result = user.toJSON();

  assert.equal(result.name, "Test User");
  assert.equal("password" in result, false);
  assert.equal("setupToken" in result, false);
});

test("Saudi mobile numbers normalize consistently for authentication", () => {
  assert.equal(normalizeMobileNumber("+966 50 123 4567"), "501234567");
  assert.equal(normalizeMobileNumber("050-123-4567"), "501234567");
  assert.equal(normalizeMobileNumber("50 123 4567"), "501234567");
});

test("password reset code digests bind the code to one mobile", () => {
  const secret = "test-only-session-secret";
  const digest = hashPasswordResetCode("501234567", "004271", secret);

  assert.equal(timingSafeHexEqual(digest, hashPasswordResetCode("501234567", "004271", secret)), true);
  assert.equal(timingSafeHexEqual(digest, hashPasswordResetCode("501234567", "004272", secret)), false);
  assert.equal(timingSafeHexEqual(digest, hashPasswordResetCode("501234568", "004271", secret)), false);
  assert.equal(timingSafeHexEqual("not-a-digest", digest), false);
});

test("password verification accepts the stored legacy and current hash formats", async () => {
  const password = "test-only-strong-password";
  const salt = randomBytes(16).toString("hex");
  const scryptHash = `${((await scryptAsync(password, salt, 64)) as Buffer).toString("hex")}.${salt}`;
  const bcryptHash = await bcrypt.hash(password, 10);

  assert.equal(await verifyStoredPassword(password, scryptHash), true);
  assert.equal(await verifyStoredPassword("incorrect-password", scryptHash), false);
  assert.equal(await verifyStoredPassword(password, bcryptHash), true);
  assert.equal(await verifyStoredPassword("incorrect-password", bcryptHash), false);
  assert.equal(await verifyStoredPassword(password, "invalid-hash"), false);
});

test("modular login never authenticates without a password", async () => {
  await assert.rejects(
    authService.loginUser({ mobile: "501234567" }),
    /بيانات الدخول غير صحيحة/,
  );
});

test("temporary accounts cannot access APIs until credentials are replaced", () => {
  for (const path of ["/api/admin/settings", "/api/user/profile", "/api/v2/auth/refresh", "/api/donations"]) {
    let status = 0;
    let advanced = false;
    const response: any = { status(value: number) { status = value; return this; }, json() {} };
    enforceCredentialUpdate({ path, user: { mustChangePassword: true } } as any, response, () => { advanced = true; });
    assert.equal(status, 403);
    assert.equal(advanced, false);
  }
  for (const path of ["/api/auth/me", "/api/auth/logout", "/api/auth/change-initial-password"]) {
    let advanced = false;
    enforceCredentialUpdate({ path, user: { mustChangePassword: true } } as any, {} as any, () => { advanced = true; });
    assert.equal(advanced, true);
  }
});

test("public user exposes the forced-change flag but never temporary credentials", () => {
  const user = toPublicUser({ name: "Test", mustChangePassword: true, password: "not-returned", temporaryPasswordExpiresAt: new Date() });
  assert.equal(user.requiresCredentialUpdate, true);
  assert.equal("mustChangePassword" in user, false);
  assert.equal("temporaryPasswordExpiresAt" in user, false);
  assert.equal("password" in user, false);
});
