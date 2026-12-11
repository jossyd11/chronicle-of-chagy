/**
 * Every number the economy uses, in one place (rule: balance is data, tuned after real play).
 *
 * Currencies: Time Shards (spent in the shop), Legion XP (rank; never spent). No game token.
 * Sinks: cosmetics and titles only. Nothing here, and nothing in `core/economy`, may touch combat,
 * Time Debt or Daily Challenge scoring: the module imports none of them (tests/economy.rules.test.ts
 * checks the imports) and a cosmetic changes only how something looks.
 */
export const ECONOMY = {
  version: 1,

  /** What finishing a run pays. Score, kills and time all count; none of them alone can run away. */
  run: { perScore: 1 / 220, perKill: 0.5, perMinute: 3, winBonus: 30, minimum: 6 },
  /** The very first finished run pays at least this, so a first session can always afford one thing. */
  firstRunMinimum: 90,

  /** Legion XP per run, rank only. */
  xp: { perScore: 1 / 18, perKill: 2.5, perMinute: 6, winBonus: 60, firstRun: 40 },

  rescue: { shards: 8, xp: 30, maxPerRun: 5 },

  /**
   * What each contract pays, by the `rewardRuleId` on its template (core/mission/templates.ts).
   * Harder contracts pay more. Repeating the same contract the same day pays less each time.
   */
  mission: {
    fallback: { shards: 12, xp: 35 },
    rules: {
      'reward.hunt': { shards: 12, xp: 35 },
      'reward.defend': { shards: 18, xp: 50 },
      'reward.survive': { shards: 14, xp: 40 },
      'reward.holdLine': { shards: 30, xp: 90 },
      'reward.escort': { shards: 34, xp: 100 },
      'reward.trackerHunt': { shards: 32, xp: 95 },
      'reward.patrolBreaker': { shards: 28, xp: 85 },
      'reward.riftDefense': { shards: 30, xp: 90 },
      'reward.salvage': { shards: 24, xp: 70 },
      'reward.demolition': { shards: 36, xp: 105 },
      'reward.bossHunt': { shards: 40, xp: 120 },
    } as Record<string, { shards: number; xp: number }>,
    /** Multiplier for the 1st, 2nd, 3rd and later completion of the same rule in one day. */
    repeat: [1, 1, 0.6, 0.3] as readonly number[],
    maxShardsPerRun: 120,
  },

  /** The Daily Challenge pays once per day and its reward never depends on how it was won. */
  daily: { shards: 45, xp: 120 },

  /** Rewarded ads (through the existing AdProvider). */
  ads: {
    /** "Double this run's shards" adds the run's shards again, up to this many. */
    doubleMax: 150,
    chestShards: 40,
    /** Rewarded-ad payouts a day, doubles and chests together. */
    perDay: 4,
    /** The supply drop: a rewarded ad on the title and shop screens, whenever the player chooses. */
    supplyShards: 25,
    supplyPerDay: 3,
    /** Time between two supply drops (ms). */
    supplyGapMs: 10 * 60_000,
  },

  caps: {
    /** Non-ad shards in one run. */
    shardsPerRun: 260,
    /** Non-ad shards in one day. */
    shardsPerDay: 900,
  },

  /** A cosmetic's emissive strength never exceeds this (the lighting and bloom budget; MP-R10). */
  cosmeticEmissiveCap: 1.6,

  /** Entries the ledger keeps, and idempotency keys remembered. */
  ledgerKeep: 120,
  keysKeep: 400,
} as const;
