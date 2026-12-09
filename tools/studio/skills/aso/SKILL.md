---
name: aso
description: Optimise the dApp Store listing text.
kind: write
version: 1.0.0
---
# aso

Optimise the dApp Store listing text.

Read `context/product-marketing.md` first, then the facts and lore the task needs.

## Rules
- App name up to 25 characters, short description up to 50.
- Long description: what you do in the first 30 seconds, then the hook, then the features list from facts.
- Screenshots tell a story in order: hook, combat, the Echo Shadow, allies, vehicles, weather, world.

## Output
JSON: {name, shortDescription, longDescription, whatsNew, screenshotOrder}

## Related skills
- [store-listing](../store-listing/SKILL.md)
