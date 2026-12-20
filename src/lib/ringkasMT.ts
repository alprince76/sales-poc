/** Hitungan Dashboard MT: satu baris per toko (toko yang dipegang beberapa SR dihitung sekali). Pure. */
import { compliance, type SkuMSL } from './msl';
import type { TipeMT } from './outlet';
import { jumlahTarget, type PencapaianToko, type TotalTarget } from './target';

export interface BarisStoreMT {
  kode_toko: string;
  nama_toko: string;
  tipe: TipeMT;
  listed: number;
  warning: number;
  persen: number;
  nilai: number;
  /** Jumlah PO (RO) / SKU terjual (SS). */
  jumlah: number;
  target: TotalTarget;
}

export interface MasukanMT {
  /** Boleh berisi kode ganda. */
  toko: Iterable<string>;
  nama: (kode: string) => string;
  tipe: (kode: string) => TipeMT;
  sku: (kode: string) => readonly SkuMSL[];
  transaksi: ReadonlyMap<string, { nilai: number; jumlah: number }>;
  target: ReadonlyMap<string, TotalTarget>;
}

const TANPA_TARGET: TotalTarget = { target: 0, realisasi: 0, persen: null };

export function ringkasStoreMT(x: MasukanMT): BarisStoreMT[] {
  return [...new Set(x.toko)]
    .map((kode_toko) => {
      const c = compliance(x.sku(kode_toko));
      const t = x.transaksi.get(kode_toko);
      return { kode_toko, nama_toko: x.nama(kode_toko), tipe: x.tipe(kode_toko), listed: c.listed, warning: c.warning, persen: c.persen, nilai: t?.nilai ?? 0, jumlah: t?.jumlah ?? 0, target: x.target.get(kode_toko) ?? TANPA_TARGET };
    })
    .sort((a, b) => b.warning - a.warning || a.nama_toko.localeCompare(b.nama_toko));
}

export function targetPerToko(laporan: readonly PencapaianToko[]): Map<string, TotalTarget> {
  const kel = new Map<string, PencapaianToko[]>();
  for (const r of laporan) kel.set(r.kode_toko, [...(kel.get(r.kode_toko) ?? []), r]);
  return new Map([...kel].map(([k, rows]) => [k, jumlahTarget(rows)]));
}

export interface RingkasTipe {
  toko: number;
  listed: number;
  aktif: number;
  /** null = tidak ada SKU listed. */
  persen: number | null;
  target: TotalTarget;
}

export function ringkasTipe(rows: readonly BarisStoreMT[]): RingkasTipe {
  const listed = rows.reduce((a, r) => a + r.listed, 0);
  const aktif = listed - rows.reduce((a, r) => a + r.warning, 0);
  return { toko: rows.length, listed, aktif, persen: listed ? Math.round((aktif / listed) * 100) : null, target: jumlahTarget(rows.map((r) => r.target)) };
}
