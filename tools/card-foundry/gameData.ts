/**
 * Read-only view of the game's real data for the Card Foundry. Cards never carry game facts of
 * their own: every name, stat and id is looked up here, and `validate.ts` fails on a mismatch.
 */
import { ALLIES } from '../../src/core/allies/allyDefinitions';
import { THAW_HOLD_SECONDS, THAW_JOIN_AT, THAW_LINES } from '../../src/core/allies/pakoThaw';
import { BIGBANG } from '../../src/core/boss/bigBang';
import { CRAB_WEAPON } from '../../src/core/crabWeapon';
import { ECHO_DELAY } from '../../src/core/echoEvents';
import { POWERUPS, SHIELD_HP, STACK_CAP } from '../../src/core/powerups';
import { MISSIONS } from '../../src/core/regions/missionData';
import { REGIONS } from '../../src/core/regions/regionData';
import { BOOST_SPEED, MAX_SPEED } from '../../src/core/vehicle';
import { WEAPONS } from '../../src/core/weapons';
import { ENEMY_STATS } from '../../src/game/enemies';
import { PLAYER_MAX_HP, PLAYER_SPEED } from '../../src/game/constants';
import { ENEMY_NAMES } from '../../src/game/lore';

/** Root of the dot-path namespace used by `CardStat.ref` and `game:` name refs. */
export const GAME_TREE: Record<string, unknown> = {
  ally: ALLIES,
  weapon: WEAPONS,
  enemy: ENEMY_STATS,
  enemyName: ENEMY_NAMES,
  powerup: POWERUPS,
  powerupRules: { shieldHp: SHIELD_HP, stackCap: STACK_CAP },
  region: REGIONS,
  mission: MISSIONS,
  bigbang: BIGBANG,
  crabWeapon: CRAB_WEAPON,
  vehicle: { maxSpeed: MAX_SPEED, boostSpeed: BOOST_SPEED },
  player: { maxHp: PLAYER_MAX_HP, speed: PLAYER_SPEED },
  echo: { delay: ECHO_DELAY },
  thaw: { holdSeconds: THAW_HOLD_SECONDS, joinAt: THAW_JOIN_AT, lines: THAW_LINES },
};

/** Resolve a dot path such as `ally.prime.maxHealth` or `mission.yawa-thaw.objectives.0.params.count`. */
export function resolveRef(ref: string): unknown {
  let cur: unknown = GAME_TREE;
  for (const part of ref.split('.')) {
    if (typeof cur !== 'object' || cur === null || !(part in cur)) return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

/** Typed game ids a card can represent (`gameRef`) or draw art from. */
export const GAME_ID_SPACES: Record<string, readonly string[]> = {
  ally: Object.keys(ALLIES),
  weapon: Object.keys(WEAPONS),
  enemy: Object.keys(ENEMY_STATS),
  region: Object.keys(REGIONS),
  powerup: Object.keys(POWERUPS),
  intro: ['unbinding', 'thaw', 'short'],
  mission: Object.keys(MISSIONS),
  // The game has no id record for these. They are the literals the game uses today.
  vehicle: ['crab'],
  boss: ['bigbang'],
  player: ['chagy'],
};

export function gameIdResolves(ref: string): boolean {
  const [kind, id] = ref.split(':');
  return !!kind && !!id && (GAME_ID_SPACES[kind]?.includes(id) ?? false);
}
