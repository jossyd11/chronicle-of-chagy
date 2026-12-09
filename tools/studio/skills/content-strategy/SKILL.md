---
name: content-strategy
description: Turn a campaign goal into a content calendar across channels.
kind: plan
version: 1.0.0
---
# content-strategy

Turn a campaign goal into a content calendar across channels.

Read `context/product-marketing.md` first, then the facts and lore the task needs.

## Rules
- Start from the goal, audience and deadline in the brief.
- Mix formats: hooks and short videos for reach, stills for feeds, one story article and one devlog for depth.
- Every asset has CHAGY. Each supporting character appears in at least the share set in brand.json coverage.
- Space posts so each channel gets at most one or two a day. Launch week front-loads the dApp Store message.
- Only plan shots that exist in the shot library and are not blocked by cast rules.

## Output
JSON: {calendar: [{day, channel, asset, angle, shots: [shotId], cast: [ids]}]}

## Related skills
- [social](../social/SKILL.md)
- [video](../video/SKILL.md)
- [story-article](../story-article/SKILL.md)
- [launch](../launch/SKILL.md)
