import type { Config } from '@netlify/functions';
import { riftRoute } from '../lib/rift/rift';
import { riftConfig } from '../lib/rift/runtime';
import { blobKV } from '../lib/store';

/** RIFT ORACLE reads and owner tools (netlify/lib/rift/rift.ts). */
export default async (req: Request): Promise<Response> => {
  const { env, config } = riftConfig();
  let kv;
  try {
    kv = blobKV(env, 'rift');
  } catch (err) {
    console.error('[rift] storage unavailable', err);
    return new Response(JSON.stringify({ ok: false, error: 'storage unavailable' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
  }
  return riftRoute(req, new URL(req.url).pathname, kv, config, Date.now());
};

export const config: Config = { path: '/api/rift/*' };
