/**
 * Menu Purchase Order: histori, suggested order, validasi MOQ, satuan karton, price list, limit kredit & blokir.
 */
import { addDays, diffDays, type ISODate } from './dates';
import { normKode } from './billing';
import { formatRupiah } from './format';
import type { AvgOrder, HistoriSales, ItemPO, MasterToko, OrderRule, PriceList, Produk, PurchaseOrder } from './types';

export interface ProdukLengkap extends Produk {
  satuan: string;
  moq: number;
  /** Isi per karton (CAR) dalam satuan dasar; 1 = tidak ada konversi karton. */
  isi_karton: number;
  /** Ada baris di Data MOQ GT untuk SKU ini (false = MOQ belum diatur admin, dianggap 1). */
  punyaMoq?: boolean;
}

export type ChannelHarga = 'GT' | 'MT';

/**
 * Isi per karton yang tertulis di nama SKU: "24×108gr" → 24, "1×18×180 g" → 18, "1X48" → 48.
 * Pola lain (mis. "12x6x40 gr") ambigu → null; isinya harus diisi lewat Data MOQ GT.
 */
export function isiDariNama(nama: string | undefined): number | null {
  const m = /\d+(?:[.,]\d+)?(?:\s*[x×]\s*\d+(?:[.,]\d+)?)+/i.exec(nama ?? '');
  if (!m) return null;
  const angka = m[0].split(/[x×]/i).map((a) => Number(a.trim().replace(',', '.')));
  const berat = /^\s*(kg|gram|gr|g|ml|ltr|lt|l|cc)\b/i.test(nama!.slice(m.index + m[0].length));
  let isi: number | null = null;
  if (angka.length === 3 && angka[0] === 1) isi = angka[1];
  else if (angka.length === 2 && berat) isi = angka[0];
  else if (angka.length === 2 && angka[0] === 1) isi = angka[1];
  return isi !== null && Number.isInteger(isi) && isi > 1 ? isi : null;
}

/**
 * Gabung Master SKU + Order Rules + Price List.
 * - SKU tanpa rule → MOQ 1, satuan "Pcs".
 * - Isi karton = Data Isi Karton → rule (MOQ GT) → tertulis di nama SKU (isiDariNama) → 1.
 * - Nama = kolom new_material bila ada.
 * - Harga = Price List untuk channel tsb → Price List tanpa channel → harga Master SKU.
 */
export function gabungProduk(
  produk: readonly Produk[],
  rules: readonly OrderRule[],
  price: readonly PriceList[] = [],
  channel: ChannelHarga = 'GT',
  isiKarton: readonly { kode_sku: string; isi_karton: number }[] = [],
): ProdukLengkap[] {
  const r = new Map(rules.map((x) => [normKode(x.kode_sku), x]));
  const isi = new Map(isiKarton.filter((x) => x.isi_karton >= 1).map((x) => [normKode(x.kode_sku), x.isi_karton]));
  const hargaCh = new Map<string, number>();
  const hargaUmum = new Map<string, number>();
  for (const x of price) {
    const k = normKode(x.kode_sku);
    if (!x.channel) hargaUmum.set(k, x.harga);
    else if (x.channel === channel) hargaCh.set(k, x.harga);
  }
  return produk.map((p) => {
    const kode = normKode(p.kode_sku);
    const rule = r.get(kode);
    return {
      ...p,
      kode_sku: kode,
      nama_sku: p.new_material?.trim() || p.nama_sku,
      harga: hargaCh.get(kode) ?? hargaUmum.get(kode) ?? p.harga,
      satuan: rule?.satuan ?? 'Pcs',
      moq: Math.max(1, rule?.moq ?? 1),
      isi_karton: Math.max(1, isi.get(kode) ?? rule?.isi_karton ?? isiDariNama(p.new_material) ?? isiDariNama(p.nama_sku) ?? 1),
      punyaMoq: !!rule,
    };
  });
}

export interface OpsiQty {
  /** MT tidak memakai ketentuan MOQ (file order rules hanya untuk GT). */
  channel?: ChannelHarga;
}

/** Pesan error item; null = valid. qty 0 = tidak dipesan (valid). MOQ TIDAK memblokir (lihat catatanMoq). */
export function validasiQty(qty: number, _p?: unknown, _opsi: OpsiQty = {}): string | null {
  if (!Number.isInteger(qty) || qty < 0) return 'Qty harus bilangan bulat ≥ 0.';
  return null;
}

/**
 * GT: MOQ hanya informasi/flag — qty diinput manual per satuan dan tetap boleh disubmit.
 * Mengembalikan catatan bila qty > 0 di bawah MOQ; null bila tidak perlu catatan (atau MT).
 */
export function catatanMoq(qty: number, p: Pick<ProdukLengkap, 'moq' | 'satuan' | 'punyaMoq'>, opsi: OpsiQty = {}): string | null {
  if (opsi.channel === 'MT' || p.punyaMoq === false || qty <= 0 || qty >= p.moq) return null;
  return `Di bawah min. order ${p.moq} ${p.satuan}/item (catatan)`;
}

/** "2 CAR (48 Pcs)" bila qty pas kelipatan karton; selain itu "12 Pcs". */
export function formatQty(qty: number, p: Pick<ProdukLengkap, 'satuan' | 'isi_karton'>): string {
  if (p.isi_karton > 1 && qty >= p.isi_karton && qty % p.isi_karton === 0) return `${qty / p.isi_karton} CAR (${qty} ${p.satuan})`;
  return `${qty} ${p.satuan}`;
}

/** Versi pendek untuk tombol: "2 CAR" / "12 Pcs". */
export function formatQtySingkat(qty: number, p: Pick<ProdukLengkap, 'satuan' | 'isi_karton'>): string {
  if (p.isi_karton > 1 && qty >= p.isi_karton && qty % p.isi_karton === 0) return `${qty / p.isi_karton} CAR`;
  return `${qty} ${p.satuan}`;
}

/** Label MOQ untuk GT: "Min. 12 Pcs/item". null bila MOQ belum diatur admin (jangan tampilkan "Min. 1" palsu). */
export const labelMoq = (p: Pick<ProdukLengkap, 'moq' | 'satuan' | 'punyaMoq'>): string | null =>
  p.punyaMoq === false ? null : `Min. ${p.moq} ${p.satuan}/item`;

/** SKU di Master SKU yang belum punya baris di Data MOQ GT. */
export function skuTanpaMoq(produk: readonly { kode_sku: string; nama_sku: string; new_material?: string }[], rules: readonly { kode_sku: string }[]) {
  const ada = new Set(rules.map((r) => normKode(r.kode_sku)));
  return produk.filter((p) => !ada.has(normKode(p.kode_sku)));
}

/** Index Avg Order MT: "toko|sku" → qty (Pcs). */
export function indexAvgOrder(rows: readonly AvgOrder[]): Map<string, number> {
  return new Map(rows.map((r) => [`${normKode(r.kode_toko)}|${normKode(r.kode_sku)}`, r.avg_order]));
}

export interface HistoriSku {
  kode_sku: string;
  totalQty: number;
  jumlahOrder: number;
  terakhir: ISODate;
  /** Qty pada order terakhir. */
  qtyTerakhir: number;
  /** Qty per bulan, 6 bulan terakhir (index 0 = paling lama). */
  perBulan: number[];
}

/** Ringkasan histori pembelian toko dalam 6 bulan (180 hari) sebelum D. */
export function historiToko(histori: readonly HistoriSales[], kodeToko: string, D: ISODate): HistoriSku[] {
  const kode = normKode(kodeToko);
  const mulai = addDays(D, -180);
  const map = new Map<string, HistoriSku>();
  for (const h of histori) {
    if (normKode(h.kode_toko) !== kode) continue;
    if (h.tanggal_po >= D || h.tanggal_po < mulai) continue;
    const sku = normKode(h.kode_sku);
    let s = map.get(sku);
    if (!s) map.set(sku, (s = { kode_sku: sku, totalQty: 0, jumlahOrder: 0, terakhir: h.tanggal_po, qtyTerakhir: h.qty, perBulan: [0, 0, 0, 0, 0, 0] }));
    s.totalQty += h.qty;
    s.jumlahOrder++;
    if (h.tanggal_po > s.terakhir) {
      s.terakhir = h.tanggal_po;
      s.qtyTerakhir = h.qty;
    } else if (h.tanggal_po === s.terakhir && s.jumlahOrder > 1) s.qtyTerakhir += h.qty;
    const idx = 5 - Math.min(5, Math.floor(diffDays(D, h.tanggal_po) / 30));
    s.perBulan[idx] += h.qty;
  }
  return [...map.values()].sort((a, b) => b.terakhir.localeCompare(a.terakhir) || a.kode_sku.localeCompare(b.kode_sku));
}

export interface Saran {
  qty: number;
  /** Dasar perhitungan. */
  basis: '3 bulan' | '6 bulan' | null;
  rataBulanan: number;
}

/**
 * Suggested order = rata-rata qty/bulan dalam 3 bulan terakhir (fallback 6 bulan),
 * dibulatkan ke atas (tidak dipaksa ke MOQ — MOQ hanya catatan).
 */
export function suggestedQty(h: HistoriSku | undefined, _p?: Pick<ProdukLengkap, 'moq'>): Saran {
  if (!h) return { qty: 0, basis: null, rataBulanan: 0 };
  const tiga = h.perBulan.slice(3).reduce((a, b) => a + b, 0);
  if (tiga > 0) {
    const rata = tiga / 3;
    return { qty: Math.ceil(rata), basis: '3 bulan', rataBulanan: Math.round(rata * 10) / 10 };
  }
  if (h.totalQty > 0) {
    const rata = h.totalQty / 6;
    return { qty: Math.ceil(rata), basis: '6 bulan', rataBulanan: Math.round(rata * 10) / 10 };
  }
  return { qty: 0, basis: null, rataBulanan: 0 };
}

/** Buat item PO dari keranjang {kode_sku: qty}. Qty 0 diabaikan. */
export function buatItems(keranjang: Record<string, number>, produk: readonly ProdukLengkap[]): ItemPO[] {
  const byKode = new Map(produk.map((p) => [p.kode_sku, p]));
  const items: ItemPO[] = [];
  for (const [kode, qty] of Object.entries(keranjang)) {
    const p = byKode.get(normKode(kode));
    if (!p || qty <= 0) continue;
    items.push({ kode_sku: p.kode_sku, nama_sku: p.nama_sku, divisi: p.divisi, satuan: p.satuan, qty, harga: p.harga, subtotal: qty * p.harga, isi_karton: p.isi_karton });
  }
  return items.sort((a, b) => a.divisi.localeCompare(b.divisi) || a.nama_sku.localeCompare(b.nama_sku));
}

export const totalItems = (items: readonly ItemPO[]) => items.reduce((s, i) => s + i.subtotal, 0);

export interface CekKredit {
  /** null = tanpa limit (TUNAI / MT / limit kosong). */
  sisaLimit: number | null;
  /** Peringatan non-blocking, mis. toko diblokir → PO berpotensi tidak release. */
  peringatan: string | null;
}

export const PERINGATAN_BLOKIR = 'PO berpotensi tidak release. Selesaikan tagihan atau hubungi admin.';

export interface OpsiKredit {
  /** MT tidak memakai aturan limit kredit maupun blokir. */
  channel?: 'GT' | 'MT';
}

/**
 * Tidak pernah memblokir submit (yang memblokir hanya faktur overdue, lihat fakturOverdueTertahan).
 * GT KREDIT: outstanding + total PO > limit, atau toko diblokir → peringatan "berpotensi tidak release".
 * GT TUNAI / MT: tanpa limit.
 */
export function cekKredit(
  outlet: Pick<MasterToko, 'status_blokir' | 'limit_kredit' | 'tipe_bayar'> | undefined,
  outstanding: number,
  totalPO: number,
  opsi: OpsiKredit = {},
): CekKredit {
  if (opsi.channel === 'MT') return { sisaLimit: null, peringatan: null };
  const peringatan = outlet?.status_blokir ? PERINGATAN_BLOKIR : null;
  const limit = outlet?.limit_kredit;
  if (outlet?.tipe_bayar === 'TUNAI' || limit === undefined || limit === null) return { sisaLimit: null, peringatan };
  const sisa = limit - outstanding;
  if (totalPO > sisa) return { sisaLimit: sisa, peringatan: `Melebihi limit kredit. Sisa limit ${formatRupiah(Math.max(0, sisa))}. ${PERINGATAN_BLOKIR}` };
  return { sisaLimit: sisa, peringatan };
}

/** "Biasa order ±4 Pcs/bulan" (dibulatkan ke atas, tanpa desimal). */
export function teksBiasaOrder(s: Pick<Saran, 'rataBulanan'>, satuan: string): string | null {
  if (!s.rataBulanan) return null;
  return `Biasa order ±${Math.max(1, Math.ceil(s.rataBulanan))} ${satuan}/bulan`;
}

export interface ValidasiPO {
  items: ItemPO[];
  total: number;
  errorItem: Record<string, string>;
  /** GT: item di bawah MOQ — flag/catatan saja, tidak memblokir submit. */
  catatanItem: Record<string, string>;
  kredit: CekKredit;
  bolehSubmit: boolean;
}

export function validasiPO(
  keranjang: Record<string, number>,
  produk: readonly ProdukLengkap[],
  outlet: Pick<MasterToko, 'status_blokir' | 'limit_kredit' | 'tipe_bayar'> | undefined,
  outstanding: number,
  opsi: OpsiKredit = {},
): ValidasiPO {
  const byKode = new Map(produk.map((p) => [p.kode_sku, p]));
  const errorItem: Record<string, string> = {};
  const catatanItem: Record<string, string> = {};
  for (const [kode, qty] of Object.entries(keranjang)) {
    const p = byKode.get(normKode(kode));
    if (!p) continue;
    const e = validasiQty(qty);
    if (e) errorItem[p.kode_sku] = e;
    const c = catatanMoq(qty, p, { channel: opsi.channel });
    if (c) catatanItem[p.kode_sku] = c;
  }
  const items = buatItems(keranjang, produk);
  const total = totalItems(items);
  const kredit = cekKredit(outlet, outstanding, total, opsi);
  return { items, total, errorItem, catatanItem, kredit, bolehSubmit: items.length > 0 && !Object.keys(errorItem).length };
}

/**
 * Total Item: tiap baris SKU di PO yang qty-nya memenuhi MOQ dihitung 1 item.
 * SKU di bawah MOQ tidak dihitung. MT & SKU tanpa MOQ: qty > 0 sudah dihitung.
 */
export function itemMemenuhiMoq(item: Pick<ItemPO, 'kode_sku' | 'qty'>, produk: ReadonlyMap<string, Pick<ProdukLengkap, 'moq' | 'punyaMoq'>>, channel: 'GT' | 'MT' = 'GT'): boolean {
  if (item.qty <= 0) return false;
  if (channel === 'MT') return true;
  const p = produk.get(item.kode_sku);
  if (!p || p.punyaMoq === false) return true;
  return item.qty >= p.moq;
}

export interface RingkasanPO {
  /** EC: pasangan toko + tanggal yang kunjungannya selesai atau punya PO. */
  ec: number;
  totalItem: number;
  /** Total Item ÷ EC (0 bila EC 0). */
  itemPerEc: number;
  nilai: number;
}

/** Kunci "tanggal|toko" yang dihitung EC = 1: ada PO. Kunjungan selesai tanpa PO bukan EC (masuk Call, lihat visit.ts). */
export const kunciEc = (po: readonly { kode_toko: string; tanggal?: string }[]): Set<string> => new Set(po.map((p) => `${p.tanggal ?? ''}|${normKode(p.kode_toko)}`));

export function ringkasPO(
  po: readonly (Pick<PurchaseOrder, 'kode_toko' | 'items' | 'total'> & { tanggal?: string })[],
  produk: ReadonlyMap<string, Pick<ProdukLengkap, 'moq' | 'punyaMoq'>>,
  channelToko: (kodeToko: string) => 'GT' | 'MT' = () => 'GT',
): RingkasanPO {
  let totalItem = 0;
  let nilai = 0;
  for (const p of po) {
    nilai += p.total;
    const ch = channelToko(p.kode_toko);
    for (const i of p.items) if (itemMemenuhiMoq(i, produk, ch)) totalItem++;
  }
  const ec = kunciEc(po).size;
  return { ec, totalItem, itemPerEc: ec ? Math.round((totalItem / ec) * 100) / 100 : 0, nilai };
}
