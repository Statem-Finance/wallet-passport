import { useEffect, useState } from "react";
import { fmtDate, getWrap, type Wrap } from "./api";
import { navigate } from "./App";
import { NextStop } from "./Today";

const POLL_MS = 5000;
const POLL_FOR_MS = 8 * 60 * 1000;

export function ResultPage({ id }: { id: string }) {
  const [wrap, setWrap] = useState<Wrap | null | undefined>(undefined);
  const [imgLoaded, setImgLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    const started = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const w = await getWrap(id);
        if (!alive) return;
        setWrap(w);
        // The 1 January line fills in after the main result; keep checking until it settles.
        if (w?.year.status === "pending" && Date.now() - started < POLL_FOR_MS) timer = setTimeout(load, POLL_MS);
      } catch {
        if (alive) timer = setTimeout(load, POLL_MS);
      }
    };
    load();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [id]);

  useEffect(() => {
    if (wrap) document.title = `${wrap.sample ? "Example result" : wrap.copy.headline} — Statem`;
  }, [wrap]);

  if (wrap === undefined) {
    return (
      <section className="row pad-lg">
        <p className="eyebrow">Loading</p>
        <div className="wp-skel" />
      </section>
    );
  }
  if (wrap === null) {
    return (
      <section className="row pad-lg stack gap-24">
        <p className="eyebrow">Not found</p>
        <h1 className="h1 md">This wrap does not exist</h1>
        <p className="lede">The link may be mistyped. You can create a wrap from your own Solana or Base wallet in under a minute.</p>
        <div className="btns">
          <button className="btn btn-ink" onClick={() => navigate("/")}>
            Create my wrap
          </button>
        </div>
      </section>
    );
  }

  const imgSrc = new URL(wrap.share.cardUrl).pathname + new URL(wrap.share.cardUrl).search;
  const postUrl = `https://x.com/intent/post?text=${encodeURIComponent(wrap.share.xPost)}`;
  const highest = [...wrap.stamps].reverse().find((s) => s.met);

  return (
    <>
      <section className="row cells c-21">
        <div className="pad wp-cardcell">
          <p className="eyebrow">{wrap.sample && "Example, not a real wallet · "}2026 Wallet Wrap · as of {fmtDate(wrap.cutoff.slice(0, 10))}</p>
          <div className="wp-cardframe">
            {!imgLoaded && <div className="wp-skel wp-skel-card" aria-hidden />}
            <img
              key={imgSrc}
              src={imgSrc}
              alt={`${wrap.copy.headline} ${wrap.copy.progressLine}`}
              width={1600}
              height={900}
              onLoad={() => setImgLoaded(true)}
              style={imgLoaded ? undefined : { position: "absolute", opacity: 0 }}
            />
          </div>
          {wrap.year.status === "pending" && (
            <p className="data" style={{ marginTop: 14 }}>
              <span className="dot live" style={{ display: "inline-block", marginRight: 8 }} />
              Still comparing with 1 January. The card updates when it's done.
            </p>
          )}
        </div>
        <div className="pad stack gap-24 bg-a">
          <div>
            <p className="numeral" aria-hidden>
              {wrap.met}/{wrap.total}
            </p>
            <p className="h3" style={{ marginTop: 10 }}>
              Destinations
            </p>
          </div>
          <p className="body">
            {wrap.copy.progressLine}
            {wrap.year.line ? ` ${wrap.year.line}` : ""}
          </p>
          {wrap.sample ? (
            <button className="btn btn-ink" onClick={() => navigate("/")}>
              Create my wrap
            </button>
          ) : (
          <div className="stack gap-12">
            <a className="btn btn-ink" href={postUrl} target="_blank" rel="noreferrer">
              Post on X
            </a>
            <a className="btn btn-line" href={imgSrc} download={`statem-wallet-wrap-${wrap.id}.png`}>
              Download image
            </a>
          </div>
          )}
          {highest && !wrap.sample && (
            <div className="wp-notice">
              <p className="h3">Before you post</p>
              <p className="small">
                A destination reveals a floor. {highest.name} on your wrap tells anyone who sees it that this wallet held
                at least {highest.basisNote.match(/[A-Z]{3} [\d,.]+/)?.[0] ?? highest.basisNote} on 30 November 2026.
              </p>
            </div>
          )}
        </div>
      </section>

      {wrap.next && <NextStop id={wrap.next.id} first={wrap.met === 0} />}

      <section className="row cells c-side">
        <div className="pad stack gap-16">
          <p className="eyebrow">The destinations</p>
          <h2 className="h2">How this wrap was made</h2>
          <p className="small">
            Each destination compares the wallet's counted value on 30 November 2026 with one published visa funds threshold. Real
            applications ask for funds held over a period, about three months for the Thailand DTV and 28 days for the
            UK Student route. This check uses a single date.
          </p>
        </div>
        <div className="pad">
          <div className="lrows">
            {wrap.stamps.map((s, i) => (
              <div className="lrow" key={s.id}>
                <span className="chip-n" style={s.met ? undefined : { background: "#fff", color: "var(--steel)", borderColor: "#C9CED6" }}>
                  {String(i + 1).padStart(2, "0")}
                </span>
                <div className="stack gap-8">
                  <div className="split" style={{ alignItems: "center" }}>
                    <p className="h3">{s.name}</p>
                    <span className={s.met ? "pill pill-live" : "pill pill-plan"}>{s.met ? "Met" : "Not met"}</span>
                  </div>
                  <p className="small">
                    {s.publishedRule}. Wrap basis: {s.basisNote}.
                  </p>
                  <p className="fine">
                    Source:{" "}
                    <a href={s.sourceUrl} target="_blank" rel="noreferrer">
                      {s.sourceName}
                    </a>
                    , checked {fmtDate(s.verifiedDate)}
                    {s.sourceKind !== "official" && " (secondary source)"}.
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="row cells c2 bg-ink">
        <div className="pad-lg stack gap-24">
          <p className="eyebrow">The verified version</p>
          <h2 className="h2">An embassy needs more than a wrap.</h2>
          <p className="body">
            A Statem financial statement is KYC-bound, cryptographically sealed and verifiable by anyone the document is
            shown to. This wrap is none of those things.
          </p>
        </div>
        <div className="pad-lg stack gap-16" style={{ justifyContent: "center" }}>
          <a className="btn btn-white" href={wrap.statemUrl}>
            Get the verified statement
          </a>
          <button className="btn btn-ghost-w" onClick={() => navigate("/")}>
            {wrap.sample ? "Create my wrap" : "Wrap another wallet"}
          </button>
        </div>
      </section>

      <section className="row pad-sm">
        <p className="fine" style={{ maxWidth: 880 }}>
          {wrap.disclaimer}
        </p>
      </section>
    </>
  );
}
