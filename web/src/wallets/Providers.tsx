import { useMemo, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WagmiProvider } from "wagmi";
import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { PhantomWalletAdapter } from "@solana/wallet-adapter-phantom";
import { SolflareWalletAdapter } from "@solana/wallet-adapter-solflare";
import {
  registerMwa,
  createDefaultAuthorizationCache,
  createDefaultChainSelector,
  createDefaultWalletNotFoundHandler,
} from "@solana-mobile/wallet-standard-mobile";
import { wagmiConfig } from "./appkit";
import "@solana/wallet-adapter-react-ui/styles.css";

// Android browsers: Solana Mobile Wallet Adapter, registered once before the
// wallet provider reads the Wallet Standard registry. VITE_MWA_REMOTE_HOST
// optionally enables the QR flow for desktop/iOS (same as the main site).
const remoteHostAuthority = (import.meta.env.VITE_MWA_REMOTE_HOST as string | undefined)?.trim();
registerMwa({
  appIdentity: { name: "Statem Wallet Passport", uri: window.location.origin, icon: "assets/statem-mark.png" },
  authorizationCache: createDefaultAuthorizationCache(),
  chains: ["solana:mainnet"],
  chainSelector: createDefaultChainSelector(),
  onWalletNotFound: createDefaultWalletNotFoundHandler(),
  ...(remoteHostAuthority ? { remoteHostAuthority } : {}),
});

const queryClient = new QueryClient();
// The page only asks wallets to sign a message; it never reads the chain from
// the browser, so this endpoint is never actually called.
const UNUSED_ENDPOINT = "https://api.mainnet-beta.solana.com";

export function WalletProviders({ children }: { children: ReactNode }) {
  const wallets = useMemo(() => [new PhantomWalletAdapter(), new SolflareWalletAdapter()], []);
  return (
    <QueryClientProvider client={queryClient}>
      <WagmiProvider config={wagmiConfig}>
        <ConnectionProvider endpoint={UNUSED_ENDPOINT}>
          {/* No autoConnect: a signature prompt must only ever follow a click. */}
          <WalletProvider wallets={wallets} autoConnect={false}>
            <WalletModalProvider>{children}</WalletModalProvider>
          </WalletProvider>
        </ConnectionProvider>
      </WagmiProvider>
    </QueryClientProvider>
  );
}
