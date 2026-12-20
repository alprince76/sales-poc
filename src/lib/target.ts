/**
 * Target Sales MT: target rupiah per SKU per customer group per bulan.
 * PO terkirim di outlet mana pun dalam satu group mengurangi sisa target semua outlet group itu.
 */
import { normKode } from './billing';
import type { ISODate } from './dates';
import type { MasterToko, PurchaseOrder, RealisasiRow, TargetGT, TargetSales, TargetToko } from './types';

/** Nama group dicocokkan tanpa peduli huruf besar/kecil dan spasi ganda. */
export const normGroup = (g: string | null | undefined) => String(g ?? '').trim().replace(/\s+/g, ' ').toUpperCase();

/** Nama principal: tanpa beda huruf besar/kecil, spasi ganda, dan awalan "CP " ("Pringles" = "CP PRINGLES"). */
export const normDivisi = (d: string | null | undefined) => normGroup(d).replace(/^CP\s+/, '');

export const bulanDari = (d: ISODate) => d.slice(0, 7);

export const kunciTarget = (group: string, sku: string, bulan: string) => `${normGroup(group)}|${normKode(sku)}|${bulan}`;

export const kunciTargetGT = (sales: string, divisi: string, bulan: string) => `${normKode(sales)}|${normDivisi(divisi)}|${bulan}`;
export const kunciTargetToko = (toko: string, sku: string, bulan: string) => `${normKode(toko)}|${normKode(sku)}|${bulan}`;

/** Sisa & persen dari target vs realisasi. Target 0 = sudah tercapai. */
const capai = (target: number, realisasi: number) => ({
  target,
  realisasi,
  sisa: Math.max(0, target - realisasi),
  persen: target > 0 ? Math.round((realisasi / target) * 100) : 100,
});

/**
 * Baris realisasi = PO di perangkat ini (hanya salesman dalam lingkup, langsung terhitung walau belum terkirim)
 * + total dari server untuk salesman di luar lingkup. Keduanya tidak tumpang tindih.
 */
export function barisRealisasi(po: readonly PurchaseOrder[], lain: readonly RealisasiRow[], lingkup: readonly string[] | null): RealisasiRow[] {
  const boleh = lingkup && new Set(lingkup.map(normKode));
  const lokal = po
    .filter((p) => !boleh || boleh.has(normKode(p.kode_salesman)))
    .flatMap((p) => p.items.map((i) => ({ kode_toko: p.kode_toko, bulan: bulanDari(p.tanggal), kode_sku: i.kode_sku, nilai: i.subtotal })));
  return boleh ? [...lokal, ...lain] : lokal;
}

export interface PencapaianTarget {
  group: string;
  kode_sku: string;
  bulan: string;
  target: number;
  realisasi: number;
  /** target − realisasi, minimal 0. */
  sisa: number;
  persen: number;
}

export interface IndexTargetSales {
  /** null = toko bukan MT / tanpa customer group / tidak ada target untuk SKU di bulan itu. */
  cari: (kodeToko: string, kodeSku: string, bulan: string) => PencapaianTarget | null;
  laporan: (bulan: string) => PencapaianTarget[];
}

export function indexTargetSales(targets: readonly TargetSales[], master: readonly MasterToko[], realisasi: readonly RealisasiRow[]): IndexTargetSales {
  const groupToko = new Map<string, string>();
  for (const m of master) if (m.channel === 'MT' && normGroup(m.cust_group)) groupToko.set(normKode(m.kode_toko), normGroup(m.cust_group));

  const total = new Map<string, number>();
  for (const r of realisasi) {
    const g = groupToko.get(normKode(r.kode_toko));
    if (!g) continue;
    const k = kunciTarget(g, r.kode_sku, r.bulan);
    total.set(k, (total.get(k) ?? 0) + r.nilai);
  }

  const idx = new Map(targets.map((t) => [kunciTarget(t.customer_group, t.kode_sku, t.periode), t]));
  const hitung = (k: string, t: TargetSales): PencapaianTarget => {
    const real = total.get(k) ?? 0;
    return {
      group: t.customer_group.trim(),
      kode_sku: normKode(t.kode_sku),
      bulan: t.periode,
      ...capai(t.target_sales, real),
    };
  };

  return {
    cari(kodeToko, kodeSku, bulan) {
      const g = groupToko.get(normKode(kodeToko));
      if (!g) return null;
      const k = kunciTarget(g, kodeSku, bulan);
      const t = idx.get(k);
      return t ? hitung(k, t) : null;
    },
    laporan(bulan) {
      return [...idx]
        .filter(([, t]) => t.periode === bulan)
        .map(([k, t]) => hitung(k, t))
        .sort((a, b) => a.group.localeCompare(b.group) || a.kode_sku.localeCompare(b.kode_sku));
    },
  };
}

// ───────────────────────── Target per toko per SKU (MT) ─────────────────────────

export interface PencapaianToko {
  kode_toko: string;
  /** Nama dari file target; kosong bila tidak diisi. */
  nama_toko: string;
  kode_sku: string;
  bulan: string;
  target: number;
  realisasi: number;
  sisa: number;
  persen: number;
}

export interface IndexTargetToko {
  cari: (kodeToko: string, kodeSku: string, bulan: string) => PencapaianToko | null;
  laporan: (bulan: string) => PencapaianToko[];
}

export function indexTargetToko(targets: readonly TargetToko[], realisasi: readonly RealisasiRow[]): IndexTargetToko {
  const total = new Map<string, number>();
  if (targets.length)
    for (const r of realisasi) {
      const k = kunciTargetToko(r.kode_toko, r.kode_sku, r.bulan);
      total.set(k, (total.get(k) ?? 0) + r.nilai);
    }
  const idx = new Map(targets.map((t) => [kunciTargetToko(t.kode_toko, t.kode_sku, t.periode), t]));
  const hitung = (k: string, t: TargetToko): PencapaianToko => ({
    kode_toko: normKode(t.kode_toko),
    nama_toko: t.nama_toko ?? '',
    kode_sku: normKode(t.kode_sku),
    bulan: t.periode,
    ...capai(t.target_sales, total.get(k) ?? 0),
  });
  return {
    cari(toko, sku, bulan) {
      const k = kunciTargetToko(toko, sku, bulan);
      const t = idx.get(k);
      return t ? hitung(k, t) : null;
    },
    laporan(bulan) {
      return [...idx]
        .filter(([, t]) => t.periode === bulan)
        .map(([k, t]) => hitung(k, t))
        .sort((a, b) => a.kode_toko.localeCompare(b.kode_toko) || a.kode_sku.localeCompare(b.kode_sku));
    },
  };
}

/** Total target & realisasi. `persen` null = tidak ada target. */
export interface TotalTarget {
  target: number;
  realisasi: number;
  persen: number | null;
}

export function jumlahTarget(rows: Iterable<{ target: number; realisasi: number }>): TotalTarget {
  let target = 0;
  let realisasi = 0;
  for (const r of rows) {
    target += r.target;
    realisasi += r.realisasi;
  }
  return { target, realisasi, persen: target > 0 ? Math.round((realisasi / target) * 100) : null };
}

// ───────────────────────── Target per salesman per principal (GT) ─────────────────────────

export interface NilaiGT {
  kode_salesman: string;
  divisi: string;
  nilai: number;
}

export interface TargetDivisi {
  divisi: string;
  target: number;
  realisasi: number;
  persen: number | null;
}

/** Total hanya menghitung principal yang punya target, supaya pencapaian tidak terangkat penjualan principal lain. */
export interface PencapaianGT extends TotalTarget {
  /** Semua principal bertarget atau punya penjualan; yang bertarget di atas. */
  divisi: TargetDivisi[];
}

/** Nilai PO per salesman + principal. */
export const nilaiDariPO = (po: readonly PurchaseOrder[]): NilaiGT[] => po.flatMap((p) => p.items.map((i) => ({ kode_salesman: p.kode_salesman, divisi: i.divisi, nilai: i.subtotal })));

/** Pencapaian satu bulan. `sales` null = gabungan semua salesman di `targets`/`nilai`. */
export function pencapaianGT(targets: readonly TargetGT[], nilai: readonly NilaiGT[], bulan: string, sales: string | null = null): PencapaianGT {
  const sa = sales === null ? null : normKode(sales);
  const m = new Map<string, { divisi: string; target: number; realisasi: number; ada: boolean }>();
  for (const t of targets) {
    if (t.periode !== bulan || (sa !== null && normKode(t.kode_salesman) !== sa)) continue;
    const k = normDivisi(t.divisi);
    const r = m.get(k) ?? { divisi: t.divisi.trim(), target: 0, realisasi: 0, ada: true };
    r.target += t.target_sales;
    m.set(k, r);
  }
  for (const n of nilai) {
    if (sa !== null && normKode(n.kode_salesman) !== sa) continue;
    const k = normDivisi(n.divisi);
    const r = m.get(k) ?? { divisi: n.divisi, target: 0, realisasi: 0, ada: false };
    r.realisasi += n.nilai;
    m.set(k, r);
  }
  const rows = [...m.values()];
  return {
    ...jumlahTarget(rows.filter((r) => r.ada)),
    divisi: rows
      .sort((a, b) => Number(b.ada) - Number(a.ada) || b.target - a.target || b.realisasi - a.realisasi || a.divisi.localeCompare(b.divisi))
      .map(({ divisi, target, realisasi }) => ({ divisi, target, realisasi, persen: target > 0 ? Math.round((realisasi / target) * 100) : null })),
  };
}
