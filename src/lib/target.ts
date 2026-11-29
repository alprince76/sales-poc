/**
 * Target Sales MT: target rupiah per SKU per customer group per bulan.
 * PO terkirim di outlet mana pun dalam satu group mengurangi sisa target semua outlet group itu.
 */
import { normKode } from './billing';
import type { ISODate } from './dates';
import type { MasterToko, PurchaseOrder, RealisasiRow, TargetSales } from './types';

/** Nama group dicocokkan tanpa peduli huruf besar/kecil dan spasi ganda. */
export const normGroup = (g: string | null | undefined) => String(g ?? '').trim().replace(/\s+/g, ' ').toUpperCase();

export const bulanDari = (d: ISODate) => d.slice(0, 7);

export const kunciTarget = (group: string, sku: string, bulan: string) => `${normGroup(group)}|${normKode(sku)}|${bulan}`;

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
      target: t.target_sales,
      realisasi: real,
      sisa: Math.max(0, t.target_sales - real),
      persen: t.target_sales > 0 ? Math.round((real / t.target_sales) * 100) : 100,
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
