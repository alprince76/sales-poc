/**
 * Cloudflare Worker: adapter untuk handler API yang sama dengan Netlify Function (netlify/functions/*)
 * dan middleware dev (vite.config.ts). Selain /api, file statis dilayani dari dist/ (SPA).
 */
import { handleAktivitas, pilihAktStore } from '../netlify/lib/aktivitas';
import { handleAuth, pilihAuthStore, sesiDari } from '../netlify/lib/auth';
import { handle } from '../netlify/lib/handler';
import { handleLog } from '../netlify/lib/log';
import { handleSs, pilihSsStore } from '../netlify/lib/ss';
import { pilihStore } from '../netlify/lib/store';

export interface Env {
  ASSETS: { fetch: (req: Request) => Promise<Response> };
  DATABASE_URL?: string;
  SUPERADMIN_EMAIL?: string;
  SUPERADMIN_PASSWORD?: string;
  /** "memory" hanya untuk uji lokal; di produksi data akan hilang. */
  STORE?: string;
}

export default {
  async fetch(req: Request, env: Env, ctx: { waitUntil: (p: Promise<unknown>) => void }): Promise<Response> {
    const path = new URL(req.url).pathname;
    const akt = path === '/api/aktivitas';
    const auth = /^\/api\/(auth|pengguna|peran|audit)(\/|$)/.test(path);
    const data = /^\/api\/data(\/|$)/.test(path);
    const ss = path === '/api/ss';
    const log = path === '/api/log';
    if (!akt && !auth && !data && !ss && !log) return env.ASSETS.fetch(req);
    try {
      const vars = env as unknown as Record<string, string | undefined>;
      const siap = pilihAuthStore(vars);
      // Inisialisasi (dipakai bersama semua request) tetap selesai walau request pertamanya diputus klien.
      ctx.waitUntil(siap.catch(() => undefined));
      if (log) {
        // Sesi opsional: error di halaman login / saat database bermasalah tetap tercatat.
        const sesi = await siap.then((s) => sesiDari(req, s)).catch(() => null);
        return await handleLog(req, sesi);
      }
      const authStore = await siap;
      if (auth) return await handleAuth(req, authStore);
      const sesi = await sesiDari(req, authStore);
      if (ss) return await handleSs(req, pilihSsStore(vars), pilihStore(vars), sesi);
      return akt ? await handleAktivitas(req, pilihAktStore(vars), sesi) : await handle(req, pilihStore(vars), sesi);
    } catch (e) {
      console.error(e);
      return new Response(JSON.stringify({ ok: false, error: e instanceof Error ? e.message : String(e) }), {
        status: 500,
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
      });
    }
  },
};
