/** Klien API Secondary Sales (/api/ss) + hitungan dashboard SS. */
import { normKode } from './billing';
import { itemMemenuhiMoq, kunciEc, type ProdukLengkap } from './order';
import type { NilaiGT } from './target';
import type { RealisasiRow, SsRow } from './types';
import { bacaJson, gzip, RemoteError, TAK_TERJANGKAU, ulangiSementara } from './remote';

export type ChannelSs = 'GT' | 'MT';

export function ambilSs(channel: ChannelSs, bulan: string, fetcher: typeof fetch = fetch): Promise<SsRow[]> {
  return ulangiSementara(async () => {
    let res: Response;
    try {
      res = await fetcher(`/api/ss?channel=${channel}&bulan=${bulan}`, { cache: 'no-store' });
    } catch {
      throw new RemoteError(TAK_TERJANGKAU, 0);
    }
    const rows = await bacaJson<[string, string, string, number, number][]>(res);
    return rows.map(([tanggal, kode_toko, kode_sku, qty, nilai]) => ({ tanggal, kode_toko, kode_sku, qty, nilai }));
  });
}

/** Simpan satu file sekaligus (atomik di server). Aman diulang: kunci sama ditimpa. */
export async function simpanSs(channel: ChannelSs, items: SsRow[], ganti: boolean, fetcher: typeof fetch = fetch): Promise<{ jumlah: number; bulan: string[] }> {
  const teks = JSON.stringify({ channel, ganti, items });
  const zip = await gzip(teks);
  return ulangiSementara(async () => {
    let res: Response;
    try {
      res = await fetcher('/api/ss', {
        method: 'POST',
        headers: zip ? { 'content-type': 'application/octet-stream', 'x-body-encoding': 'gzip' } : { 'content-type': 'application/json' },
        body: zip ?? teks,
      });
    } catch {
      throw new RemoteError(TAK_TERJANGKAU, 0);
    }
    return bacaJson(res);
  });
}

/** SS → bentuk realisasi target per toko + SKU + bulan. */
export const realisasiSs = (rows: readonly SsRow[]): RealisasiRow[] => rows.map((r) => ({ kode_toko: r.kode_toko, kode_sku: r.kode_sku, bulan: r.tanggal.slice(0, 7), nilai: r.nilai }));

export const TANPA_SALES = '';
export const TANPA_PRINCIPAL = 'Tanpa principal';

/** EC = 1 per toko per tanggal dengan penjualan; ITEM = baris SKU yang memenuhi MOQ. Baris retur (qty ≤ 0) tidak dihitung. */
export function ringkasSs(rows: readonly SsRow[], produk: ReadonlyMap<string, Pick<ProdukLengkap, 'moq' | 'punyaMoq'>>, channel: ChannelSs): { ec: number; item: number } {
  const jual = rows.filter((r) => r.qty > 0);
  return { ec: kunciEc(jual).size, item: jual.filter((r) => itemMemenuhiMoq(r, produk, channel)).length };
}

/** SS GT → nilai per salesman + principal. Salesman = pemegang toko di Master Toko. */
export function nilaiGTdariSs(rows: readonly SsRow[], salesToko: (kodeToko: string) => string | undefined, divisiSku: (kodeSku: string) => string | undefined): NilaiGT[] {
  return rows.map((r) => ({ kode_salesman: normKode(salesToko(r.kode_toko) ?? TANPA_SALES), divisi: divisiSku(r.kode_sku) ?? TANPA_PRINCIPAL, kode_sku: r.kode_sku, nilai: r.nilai }));
}

export interface SsToko {
  kode_toko: string;
  nilai: number;
  qty: number;
  /** Jumlah SKU unik dengan nilai penjualan. */
  sku: number;
}

export function ssPerToko(rows: readonly SsRow[]): SsToko[] {
  const m = new Map<string, { nilai: number; qty: number; sku: Set<string> }>();
  for (const r of rows) {
    let x = m.get(r.kode_toko);
    if (!x) m.set(r.kode_toko, (x = { nilai: 0, qty: 0, sku: new Set() }));
    x.nilai += r.nilai;
    x.qty += r.qty;
    x.sku.add(r.kode_sku);
  }
  return [...m].map(([kode_toko, x]) => ({ kode_toko, nilai: x.nilai, qty: x.qty, sku: x.sku.size })).sort((a, b) => b.nilai - a.nilai);
}

export interface SkuSsToko {
  kode_sku: string;
  qty: number;
  nilai: number;
  /** Jumlah baris (tanggal) yang dihitung sebagai Item (memenuhi MOQ). */
  item: number;
}
export interface PrincipalSsToko {
  principal: string;
  nilai: number;
  /** Nilai terbesar di atas. */
  sku: SkuSsToko[];
}

/** Rincian SS satu toko: principal → SKU (qty & nilai termasuk retur). Principal diurut dengan `banding`. */
export function ssPerPrincipalToko(
  rows: readonly SsRow[],
  x: { divisi: (kodeSku: string) => string | undefined; produk: ReadonlyMap<string, Pick<ProdukLengkap, 'moq' | 'punyaMoq'>>; channel: ChannelSs; banding: (a: string, b: string) => number },
): PrincipalSsToko[] {
  const m = new Map<string, Map<string, SkuSsToko>>();
  for (const r of rows) {
    const d = x.divisi(r.kode_sku) ?? TANPA_PRINCIPAL;
    let p = m.get(d);
    if (!p) m.set(d, (p = new Map()));
    let s = p.get(r.kode_sku);
    if (!s) p.set(r.kode_sku, (s = { kode_sku: r.kode_sku, qty: 0, nilai: 0, item: 0 }));
    s.qty += r.qty;
    s.nilai += r.nilai;
    if (itemMemenuhiMoq(r, x.produk, x.channel)) s.item++;
  }
  return [...m]
    .map(([principal, p]) => {
      const sku = [...p.values()].sort((a, b) => b.nilai - a.nilai || a.kode_sku.localeCompare(b.kode_sku));
      return { principal, nilai: sku.reduce((a, s) => a + s.nilai, 0), sku };
    })
    .sort((a, b) => x.banding(a.principal, b.principal));
}
