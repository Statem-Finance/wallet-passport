import { lazy, Suspense, useEffect, useState } from "react";
import { Shell } from "./Shell";
// The landing page carries the wallet libraries; share links (/r/:id) never load them.
const Landing = lazy(() => import("./Landing"));
import { ResultPage } from "./ResultPage";

/** Two routes: "/" and "/r/:id". Small enough not to need a router. */
function route(path: string): { name: "landing" } | { name: "result"; id: string } {
  const m = path.match(/^\/r\/([0-9A-Za-z]{6,20})\/?$/);
  return m ? { name: "result", id: m[1] } : { name: "landing" };
}

export function navigate(to: string) {
  window.history.pushState({}, "", to);
  window.dispatchEvent(new PopStateEvent("popstate"));
  window.scrollTo({ top: 0 });
}

export function App() {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const on = () => setPath(window.location.pathname);
    window.addEventListener("popstate", on);
    return () => window.removeEventListener("popstate", on);
  }, []);
  const r = route(path);
  return (
    <Shell>
      {r.name === "result" ? (
        <ResultPage key={r.id} id={r.id} />
      ) : (
        <Suspense fallback={<section className="row pad-lg"><div className="wp-skel" /></section>}>
          <Landing />
        </Suspense>
      )}
    </Shell>
  );
}
