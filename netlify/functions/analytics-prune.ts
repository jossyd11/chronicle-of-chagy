import type { Config } from '@netlify/functions';
import { KEEP_DAYS, prune } from '../lib/analytics/analytics';
import { blobKV } from '../lib/store';

/** Every day: delete anonymous install records not seen for 90 days (docs/ANALYTICS.md). */

const env = (k: string): string | undefined => {
  const g = globalThis as unknown as { Netlify?: { env?: { get(k: string): string | undefined } }; process?: { env?: Record<string, string | undefined> } };
  return g.Netlify?.env?.get(k) ?? g.process?.env?.[k];
};

export default async (): Promise<Response> => {
  const deleted = await prune(blobKV(env, 'analytics'), Date.now());
  console.info(`[analytics] pruned ${deleted} install records older than ${KEEP_DAYS} days`);
  return new Response(null, { status: 204 });
};

export const config: Config = { schedule: '@daily' };
