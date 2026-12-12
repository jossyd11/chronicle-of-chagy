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
      'reward.rescue': { shards: 26, xp: 80 },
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
  },

  caps: {
    /** Non-ad shards in one run. */
    shardsPerRun: 260,
    /** Non-ad shards in one day. */
    shardsPerDay: 900,
  },

  /** A cosmetic's emissive strength never exceeds this (the lighting and bloom budget; MP-R10). */
  cosmeticEmissiveCap: 1.6,

  /**
   * Seasons (P8 E4): a free track of tiers filled by the same Legion XP a run earns. Legion rank
   * never falls; the season track starts again every season. Its rewards are cosmetics and titles
   * (earned, never sold) and a few shards on the tiers between them. Nothing touches play.
   */
  season: {
    /** Season 1 starts at 00:00 UTC on this day; each season follows the last. */
    firstStart: '2026-12-14',
    lengthDays: 42,
    tiers: 30,
    /** XP per tier: tiers 1-10, 11-20, 21-30. */
    tierXp: [400, 500, 600] as readonly number[],
    /** Shards on a tier that has no item. */
    tierShards: 20,
  },

  /**
   * The server ledger (P8 E2). The server runs these same rules; these numbers only bound what
   * the server accepts from a client it cannot fully trust.
   */
  sync: {
    /** The one-time import of progress made before the server ledger: shards and XP up to these. */
    importShardsMax: 3000,
    importXpMax: 20000,
    /** Ceilings for imported counters. Far above honest play; they only stop nonsense, and a count cannot exceed what the runs could have produced (see `boundStats`). */
    importStatsMax: { runs: 1000, kills: 200_000, contracts: 2000, dailies: 400, rescues: 4000 },
    /** A run's length may exceed the time since the server saw it start by this much (clock and network slack). */
    runSlackSeconds: 30,
    /** A run played offline (no start token) counts at most this long. */
    offlineRunMaxSeconds: 3600,
    /** A queued offline run older than this is not paid. */
    offlineMaxAgeHours: 168,
    /** Contracts and rescues one run can report. */
    contractsPerRun: 12,
  },

  /** Entries the ledger keeps, and idempotency keys remembered. */
  ledgerKeep: 120,
  keysKeep: 400,
} as const;
