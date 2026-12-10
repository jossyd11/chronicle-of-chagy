# Requirements: The Debt Exchange (Time Market, season 1)

Replaces the generic framing of `market.html`. Builds on the code on `feature/magicblock-time-market`
and the P5 economy on `main`. Notation: EARS.

## Concept
**Time is a debt, and the Yawa Zone trades in it.** The Night the Sky Cracked froze moments in stasis
bubbles. The Squirrel sells them from a back room under the Mend Dome. MARU's signal is a live price:
read it right and you pull ahead of him, read it wrong and he closes in.

| Was | Becomes | Host |
|---|---|---|
| Time Cache | **Stasis Bubble**: crack it, free a Memory | PAKO |
| Relic | **Memory** of one of three accidents | |
| Market Call | **Outrun MARU**: a chase driven by calls on a live price | MARU's signal |
| Relic Exchange | **The Back Room** | The Squirrel |
| Leaderboard | **The Hunted**: who is furthest ahead | |
| (new) | **Mend the Dome**: a weekly goal everyone fills | Mend Dome |

## The loop
Play a run → earn fragments → crack a bubble → free a Memory → complete a set → wear its reward in the
game → outrun MARU for the next bubble → come back tomorrow for the Daily Signal.

## Requirements
### Stasis Bubbles and Memories
- **TM-R1** WHEN a bubble is cracked, THE SYSTEM SHALL roll rarity (60/28/10/2) and a Memory within it using MagicBlock VRF, and mint it to the player.
- **TM-R2** THE SYSTEM SHALL show the odds before every crack.
- **TM-R3** IF 20 cracks in a row give nothing above Common, THEN the next SHALL be Rare or better (counted on chain, shown to the player).
- **TM-R4** THE SYSTEM SHALL offer one rent-only bubble per UTC day per player.
- **TM-R5** WHEN a set is complete, THE SYSTEM SHALL unlock its cosmetic in the existing Collection Book.

### Outrun MARU
- **TM-R6** THE SYSTEM SHALL keep a gap from 0 to 100, starting at 50: a won call +10, a lost call -10, a tie 0.
- **TM-R7** WHEN the gap reaches 100, THE SYSTEM SHALL grant one reward bubble and reset to 50. WHEN it reaches 0, THE SYSTEM SHALL play "caught" and reset to 50 with nothing taken from the player's collection or balance.
- **TM-R8** THE SYSTEM SHALL never accept a stake on a call.
- **TM-R9** THE SYSTEM SHALL pick one Daily Signal feed (SOL, BTC or ETH) from the UTC date.

### Coming back
- **TM-R10** THE SYSTEM SHALL keep a day streak with one free missed day per week.
- **TM-R11** THE SYSTEM SHALL count each player's calls per week and show the Dome filling from everyone's total.
- **TM-R12** THE SYSTEM SHALL NOT use fake near-misses, invented countdowns or scarcity, or prompts to buy right after a loss.
- **TM-R13** Paid cracks SHALL be capped at 10 per player per UTC day.

### Feel
- **TM-R14** Every action SHALL answer within 100 ms with motion and sound, before the chain confirms.
- **TM-R15** A reveal SHALL never show a result before it exists on chain (practice mode is labelled).
- **TM-R16** With `prefers-reduced-motion`, shakes and flashes SHALL be replaced by fades. Sound SHALL follow the game's sound setting.

## Project rules that apply
- Cosmetics and titles only: no stat, combat, Time Debt or Daily Challenge scoring effect (`docs/MASTER_PLAN.md`).
- "Gap" is not Time Debt. No code here imports or changes Time Debt.
- Player-side colours only for rewards (`isPlayerSafe`); red belongs to MARU.
- `src/core` stays pure; `Game.ts` gets thin hooks; modules under about 300 lines.
- Web only. Android and Playgama builds keep excluding it.
- Do not decide the story bible's "Decisions to Lock". Never frame CHAGY as injured.

## Owner decisions
1. `MASTER_PLAN.md` puts wallet and Relics in P8, after owner decisions. Confirm this pulls them forward, devnet only.
2. Paid random bubbles can be regulated as gambling. Legal advice before any mainnet or real money.
