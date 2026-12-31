/** Jenis data master yang dikelola admin (kartu Data & Upload + submenu Master Data). Pure. */
import { normKode } from './billing';
import { kunciTarget, kunciTargetGT, kunciTargetToko } from './target';
import type { TipeData } from './parse';
import type { DataSet } from './types';
import type { ChannelUpload } from './upload';

export interface JenisData {
  /** Slug URL: /admin/master/:id */
  id: string;
  tipe: TipeData;
  /** Untuk Store/PJP: hanya segmen channel ini (GT/MT). */
  channel?: ChannelUpload;
  nama: string;
  /** Nama pendek untuk submenu. */
  menu: string;
  desc: string;
}

export const JENIS_DATA: JenisData[] = [
  { id: 'store-gt', tipe: 'master', channel: 'GT', nama: 'Data Store GT', menu: 'Store GT', desc: 'Toko GT: salesman, bill address 1–4, TUNAI/KREDIT, TOP, limit, RPP13, blokir. Toko MT tidak tersentuh.' },
  { id: 'store-mt', tipe: 'master', channel: 'MT', nama: 'Data Store MT', menu: 'Store MT', desc: 'Outlet MT: salesman, alamat, cust group. Toko GT tidak tersentuh.' },
  { id: 'pjp-gt', tipe: 'pjp', channel: 'GT', nama: 'Data PJP Sales GT', menu: 'PJP Sales GT', desc: 'Jadwal toko GT per minggu (1–4) + hari, berulang mengikuti kalender. PJP MT tidak tersentuh.' },
  { id: 'pjp-mt', tipe: 'pjp', channel: 'MT', nama: 'Data PJP Sales MT', menu: 'PJP Sales MT', desc: 'Jadwal outlet MT per minggu (1–4) + hari, berulang mengikuti kalender. PJP GT tidak tersentuh.' },
  { id: 'tagihan', tipe: 'rovi', nama: 'Data Tagihan (DI AWAL / ROVI)', menu: 'Tagihan (ROVI)', desc: 'AR awal: faktur, divisi (DNE/CBN/MRS/NPP), sisa tagihan per toko' },
  { id: 'sku', tipe: 'produk', nama: 'Data SKU', menu: 'SKU', desc: 'Kode SKU, nama (new material), principal, sub brand, harga dasar, status aktif' },
  { id: 'moq-gt', tipe: 'rules', nama: 'Data MOQ GT', menu: 'MOQ GT', desc: 'Satuan, MOQ per item (flag), isi per karton (CAR) — khusus GT' },
  { id: 'sku-listed-mt', tipe: 'msl', nama: 'Data SKU Listed per Store MT', menu: 'SKU Listed MT', desc: 'SKU yang wajib ada di outlet MT (status_listed YES/NO)' },
  { id: 'avg-order-mt', tipe: 'avgorder', nama: 'Data Avg Order MT', menu: 'Avg Order MT', desc: 'Rata-rata order per outlet MT per SKU (Pcs), tampil di bawah nama SKU saat input PO MT' },
  { id: 'target-sales-mt', tipe: 'target', nama: 'Data Target Sales MT', menu: 'Target Sales MT', desc: 'Target rupiah per SKU per customer group per bulan; berkurang oleh PO semua outlet MT di group itu' },
  { id: 'target-toko-mt', tipe: 'targettoko', nama: 'Data Target Toko MT', menu: 'Target Toko MT', desc: 'Target rupiah per outlet MT per SKU per bulan (angka jadi, mis. dari kontribusi SS rata-rata 5 bulan)' },
  { id: 'target-sales-gt', tipe: 'targetgt', nama: 'Data Target Sales GT', menu: 'Target Sales GT', desc: 'Target rupiah per salesman GT per principal per bulan' },
  { id: 'histori-gt', tipe: 'histori', nama: 'Data Historical Order Outlet GT', menu: 'Historical Order GT', desc: 'Pembelian toko per SKU (suggested order, last order, SKU Listed)' },
  { id: 'price', tipe: 'price', nama: 'Price List', menu: 'Price List', desc: 'Harga per SKU per channel (GT/MT; kosong = semua). Menggantikan harga Master SKU' },
  { id: 'price-excl-ppn', tipe: 'priceexcl', nama: 'Price List Exclude PPN', menu: 'Price List excl. PPN', desc: 'Harga per SKU sebelum PPN (per pcs), per channel (GT/MT; kosong = semua). Dipakai kartu Nilai excl. PPN' },
  { id: 'branch', tipe: 'branch', nama: 'Data Branch', menu: 'Data Branch', desc: 'Kode branch per salesman (satu branch banyak salesman). Mengisi kolom BRANCH di PO GT & MT dan Export ke ERP' },
  { id: 'isi-karton', tipe: 'isikarton', nama: 'Data Isi Karton', menu: 'Isi Karton', desc: 'Jumlah pcs per karton (CAR) per SKU, GT & MT. Acuan utama konversi CAR di upload SS, upload PO, dan input qty' },
  { id: 'sr', tipe: 'sr', nama: 'Data SR', menu: 'Data SR', desc: 'Principal yang dipegang tiap salesman MT (mis. SR COMBINE). SKU Listed, Historical PO & Achievement sales hanya untuk principal SR-nya' },
  { id: 'status-po', tipe: 'statuspo', nama: 'Status PO', menu: 'Status PO', desc: 'Laporan ERP (Service Level Report): Status SO, Order Rejection, POD Rejection per SKU. Tampil di langkah Historical PO kunjungan MT' },
];

export const jenisById = (id: string | undefined) => JENIS_DATA.find((j) => j.id === id);

const chMaster = (m: { channel?: string }): ChannelUpload => (String(m.channel ?? '').trim().toUpperCase() === 'MT' ? 'MT' : 'GT');

/** Indeks baris raw[tipe] yang termasuk jenis ini (segmen GT/MT untuk Store & PJP). */
export function indeksJenis(data: DataSet, j: JenisData): number[] {
  const rows = data[j.tipe] as unknown[];
  if (!j.channel) return rows.map((_, i) => i);
  if (j.tipe === 'master') return data.master.flatMap((m, i) => (chMaster(m) === j.channel ? [i] : []));
  const ch = new Map(data.master.map((m) => [normKode(m.kode_toko), chMaster(m)]));
  return data.pjp.flatMap((k, i) => ((ch.get(normKode(k.kode_toko)) ?? 'GT') === j.channel ? [i] : []));
}

/** Kunci unik baris (null = tidak dicek duplikat). */
export function kunciBaris(tipe: TipeData, r: Record<string, unknown>): string | null {
  const k = (v: unknown) => normKode(String(v ?? ''));
  switch (tipe) {
    case 'master':
      // Outlet MT boleh dipegang beberapa salesman: satu baris per toko + salesman. GT: satu salesman per toko.
      return String(r.channel ?? '').trim().toUpperCase() === 'MT' ? `${k(r.kode_toko)}|${k(r.kode_salesman)}` : k(r.kode_toko);
    case 'rovi':
      return String(r.no_faktur ?? '').trim().toUpperCase();
    case 'produk':
    case 'rules':
    case 'isikarton':
      return k(r.kode_sku);
    case 'statuspo':
      return `${k(r.kode_toko)}|${k(r.no_so)}|${k(r.no_po)}|${k(r.kode_sku)}|${String(r.tanggal ?? '')}`;
    case 'sr':
      return `${k(r.kode_salesman)}|${k(r.salesman)}|${k(r.principal)}`;
    case 'price':
    case 'priceexcl':
      return `${k(r.kode_sku)}|${String(r.channel ?? '').toUpperCase()}`;
    case 'msl':
    case 'avgorder':
      return `${k(r.kode_toko)}|${k(r.kode_sku)}`;
    case 'target':
      return kunciTarget(String(r.customer_group ?? ''), String(r.kode_sku ?? ''), String(r.periode ?? ''));
    case 'targetgt':
      return kunciTargetGT(String(r.kode_salesman ?? ''), String(r.divisi ?? ''), String(r.periode ?? ''));
    case 'targettoko':
      return kunciTargetToko(String(r.kode_toko ?? ''), String(r.kode_sku ?? ''), String(r.periode ?? ''));
    case 'branch':
      return k(r.kode_salesman);
    case 'pjp':
      return `${k(r.kode_salesman)}|${r.tanggal_kunjungan || `M${r.minggu}-${k(r.hari)}`}|${k(r.kode_toko)}`;
    default:
      return null;
  }
}

/** Pesan bila `baris` bentrok dengan baris lain (kecuali indeks `kecuali`). */
export function cekDuplikat(tipe: TipeData, rows: Record<string, unknown>[], baris: Record<string, unknown>, kecuali: number | null): string | null {
  const key = kunciBaris(tipe, baris);
  if (key === null) return null;
  const i = rows.findIndex((r, idx) => idx !== kecuali && kunciBaris(tipe, r) === key);
  if (i < 0) return null;
  const label: Partial<Record<TipeData, string>> = {
    master: String(baris.channel ?? '').trim().toUpperCase() === 'MT' ? 'Kombinasi toko + salesman' : 'Kode toko',
    rovi: 'No faktur',
    produk: 'Kode SKU',
    rules: 'Kode SKU',
    price: 'Kombinasi SKU + channel',
    priceexcl: 'Kombinasi SKU + channel',
    msl: 'Kombinasi toko + SKU',
    avgorder: 'Kombinasi toko + SKU',
    target: 'Kombinasi group + SKU + periode',
    targetgt: 'Kombinasi salesman + principal + periode',
    targettoko: 'Kombinasi toko + SKU + periode',
    pjp: 'Kunjungan salesman + jadwal + toko',
    branch: 'Kode salesman',
    isikarton: 'Kode SKU',
    sr: 'Kombinasi salesman + principal',
    statuspo: 'Kombinasi toko + SO/PO + SKU + tanggal',
  };
  return `${label[tipe] ?? 'Data'} sudah ada (baris ${i + 1}).`;
}

/** Terapkan edit (indeks), tambah (null) atau hapus (baris null) pada salinan rows. */
export function terapkan<T>(rows: T[], indeks: number | null, baris: T | null): T[] {
  const out = [...rows];
  if (indeks === null) {
    if (baris) out.push(baris);
  } else if (baris) out[indeks] = baris;
  else out.splice(indeks, 1);
  return out;
}
