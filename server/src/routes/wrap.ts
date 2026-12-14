import { Router } from "express";
import rateLimit from "express-rate-limit";
import { env } from "../env";
import { cachedCard } from "../card/render";
import { TooActiveError, ProviderError } from "../chains/types";
import { DISCLAIMER } from "../wrap/copy";
import { ladderOrder } from "../wrap/programmes";
import { issueChallenge, ProofError } from "../proof";
import { activeProgrammes, cardKey, cardModel, createWrap, getWrap, InputError, today, xPostFor } from "../wrap/service";

export const STATEM_URL = "https://statem.finance/?utm_source=wrap2026&utm_medium=social&utm_campaign=wallet_passport";
const ID = /^[0-9A-Za-z]{6,20}$/;

export const shareUrl = (id: string) => `${env.publicUrl}/r/${id}`;

export function wrapRouter(): Router {
  const r = Router();

  const limiter = rateLimit({
    windowMs: 10 * 60 * 1000,
    limit: env.wrapRateLimit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: "rate_limited", message: "Too many checks from this connection. Try again in a few minutes." },
  });

  // Step 1: the message a wallet signs to prove ownership. Stateless and cheap,
  // but limited separately so it can't be used to hammer the server.
  const challengeLimiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: env.wrapRateLimit * 5, standardHeaders: "draft-7", legacyHeaders: false });
  r.post("/wrap/challenge", challengeLimiter, (req, res) => {
    try {
      res.json(issueChallenge(env.addressHashSalt, req.body?.address));
    } catch (err) {
      if (err instanceof ProofError) return void res.status(400).json({ error: "invalid_address", message: err.message });
      throw err;
    }
  });

  // Step 2: signed proofs in, result id out. Bare addresses are not accepted.
  r.post("/wrap", limiter, async (req, res) => {
    try {
      const id = await createWrap(req.body?.proofs, req.body?.showAddress === true);
      res.status(201).json({ id });
    } catch (err) {
      if (err instanceof InputError) {
        res.status(400).json({ error: "invalid_proof", message: err.message, index: err.index ?? null });
      } else if (err instanceof TooActiveError) {
        res.status(422).json({
          error: "too_active",
          message: "This wallet has too much activity since the cut-off to rewind in one check. Try a quieter wallet.",
        });
      } else {
        console.error("[Statem] POST /wrap failed:", err instanceof ProviderError ? err.message : err);
        res.status(502).json({ error: "provider_unavailable", message: "We could not read chain data just now. Try again in a minute." });
      }
    }
  });

  r.get("/wrap/:id", async (req, res) => {
    if (!ID.test(req.params.id)) return void res.status(404).json({ error: "not_found" });
    const w = await getWrap(req.params.id);
    if (!w) return void res.status(404).json({ error: "not_found" });
    res.set("Cache-Control", w.year.status === "pending" ? "no-store" : "public, max-age=300");
    res.json({
      ...w,
      share: { url: shareUrl(w.id), xPost: xPostFor(w, shareUrl(w.id)), cardUrl: `${env.publicUrl}/wrap/${w.id}/card.png?v=${w.year.status}` },
      statemUrl: STATEM_URL,
      disclaimer: DISCLAIMER,
    });
  });

  r.get("/wrap/:id/card.png", async (req, res) => {
    if (!ID.test(req.params.id)) return void res.status(404).end();
    const w = await getWrap(req.params.id);
    if (!w) return void res.status(404).end();
    try {
      const png = await cachedCard(env.cardDir, cardKey(w), () => cardModel(w));
      res.set("Content-Type", "image/png");
      res.set("Cache-Control", w.year.status === "pending" ? "public, max-age=30" : "public, max-age=86400, immutable");
      res.send(png);
    } catch (err) {
      console.error("[Statem] card render failed:", err);
      res.status(500).end();
    }
  });

  // What each threshold comes to now, at CoinGecko's current SOL price.
  r.get("/today", async (_req, res) => {
    try {
      const t = await today();
      res.set("Cache-Control", "public, max-age=60").json(t);
    } catch (err) {
      console.error("[Statem] GET /today failed:", (err as Error).message);
      res.status(503).set("Cache-Control", "no-store").json({ error: "price_unavailable", message: "Today's prices are not available just now." });
    }
  });

  r.get("/programmes", async (_req, res) => {
    const list = await activeProgrammes();
    res.set("Cache-Control", "public, max-age=300");
    res.json(
      ladderOrder(list)
        .map((p) => ({
          id: p.id,
          country: p.country,
          name: p.name,
          currency: p.currency,
          thresholdAmount: Number(p.thresholdAmount),
          publishedRule: p.publishedRule,
          basisNote: p.basisNote,
          sourceUrl: p.sourceUrl,
          sourceName: p.sourceName,
          verifiedDate: p.verifiedDate.toISOString().slice(0, 10),
          sourceKind: p.sourceKind,
        }))
    );
  });

  return r;
}
