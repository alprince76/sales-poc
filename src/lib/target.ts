/**
 * Target Sales MT: target rupiah per SKU per customer group per bulan.
 * PO terkirim di outlet mana pun dalam satu group mengurangi sisa target semua outlet group itu.
 */
import { normKode } from './billing';
import type { ISODate } from './dates';
import type { MasterToko, PurchaseOrder, RealisasiRow, TargetGT, TargetSales, TargetToko } from './types';

/** Nama group dicocokkan tanpa peduli huruf besar/kecil dan spasi ganda. */
export const normGroup = (g: string | null | undefined) => String(g ?? '').trim().replace(/\s+/g, ' ').toUpperCase();

/** Singkatan nama group di file → nama lengkapnya. Hanya yang sudah dikonfirmasi; singkatan lain tidak ditebak. */
const SINGKATAN_GROUP: Record<string, string> = { DKT: 'DAKOTA', CJRH: 'CIJERAH' };

/** Kunci pencocokan customer group: "BORMA DKT" = "Borma Dakota". */
export const kunciGroup = (g: string | null | undefined) =>
  normGroup(g)
    .split(' ')
    .map((k) => SINGKATAN_GROUP[k] ?? k)
    .join(' ');

/** Nama principal: tanpa beda huruf besar/kecil, spasi ganda, dan awalan "CP " ("Pringles" = "CP PRINGLES"). */
export const normDivisi = (d: string | null | undefined) => normGroup(d).replace(/^CP\s+/, '');

export const bulanDari = (d: ISODate) => d.slice(0, 7);

export const kunciTarget = (group: string, sku: string, bulan: string) => `${kunciGroup(group)}|${normKode(sku)}|${bulan}`;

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
  /** Nama customer group toko seperti tertulis di Store MT. */
  group: (kodeToko: string) => string | null;
  /** Group toko punya target (SKU apa pun) di bulan itu. */
  adaTarget: (kodeToko: string, bulan: string) => boolean;
  /** Bulan ini: group bertarget yang tidak punya toko, dan group toko yang tidak punya target. */
  tidakCocok: (bulan: string) => { tanpaToko: string[]; tanpaTarget: string[] };
}

/** Customer group per toko MT. Baris toko dengan group berbeda-beda: yang terbanyak; seri = baris pertama. */
export function groupPerToko(master: readonly MasterToko[]): Map<string, { kunci: string; nama: string }> {
  const suara = new Map<string, Map<string, { nama: string; n: number }>>();
  for (const m of master) {
    const kunci = kunciGroup(m.cust_group);
    if (m.channel !== 'MT' || !kunci) continue;
    const toko = normKode(m.kode_toko);
    let s = suara.get(toko);
    if (!s) suara.set(toko, (s = new Map()));
    const g = s.get(kunci);
    if (g) g.n++;
    else s.set(kunci, { nama: m.cust_group!.trim(), n: 1 });
  }
  return new Map([...suara].map(([toko, s]) => {
    const [kunci, g] = [...s].reduce((a, b) => (b[1].n > a[1].n ? b : a));
    return [toko, { kunci, nama: g.nama }];
  }));
}

export function indexTargetSales(targets: readonly TargetSales[], master: readonly MasterToko[], realisasi: readonly RealisasiRow[]): IndexTargetSales {
  const groupToko = groupPerToko(master);
  const bertarget = new Set(targets.map((t) => `${kunciGroup(t.customer_group)}|${t.periode}`));

  const total = new Map<string, number>();
  for (const r of realisasi) {
    const g = groupToko.get(normKode(r.kode_toko));
    if (!g) continue;
    const k = kunciTarget(g.kunci, r.kode_sku, r.bulan);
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
      const k = kunciTarget(g.kunci, kodeSku, bulan);
      const t = idx.get(k);
      return t ? hitung(k, t) : null;
    },
    laporan(bulan) {
      return [...idx]
        .filter(([, t]) => t.periode === bulan)
        .map(([k, t]) => hitung(k, t))
        .sort((a, b) => a.group.localeCompare(b.group) || a.kode_sku.localeCompare(b.kode_sku));
    },
    group: (kodeToko) => groupToko.get(normKode(kodeToko))?.nama ?? null,
    adaTarget(kodeToko, bulan) {
      const g = groupToko.get(normKode(kodeToko));
      return !!g && bertarget.has(`${g.kunci}|${bulan}`);
    },
    tidakCocok(bulan) {
      const toko = new Map([...groupToko.values()].map((g) => [g.kunci, g.nama]));
      const target = new Map(targets.filter((t) => t.periode === bulan).map((t) => [kunciGroup(t.customer_group), t.customer_group.trim()]));
      const selisih = (a: Map<string, string>, b: Map<string, string>) => [...a].filter(([k]) => !b.has(k)).map(([, nama]) => nama).sort();
      return { tanpaToko: selisih(target, toko), tanpaTarget: selisih(toko, target) };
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
  /** Diisi → pencapaian per principal bisa dirinci per SKU. */
  kode_sku?: string;
}

export interface NilaiSku {
  kode_sku: string;
  nilai: number;
}

export interface TargetDivisi {
  divisi: string;
  target: number;
  realisasi: number;
  persen: number | null;
  /** Nilai per SKU, terbesar di atas; jumlahnya = realisasi. */
  sku: NilaiSku[];
}

/** Total hanya menghitung principal yang punya target, supaya pencapaian tidak terangkat penjualan principal lain. */
export interface PencapaianGT extends TotalTarget {
  /** Semua principal bertarget atau punya penjualan; yang bertarget di atas. */
  divisi: TargetDivisi[];
}

/** Nilai PO per salesman + principal. */
export const nilaiDariPO = (po: readonly PurchaseOrder[]): NilaiGT[] => po.flatMap((p) => p.items.map((i) => ({ kode_salesman: p.kode_salesman, divisi: i.divisi, kode_sku: normKode(i.kode_sku), nilai: i.subtotal })));

/** Pencapaian satu bulan. `sales` null = gabungan semua salesman di `targets`/`nilai`. */
export function pencapaianGT(targets: readonly TargetGT[], nilai: readonly NilaiGT[], bulan: string, sales: string | null = null): PencapaianGT {
  const sa = sales === null ? null : normKode(sales);
  const m = new Map<string, { divisi: string; target: number; realisasi: number; ada: boolean; sku: Map<string, number> }>();
  for (const t of targets) {
    if (t.periode !== bulan || (sa !== null && normKode(t.kode_salesman) !== sa)) continue;
    const k = normDivisi(t.divisi);
    const r = m.get(k) ?? { divisi: t.divisi.trim(), target: 0, realisasi: 0, ada: true, sku: new Map() };
    r.target += t.target_sales;
    m.set(k, r);
  }
  for (const n of nilai) {
    if (sa !== null && normKode(n.kode_salesman) !== sa) continue;
    const k = normDivisi(n.divisi);
    const r = m.get(k) ?? { divisi: n.divisi, target: 0, realisasi: 0, ada: false, sku: new Map() };
    r.realisasi += n.nilai;
    if (n.kode_sku) r.sku.set(n.kode_sku, (r.sku.get(n.kode_sku) ?? 0) + n.nilai);
    m.set(k, r);
  }
  const rows = [...m.values()];
  return {
    ...jumlahTarget(rows.filter((r) => r.ada)),
    divisi: rows
      .sort((a, b) => Number(b.ada) - Number(a.ada) || b.target - a.target || b.realisasi - a.realisasi || a.divisi.localeCompare(b.divisi))
      .map(({ divisi, target, realisasi, sku }) => ({
        divisi,
        target,
        realisasi,
        persen: target > 0 ? Math.round((realisasi / target) * 100) : null,
        sku: [...sku].map(([kode_sku, nilai]) => ({ kode_sku, nilai })).sort((a, b) => b.nilai - a.nilai || a.kode_sku.localeCompare(b.kode_sku)),
      })),
  };
}
