import type { Config } from '@netlify/functions';
import pkg from '../../package.json' with { type: 'json' };
import { parseExclude } from '../../tools/discord/drop';
import { handleInteraction } from '../lib/discord/interactions';

/**
 * Slash commands for the YAWA ZONE Discord server (netlify/lib/discord/interactions.ts).
 * Set DISCORD_PUBLIC_KEY, then paste https://<site>/api/discord/interactions into the Discord
 * Developer Portal as the Interactions Endpoint URL. No data is stored.
 */

const env = (k: string): string | undefined => {
  const g = globalThis as unknown as { Netlify?: { env?: { get(k: string): string | undefined } }; process?: { env?: Record<string, string | undefined> } };
  return g.Netlify?.env?.get(k) ?? g.process?.env?.[k];
};

/** Discord needs an answer within 3 seconds, so a slow upstream is given up on early. */
async function fetchJson(url: string): Promise<unknown | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(1500), headers: { Accept: 'application/json' } });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

export default async (req: Request): Promise<Response> =>
  handleInteraction(req, {
    publicKey: env('DISCORD_PUBLIC_KEY'),
    now: Date.now,
    version: String(pkg.version),
    fetchJson,
    exclude: parseExclude(env('DISCORD_RECAP_EXCLUDE')),
  });

export const config: Config = { path: '/api/discord/interactions' };
