// Connect a wallet, sign the free challenge message, keep the proof, then
// disconnect so the next "Add another wallet" starts clean. A signature prompt
// only ever follows the person's own click on a Connect button.
import { useCallback, useEffect, useRef, useState } from "react";
import bs58 from "bs58";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { useAccount, useDisconnect, useSignMessage } from "wagmi";
import { useAppKit, useAppKitState } from "@reown/appkit/react";
import { getChallenge, type Proof } from "../api";
import { isBaseConfigured } from "./appkit";

export type ChainName = "Solana" | "Base";

export interface ProvenWallet extends Proof {
  chain: ChainName;
}

export const MAX_WALLETS = 5;

// useAppKit throws unless createAppKit ran, which only happens when
// VITE_REOWN_PROJECT_ID was set at build time. Choose the hook once at module
// load (isBaseConfigured never changes), so hook order stays stable.
interface BaseModal {
  open: boolean;
  show: () => Promise<void>;
}
function useReownModal(): BaseModal {
  const appKit = useAppKit();
  const state = useAppKitState();
  return { open: state.open, show: async () => void (await appKit.open({ view: "Connect" })) };
}
function useNoModal(): BaseModal {
  return { open: false, show: async () => undefined };
}
const useBaseModal = isBaseConfigured ? useReownModal : useNoModal;

/** Turn wallet-library errors into one plain sentence. */
function explain(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (/reject|denied|cancel|declined|user/i.test(msg)) return "Signing was cancelled. Nothing was shared.";
  if (/signMessage|not support/i.test(msg)) return "This wallet can't sign messages. Try another wallet.";
  return msg.length < 140 ? msg : "The wallet couldn't sign. Try again.";
}

// In-app wallet browsers (Jupiter, Phantom, Solflare mobile) can reload the
// page during a connect or disconnect. Proofs and an in-flight Solana connect
// are kept in sessionStorage (this tab only) so a reload does not lose them.
const PROOFS_KEY = "wp.proofs";
const RESUME_KEY = "wp.resume";
const store = {
  get<T>(k: string, fallback: T): T {
    try {
      const v = sessionStorage.getItem(k);
      return v ? (JSON.parse(v) as T) : fallback;
    } catch {
      return fallback;
    }
  },
  set(k: string, v: unknown) {
    try {
      if (v == null) sessionStorage.removeItem(k);
      else sessionStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* private mode: carry on without persistence */
    }
  },
};
// On phones the page usually runs inside one wallet's browser, so there is no
// other wallet to switch to; disconnecting only risks a reload.
const IS_MOBILE = typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

export function useWalletProofs() {
  const [proofs, setProofs] = useState<ProvenWallet[]>(() => store.get<ProvenWallet[]>(PROOFS_KEY, []));
  useEffect(() => store.set(PROOFS_KEY, proofs.length ? proofs : null), [proofs]);
  const [intent, setIntent] = useState<ChainName | null>(null);
  const [signing, setSigning] = useState<ChainName | null>(null);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);

  // Solana
  const sol = useWallet();
  const solModal = useWalletModal();
  // Base
  const evm = useAccount();
  const { signMessageAsync } = useSignMessage();
  const { disconnectAsync } = useDisconnect();
  const baseModal = useBaseModal();

  const add = useCallback((p: ProvenWallet) => {
    setProofs((list) => (list.some((x) => x.address.toLowerCase() === p.address.toLowerCase()) ? list : [...list, p]));
  }, []);

  const prove = useCallback(
    async (chain: ChainName, address: string, sign: (message: string) => Promise<string>, done: () => Promise<void>) => {
      if (running.current) return;
      running.current = true;
      setSigning(chain);
      setError(null);
      try {
        if (proofs.some((p) => p.address.toLowerCase() === address.toLowerCase())) {
          setError("That wallet is already added. Pick a different one.");
          return;
        }
        const challenge = await getChallenge(address);
        const signature = await sign(challenge.message);
        add({ chain, address, message: challenge.message, token: challenge.token, signature });
      } catch (err) {
        setError(explain(err));
      } finally {
        await done().catch(() => undefined);
        store.set(RESUME_KEY, null);
        setIntent(null);
        setSigning(null);
        running.current = false;
      }
    },
    [add, proofs]
  );

  // Solana: once the chosen wallet is connected, sign.
  useEffect(() => {
    if (intent !== "Solana" || !sol.connected || !sol.publicKey) return;
    const signMessage = sol.signMessage;
    if (!signMessage) {
      setError("This wallet can't sign messages. Try another wallet.");
      setIntent(null);
      void sol.disconnect();
      return;
    }
    void prove(
      "Solana",
      sol.publicKey.toBase58(),
      async (m) => bs58.encode(await signMessage(new TextEncoder().encode(m))),
      () => (IS_MOBILE ? Promise.resolve() : sol.disconnect())
    );
  }, [intent, sol.connected, sol.publicKey, sol.signMessage, sol.disconnect, prove]);

  // Solana: the picker only selects a wallet. With autoConnect off, connecting
  // is ours to do (still inside the flow the person's click started).
  useEffect(() => {
    if (intent !== "Solana" || !sol.wallet || sol.connected || sol.connecting) return;
    sol.connect().catch((err) => {
      setError(explain(err));
      setIntent(null);
    });
  }, [intent, sol.wallet, sol.connected, sol.connecting, sol.connect]);

  // After a reload mid-connect: reconnect the wallet picked before the reload.
  // Signing still waits for a click on "Sign to verify".
  // Read once, at load; a click on Connect starts the normal flow instead.
  const resumeOnLoad = useRef(store.get<string | null>(RESUME_KEY, null) === "Solana");
  useEffect(() => {
    if (!resumeOnLoad.current || intent || !sol.wallet) return;
    resumeOnLoad.current = false;
    store.set(RESUME_KEY, null);
    if (!sol.connected && !sol.connecting) sol.connect().catch(() => undefined);
  }, [intent, sol.wallet, sol.connected, sol.connecting, sol.connect]);

  // Solana: the picker was closed without choosing a wallet.
  useEffect(() => {
    if (intent === "Solana" && !solModal.visible && !sol.wallet && !sol.connecting && !sol.connected) {
      const t = setTimeout(() => setIntent((i) => (i === "Solana" ? null : i)), 600);
      return () => clearTimeout(t);
    }
  }, [intent, solModal.visible, sol.wallet, sol.connecting, sol.connected]);

  // Base: once connected, sign.
  useEffect(() => {
    if (intent !== "Base" || !evm.isConnected || !evm.address) return;
    const address = evm.address;
    void prove("Base", address, (message) => signMessageAsync({ message }), () => disconnectAsync());
  }, [intent, evm.isConnected, evm.address, prove, signMessageAsync, disconnectAsync]);

  // Base: the modal was closed without connecting.
  useEffect(() => {
    // The wallet's approval often lands after the modal has closed, so wait
    // and only give up when wagmi is plainly disconnected.
    if (intent === "Base" && !baseModal.open && evm.status === "disconnected") {
      const t = setTimeout(() => setIntent((i) => (i === "Base" ? null : i)), 2500);
      return () => clearTimeout(t);
    }
  }, [intent, baseModal.open, evm.status]);

  const connect = useCallback(
    async (chain: ChainName) => {
      setError(null);
      if (proofs.length >= MAX_WALLETS) return;
      if (chain === "Solana") {
        // Start from a clean slate so the picker always shows.
        if (sol.connected) await sol.disconnect().catch(() => undefined);
        sol.select(null);
        resumeOnLoad.current = false;
        store.set(RESUME_KEY, "Solana");
        setIntent("Solana");
        solModal.setVisible(true);
      } else {
        if (!isBaseConfigured) return;
        // wagmi may have silently reconnected a wallet from a past visit: drop it
        // so the person picks the wallet they mean.
        if (evm.isConnected) await disconnectAsync().catch(() => undefined);
        setIntent("Base");
        await baseModal.show();
      }
    },
    [proofs.length, sol, solModal, evm.isConnected, disconnectAsync, baseModal]
  );

  const known = (a: string) => proofs.some((p) => p.address.toLowerCase() === a.toLowerCase());
  const solAddr = sol.connected && sol.publicKey ? sol.publicKey.toBase58() : null;
  const pending: { chain: ChainName; address: string } | null =
    intent || signing || proofs.length >= MAX_WALLETS
      ? null
      : solAddr && !known(solAddr)
        ? { chain: "Solana", address: solAddr }
        : evm.isConnected && evm.address && !known(evm.address)
          ? { chain: "Base", address: evm.address }
          : null;
  // Setting the intent lets the "once connected, sign" effects above run.
  const signPending = useCallback(() => {
    if (pending) {
      setError(null);
      setIntent(pending.chain);
    }
  }, [pending]);

  const remove = useCallback((address: string) => setProofs((l) => l.filter((p) => p.address !== address)), []);

  return { proofs, connect, remove, pending, signPending, signing, waiting: intent, error, setError, baseEnabled: isBaseConfigured };
}
