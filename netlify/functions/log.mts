/** Netlify Function (v2): laporan error dari browser → log function (lihat netlify/lib/log.ts). */
import { handleLog } from '../lib/log';
import { pilihAuthStore, sesiDari } from '../lib/auth';

export default async (req: Request): Promise<Response> => {
  // Sesi opsional: error di halaman login / saat database bermasalah tetap tercatat.
  const sesi = await pilihAuthStore(process.env)
    .then((s) => sesiDari(req, s))
    .catch(() => null);
  return handleLog(req, sesi);
};

export const config = { path: '/api/log' };
