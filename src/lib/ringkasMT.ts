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

// ───────────────────────── Achievement toko (Aktivitas sales MT) ─────────────────────────

export interface SkuAchievement {
  kode_sku: string;
  nilai: number;
  /** null = SKU tanpa target di toko ini. */
  target: number | null;
}

export interface PrincipalAchievement {
  principal: string;
  /** Semua nilai SS principal ini = jumlah `sku`. */
  nilai: number;
  /** Hanya SKU bertarget. */
  capaian: TotalTarget;
  sku: SkuAchievement[];
}

export interface TokoAchievement {
  kode_toko: string;
  nama_toko: string;
  /** Pencapaian hanya dari SKU bertarget. */
  ro: TotalTarget;
  ss: TotalTarget;
  /** Semua nilai SS toko, termasuk SKU tanpa target. */
  nilaiSs: number;
  principal: PrincipalAchievement[];
}

export interface MasukanAchievement {
  toko: Iterable<string>;
  nama: (kode: string) => string;
  /** Laporan target per toko + SKU bulan ini, realisasi dari PO. */
  targetRo: readonly PencapaianToko[];
  /** SS bulan ini per toko + SKU (sudah boleh berisi toko lain / beberapa tanggal). */
  ss: readonly { kode_toko: string; kode_sku: string; nilai: number }[];
  divisi: (kodeSku: string) => string;
}

/** Achievement per toko (gabungan semua salesman toko itu), dirinci per principal → SKU dari data SS. */
export function achievementToko(x: MasukanAchievement): TokoAchievement[] {
  const kel = new Map<string, { target: PencapaianToko[]; ss: Map<string, number> }>();
  for (const k of x.toko) kel.set(k, { target: [], ss: new Map() });
  for (const t of x.targetRo) kel.get(t.kode_toko)?.target.push(t);
  for (const r of x.ss) {
    const ss = kel.get(r.kode_toko)?.ss;
    ss?.set(r.kode_sku, (ss.get(r.kode_sku) ?? 0) + r.nilai);
  }
  return [...kel]
    .map(([kode_toko, { target, ss }]) => {
      const targetSku = new Map(target.map((t) => [t.kode_sku, t.target]));
      const principal = new Map<string, SkuAchievement[]>();
      for (const kode_sku of new Set([...targetSku.keys(), ...ss.keys()])) {
        const d = x.divisi(kode_sku);
        const s = { kode_sku, nilai: ss.get(kode_sku) ?? 0, target: targetSku.get(kode_sku) ?? null };
        const l = principal.get(d);
        if (l) l.push(s);
        else principal.set(d, [s]);
      }
      const capaian = (sku: readonly SkuAchievement[]) => jumlahTarget(sku.filter((s) => s.target !== null).map((s) => ({ target: s.target!, realisasi: s.nilai })));
      const semua = [...principal.values()].flat();
      return {
        kode_toko,
        nama_toko: x.nama(kode_toko),
        ro: jumlahTarget(target),
        ss: capaian(semua),
        nilaiSs: semua.reduce((a, s) => a + s.nilai, 0),
        principal: [...principal]
          .map(([nama, sku]) => ({
            principal: nama,
            nilai: sku.reduce((a, s) => a + s.nilai, 0),
            capaian: capaian(sku),
            sku: sku.sort((a, b) => b.nilai - a.nilai || (b.target ?? 0) - (a.target ?? 0) || a.kode_sku.localeCompare(b.kode_sku)),
          }))
          .sort((a, b) => b.nilai - a.nilai || b.capaian.target - a.capaian.target || a.principal.localeCompare(b.principal)),
      };
    })
    .sort((a, b) => b.ss.target - a.ss.target || b.nilaiSs - a.nilaiSs || a.nama_toko.localeCompare(b.nama_toko));
}
