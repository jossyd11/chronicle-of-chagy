---
name: ad-creative
description: Write ad hooks, scripts and captions for 6, 15 and 30 s cuts.
kind: write
version: 1.0.0
---
# ad-creative

Write ad hooks, scripts and captions for 6, 15 and 30 s cuts.

Read `context/product-marketing.md` first, then the facts and lore the task needs.

## Rules
- 6 s: one hook, one action, logo and CTA.
- 15 s: hook, two beats, payoff, end card.
- 30 s: hook, the Echo Shadow idea, three beats, one supporting-cast beat, end card.
- No financial language, no rankings, no claims of content the game does not have. Use the ad-safe style for paid ads.

## Output
JSON: {cuts: [{length, hook, captions: [{start, end, text}], cta}]}

## Related skills
- [hook-writer](../hook-writer/SKILL.md)
- [ads](../ads/SKILL.md)
- [video](../video/SKILL.md)
