/** Routing Worker Cloudflare: /api ke handler, selain itu ke aset statis. */
import { describe, expect, it } from 'vitest';
import worker, { type Env } from './index';

const env: Env = { STORE: 'memory', ASSETS: { fetch: async () => new Response('aset') } };
const ambil = (path: string) => worker.fetch(new Request(`http://x${path}`), env, { waitUntil: () => undefined });

describe('worker Cloudflare', () => {
  it('rute API diteruskan ke handler yang mewajibkan login', async () => {
    for (const p of ['/api/data/meta', '/api/data', '/api/aktivitas?sejak=0', '/api/auth/me', '/api/pengguna', '/api/peran', '/api/audit']) {
      const r = await ambil(p);
      expect(r.status, p).toBe(401);
    }
  });

  it('selain API dilayani aset (SPA)', async () => {
    for (const p of ['/', '/admin/target', '/sales', '/api-lain', '/Dummy_ROVI_PJP.xlsx']) expect(await (await ambil(p)).text(), p).toBe('aset');
  });
});
