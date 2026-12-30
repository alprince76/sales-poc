/** Hitungan Dashboard MT: satu baris per toko (toko yang dipegang beberapa SR dihitung sekali). Pure. */
import { compliance, type SkuMSL } from './msl';
import { bandingPrincipal, kodePrincipal } from './principal';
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

// ───────────────────────── SS per principal (Achievement Principal, Dashboard MT) ─────────────────────────

export interface SkuSsPrincipal {
  kode_sku: string;
  nilai: number;
  /** Toko dengan qty > 0. */
  toko: number;
  /** Toko yang menjual SKU ini dan memang me-listing-nya. */
  tokoListed: number;
}

export interface SsPrincipal {
  principal: string;
  nilai: number;
  /** Toko dengan penjualan (qty > 0) di principal ini. */
  toko: number;
  /** Nilai SS dari pasangan toko + SKU yang tidak ada di SKU Listed. */
  nilaiTidakListed: number;
  /** Terbesar di atas. */
  sku: SkuSsPrincipal[];
}

/** SS dikelompokkan per principal → SKU, dengan penanda apakah pasangan toko + SKU itu listed. */
export function ssPerPrincipal(
  rows: readonly { kode_toko: string; kode_sku: string; qty: number; nilai: number }[],
  x: { boleh: (kodeToko: string) => boolean; divisi: (kodeSku: string) => string; listed: (kodeToko: string) => ReadonlySet<string> | undefined },
): Map<string, SsPrincipal> {
  const m = new Map<string, { nilai: number; toko: Set<string>; tidak: number; sku: Map<string, { nilai: number; toko: Set<string>; listed: Set<string> }> }>();
  for (const r of rows) {
    if (!x.boleh(r.kode_toko)) continue;
    const d = x.divisi(r.kode_sku);
    let p = m.get(d);
    if (!p) m.set(d, (p = { nilai: 0, toko: new Set(), tidak: 0, sku: new Map() }));
    let s = p.sku.get(r.kode_sku);
    if (!s) p.sku.set(r.kode_sku, (s = { nilai: 0, toko: new Set(), listed: new Set() }));
    const listed = !!x.listed(r.kode_toko)?.has(r.kode_sku);
    p.nilai += r.nilai;
    s.nilai += r.nilai;
    if (!listed) p.tidak += r.nilai;
    if (r.qty > 0) {
      p.toko.add(r.kode_toko);
      s.toko.add(r.kode_toko);
      if (listed) s.listed.add(r.kode_toko);
    }
  }
  return new Map(
    [...m].map(([principal, p]) => [
      principal,
      {
        principal,
        nilai: p.nilai,
        toko: p.toko.size,
        nilaiTidakListed: p.tidak,
        sku: [...p.sku].map(([kode_sku, s]) => ({ kode_sku, nilai: s.nilai, toko: s.toko.size, tokoListed: s.listed.size })).sort((a, b) => b.nilai - a.nilai || a.kode_sku.localeCompare(b.kode_sku)),
      },
    ]),
  );
}

export interface SkuBelum {
  kode: string;
  nama: string;
  toko: { kode: string; nama: string }[];
}
export interface PrincipalBelum {
  principal: string;
  kode: string | null;
  sku: SkuBelum[];
  /** Jumlah pasangan toko × SKU yang belum transaksi. */
  tokoSku: number;
  /** Jumlah toko berbeda dengan minimal satu SKU belum transaksi. */
  toko: number;
}

/** SKU listed yang belum transaksi (warning) per principal → SKU → toko. Principal urut kode, SKU urut jumlah toko terbanyak. */
export function belumPerPrincipal(
  tabel: readonly { kode_toko: string; nama_toko: string }[],
  sku: (kodeToko: string) => readonly (Pick<SkuMSL, 'kode_sku' | 'nama_sku' | 'divisi'> & { warning: unknown })[],
  tanpaPrincipal = 'Tanpa principal',
): PrincipalBelum[] {
  const m = new Map<string, Map<string, SkuBelum>>();
  for (const t of tabel)
    for (const s of sku(t.kode_toko)) {
      if (!s.warning) continue;
      const pr = s.divisi || tanpaPrincipal;
      if (!m.has(pr)) m.set(pr, new Map());
      const per = m.get(pr)!;
      const e = per.get(s.kode_sku) ?? { kode: s.kode_sku, nama: s.nama_sku, toko: [] };
      if (!e.toko.some((x) => x.kode === t.kode_toko)) e.toko.push({ kode: t.kode_toko, nama: t.nama_toko });
      per.set(s.kode_sku, e);
    }
  return [...m]
    .map(([principal, per]) => {
      const sku = [...per.values()]
        .map((x) => ({ ...x, toko: x.toko.sort((a, b) => a.nama.localeCompare(b.nama)) }))
        .sort((a, b) => b.toko.length - a.toko.length || a.nama.localeCompare(b.nama));
      return {
        principal,
        kode: kodePrincipal(principal),
        sku,
        tokoSku: sku.reduce((n, x) => n + x.toko.length, 0),
        toko: new Set(sku.flatMap((x) => x.toko.map((t) => t.kode))).size,
      };
    })
    .sort((a, b) => bandingPrincipal(a.principal, b.principal));
}
