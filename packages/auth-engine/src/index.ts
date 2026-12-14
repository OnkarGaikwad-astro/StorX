import crypto from "node:crypto";
import { promisify } from "node:util";
import { SignJWT, jwtVerify } from "jose";
import { ApiKeyType, StorXError } from "@storx/shared";

const scryptAsync = promisify(crypto.scrypt);

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  return `scrypt$${salt}$${derived.toString("hex")}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }
  const salt = parts[1]!;
  const hashHex = parts[2]!;
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  const expected = Buffer.from(hashHex, "hex");
  if (derived.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, expected);
}

export function encryptSecret(plaintext: string, hexKey: string): string {
  const key = Buffer.from(hexKey, "hex");
  if (key.length !== 32) {
    throw new StorXError("INTERNAL_ERROR", "Encryption key must be 32 bytes", 500);
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}.${tag.toString("hex")}.${encrypted.toString("hex")}`;
}

export function decryptSecret(ciphertext: string, hexKey: string): string {
  const key = Buffer.from(hexKey, "hex");
  if (key.length !== 32) {
    throw new StorXError("INTERNAL_ERROR", "Encryption key must be 32 bytes", 500);
  }
  const parts = ciphertext.split(".");
  if (parts.length !== 3) {
    throw new StorXError("INTERNAL_ERROR", "Invalid encrypted secret format", 500);
  }
  const [ivHex, tagHex, dataHex] = parts as [string, string, string];
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, "hex")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

export interface DeveloperJwtPayload {
  sub: string;
  email: string;
  name: string;
  sessionId: string;
}

export async function signDeveloperJwt(
  payload: DeveloperJwtPayload,
  secret: string,
  expiresIn = "7d"
): Promise<string> {
  const key = new TextEncoder().encode(secret);
  return new SignJWT({
    email: payload.email,
    name: payload.name,
    sessionId: payload.sessionId,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(key);
}

export async function verifyDeveloperJwt(
  token: string,
  secret: string
): Promise<DeveloperJwtPayload> {
  try {
    const key = new TextEncoder().encode(secret);
    const { payload } = await jwtVerify(token, key);
    if (!payload.sub || typeof payload.email !== "string" || typeof payload.sessionId !== "string") {
      throw new StorXError("UNAUTHORIZED", "Invalid session token", 401);
    }
    return {
      sub: payload.sub,
      email: payload.email,
      name: typeof payload.name === "string" ? payload.name : "",
      sessionId: payload.sessionId,
    };
  } catch (err) {
    if (err instanceof StorXError) throw err;
    throw new StorXError("UNAUTHORIZED", "Session token expired or invalid", 401);
  }
}

export interface GeneratedApiKey {
  rawKey: string;
  prefix: string;
  hash: string;
}

export function generateApiKey(type: ApiKeyType): GeneratedApiKey {
  const prefixTag = type === "public" ? "pk_live_" : "sk_live_";
  const randomPart = crypto.randomBytes(24).toString("base64url");
  const rawKey = `${prefixTag}${randomPart}`;
  const prefix = rawKey.slice(0, 16);
  const hash = hashApiKey(rawKey);
  return { rawKey, prefix, hash };
}

export function hashApiKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey).digest("hex");
}

export function signDownloadToken(
  payload: { projectId: string; bucket: string; fileId: string; exp: number },
  secret: string
): string {
  const data = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(data).digest("base64url");
  return `${data}.${sig}`;
}

export function verifyDownloadToken(
  token: string,
  secret: string
): { projectId: string; bucket: string; fileId: string; exp: number } {
  const parts = token.split(".");
  if (parts.length !== 2) {
    throw new StorXError("UNAUTHORIZED", "Invalid signed download token", 401);
  }
  const [data, sig] = parts as [string, string];
  const expectedSig = crypto.createHmac("sha256", secret).update(data).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new StorXError("UNAUTHORIZED", "Invalid signed download signature", 401);
  }
  const parsed = JSON.parse(Buffer.from(data, "base64url").toString("utf8")) as {
    projectId: string;
    bucket: string;
    fileId: string;
    exp: number;
  };
  if (Date.now() > parsed.exp) {
    throw new StorXError("UNAUTHORIZED", "Signed download URL has expired", 401);
  }
  return parsed;
}
