// Reown AppKit + wagmi for Base, mirroring solana-statement-pro/src/config/appkit.ts.
// Needs VITE_REOWN_PROJECT_ID at BUILD time (Vite inlines it). Without it the
// Base button is disabled and Solana keeps working.
import { createAppKit } from "@reown/appkit/react";
import { WagmiAdapter } from "@reown/appkit-adapter-wagmi";
import { base, type AppKitNetwork } from "@reown/appkit/networks";

const projectId = (import.meta.env.VITE_REOWN_PROJECT_ID as string | undefined)?.trim() || "";
export const isBaseConfigured = projectId.length > 0;

const networks: [AppKitNetwork, ...AppKitNetwork[]] = [base];
export const wagmiAdapter = new WagmiAdapter({ networks: [base], projectId, ssr: false });
export const wagmiConfig = wagmiAdapter.wagmiConfig;

if (isBaseConfigured) {
  createAppKit({
    adapters: [wagmiAdapter],
    networks,
    projectId,
    metadata: {
      name: "Statem Wallet Passport",
      description: "Which visa proof-of-funds thresholds did your wallet meet in 2026?",
      url: window.location.origin,
      icons: [`${window.location.origin}/assets/statem-mark.png`],
    },
    features: { analytics: false, email: false, socials: [] },
    // Signing a message works on any network; never force a network switch.
    allowUnsupportedChain: true,
    themeMode: "light",
    themeVariables: { "--w3m-accent": "#0D1117", "--w3m-border-radius-master": "1px", "--w3m-font-family": "Satoshi, Arial, sans-serif" },
  });
} else if (import.meta.env.DEV) {
  console.warn("[Statem] VITE_REOWN_PROJECT_ID is not set: Base wallets are disabled.");
}
