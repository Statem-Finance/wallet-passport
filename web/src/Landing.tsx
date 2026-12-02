import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, createWrap, detectChain, fmtDate, getProgrammes, type Programme } from "./api";
import { navigate } from "./App";

const MAX = 5;
const STEPS = ["Reading balances at the cut-off", "Pricing assets at the day's close", "Comparing seven thresholds"];

export function Landing() {
  const [addresses, setAddresses] = useState<string[]>([""]);
  const [showAddress, setShowAddress] = useState(false);
  const [error, setError] = useState<{ message: string; index: number | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const firstInput = useRef<HTMLInputElement>(null);

  useEffect(() => firstInput.current?.focus(), []);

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

  const filled = addresses.map((a) => a.trim()).filter(Boolean);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (filled.length === 0) {
      setError({ message: "Paste a Solana or Base address.", index: 0 });
      return;
    }
    const bad = addresses.findIndex((a) => a.trim() && !detectChain(a));
    if (bad >= 0) {
      setError({ message: "That is not a Solana or Base address.", index: bad });
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const id = await createWrap(filled, showAddress);
      navigate(`/r/${id}`);
    } catch (err) {
      const e2 = err instanceof ApiError ? err : new ApiError("Something went wrong. Try again.", "unknown");
      // Map the server's index (over filled entries) back to the visible field.
      const visible = e2.index == null ? null : addresses.findIndex((a) => a.trim() === filled[e2.index!]);
      setError({ message: e2.message, index: visible });
      setBusy(false);
    }
  }

  return (
    <>
      <section className="row cells c-hero">
        <div className="pad-lg stack gap-24 center">
          <p className="eyebrow">2026 Wallet Passport</p>
          <h1 className="h1">Where could your wallet take you?</h1>
          <p className="lede">
            Paste a wallet. See which published visa proof-of-funds thresholds it met on 30 November 2026, as a
            passport card you can post.
          </p>
          <ul className="checks small">
            <li>Stamps and a count. Never a balance, an amount or a token name.</li>
            <li>No wallet connection, no account. Public on-chain data only.</li>
            <li>Solana and Base. Up to five wallets, valued together.</li>
          </ul>
        </div>
        <div className="pad-lg bg-b wp-formcell">
          <div className="card wp-form">
            <div className="doc-bar" style={{ background: "var(--ink)", height: 6 }} />
            {busy ? (
              <div className="wp-form-body" aria-live="polite">
                <p className="h3">Checking {filled.length === 1 ? "your wallet" : `${filled.length} wallets`}</p>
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
              <form className="wp-form-body" onSubmit={submit} noValidate>
                {addresses.map((value, i) => {
                  const chain = detectChain(value);
                  const invalid = error?.index === i;
                  return (
                    <div className="field" key={i}>
                      <label htmlFor={`addr-${i}`}>{i === 0 ? "Wallet address" : `Wallet ${i + 1}`}</label>
                      <div className="wp-addr">
                        <input
                          ref={i === 0 ? firstInput : undefined}
                          id={`addr-${i}`}
                          className="input mono"
                          placeholder="Solana or Base address"
                          autoComplete="off"
                          spellCheck={false}
                          value={value}
                          aria-invalid={invalid}
                          aria-describedby={invalid ? "addr-error" : undefined}
                          onChange={(e) => {
                            const next = [...addresses];
                            next[i] = e.target.value;
                            setAddresses(next);
                            if (error?.index === i) setError(null);
                          }}
                        />
                        {chain && <span className="pill pill-int wp-chain">{chain}</span>}
                        {i > 0 && (
                          <button
                            type="button"
                            className="wp-remove"
                            aria-label={`Remove wallet ${i + 1}`}
                            onClick={() => setAddresses(addresses.filter((_, j) => j !== i))}
                          >
                            ×
                          </button>
                        )}
                      </div>
                      {invalid && (
                        <p className="wp-error" id="addr-error" role="alert">
                          {error!.message}
                        </p>
                      )}
                    </div>
                  );
                })}
                {addresses.length < MAX && (
                  <button type="button" className="wp-link" onClick={() => setAddresses([...addresses, ""])}>
                    + Add another wallet
                  </button>
                )}
                <label className="wp-toggle">
                  <input type="checkbox" checked={showAddress} onChange={(e) => setShowAddress(e.target.checked)} />
                  <span>Show my address on the card (first and last four characters)</span>
                </label>
                {error && error.index == null && (
                  <p className="wp-error" role="alert">
                    {error.message}
                  </p>
                )}
                <button className="btn btn-ink" type="submit" style={{ width: "100%" }}>
                  Check my wallet
                </button>
                <p className="fine">Only public data is read. Nothing is signed and nothing leaves your wallet.</p>
              </form>
            )}
          </div>
        </div>
      </section>

      <section className="row cells c3">
        <div className="pad-sm stack gap-12">
          <p className="h3">One rule</p>
          <p className="small">
            A stamp is earned when the wallet's counted value on the cut-off date is at or above the published
            threshold. The same rule for every programme.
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

      <Ladder />
    </>
  );
}

function Ladder() {
  const [list, setList] = useState<Programme[] | null>(null);
  useEffect(() => {
    getProgrammes().then(setList);
  }, []);
  return (
    <section className="row pad-lg stack gap-32">
      <div className="stack gap-16">
        <p className="eyebrow">The thresholds</p>
        <h2 className="h2">Seven published proof-of-funds thresholds</h2>
        <p className="body" style={{ maxWidth: 720 }}>
          All seven are savings-based, the only kind a wallet balance can honestly be compared to. Thresholds are
          stored in local currency and converted at the cut-off date's exchange rate. The Schengen rows assume a
          14-day trip.
        </p>
      </div>
      <div className="tbl-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>Programme</th>
              <th>Published threshold</th>
              <th>Basis on the card</th>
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
