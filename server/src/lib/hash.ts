import { createHmac, randomBytes } from "node:crypto";

/**
 * Salted hash of an address set. Order-insensitive and deterministic, so the
 * same set always finds its cached result; the salt stops anyone turning a
 * hash back into an address by hashing candidate addresses.
 */
export function hashAddressSet(salt: string, addresses: string[], showAddress: boolean): string {
  const canonical = [...new Set(addresses)].sort().join(",") + (showAddress ? "|show" : "|hide");
  return createHmac("sha256", salt).update(canonical).digest("hex");
}

const ALPHABET = "0123456789abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ";

/** Short, unguessable public id for a result (≈ 59 bits). */
export function newResultId(): string {
  const bytes = randomBytes(10);
  let out = "";
  for (const b of bytes) out += ALPHABET[b % ALPHABET.length];
  return out;
}
