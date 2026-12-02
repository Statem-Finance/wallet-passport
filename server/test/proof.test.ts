import { describe, expect, it } from "vitest";
import bs58 from "bs58";
import nacl from "tweetnacl";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { issueChallenge, verifyProof, CHALLENGE_TTL_MS, ProofError, type Proof } from "../src/proof";

const SECRET = "test-secret";
const NO_RPC = ""; // contract-wallet path disabled: these tests stay offline

function solanaWallet() {
  const kp = nacl.sign.keyPair();
  const address = bs58.encode(kp.publicKey);
  const sign = (m: string) => bs58.encode(nacl.sign.detached(new TextEncoder().encode(m), kp.secretKey));
  return { address, sign };
}

async function solanaProof(now = new Date()): Promise<Proof> {
  const w = solanaWallet();
  const c = issueChallenge(SECRET, w.address, now);
  return { address: w.address, message: c.message, token: c.token, signature: w.sign(c.message) };
}

describe("wallet ownership proof", () => {
  it("accepts a real Solana signature over the issued message", async () => {
    const p = await solanaProof();
    await expect(verifyProof(SECRET, p, NO_RPC)).resolves.toMatchObject({ chain: "solana", address: p.address });
  });

  it("accepts a real Base (EOA) signature, checksummed or not", async () => {
    const acct = privateKeyToAccount(generatePrivateKey());
    const c = issueChallenge(SECRET, acct.address);
    expect(c.message).toContain(`Wallet: ${acct.address}`); // shown checksummed
    const signature = await acct.signMessage({ message: c.message });
    await expect(verifyProof(SECRET, { address: acct.address.toLowerCase(), message: c.message, token: c.token, signature }, NO_RPC))
      .resolves.toMatchObject({ chain: "base", address: acct.address.toLowerCase() });
  });

  it("rejects a signature from a different wallet", async () => {
    const p = await solanaProof();
    const other = solanaWallet();
    await expect(verifyProof(SECRET, { ...p, signature: other.sign(p.message) }, NO_RPC)).rejects.toThrow(/does not match/);
  });

  it("rejects a message Statem did not issue, or one edited after issue", async () => {
    const w = solanaWallet();
    const forged = `Statem Wallet Passport\n\nWallet: ${w.address}\nChain: Solana\nIssued: ${new Date().toISOString()}\nNonce: 00`;
    await expect(verifyProof(SECRET, { address: w.address, message: forged, token: "ab".repeat(32), signature: w.sign(forged) }, NO_RPC)).rejects.toThrow(/not issued/);
    const p = await solanaProof();
    await expect(verifyProof("another-server-secret", p, NO_RPC)).rejects.toThrow(/not issued/);
  });

  it("rejects proving one wallet with another wallet's challenge", async () => {
    const a = await solanaProof();
    const b = solanaWallet();
    await expect(verifyProof(SECRET, { ...a, address: b.address }, NO_RPC)).rejects.toThrow(/different wallet/);
  });

  it("expires challenges", async () => {
    const issued = new Date("2026-12-10T10:00:00Z");
    const p = await solanaProof(issued);
    const late = new Date(issued.getTime() + CHALLENGE_TTL_MS + 1000);
    await expect(verifyProof(SECRET, p, NO_RPC, late)).rejects.toThrow(/expired/);
    await expect(verifyProof(SECRET, p, NO_RPC, new Date(issued.getTime() + 60_000))).resolves.toBeTruthy();
  });

  it("refuses to issue a challenge for junk", () => {
    expect(() => issueChallenge(SECRET, "hello")).toThrow(ProofError);
    expect(() => issueChallenge(SECRET, undefined)).toThrow(ProofError);
  });

  it("says plainly that signing is free", () => {
    expect(issueChallenge(SECRET, solanaWallet().address).message).toMatch(/free: it does not send a transaction or move any funds/);
  });
});
