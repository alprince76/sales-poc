/**
 * Netlify Function (v2): Secondary Sales (SDR37) untuk dashboard.
 * Env: DATABASE_URL atau NETLIFY_DATABASE_URL (Neon Postgres).
 */
import { handleSs, pilihSsStore } from '../lib/ss';
import { pilihStore } from '../lib/store';
import { pilihAuthStore, sesiDari } from '../lib/auth';

export default async (req: Request): Promise<Response> => {
  try {
    return await handleSs(req, pilihSsStore(process.env), pilihStore(process.env), await sesiDari(req, await pilihAuthStore(process.env)));
  } catch (e) {
    console.error(e);
    return new Response(JSON.stringify({ ok: false, error: e instanceof Error ? e.message : String(e) }), {
      status: 500,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    });
  }
};

export const config = { path: '/api/ss' };
