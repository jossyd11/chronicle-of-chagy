---
name: product-marketing
description: Maintain the product context every other skill reads first.
kind: context
version: 1.0.0
---
# product-marketing

Maintain the product context every other skill reads first.

Read `context/product-marketing.md` first, then the facts and lore the task needs.

## Rules
Read `context/product-marketing.md`, `context/brand.json` and `context/facts.json`.
- Keep the context file current: what the game is, who it is for, positioning, voice, channels, do-not-say.
- When the game changes, re-run the facts extractor and update the core loop section from the new facts only.
- Never add a feature to the context that is not in facts.json with status `available`.

## Output
An updated product-marketing.md section, with a list of facts it relies on (fact ids).

## Related skills
- [content-strategy](../content-strategy/SKILL.md)
- [copywriting](../copywriting/SKILL.md)
