// "What it takes today": each threshold at the current CoinGecko SOL price. No
// wallet needed, and nothing here depends on who is looking.
import { useEffect, useState } from "react";
import { fmtLocal, fmtSol, fmtUsd, getProgrammes, getToday, type Programme, type Today } from "./api";

const REFRESH_MS = 60_000;
const COINGECKO = "https://www.coingecko.com/en/api/?utm_source=statem-wallet-wrap&utm_medium=referral";

/** undefined = loading, null = unavailable. Refreshes each minute while the tab is visible. */
export function useToday(): Today | null | undefined {
  const [today, setToday] = useState<Today | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    const load = async () => {
      if (document.visibilityState === "hidden") return;
      const t = await getToday();
      // A failed refresh keeps the last price on screen; its time is shown with it.
      if (alive) setToday((prev) => t ?? prev ?? null);
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, []);
  return today;
}

export function useProgrammes(): Programme[] | null {
  const [list, setList] = useState<Programme[] | null>(null);
  useEffect(() => {
    getProgrammes().then(setList, () => setList([]));
  }, []);
  return list;
}

export function PriceCredit({ today }: { today: Today }) {
  const at = new Date(today.asOf).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
  return (
    <p className="fine">
      1 SOL = {fmtUsd(today.solUsd, 2)} at {at} UTC. Powered by{" "}
      <a href={COINGECKO} target="_blank" rel="noreferrer">
        Coingecko API
      </a>
      .
    </p>
  );
}

export function TodayTable({ list }: { list: Programme[] | null }) {
  const today = useToday();
  return (
    <section className="row pad-lg stack gap-32" id="today">
      <div className="stack gap-16">
        <p className="eyebrow">Today</p>
        <h2 className="h2">What each place asks for, in SOL</h2>
        <p className="body" style={{ maxWidth: 720 }}>
          Each visa sets its amount in local currency. What that comes to in SOL moves with the price, so it is worth
          checking again before you apply. No wallet needed.
        </p>
      </div>
      {today === null ? (
        <p className="body">Today's prices are not available just now. Try again in a minute.</p>
      ) : (
        <>
          <div className="tbl-wrap">
            <table className="tbl wp-today">
              <thead>
                <tr>
                  <th>Destination</th>
                  <th>Funds to show</th>
                  <th>In US dollars</th>
                  <th>In SOL today</th>
                  <th>In SOL on 30 Nov</th>
                </tr>
              </thead>
              <tbody>
                {today && list ? (
                  list.map((p) => {
                    const t = today.programmes.find((x) => x.id === p.id);
                    return (
                      <tr key={p.id}>
                        <td>{p.name}</td>
                        <td data-label="Funds to show">{fmtLocal(p)}</td>
                        <td data-label="In US dollars">{t ? fmtUsd(t.usd) : "–"}</td>
                        <td data-label="In SOL today">
                          <strong>{t ? fmtSol(t.sol) : "–"}</strong>
                        </td>
                        <td data-label="In SOL on 30 Nov">{t?.solAtCutoff != null ? fmtSol(t.solAtCutoff) : "–"}</td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={5} className="fine">
                      Loading today's prices…
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {today && <PriceCredit today={today} />}
        </>
      )}
    </section>
  );
}

/** On a result: what the next destination asks for, at today's price. */
export function NextStop({ id, first }: { id: string; first: boolean }) {
  const today = useToday();
  const p = useProgrammes()?.find((x) => x.id === id);
  const t = today?.programmes.find((x) => x.id === id);
  if (!p) return null;
  return (
    <section className="row cells c-side">
      <div className="pad stack gap-16 bg-c">
        <p className="eyebrow">{first ? "Your first stop" : "Your next stop"}</p>
        <h2 className="h2">{p.name}</h2>
      </div>
      <div className="pad stack gap-16">
        <p className="lede">
          It asks you to show {fmtLocal(p)}.{t && ` Today that is about ${fmtSol(t.sol)}, or ${fmtUsd(t.usd)}.`}
        </p>
        <p className="small">
          {p.publishedRule}. Most applications ask for funds held over weeks or months, so check the{" "}
          <a href={p.sourceUrl} target="_blank" rel="noreferrer">
            source
          </a>{" "}
          before you plan around it.
        </p>
        {today && <PriceCredit today={today} />}
      </div>
    </section>
  );
}
