---
name: image
description: Plan stills, key art and thumbnails from real captures.
kind: plan
version: 1.0.0
---
# image

Plan stills, key art and thumbnails from real captures.

Read `context/product-marketing.md` first, then the facts and lore the task needs.

## Rules
- Pick shots tagged key-art, hero or ensemble. CHAGY is centred and largest.
- Thumbnails: one face (CHAGY), one action, at most three words of text.
- Always say which shot and frame a still comes from.

## Output
JSON: {stills: [{shotId, t, aspect, text}]}

## Related skills
- [shot-planner](../shot-planner/SKILL.md)
- [store-listing](../store-listing/SKILL.md)
