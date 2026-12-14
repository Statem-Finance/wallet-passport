// The 1600 x 900 share card, as one self-contained HTML document. Fonts and the
// mark are inlined as data URIs so the renderer never touches the network.
//
// Look: the 2026 Statem site (new statem designs/website/site.css) — paper on
// cream, 3px ink rules, hard offset shadows, pastel cells, uppercase Satoshi,
// JetBrains Mono for data. Never a balance, an amount or an asset name.
import fs from "node:fs";
import path from "node:path";

export interface CardStamp {
  country: string;
  label: string;
  earned: boolean;
}

export interface CardModel {
  headline: string;
  progressLine: string;
  /** 0–100; null hides the bar (all met). */
  progressPercent: number | null;
  yearLine: string | null;
  stamps: CardStamp[];
  met: number;
  total: number;
  cutoffLabel: string; // "30 NOV 2026"
  displayAddress: string | null;
  /** Prints SAMPLE on the card, so an example can never pass for a real result. */
  sample?: boolean;
}

const ASSETS = path.resolve(__dirname, "../../assets");
let assetCss: string | null = null;
let markUri = "";

function loadAssets(): string {
  if (assetCss) return assetCss;
  const font = (file: string) => `data:font/woff2;base64,${fs.readFileSync(path.join(ASSETS, "fonts", file)).toString("base64")}`;
  const faces: Array<[string, number, string]> = [
    ["Satoshi", 400, "Satoshi-Regular.woff2"],
    ["Satoshi", 500, "Satoshi-Medium.woff2"],
    ["Satoshi", 700, "Satoshi-Bold.woff2"],
    ["Satoshi", 900, "Satoshi-Black.woff2"],
    ["JetBrains Mono", 400, "JetBrainsMono-Regular.woff2"],
    ["JetBrains Mono", 500, "JetBrainsMono-Medium.woff2"],
    ["JetBrains Mono", 700, "JetBrainsMono-Bold.woff2"],
  ];
  assetCss = faces
    .map(([family, weight, file]) => `@font-face{font-family:"${family}";font-weight:${weight};src:url(${font(file)}) format("woff2")}`)
    .join("\n");
  markUri = `data:image/png;base64,${fs.readFileSync(path.join(ASSETS, "statem-mark.png")).toString("base64")}`;
  return assetCss;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Earned stamps cycle through the site's four pastels; tilt is fixed per slot. */
const FILLS = ["#F6E9AE", "#CBE3F0", "#CDEBD8", "#DAD5F2"];
const TILTS = [-3, 2, -1.5, 3, -2.5, 1.5, -2];

const countrySize = (c: string) => (Math.max(...c.split(" ").map((w) => w.length)) > 9 ? 15 : 17.5);

function stamp(s: CardStamp, i: number): string {
  if (!s.earned) {
    return `<div class="stamp off"><span class="n">${String(i + 1).padStart(2, "0")}</span><span class="c" style="font-size:${countrySize(s.country)}px">${esc(s.country)}</span><span class="l">${esc(s.label)}</span></div>`;
  }
  return `<div class="stamp on" style="background:${FILLS[i % FILLS.length]};transform:rotate(${TILTS[i % TILTS.length]}deg)"><span class="n">${String(i + 1).padStart(2, "0")}</span><span class="c" style="font-size:${countrySize(s.country)}px">${esc(s.country)}</span><span class="l">${esc(s.label)}</span><span class="ok">MET</span></div>`;
}

export function renderCardHtml(m: CardModel): string {
  const fonts = loadAssets();
  const pct = m.progressPercent;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
${fonts}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1600px;height:900px;background:#F3F0E8;-webkit-font-smoothing:antialiased}
body{padding:40px;font-family:"Satoshi",Arial,sans-serif;color:#0D1117}
.card{width:1520px;height:820px;background:#fff;border:3px solid #0D1117;border-radius:6px;box-shadow:10px 10px 0 #0D1117;display:grid;grid-template-rows:88px 1fr 64px;overflow:hidden}
.top{display:grid;grid-template-columns:1fr auto;align-items:center;padding:0 48px;border-bottom:3px solid #0D1117}
.top img{height:30px}
.tag{font-family:"JetBrains Mono",monospace;font-weight:700;font-size:20px;letter-spacing:.16em;color:#0D1117;display:flex;align-items:center;gap:14px}
.tag::before{content:"";width:14px;height:14px;background:#2563EB}
.smp{background:#0D1117;color:#fff;padding:4px 12px;border-radius:4px}
.mid{display:grid;grid-template-columns:1fr 300px}
.main{padding:46px 48px 40px;display:flex;flex-direction:column;gap:34px}
h1{font-weight:700;font-size:60px;line-height:1.04;letter-spacing:.01em;text-transform:uppercase;max-width:1060px}
.stamps{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:14px;margin-top:10px}
.stamp{height:250px;border-radius:6px;padding:14px 12px;display:flex;flex-direction:column;gap:6px;position:relative}
.stamp .n{font-family:"JetBrains Mono",monospace;font-size:15px;font-weight:700;letter-spacing:.1em}
.stamp .c{font-weight:900;font-size:17.5px;letter-spacing:0;line-height:1.08;text-transform:uppercase;letter-spacing:.02em;margin-top:auto}
.stamp .l{font-family:"JetBrains Mono",monospace;font-size:13px;letter-spacing:.06em;text-transform:uppercase;line-height:1.3}
.stamp.on{border:3px solid #0D1117;box-shadow:5px 5px 0 #0D1117;color:#0D1117}
.stamp.on .ok{position:absolute;top:12px;right:12px;font-family:"JetBrains Mono",monospace;font-size:12px;font-weight:700;letter-spacing:.12em;background:#0D1117;color:#fff;padding:3px 7px;border-radius:3px}
.stamp.off{border:2px dashed #9CA3AF;color:#9CA3AF;background:repeating-linear-gradient(135deg,transparent 0 9px,rgba(13,17,23,.05) 9px 10px)}
.lines{display:flex;flex-direction:column;gap:14px;margin-top:auto}
.prog{display:flex;align-items:center;gap:22px;font-weight:700;font-size:28px}
.bar{flex:0 0 360px;height:22px;border:3px solid #0D1117;border-radius:4px;background:#fff;overflow:hidden}
.bar i{display:block;height:100%;background:#F6E9AE;border-right:3px solid #0D1117}
.year{font-size:24px;font-weight:500;color:#374151}
.side{border-left:3px solid #0D1117;background:#CBE3F0;display:flex;flex-direction:column;justify-content:space-between;padding:46px 36px 40px}
.count{font-weight:900;font-size:150px;line-height:.9;letter-spacing:-.02em}
.count small{display:block;font-family:"JetBrains Mono",monospace;font-size:20px;font-weight:700;letter-spacing:.14em;margin-top:18px}
.note{font-family:"JetBrains Mono",monospace;font-size:15px;line-height:1.6;letter-spacing:.08em;color:#0D1117}
.addr{font-family:"JetBrains Mono",monospace;font-size:18px;letter-spacing:.06em;color:#0D1117;background:#fff;border:2px solid #0D1117;border-radius:4px;padding:8px 12px;align-self:flex-start}
.foot{background:#0D1117;color:#fff;display:flex;justify-content:space-between;align-items:center;padding:0 48px;font-family:"JetBrains Mono",monospace;font-size:18px;font-weight:500;letter-spacing:.14em}
.foot b{font-weight:700}
</style></head><body><div class="card">
<div class="top"><img src="${markUri}" alt="STATEM"><span class="tag">2026 WALLET WRAP${m.sample ? '<b class="smp">SAMPLE</b>' : ""}</span></div>
<div class="mid">
<div class="main">
<h1>${esc(m.headline).replace(/\d+ of \d+/, '<span style="white-space:nowrap">$&</span>')}</h1>
<div class="stamps">${m.stamps.map(stamp).join("")}</div>
<div class="lines">
<div class="prog">${pct != null ? `<span class="bar"><i style="width:${Math.max(2, pct)}%"></i></span>` : ""}<span>${esc(m.progressLine)}</span></div>
${m.yearLine ? `<div class="year">${esc(m.yearLine)}</div>` : ""}
</div>
</div>
<div class="side">
<div class="count">${m.met}<span style="font-weight:500;color:#374151">/${m.total}</span><small>DESTINATIONS</small></div>
<div style="display:flex;flex-direction:column;gap:18px">${m.displayAddress ? `<span class="addr">${esc(m.displayAddress)}</span>` : ""}<span class="note">BASED ON PUBLISHED<br>VISA FUNDS<br>THRESHOLDS.<br>ONE DATE. NO BALANCES.</span></div>
</div>
</div>
<div class="foot"><span>UNVERIFIED CHECK. AS OF ${esc(m.cutoffLabel)}.</span><b>STATEM.FINANCE</b></div>
</div></body></html>`;
}
