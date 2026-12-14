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

### Funding stance for the Collector Crypt ask

We cover grading and bridging costs ourselves and are also open to a consignment arrangement. The outreach email asks which of
self-funded, consignment or a mix Collector Crypt supports for a new set, with the fees on each.
