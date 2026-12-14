# Contacting MagicBlock about ecosystem support

**Send from:** pardescosyncplayableproducts@gmail.com
**To:** development@magicblock.xyz (the contact MagicBlock's pricing page gives for builders)
**Also:** when MagicBlock Forge opens its next cohort ([build.magicblock.app](https://build.magicblock.app/),
"launch on mainnet and grow real users"), apply there with the short version below.

Before sending, check the two links still work.

---

## Email

**Subject:** YAWA ZONE: MagicBlock VRF live on devnet in a dApp Store game, asking about Forge and ecosystem support

Hello MagicBlock team,

I run PARDESCO SYNC PLAYABLE PRODUCTS, a game studio in Oyo State, Nigeria. Our game, YAWA ZONE, is
an open-world action game published on the Solana dApp Store (`app.chronicleofchagy`) and playable at
https://yawazoneera.netlify.app. It has Kick Streamer Mode: players go live from the phone, and chat
votes on what happens in the game.

We have started building on MagicBlock and would like your support to take it to mainnet.

**What already runs on devnet:**
- **RIFT ORACLE.** Our Anchor program `yawa_rift` (`3czGc4RuKEviFKwxHLjNcS4wBUNwvgoajpjnjsLM68j4`)
  uses MagicBlock VRF to draw each Daily Challenge world. Each draw is answered in about 1.5 seconds,
  and a day can never be redrawn. Example draw:
  https://explorer.solana.com/address/Fqn4y72aJtgj6nBJRUEexWyeD6nCX9x9Pcse1x45YQ7n?cluster=devnet
- The callback uses `#[vrf_callback]` with the scoped identity, and refuses stale or repeated
  answers. We checked that forged answers, other signers and out-of-range days are rejected.

**What we plan next with Ephemeral Rollups:**
- **LEGION BOARD LIVE:** the season leaderboard on an ER, updated in real time and committed to
  Solana daily.
- **CHAT VERDICT:** Kick chat votes as a live on-chain tally on the stream overlay, so streamers
  can show their audience the vote was real. Viewers need no wallet.
- **VANGUARD RELICS:** the season's final board on Solana decides who earns a Metaplex Core
  collectible.

Players never pay fees or see wallet prompts for any of this; our server signs. The full design and
cost plan, built from your published prices, is public:
https://github.com/jossyd11/chronicle-of-chagy/blob/main/docs/proposals/MAGICBLOCK_INTEGRATION.md

**What we are asking for:**
1. A place in the next **MagicBlock Forge** cohort, or any ecosystem or grant support you offer
   for consumer games going to mainnet.
2. A short technical review of `yawa_rift` before mainnet, and advice on the delegation and commit
   pattern for a board and a vote log that stay delegated for weeks.
3. Permission to name MagicBlock in our Solana Mobile Builder Grant application as the
   infrastructure for our real-time milestone, and co-marketing when it goes live.

We are also applying to the Solana Mobile Builder Grants program. A MagicBlock-powered game live on
Seeker would be a good showcase for both of us.

Thank you,
Idowu Joseph Oluwadarasimi (Jossydee), founder
PARDESCO SYNC PLAYABLE PRODUCTS · Oyo State, Nigeria
https://yawazoneera.netlify.app · https://kick.com/pardescosync · https://github.com/jossyd11/chronicle-of-chagy

---

## Short version (Forge form, X or Discord)

YAWA ZONE, a game live on the Solana dApp Store from a Nigerian studio, uses MagicBlock VRF on
devnet to draw every Daily Challenge world: program `3czGc4RuKEviFKwxHLjNcS4wBUNwvgoajpjnjsLM68j4`,
each draw answered in about 1.5 s. Next come Ephemeral Rollups for a live season board and on-chain
Kick chat votes, with no wallet prompts for players. We'd like to join Forge and get a review before
mainnet. Design: https://github.com/jossyd11/chronicle-of-chagy/blob/main/docs/proposals/MAGICBLOCK_INTEGRATION.md
