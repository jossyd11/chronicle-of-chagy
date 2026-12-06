import { SCORE_CONFIG, computeScore, type ScoreConfig } from './score';
import { isDateKey, isFaction, type FactionId, type RunOutcome } from './types';

/** The record of one finished run (S1-R1). Frozen: nothing may edit it after the run. */
export interface RunSummary {
  readonly v: 1;
  /** 'YYYY-MM-DD' (UTC) of the challenge the run was played on (not the day it ended). */
  readonly date: string;
  readonly gameVersion: string;
  readonly modifierId: string;
  readonly faction: FactionId;
  readonly score: number;
  readonly durationSec: number;
  readonly alliesFreed: number;
  readonly enemiesDefeated: number;
  readonly contractsCompleted: number;
  readonly regionReached: string;
  readonly outcome: RunOutcome;
}

/** The run's raw numbers, as `Game` has them (see the audit in docs/STATUS.md). */
export interface RunStatsInput {
  /** `stats.score`. */
  runScore: number;
  /** `freedCount`. */
  alliesFreed: number;
  /** `stats.kills`. */
  enemiesDefeated: number;
  /** `missions.completedCount`. */
  contractsCompleted: number;
  /** Sim seconds from run start to end (pauses excluded). */
  durationSec: number;
  /** Region id at the end of the run. */
  region: string;
}

export interface RunContext {
  date: string;
  gameVersion: string;
  modifierId: string;
  faction: FactionId;
  outcome: RunOutcome;
}

const count = (v: number): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
const label = (v: string, fallback: string): string => (typeof v === 'string' && /^[a-z0-9-]{1,32}$/.test(v) ? v : fallback);

export function buildRunSummary(stats: RunStatsInput, ctx: RunContext, config: ScoreConfig = SCORE_CONFIG): RunSummary {
  const durationSec = count(stats.durationSec);
  const summary: RunSummary = {
    v: 1,
    date: isDateKey(ctx.date) ? ctx.date : '1970-01-01',
    gameVersion: typeof ctx.gameVersion === 'string' ? ctx.gameVersion.slice(0, 16) : '0',
    modifierId: label(ctx.modifierId, 'none'),
    faction: isFaction(ctx.faction) ? ctx.faction : 'squirrel',
    score: computeScore(
      {
        runScore: stats.runScore,
        alliesFreed: stats.alliesFreed,
        enemiesDefeated: stats.enemiesDefeated,
        contractsCompleted: stats.contractsCompleted,
        durationSec,
        won: ctx.outcome === 'win',
      },
      config,
    ),
    durationSec,
    alliesFreed: count(stats.alliesFreed),
    enemiesDefeated: count(stats.enemiesDefeated),
    contractsCompleted: count(stats.contractsCompleted),
    regionReached: label(stats.region, 'unknown'),
    outcome: ctx.outcome === 'win' || ctx.outcome === 'timeout' ? ctx.outcome : 'loss',
  };
  return Object.freeze(summary);
}
