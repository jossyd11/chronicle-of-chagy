---
name: shot-planner
description: Turn a goal into a shot list from the real library.
kind: plan
version: 1.0.0
---
# shot-planner

Turn a goal into a shot list from the real library.

Read `context/product-marketing.md` first, then the facts and lore the task needs.

## Rules
- Only shots in `shots/`. CHAGY is the hero of every shot he shares.
- Mix hero shots (CHAGY alone) and ensemble shots (all three, CHAGY centred and largest).
- Shots marked planned or needing planned facts are not allowed as gameplay footage.

## Output
JSON: {shots: [{shotId, why}]}

## Related skills
- [video](../video/SKILL.md)
- [image](../image/SKILL.md)
