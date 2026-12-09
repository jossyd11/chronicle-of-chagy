---
name: social
description: Write posts for X, TikTok, Instagram, Telegram and Discord.
kind: write
version: 1.0.0
---
# social

Write posts for X, TikTok, Instagram, Telegram and Discord.

Read `context/product-marketing.md` first, then the facts and lore the task needs.

## Rules
- Lead with the hook. One short line of context. One call to action.
- X: up to 280 characters. TikTok/Reels caption: first 80 characters carry the hook.
- Telegram and Discord: friendlier, can say what changed this week (devlog style).
- Alt text for every image: describe the real frame (who, where, what action).
- Hashtags from brand.json only, at most three.

## Output
JSON: {posts: [{channel, text, altText, hashtags}]}

## Related skills
- [hook-writer](../hook-writer/SKILL.md)
- [copywriting](../copywriting/SKILL.md)
- [community-marketing](../community-marketing/SKILL.md)
