import type { Config } from '@netlify/functions';
import { drawAhead } from '../lib/rift/rift';
import { riftConfig } from '../lib/rift/runtime';
import { blobKV } from '../lib/store';

/**
 * Every 6 hours: draw today and the next two days on the RIFT ORACLE where they are missing.
 * Runs only with MB_ENABLED=true. Scheduled functions run on the published deploy only.
 */
export default async (): Promise<void> => {
  const { env, config } = riftConfig();
  if (env('MB_ENABLED') !== 'true') return;
  const out = await drawAhead(blobKV(env, 'rift'), config, Date.now());
  console.info('[rift] draw', JSON.stringify(out));
};

export const config: Config = { schedule: '7 */6 * * *' };
