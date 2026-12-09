---
name: variant-scoring
description: Generate variants and rank them.
kind: check
version: 1.0.0
---
# variant-scoring

Generate variants and rank them.

Read `context/product-marketing.md` first, then the facts and lore the task needs.

## Rules
- Generate N variants, score each (text score plus claims flags), keep the top three for the reviewer.

## Output
JSON: {variants: [{text, score}]}

## Related skills
- [hook-writer](../hook-writer/SKILL.md)
- [quality-panel](../quality-panel/SKILL.md)
