import type { Config } from '@netlify/functions';
import { OFF, runtimeDeps } from '../lib/me/runtime';
import { serve } from '../lib/me/serve';

/** Read-only Magic Eden layer, route `activities` (docs/ME_API_NOTES.md). Off unless ME_ENABLED and solana-switch.json both say on. */
export default async (req: Request): Promise<Response> => {
  const deps = runtimeDeps(req);
  return deps ? serve('activities', req, deps) : OFF();
};

export const config: Config = { path: '/api/solana/activities' };
