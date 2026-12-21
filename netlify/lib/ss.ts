/**
 * Secondary Sales (SDR37) hasil upload admin, dipakai dashboard GT/MT (SS).
 * Sengaja terpisah dari tabel `dataset`: isi dataset diunduh semua HP sales, SS hanya dibaca dashboard dan Aktivitas sales, per bulan.
 *
 *   GET  /api/ss?channel=GT|MT&bulan=YYYY-MM   baris ringkas [tanggal, kode_toko, kode_sku, qty, nilai]
 *   POST /api/ss  { channel, ganti, items }    simpan (kunci sama = timpa). ganti: hapus dulu semua data bulan yang ada di file.
 */
import { neon } from '@neondatabase/serverless';
import type { SsRow } from '../../src/lib/types';
import { BELUM_LOGIN, tolak, type Sesi } from './auth';
import { bacaBody, BodyRusak } from './handler';
import type { Store } from './store';

export type ChannelSs = 'GT' | 'MT';
export type BarisSs = [tanggal: string, kode_toko: string, kode_sku: string, qty: number, nilai: number];
export const BATAS_SS = 100_000;

export interface SsStore {
  ambil(channel: ChannelSs, bulan: string): Promise<BarisSs[]>;
  /** Atomik: gagal di tengah → data lama utuh. */
  simpan(channel: ChannelSs, items: SsRow[], gantiBulan: string[]): Promise<void>;
}

export function memorySsStore(): SsStore {
  const db = new Map<string, { channel: ChannelSs; row: SsRow }>();
  return {
    async ambil(channel, bulan) {
      return [...db.values()].filter((x) => x.channel === channel && x.row.tanggal.startsWith(bulan)).map(({ row: r }) => [r.tanggal, r.kode_toko, r.kode_sku, r.qty, r.nilai]);
    },
    async simpan(channel, items, gantiBulan) {
      for (const [k, x] of db) if (x.channel === channel && gantiBulan.includes(x.row.tanggal.slice(0, 7))) db.delete(k);
      for (const r of items) db.set(`${channel}|${r.tanggal}|${r.kode_toko}|${r.kode_sku}`, { channel, row: r });
    },
  };
}

export function neonSsStore(url: string): SsStore {
  const sql = neon(url);
  let siap: Promise<unknown> | null = null;
  const init = () =>
    (siap ??= sql`CREATE TABLE IF NOT EXISTS secondary_sales (
      channel text NOT NULL,
      tanggal date NOT NULL,
      kode_toko text NOT NULL,
      kode_sku text NOT NULL,
      qty bigint NOT NULL,
      nilai bigint NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (channel, tanggal, kode_toko, kode_sku)
    )`.catch((e) => {
      siap = null;
      throw e;
    }));
  const awal = (bulan: string) => `${bulan}-01`;
  return {
    async ambil(channel, bulan) {
      await init();
      const r = (await sql`
        SELECT COALESCE(json_agg(json_build_array(to_char(tanggal, 'YYYY-MM-DD'), kode_toko, kode_sku, qty, nilai)), '[]')::text AS rows
        FROM secondary_sales
        WHERE channel = ${channel} AND tanggal >= ${awal(bulan)}::date AND tanggal < ${awal(bulan)}::date + interval '1 month'`) as { rows: string }[];
      return JSON.parse(r[0]?.rows ?? '[]') as BarisSs[];
    },
    async simpan(channel, items, gantiBulan) {
      await init();
      await sql.transaction([
        sql`DELETE FROM secondary_sales WHERE channel = ${channel} AND to_char(tanggal, 'YYYY-MM') = ANY(${gantiBulan}::text[])`,
        sql`
          INSERT INTO secondary_sales (channel, tanggal, kode_toko, kode_sku, qty, nilai, updated_at)
          SELECT ${channel}, x.tanggal, x.kode_toko, x.kode_sku, x.qty, x.nilai, now()
          FROM jsonb_to_recordset(${JSON.stringify(items)}::jsonb) AS x(tanggal date, kode_toko text, kode_sku text, qty bigint, nilai bigint)
          ON CONFLICT (channel, tanggal, kode_toko, kode_sku)
          DO UPDATE SET qty = EXCLUDED.qty, nilai = EXCLUDED.nilai, updated_at = now()`,
      ]);
    },
  };
}

let memo: SsStore | null = null;
export function pilihSsStore(env: Record<string, string | undefined>): SsStore | null {
  if (memo) return memo;
  if (env.STORE === 'memory') return (memo = memorySsStore());
  const url = env.NETLIFY_DATABASE_URL || env.DATABASE_URL;
  return url ? (memo = neonSsStore(url)) : null;
}

const HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: HEADERS });
const gagal = (status: number, pesan: string) => json(status, { ok: false, error: pesan });

const kode = (v: unknown) => String(v ?? '').trim().toUpperCase();
const channelValid = (v: unknown): v is ChannelSs => v === 'GT' || v === 'MT';
const tanggalValid = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);

function itemBersih(x: unknown): SsRow | null {
  if (typeof x !== 'object' || x === null) return null;
  const o = x as Record<string, unknown>;
  const r = { tanggal: o.tanggal as string, kode_toko: kode(o.kode_toko), kode_sku: kode(o.kode_sku), qty: o.qty as number, nilai: o.nilai as number };
  return tanggalValid(r.tanggal) && r.kode_toko && r.kode_sku && Number.isSafeInteger(r.qty) && Number.isSafeInteger(r.nilai) ? r : null;
}

/** Toko milik salesman dalam lingkup akun (dari Master Toko). */
async function tokoLingkup(data: Store | null, lingkup: string[]): Promise<Set<string>> {
  const d = await data?.ambil('master');
  const boleh = new Set(lingkup.map(kode));
  const rows = d ? (JSON.parse(d.json) as { kode_toko?: string; kode_salesman?: string }[]) : [];
  return new Set(rows.filter((m) => boleh.has(kode(m.kode_salesman))).map((m) => kode(m.kode_toko)));
}

export async function handleSs(req: Request, store: SsStore | null, data: Store | null, sesi: Sesi | null): Promise<Response> {
  if (!store) return gagal(503, 'Database belum dikonfigurasi (set DATABASE_URL / NETLIFY_DATABASE_URL).');
  if (!sesi) return BELUM_LOGIN();
  if (req.method === 'GET') {
    const q = new URL(req.url).searchParams;
    const channel = q.get('channel');
    const bulan = q.get('bulan') ?? '';
    if (!channelValid(channel) || !/^\d{4}-(0[1-9]|1[0-2])$/.test(bulan)) return gagal(400, 'Parameter channel (GT/MT) atau bulan (YYYY-MM) tidak valid');
    const t = tolak(sesi, channel === 'GT' ? ['dashboard.gt', 'app.gt'] : ['dashboard.mt', 'app.mt'], 'lihat');
    if (t) return t;
    const rows = await store.ambil(channel, bulan);
    if (!sesi.lingkup) return json(200, { ok: true, data: rows });
    const toko = await tokoLingkup(data, sesi.lingkup);
    return json(200, { ok: true, data: rows.filter((r) => toko.has(r[1])) });
  }
  if (req.method === 'POST') {
    const t = tolak(sesi, 'data.upload', 'tambah');
    if (t) return t;
    let body: { channel?: unknown; ganti?: unknown; items?: unknown };
    try {
      body = JSON.parse(await bacaBody(req)) ?? {};
    } catch (e) {
      return gagal(400, e instanceof BodyRusak ? e.message : 'Body bukan JSON yang valid');
    }
    if (!channelValid(body.channel) || !Array.isArray(body.items) || !body.items.length) return gagal(400, 'Format Secondary Sales salah');
    if (body.items.length > BATAS_SS) return gagal(413, `Terlalu banyak baris sekaligus (maks. ${BATAS_SS.toLocaleString('id-ID')}). Bagi file per bulan.`);
    const unik = new Map<string, SsRow>();
    for (const x of body.items) {
      const r = itemBersih(x);
      if (!r) return gagal(400, 'Ada baris Secondary Sales yang tidak valid');
      unik.set(`${r.tanggal}|${r.kode_toko}|${r.kode_sku}`, r);
    }
    const items = [...unik.values()];
    const bulan = [...new Set(items.map((r) => r.tanggal.slice(0, 7)))].sort();
    await store.simpan(body.channel, items, body.ganti === true ? bulan : []);
    await sesi.catat('upload', `ss:${body.channel}`, { jumlah: items.length, bulan, ganti: body.ganti === true });
    return json(200, { ok: true, data: { jumlah: items.length, bulan } });
  }
  return gagal(405, 'Method tidak didukung');
}
