// Every environment variable is read here, once. Missing critical keys throw at
// boot; optional ones degrade (no CoinGecko key ⇒ public tier, no Alchemy ⇒ Base
// addresses rejected with a clear message).
import "dotenv/config";
import path from "node:path";

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`[Statem] Missing required env var ${name}`);
  return v;
}

function optional(name: string, fallback = ""): string {
  return process.env[name] ?? fallback;
}

const coingeckoPro = optional("COINGECKO_PRO_API_KEY") || optional("COINGECKO_API_KEY");
const coingeckoDemo = optional("COINGECKO_DEMO_API_KEY");

export const env = {
  port: Number(optional("PORT", "3002")),
  // Share links and the og:image are built from this; never let production default to localhost.
  publicUrl: (process.env.NODE_ENV === "production" ? required("PUBLIC_URL") : optional("PUBLIC_URL", "http://localhost:3002")).replace(/\/$/, ""),
  addressHashSalt: required("ADDRESS_HASH_SALT"),
  cardDir: path.resolve(optional("CARD_DIR", "./.cards")),
  webDist: optional("WEB_DIST", "../web/dist") ? path.resolve(optional("WEB_DIST", "../web/dist")) : "",
  wrapRateLimit: Number(optional("WRAP_RATE_LIMIT", "20")),
  helius: {
    apiKey: required("HELIUS_API_KEY"),
    rpcUrl: `https://mainnet.helius-rpc.com/?api-key=${required("HELIUS_API_KEY")}`,
  },
  alchemy: {
    baseRpcUrl: optional("ALCHEMY_API_KEY")
      ? `https://base-mainnet.g.alchemy.com/v2/${optional("ALCHEMY_API_KEY")}`
      : "",
  },
  coingecko: coingeckoPro
    ? { host: "https://pro-api.coingecko.com/api/v3", header: "x-cg-pro-api-key", key: coingeckoPro }
    : { host: "https://api.coingecko.com/api/v3", header: "x-cg-demo-api-key", key: coingeckoDemo },
};
