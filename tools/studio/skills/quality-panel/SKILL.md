---
name: quality-panel
description: Score a draft with a small expert panel and revise.
kind: check
version: 1.0.0
---
# quality-panel

Score a draft with a small expert panel and revise.

Read `context/product-marketing.md` first, then the facts and lore the task needs.

## Rules
- Three reviewers: a player in the target audience, a brand editor, a platform-policy checker.
- Each gives a score from 0 to 10 and one fix. Revise once with the fixes, then re-score.

## Output
JSON: {scores: [{reviewer, score, fix}], revised}

## Related skills
- [copy-editing](../copy-editing/SKILL.md)
- [variant-scoring](../variant-scoring/SKILL.md)
