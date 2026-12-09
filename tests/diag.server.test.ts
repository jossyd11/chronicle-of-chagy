import { describe, expect, it } from 'vitest';
import { diagRoute } from '../netlify/lib/diag';
import { memoryKV } from '../netlify/lib/store';

const post = (body: unknown) => new Request('https://x.test/api/diag/report', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });

describe('test-build crash reports', () => {
  it('accepts reports from test builds only, within size, and keeps 3 days at most', async () => {
    const kv = memoryKV();
    const t = Date.UTC(2026, 11, 9);
    expect((await diagRoute(post({ pkg: 'app.chronicleofchagy.staging', device: 'samsung SM-G991B', text: 'trace' }), '/api/diag/report', kv, t))!.status).toBe(200);
    expect((await diagRoute(post({ pkg: 'app.chronicleofchagy', text: 'release' }), '/api/diag/report', kv, t))!.status).toBe(400);
    expect((await diagRoute(post({ pkg: 'com.evil', text: 'x' }), '/api/diag/report', kv, t))!.status).toBe(400);
    expect((await diagRoute(post('x'.repeat(100_000)), '/api/diag/report', kv, t))!.status).toBe(413);
    expect(await kv.list('diag/')).toHaveLength(1);
    await diagRoute(post({ pkg: 'app.chronicleofchagy.debug', text: 'later' }), '/api/diag/report', kv, t + 4 * 86_400_000);
    const left = await kv.list('diag/');
    expect(left).toHaveLength(1);
    expect((await kv.get<{ text: string }>(left[0]))!.text).toBe('later');
  });

  it('only the developer key can read them', async () => {
    const kv = memoryKV();
    await diagRoute(post({ pkg: 'app.chronicleofchagy.staging', text: 'trace' }), '/api/diag/report', kv, 1);
    const get = (key: string) => diagRoute(new Request(`https://x.test/api/diag/reports?key=${key}`), '/api/diag/reports', kv, 2);
    expect((await get('wrong'))!.status).toBe(404);
    expect((await get(''))!.status).toBe(404);
    const key = process.env.DIAG_READER_KEY;
    if (key) {
      const ok = await get(key);
      expect(ok!.status).toBe(200);
      expect((await ok!.json()).reports[0].text).toBe('trace');
    }
  });
});
