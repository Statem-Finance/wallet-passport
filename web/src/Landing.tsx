import { useEffect, useState } from "react";
import { ApiError, createWrap, fmtDate, type Programme } from "./api";
import { navigate } from "./App";
import { TodayTable, useProgrammes } from "./Today";
import { WalletProviders } from "./wallets/Providers";
import { MAX_WALLETS, useWalletProofs, type ChainName } from "./wallets/useWalletProofs";

const STEPS = ["Reading balances at the cut-off", "Pricing assets at the day's close", "Finding where it could take you"];

const short = (a: string) => `${a.slice(0, a.startsWith("0x") ? 6 : 4)}…${a.slice(-4)}`;

export default function Landing() {
  return (
    <WalletProviders>
      <LandingInner />
    </WalletProviders>
  );
}

function LandingInner() {
  const w = useWalletProofs();
  const programmes = useProgrammes();
  const [showAddress, setShowAddress] = useState(false);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Steps advance on a timer while the single request runs; the last one holds
  // until the result is back.
  useEffect(() => {
    if (!busy) return;
    setStep(0);
    const a = setTimeout(() => setStep(1), 3500);
    const b = setTimeout(() => setStep(2), 9000);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [busy]);

  async function make() {
    setSubmitError(null);
    setBusy(true);
    try {
      const id = await createWrap(w.proofs, showAddress);
      navigate(`/r/${id}`);
    } catch (err) {
      const e = err instanceof ApiError ? err : new ApiError("Something went wrong. Try again.", "unknown");
      // A rejected proof (expired, say) is dropped so the person can reconnect it.
      if (e.code === "invalid_proof" && e.index != null) w.remove(w.proofs[e.index].address);
      setSubmitError(e.message);
      setBusy(false);
    }
  }

  const button = (chain: ChainName) => {
    const disabled = !!w.signing || !!w.waiting || w.proofs.length >= MAX_WALLETS || (chain === "Base" && !w.baseEnabled);
    const label = w.signing === chain ? "Check your wallet to sign…" : w.waiting === chain ? "Choose a wallet…" : `Connect ${chain} wallet`;
    return (
      <button type="button" className={w.proofs.length ? "btn btn-line" : "btn btn-ink"} style={{ width: "100%" }} disabled={disabled} onClick={() => w.connect(chain)}>
        {w.proofs.length && w.signing !== chain && w.waiting !== chain ? `Add a ${chain} wallet` : label}
      </button>
    );
  };

  return (
    <>
      <section className="row cells c-hero">
        <div className="pad-lg stack gap-24 center">
          <p className="eyebrow">2026 Wallet Wrap</p>
          <h1 className="h1">Where could your wallet take you?</h1>
          <p className="lede">
            Create a wrap from your wallet and see where it could take you. We compare what it held on 30 November 2026
            with the funds seven visas ask for.
          </p>
          <ul className="checks small">
            <li>Your wrap shows destinations. Never a balance, an amount or a token name.</li>
            <li>One free signature proves the wallet is yours. No transaction, no fee, no account.</li>
            <li>Solana and Base. Up to five wallets, valued together.</li>
          </ul>
        </div>
        <div className="pad-lg bg-b wp-formcell">
          <div className="card wp-form">
            <div className="doc-bar" style={{ background: "var(--ink)", height: 6 }} />
            {busy ? (
              <div className="wp-form-body" aria-live="polite">
                <p className="h3">Wrapping {w.proofs.length === 1 ? "your wallet" : `${w.proofs.length} wallets`}</p>
                <ol className="wp-steps">
                  {STEPS.map((s, i) => (
                    <li key={s} className={i < step ? "done" : i === step ? "on" : ""}>
                      <span className="wp-step-mark" aria-hidden />
                      {s}
                    </li>
                  ))}
                </ol>
                <p className="fine">Usually under a minute. Busy wallets take longer.</p>
              </div>
            ) : (
              <div className="wp-form-body">
                {w.proofs.length > 0 && (
                  <div className="field">
                    <label>{w.proofs.length === 1 ? "Your wallet" : `Your wallets (${w.proofs.length})`}</label>
                    <ul className="wp-wallets">
                      {w.proofs.map((p) => (
                        <li key={p.address}>
                          <span className="pill pill-live">Verified</span>
                          <span className="mono">{short(p.address)}</span>
                          <span className="fine">{p.chain}</span>
                          <button type="button" className="wp-remove-sm" aria-label={`Remove ${short(p.address)}`} onClick={() => w.remove(p.address)}>
                            ×
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {w.pending && (
                  <button type="button" className="btn btn-ink" style={{ width: "100%" }} onClick={w.signPending}>
                    Sign to verify {short(w.pending.address)} ({w.pending.chain})
                  </button>
                )}
                <div className="wp-connect">
                  {button("Solana")}
                  {button("Base")}
                </div>
                {!w.baseEnabled && <p className="fine">Base wallets are not available on this build.</p>}
                {(w.error || submitError) && (
                  <p className="wp-error" role="alert">
                    {w.error ?? submitError}
                  </p>
                )}
                {w.proofs.length > 0 && (
                  <>
                    <label className="wp-toggle">
                      <input type="checkbox" checked={showAddress} onChange={(e) => setShowAddress(e.target.checked)} />
                      <span>Show my address on my wrap (first and last four characters)</span>
                    </label>
                    <button type="button" className="btn btn-ink" style={{ width: "100%" }} onClick={make} disabled={!!w.signing || !!w.waiting}>
                      Create my wrap
                    </button>
                  </>
                )}
                <p className="fine">
                  Your wallet asks you to sign a message. It is free and cannot move funds. Only public on-chain data is
                  read.
                </p>
              </div>
            )}
          </div>
          <a
            className="wp-sample"
            href="/r/sample"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey) return;
              e.preventDefault();
              navigate("/r/sample");
            }}
          >
            <img src="/wrap/sample/card.png" alt="Example wrap: 4 of 7 destinations met" width={1600} height={900} />
            <span>See an example</span>
          </a>
        </div>
      </section>

      <section className="row cells c3">
        <div className="pad-sm stack gap-12">
          <p className="h3">One rule</p>
          <p className="small">
            A destination makes your wrap when your wallet's counted value on the cut-off date is at or above its
            published funds threshold. The same rule for all seven.
          </p>
        </div>
        <div className="pad-sm stack gap-12">
          <p className="h3">What counts</p>
          <p className="small">
            SOL, ETH on Base, stablecoins, staked SOL and liquid staking tokens, and other tokens with a corroborated,
            liquid price. NFTs, illiquid tokens and DeFi positions do not count.
          </p>
        </div>
        <div className="pad-sm stack gap-12 bg-a">
          <p className="h3">One date</p>
          <p className="small">
            Valued at 30 November 2026, 23:59 UTC. Real applications ask for funds held over weeks or months; this
            check looks at a single day.
          </p>
        </div>
      </section>

      <TodayTable list={programmes} />
      <Ladder list={programmes} />
    </>
  );
}

function Ladder({ list }: { list: Programme[] | null }) {
  return (
    <section className="row pad-lg stack gap-32">
      <div className="stack gap-16">
        <p className="eyebrow">The destinations</p>
        <h2 className="h2">Seven places your wallet could take you</h2>
        <p className="body" style={{ maxWidth: 720 }}>
          Each has a published proof-of-funds threshold based on savings, the only kind a wallet balance can honestly
          be compared to. Thresholds are
          stored in local currency and converted at the cut-off date's exchange rate. The Schengen rows assume a
          14-day trip.
        </p>
      </div>
      <div className="tbl-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>Destination</th>
              <th>Published threshold</th>
              <th>Basis on your wrap</th>
              <th>Source</th>
            </tr>
          </thead>
          <tbody>
            {(list ?? []).map((p) => (
              <tr key={p.id}>
                <td>{p.name}</td>
                <td>{p.publishedRule}</td>
                <td className="mono" style={{ fontSize: 13 }}>
                  {p.basisNote}
                </td>
                <td>
                  <a href={p.sourceUrl} target="_blank" rel="noreferrer">
                    {p.sourceName}
                  </a>
                  <span className="fine" style={{ display: "block" }}>
                    Checked {fmtDate(p.verifiedDate)}
                    {p.sourceKind !== "official" && " · secondary source"}
                  </span>
                </td>
              </tr>
            ))}
            {list == null && (
              <tr>
                <td colSpan={4} className="fine">
                  Loading thresholds…
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
