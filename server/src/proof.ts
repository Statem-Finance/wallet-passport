// Proof that the person making a card owns each wallet: they sign a free,
// gasless message. No transaction, no fee.
//
// Stateless: the server stamps each challenge message with an HMAC, so it can
// later confirm it issued that exact message without storing anything. A
// challenge expires after CHALLENGE_TTL_MS. Re-using one inside that window only
// lets the wallet's owner (the only one who could sign it) make their own card
// again, which the result cache answers anyway.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import bs58 from "bs58";
import nacl from "tweetnacl";
import { createPublicClient, http, isHex, verifyMessage, type Hex } from "viem";
import { base } from "viem/chains";
import { parseAddress, type ChainId, type ParsedAddress } from "./lib/addresses";

export const CHALLENGE_TTL_MS = 10 * 60 * 1000;

const CHAIN_LABEL: Record<ChainId, string> = { solana: "Solana", base: "Base" };

export interface Challenge {
  chain: ChainId;
  address: string;
  message: string;
  token: string;
  expiresAt: string;
}

export interface Proof {
  address: string;
  message: string;
  token: string;
  /** Solana: base58 of the 64-byte signature. Base: 0x hex. */
  signature: string;
}

export class ProofError extends Error {
  constructor(message: string, public index?: number) {
    super(message);
    this.name = "ProofError";
  }
}

const stamp = (secret: string, message: string) =>
  createHmac("sha256", `wallet-passport/challenge/${secret}`).update(message).digest("hex");

/** Pure: the exact text the wallet shows and signs. */
export function challengeMessage(chain: ChainId, address: string, issuedAt: Date, nonce: string): string {
  return [
    "Statem Wallet Passport",
    "",
    "Sign to prove you own this wallet. This is free: it does not send a transaction or move any funds.",
    "",
    `Wallet: ${address}`,
    `Chain: ${CHAIN_LABEL[chain]}`,
    `Issued: ${issuedAt.toISOString()}`,
    `Nonce: ${nonce}`,
  ].join("\n");
}

export function issueChallenge(secret: string, rawAddress: unknown, now = new Date()): Challenge {
  const parsed = typeof rawAddress === "string" ? parseAddress(rawAddress) : null;
  if (!parsed) throw new ProofError("That is not a Solana or Base wallet.");
  // Show the address as the wallet gave it (checksummed on Base); compare in canonical form.
  const shown = (rawAddress as string).trim();
  const message = challengeMessage(parsed.chain, shown, now, randomBytes(12).toString("hex"));
  return {
    chain: parsed.chain,
    address: parsed.address,
    message,
    token: stamp(secret, message),
    expiresAt: new Date(now.getTime() + CHALLENGE_TTL_MS).toISOString(),
  };
}

/** Pure checks: issued by us, unexpired, and about this address. */
export function checkChallenge(secret: string, proof: Proof, now = new Date()): ParsedAddress {
  const parsed = typeof proof.address === "string" ? parseAddress(proof.address) : null;
  if (!parsed) throw new ProofError("That is not a Solana or Base wallet.");
  if (typeof proof.message !== "string" || typeof proof.token !== "string") throw new ProofError("Missing signed message.");

  const expected = Buffer.from(stamp(secret, proof.message), "hex");
  const given = Buffer.from(proof.token, "hex");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw new ProofError("This sign-in message was not issued by Statem. Connect again.");
  }
  const field = (name: string) => proof.message.match(new RegExp(`^${name}: (.+)$`, "m"))?.[1]?.trim();
  const wallet = field("Wallet") ? parseAddress(field("Wallet")!) : null;
  if (!wallet || wallet.address !== parsed.address || wallet.chain !== parsed.chain) {
    throw new ProofError("The signed message is for a different wallet.");
  }
  const issued = Date.parse(field("Issued") ?? "");
  if (!Number.isFinite(issued) || now.getTime() - issued > CHALLENGE_TTL_MS || issued - now.getTime() > 60_000) {
    throw new ProofError("The signature has expired. Connect again.");
  }
  return parsed;
}

function verifySolana(address: string, message: string, signature: string): boolean {
  try {
    const sig = bs58.decode(signature);
    return sig.length === 64 && nacl.sign.detached.verify(new TextEncoder().encode(message), sig, bs58.decode(address));
  } catch {
    return false;
  }
}

const makeBaseClient = (rpcUrl: string) => createPublicClient({ chain: base, transport: http(rpcUrl) });
let baseClient: ReturnType<typeof makeBaseClient> | undefined;

/**
 * Plain wallets are checked offline (ecrecover). Smart wallets (Coinbase Smart
 * Wallet, Safe) sign by contract: ERC-1271 once deployed, ERC-6492 before. Those
 * need an RPC read, so they are only tried when the offline check fails.
 */
async function verifyBase(address: string, message: string, signature: string, rpcUrl: string): Promise<boolean> {
  if (!isHex(signature)) return false;
  const addr = address as Hex;
  try {
    if (await verifyMessage({ address: addr, message, signature })) return true;
  } catch {
    /* not an EOA signature; try the contract path */
  }
  if (!rpcUrl) return false;
  const client = (baseClient ??= makeBaseClient(rpcUrl));
  try {
    return await client.verifyMessage({ address: addr, message, signature });
  } catch {
    return false;
  }
}

/** Full check of one proof. Returns the proven address or throws ProofError. */
export async function verifyProof(secret: string, proof: Proof, baseRpcUrl: string, now = new Date()): Promise<ParsedAddress> {
  const parsed = checkChallenge(secret, proof, now);
  const ok =
    typeof proof.signature === "string" &&
    (parsed.chain === "solana"
      ? verifySolana(parsed.address, proof.message, proof.signature)
      : await verifyBase(parsed.address, proof.message, proof.signature, baseRpcUrl));
  if (!ok) throw new ProofError("The signature does not match this wallet.");
  return parsed;
}
