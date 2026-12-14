# Long Tail hackathon: submission kit (Consumer Apps track)

**Project name:** Wallet Wrap, by Statem

**One line:** See which visas' savings requirements your crypto wallet could meet, and what they come to in SOL today.

**Description:**
People who earn in crypto still have to show savings in euros, pounds or baht when they apply for a visa. Wallet Wrap
shows what seven visas ask for, converted to SOL at Coingecko's current price, with no wallet needed. Connect a Solana
wallet and sign one free message, and it works out which of the seven your wallet met on 30 November 2026. You get a
card to share that never shows a balance. Coingecko supplies the live prices, the historical prices and the exchange
rates. Solana supplies the ownership proof and the balances, rebuilt by replaying transactions back to that date.

**New or existing?** A new, separate app, started on 2 December 2026. It reuses the design system and one pricing rule
from Statem, the team's existing product; the README says so.

**Links:** live https://warp.statem.finance · example https://warp.statem.finance/r/sample · repo (make public) · video

## Demo script (about 2 min 30 s)

Record with a wallet that meets some thresholds but not all. Read prices off the screen; they will have changed.

| Time | On screen | Say |
| --- | --- | --- |
| 0:00 | Landing page | "I earn in crypto, and I want to move abroad. The visa asks for savings in baht, pounds or euros. Is my wallet enough? Nobody could tell me simply." |
| 0:15 | Scroll to "What each place asks for, in SOL" | "Wallet Wrap shows it. Thailand's DTV asks for 500,000 baht. This is what that is in SOL right now, from Coingecko. On 30 November it was this. The requirement didn't change. The price did." |
| 0:45 | Click "See an example" | "Here's what you get. Four of seven destinations, and the next one." |
| 1:00 | Back, connect Solana wallet, sign | "I connect my Solana wallet and sign a message. No transaction, no fee. It proves the wallet is mine, so nobody can check someone else's." |
| 1:20 | Processing steps | "Solana can't tell you an old balance. So we replay every transaction back to 30 November, then price each asset at that day's Coingecko price." |
| 1:40 | Your result | "My wallet could take me here. No balance, no amounts. Below is my next stop and what it asks for today." |
| 2:00 | Destination list with sources | "Every threshold links to its source, and most are government pages." |
| 2:15 | Post on X | "And I can share it. Where could your wallet take you?" |

## Before you submit

- [ ] Railway: `PUBLIC_URL=https://warp.statem.finance`, plus a Coingecko key
- [ ] Commit, push and deploy; the migration that updates the six sources runs on start
- [ ] Open `/r/sample` and make one real wrap on the live site, on desktop and on a phone
- [ ] Paste a result link into an X draft and check the card preview appears
- [ ] Make the repo public
- [ ] Record the video, upload it, and open the link in a private window
- [ ] Submit before 15 December
