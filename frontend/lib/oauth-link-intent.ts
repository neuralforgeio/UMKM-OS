import "server-only";

import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

export type OAuthProviderId = "google" | "apple";
export const OAUTH_LINK_COOKIE = "umkm_oauth_link_intent";

export type OAuthLinkIntent = {
  version: 1;
  provider: OAuthProviderId;
  goToken: string;
  expiresAt: number;
};

const AAD = Buffer.from("umkm-os-oauth-link-v1", "utf8");
const MAX_COOKIE_LENGTH = 3500;

function encryptionKey(): Buffer {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("AUTH_SECRET tidak tersedia atau terlalu pendek");
  }
  return createHash("sha256").update(secret, "utf8").digest();
}

export function sealOAuthLinkIntent(intent: OAuthLinkIntent): string {
  if (
    intent.version !== 1 ||
    (intent.provider !== "google" && intent.provider !== "apple") ||
    !intent.goToken ||
    intent.goToken.length > 2000 ||
    !Number.isSafeInteger(intent.expiresAt) ||
    intent.expiresAt <= Date.now()
  ) {
    throw new Error("Data penautan OAuth tidak valid");
  }

  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(AAD);

  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(intent), "utf8"),
    cipher.final(),
  ]);

  const result = [
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");

  if (result.length > MAX_COOKIE_LENGTH) {
    throw new Error("Cookie penautan OAuth terlalu besar");
  }
  return result;
}

export function openOAuthLinkIntent(value: string): OAuthLinkIntent {
  if (!value || value.length > MAX_COOKIE_LENGTH) {
    throw new Error("Cookie penautan OAuth tidak valid");
  }

  const parts = value.split(".");
  if (parts.length !== 3) {
    throw new Error("Format cookie penautan OAuth tidak valid");
  }

  const [ivValue, tagValue, encryptedValue] = parts;
  const iv = Buffer.from(ivValue, "base64url");
  const tag = Buffer.from(tagValue, "base64url");
  const encrypted = Buffer.from(encryptedValue, "base64url");

  if (iv.length !== 12 || tag.length !== 16 || encrypted.length === 0) {
    throw new Error("Cookie penautan OAuth memiliki format kriptografi tidak valid");
  }

  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), iv);
  decipher.setAAD(AAD);
  decipher.setAuthTag(tag);

  const decrypted = Buffer.concat([
    decipher.update(encrypted),
    decipher.final(),
  ]);
  const parsed: unknown = JSON.parse(decrypted.toString("utf8"));

  if (!parsed || typeof parsed !== "object") {
    throw new Error("Data cookie penautan OAuth tidak valid");
  }

  const intent = parsed as Partial<OAuthLinkIntent>;
  if (
    intent.version !== 1 ||
    (intent.provider !== "google" && intent.provider !== "apple") ||
    typeof intent.goToken !== "string" ||
    intent.goToken.length === 0 ||
    intent.goToken.length > 2000 ||
    typeof intent.expiresAt !== "number" ||
    !Number.isSafeInteger(intent.expiresAt) ||
    Date.now() >= intent.expiresAt
  ) {
    throw new Error("Penautan OAuth sudah kedaluwarsa atau tidak valid");
  }

  return intent as OAuthLinkIntent;
}
