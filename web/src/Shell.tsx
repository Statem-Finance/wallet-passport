import type { ReactNode } from "react";

export const STATEM = "https://statem.finance/?utm_source=wrap2026&utm_medium=web&utm_campaign=wallet_passport";

export function Shell({ children }: { children: ReactNode }) {
  return (
    <>
      <div className="frame">
        <header className="nav row">
          <div className="nav-cells wp-nav">
            <a className="nav-logo" href="/" aria-label="Wallet Passport home">
              <img src="/assets/statem-mark.png" alt="Statem" />
            </a>
            <div className="nav-links">
              <span className="pill pill-ink">2026 Wallet Passport</span>
            </div>
            <div className="nav-act">
              <a className="btn btn-ink btn-sm" href={STATEM}>
                Get a verified statement
              </a>
            </div>
          </div>
        </header>
        <main>{children}</main>
      </div>
      <footer className="foot">
        <div className="foot-in">
          <div className="wp-foot">
            <div>
              <img src="/assets/statem-mark.png" alt="Statem" className="wp-foot-mark" />
              <p className="serif" style={{ fontSize: 15, color: "#C9CED6", lineHeight: 1.5 }}>
                On-chain finance,
                <br />
                officially documented.
              </p>
            </div>
            <p style={{ fontSize: 12, lineHeight: 1.7, maxWidth: 640 }}>
              The Wallet Passport is an unverified check of public wallet data. It is not a Statem financial statement,
              not immigration advice, and not a determination of visa eligibility. Statem is not a bank or a regulated
              financial institution.
            </p>
          </div>
          <div className="foot-legal">
            <span>© 2026 Statem.</span>
            <div>
              <a href={STATEM}>statem.finance</a>
            </div>
          </div>
        </div>
      </footer>
    </>
  );
}
