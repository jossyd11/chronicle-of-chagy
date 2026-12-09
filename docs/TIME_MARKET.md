# CHAGY Time Market

MagicBlock Blitz entry, theme "Play the Market: Entertainment Finance". Web only (`/market.html`), Solana devnet.

## What a player does
1. **Rip a Time Cache** (0.02 SOL). MagicBlock VRF rolls one of 6 relic kinds in 4 rarities (60 / 28 / 10 / 2%). The callback mints it as a Metaplex Core asset to the player's wallet.
2. **Make a Market Call.** Higher or lower in 30 s on SOL, BTC or ETH, priced by MagicBlock's real-time oracle and settled inside an Ephemeral Rollup. No stake. Every third straight win earns a 0.007 SOL cache.
3. **Trade.** List a relic for SOL; another player buys it. The program holds the asset in between.

## MagicBlock pieces
| Piece | Where |
|---|---|
| VRF request (scoped identity) and callback | `open_cache`, `consume_cache` |
| Pricing oracle (Pyth Lazer feeds) | `onchain/programs/chagy-market/src/oracle.rs`, `src/market/feed.ts` |
| Ephemeral Rollup delegate and commit | `delegate_duel`, `commit_duel` |

## Deploy
The page runs in **practice mode** (real prices, local rolls, nothing recorded) until `VITE_MARKET_PROGRAM_ID` is set.

```
scripts/deploy-market.sh ~/.config/solana/id.json
```
Then set the printed `VITE_MARKET_PROGRAM_ID` in Netlify and redeploy. Optional: `VITE_SOLANA_RPC`, `VITE_ER_RPC` (default `devnet-eu`).

## Tests
- `cd onchain && cargo test`: odds and judging; rewrites `tests/fixtures/market-layout.json`.
- `npm test`: the client's rules, instruction layout against that fixture, relic art.

**Not yet tested:** the program has never run on a chain or a simulator. Run the whole flow on devnet before showing it.

## Known limits
- A player picks the moment inside the 5 s settle window, a small edge. Settle with a crank before any call carries value.
- The treasury has no withdraw instruction; leftover cache fees stay in it.
- Guest wallets are devnet keys kept in the browser. No Mobile Wallet Adapter yet.
- Relics are cosmetic collectibles; they change no gameplay stats (`docs/MASTER_PLAN.md`).
- Real-money cache sales and price calls may count as gambling in some places. Get advice before mainnet.
