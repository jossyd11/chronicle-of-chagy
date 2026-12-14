# Cards route: gates and answers

Record every written answer here with the date and who answered. Nothing is printed until G-A and G-B are answered. The target is graded slabs from CGC, BGS or PSA only, because Collector Crypt lists graded cards.

| Gate | Question | Answer | Date | Evidence |
| --- | --- | --- | --- | --- |
| G-A | Will Collector Crypt list an original, self-published set, graded or otherwise? | TODO | | |
| G-B (CGC) | Will CGC grade a new original set? | TODO | | |
| G-B (BGS) | Will BGS grade a new original set? | TODO | | |
| G-B (PSA) | Will PSA grade a new original set? Current submission status? | TODO | | |
| G-C | Does a 5-card pilot print grade well? | not started | | |
| G-D | Do pilot grades and costs justify a numbered run? | not started | | |

## Printer shortlist

| Printer | Samples requested | Template and ICC profile received | Notes |
| --- | --- | --- | --- |
| TODO | | | |

Print package: built by `npm run cards:package` from a generic 19 x 13 in, 6 x 3 template that no printer has confirmed. See `docs/CARDS_FOUNDRY.md`, "What to ask the printer".

## Open owner decisions from the C0 to C4 work

See `todos` on each card in `cards/series1.json` and the TODO rows in `docs/CARDS_RIGHTS.md`. Main ones:

1. BIGBANG has no model in the game. The card uses a studio-only design built from the story bible. Approve it or supply a model.
2. MARU and the Hunter Drone are the game's procedural models. Confirm they are final enough for print.
3. The Hunter card maps to HUNTER DRONE (`drone`), the only hunter in game data.
4. Second weapon proposed: Temporal Lance.
5. "The Thawed" (PAKO subtitle) and a frozen Christmas Eve background do not exist in the repo.
6. Prime's line comes from the squirrel blueprint, not the story bible.
7. Moments (The Unbinding, The Thaw) and the two region cards are composed studio scenes (real models, props and posed actors on a region-palette backdrop), not captures of the live world.
8. The back has an empty QR slot until the digital twin page has a URL.

## Slab registry and outreach

`cards/registry.json` lists real slabs (grader, certificate, grade, later mint and listing link), many per card, validated
by `npm run cards:registry`. It starts empty and takes only values read from a real slab. Card data carries no
certificate or listing fields. Drafts for the four gate questions are in `docs/CARDS_OUTREACH.md` (not sent).

**The reward side is wired in, dormant.** `src/core/economy/slabRewards.ts` is in `CATALOG` and read by `unlocked()`/
`grantUnlocks()` (`docs/ECONOMY.md`, "Slab rewards"), so a player who holds verified slabs would get SLAB HOLDER, CLEAR CASE,
CURATOR or ARCHIVIST the same way they get any other cosmetic. It stays unreachable because `EconomyState.slabCardIds` (the
list of cards a player holds a slab of) is server-attested only and nothing sets it yet. **Still to build, once G-A and G-B are
answered and the registry holds real rows:** a server route that takes a claim (which grader, which certificate, which wallet
or account it is tied to), checks it against `cards/registry.json` or the grader's own lookup, and sets `slabCardIds` on the
ledger (`netlify/lib/player/ledger.ts`) — most likely following the wallet-link pattern (`ledger.ts`'s `wallet/nonce`,
`wallet/link`: a signed message, a one-per-wallet claim key) rather than the relic-mint pattern, since a slab is not something
the server can mint or pay for. No design for that route exists yet; it is intentionally deferred behind the open gates.

## Print package

Built from `npm run cards:package` (the pilot set, 18 cards): `cards/out/print/` (git-ignored) holds the press sheets
(`sheets/sheet-front-01.pdf`, `sheet-back-01.pdf`), one PDF per card face (`cards/`), `manifest.csv`, `checksums.sha256`,
`PRINT-SPEC.txt` and a template record. Rebuild before sending samples: `npm run cards:capture && npm run cards:build &&
npm run cards:package`. The template is still the generic stand-in (`tools/card-foundry/printer.generic.json`, 19 x 13 in,
6 x 3): every sheet's slug line and `PRINT-SPEC.txt` say so, and `set "approved": true` in a copy of that file only once a
printer has confirmed their own grid, bleed and marks. The last build (checked against `checksums.sha256`) had 0 proof
errors, 2 expected warnings (the unconfirmed template and the back's empty QR slot).

### Funding stance for the Collector Crypt ask

Printing the 18-card pilot, grading the first 5 slabs and the Seed Vault slab check are part of milestone 3 of the Solana Mobile grant application (`docs/grants/SOLANA_GRANT_APPLICATION.md`; card pilot budget USD 1,700, an estimate until quotes arrive). Until the grant is decided, we cover grading and bridging costs ourselves and are also open to a consignment arrangement. The outreach email asks which of
self-funded, consignment or a mix Collector Crypt supports for a new set, with the fees on each.
