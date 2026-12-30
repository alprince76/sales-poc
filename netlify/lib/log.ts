/**
 * /api/log: menerima laporan error dari browser (src/lib/log.ts) dan menuliskannya ke log server
 * (Cloudflare Workers Logs / log function Netlify / terminal dev). Tidak menyimpan ke database.
 */
import type { Sesi } from './auth';

export const MAKS_LOG_BYTE = 8 * 1024;

const potong = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : undefined);

export async function handleLog(req: Request, sesi: Sesi | null, tulis: (...a: unknown[]) => void = console.error): Promise<Response> {
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { allow: 'POST' } });
  const teks = await req.text();
  if (teks.length > MAKS_LOG_BYTE) return new Response(null, { status: 413 });
  let e: Record<string, unknown>;
  try {
    const x = JSON.parse(teks) as unknown;
    if (!x || typeof x !== 'object' || Array.isArray(x)) return new Response(null, { status: 400 });
    e = x as Record<string, unknown>;
  } catch {
    return new Response(null, { status: 400 });
  }
  tulis(
    '[client]',
    JSON.stringify({
      level: e.level === 'warn' ? 'warn' : 'error',
      scope: potong(e.scope, 60),
      pesan: potong(e.pesan, 1000),
      stack: potong(e.stack, 3000),
      konteks: e.konteks && typeof e.konteks === 'object' ? e.konteks : undefined,
      url: potong(e.url, 300),
      waktu: potong(e.waktu, 40),
      ua: potong(req.headers.get('user-agent'), 200),
      pengguna: sesi ? { id: sesi.pengguna.id, nama: sesi.pengguna.nama, kode_salesman: sesi.pengguna.kode_salesman, peran: sesi.peran.id } : null,
    }),
  );
  return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
}
