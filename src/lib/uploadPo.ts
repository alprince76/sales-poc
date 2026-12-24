/**
 * Upload PO dari Excel (aplikasi sales):
 * - GT dan MT banyak toko: satu file berisi PO banyak toko → dikelompokkan per toko + tanggal → 1 PO per toko.
 * - MT per toko: satu file untuk toko yang sedang dibuka → mengisi keranjang PO toko itu.
 * Harga selalu mengikuti harga SKU di aplikasi (sama dengan input manual).
 */
import * as XLSX from 'xlsx';
import { normKode } from './billing';
import { normalizeDate, type ISODate } from './dates';
import { cekKredit, validasiPO, type ProdukLengkap } from './order';
import { normHeader, parseInt0 } from './parse';
import type { ItemPO, MasterToko } from './types';

export type ChannelPo = 'GT' | 'MT';

export const ALIAS_PO: Record<'kode_toko' | 'nama_toko' | 'kode_sku' | 'qty' | 'satuan' | 'tanggal', string[]> = {
  kode_toko: ['kode_toko', 'kode_outlet', 'no_outlet', 'kd_outlet', 'cust_code', 'cust_code1', 'kode_customer'],
  nama_toko: ['nama_toko', 'nama_outlet', 'nama_customer', 'nama', 'toko', 'outlet', 'customer', 'outlet_name', 'customer_name'],
  kode_sku: ['kode_sku', 'sku', 'kode_material', 'material', 'kode_barang', 'item_code', 'kode_produk', 'kode_item'],
  qty: ['qty', 'quantity', 'jumlah', 'qty_order', 'order', 'qty_pcs', 'pcs'],
  satuan: ['satuan', 'uom', 'unit'],
  tanggal: ['tanggal', 'tgl', 'tanggal_po', 'tgl_po', 'tanggal_order', 'order_date', 'date'],
};

export interface ErrorPo {
  baris: number;
  alasan: string;
}
export interface GrupPo {
  kode_toko: string;
  nama_toko: string;
  tanggal: ISODate;
  items: ItemPO[];
  total: number;
  /** Tidak bisa disubmit. Faktur overdue tidak lagi menolak (hanya peringatan), jadi saat ini selalu null. */
  ditolak: string | null;
  /** GT: lewat limit kredit / toko diblokir → PO ditandai berpotensi tidak release. */
  tidakRelease: boolean;
  /** Toko ini sudah punya PO di tanggal yang sama (upload ulang file yang sama bisa membuat PO dobel). */
  sudahPo: boolean;
  peringatan: string[];
}

export const kunciGrup = (g: Pick<GrupPo, 'kode_toko' | 'tanggal'>) => `${g.kode_toko}|${g.tanggal}`;

/** Toko yang tercentang otomatis: bisa disubmit dan belum punya PO di tanggal yang sama. */
export function pilihAwal(grup: readonly GrupPo[]): Set<string> {
  return new Set(grup.filter((g) => !g.ditolak && g.items.length > 0 && !g.sudahPo).map(kunciGrup));
}
export interface HasilPo {
  kolomHilang: string[];
  grup: GrupPo[];
  error: ErrorPo[];
  totalBaris: number;
  /** Baris judul/total/kosong yang dilewati. */
  dilewati: number;
}

export interface KonteksPo {
  channel: ChannelPo;
  kodeSalesman: string;
  /** Tanggal default (tanggal yang sedang dipilih di aplikasi). */
  D: ISODate;
  produk: readonly ProdukLengkap[];
  master: readonly MasterToko[];
  /** Kode toko yang boleh (coverage salesman: Master + PJP). */
  tokoBoleh: ReadonlySet<string>;
  /** GT: no faktur overdue berstatus Partially Paid / Tidak Bayar di tanggal itu (menahan PO). */
  tertahan?: (kodeToko: string, tanggal: ISODate) => readonly string[];
  /** Sisa tagihan per toko (untuk cek limit kredit GT). */
  outstanding?: (kodeToko: string) => number;
  /** Toko yang sudah punya PO di tanggal itu (peringatan saja). */
  sudahPo?: (kodeToko: string, tanggal: ISODate) => boolean;
  /** MT: semua baris untuk toko ini (kolom kode_toko diabaikan). */
  tokoTetap?: string;
}

/** Cari baris header (30 baris pertama) yang paling banyak cocok dengan alias. */
export function petaHeader<K extends string>(aoa: unknown[][], alias: Record<K, string[]>): { i: number; pos: Partial<Record<K, number>> } {
  let terbaik = { i: 0, pos: {} as Partial<Record<K, number>>, skor: -1 };
  for (let i = 0; i < Math.min(aoa.length, 30); i++) {
    const pos: Partial<Record<K, number>> = {};
    (aoa[i] ?? []).forEach((h, j) => {
      const n = normHeader(h);
      for (const [k, al] of Object.entries(alias) as [K, string[]][]) if (pos[k] === undefined && al.includes(n)) pos[k] = j;
    });
    const skor = Object.keys(pos).length;
    if (skor > terbaik.skor) terbaik = { i, pos, skor };
  }
  return terbaik;
}

/** Nama toko dibandingkan tanpa beda huruf besar/kecil, spasi ganda, dan tanda baca. */
export const normNama = (s: unknown) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();

/** Peta nama toko ternormalisasi → kode toko (hanya toko dalam coverage salesman). */
export function petaNamaToko(master: readonly MasterToko[], boleh: ReadonlySet<string>): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const m of master) {
    const kode = normKode(m.kode_toko);
    const nama = normNama(m.nama_toko);
    if (!nama || !boleh.has(kode)) continue;
    if (!out.has(nama)) out.set(nama, new Set());
    out.get(nama)!.add(kode);
  }
  return out;
}

export const isKosong = (v: unknown) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');

/** Kenali toko dari kode, lalu nama (isi kolom nama kadang berupa kode). `sumber` = tempat toko seharusnya terdaftar. */
export function cariToko(kodeIsi: unknown, namaIsi0: unknown, boleh: ReadonlySet<string>, namaKeKode: Map<string, Set<string>>, sumber = 'toko Anda'): { kode: string; alasan: string | null } {
  const namaIsi = String(namaIsi0 ?? '').trim();
  const kode = normKode(String(kodeIsi ?? '')) || (boleh.has(normKode(namaIsi)) ? normKode(namaIsi) : '');
  if (kode && boleh.has(kode)) return { kode, alasan: null };
  if (namaIsi) {
    // Acuan nama toko (kode tiap akun bisa beda): cocokkan ke toko yang boleh.
    const kandidat = [...(namaKeKode.get(normNama(namaIsi)) ?? [])];
    if (kandidat.length === 1) return { kode: kandidat[0], alasan: null };
    if (kandidat.length > 1) return { kode, alasan: `Nama toko "${namaIsi}" ada lebih dari satu; tambahkan kolom kode_toko` };
    const kata = normNama(namaIsi).split(' ').filter((w) => w.length > 2);
    const mirip = [...namaKeKode.keys()].filter((n) => kata.length && kata.every((w) => n.includes(w))).slice(0, 3);
    return { kode, alasan: `Toko "${namaIsi}" tidak ditemukan di ${sumber}${mirip.length ? `. Mungkin: ${mirip.join(', ')}` : ''}` };
  }
  if (!kode) return { kode, alasan: 'Nama toko kosong' };
  return { kode, alasan: sumber === 'toko Anda' ? `Toko ${kode} bukan toko Anda (tidak ada di coverage salesman)` : `Toko ${kode} tidak ada di ${sumber}` };
}

/** Qty karton (CAR/CTN/…) → satuan dasar. */
export function keSatuanDasar(qty: number, satuan: unknown, p: Pick<ProdukLengkap, 'kode_sku' | 'satuan' | 'isi_karton'>): { qty: number; alasan: string | null } {
  if (!['CAR', 'CTN', 'KARTON', 'DUS', 'BOX'].includes(String(satuan ?? '').trim().toUpperCase())) return { qty, alasan: null };
  if (p.isi_karton > 1) return { qty: qty * p.isi_karton, alasan: null };
  return { qty, alasan: `Isi per karton SKU ${normKode(p.kode_sku)} belum diketahui; tulis qty dalam ${p.satuan}` };
}

export function bacaFilePo(ws: XLSX.WorkSheet, ctx: KonteksPo): HasilPo {
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: null, blankrows: true });
  const awal = XLSX.utils.decode_range(ws['!ref'] ?? 'A1').s.r + 1;
  const { i: iHeader, pos } = petaHeader(aoa, ALIAS_PO);
  const wajib: (keyof typeof ALIAS_PO)[] = ctx.tokoTetap ? ['kode_sku', 'qty'] : ['kode_sku', 'qty'];
  const kolomHilang: string[] = wajib.filter((k) => pos[k] === undefined);
  // Toko dikenali dari nama_toko atau kode_toko (salah satu cukup).
  if (!ctx.tokoTetap && pos.nama_toko === undefined && pos.kode_toko === undefined) kolomHilang.unshift('nama_toko');
  if (kolomHilang.length) return { kolomHilang, grup: [], error: [], totalBaris: 0, dilewati: 0 };

  const byKode = new Map(ctx.produk.map((p) => [normKode(p.kode_sku), p]));
  const masterIdx = new Map(ctx.master.map((m) => [normKode(m.kode_toko), m]));
  const namaKeKode = petaNamaToko(ctx.master, ctx.tokoBoleh);
  const error: ErrorPo[] = [];
  // toko|tanggal → (sku → qty)
  const kel = new Map<string, { kode_toko: string; tanggal: ISODate; qty: Map<string, number> }>();
  let totalBaris = 0;
  let dilewati = 0;

  for (let r = iHeader + 1; r < aoa.length; r++) {
    const v = aoa[r] ?? [];
    const baris = awal + r;
    const sel = (k: keyof typeof ALIAS_PO) => (pos[k] === undefined ? null : v[pos[k]!]);
    if (v.every(isKosong)) continue;
    // Baris TOTAL / subtotal: tanpa SKU (dan tanpa toko untuk banyak toko) → dilewati.
    if (isKosong(sel('kode_sku')) && (ctx.tokoTetap || (isKosong(sel('kode_toko')) && isKosong(sel('nama_toko'))))) {
      dilewati++;
      continue;
    }
    totalBaris++;
    const alasan: string[] = [];
    const toko = ctx.tokoTetap ? { kode: normKode(ctx.tokoTetap), alasan: null } : cariToko(sel('kode_toko'), sel('nama_toko'), ctx.tokoBoleh, namaKeKode);
    const kodeToko = toko.kode;
    if (toko.alasan) alasan.push(toko.alasan);
    const kodeSku = normKode(String(sel('kode_sku') ?? ''));
    const p = byKode.get(kodeSku);
    if (!kodeSku) alasan.push('Kode SKU kosong');
    else if (!p) alasan.push(`SKU ${kodeSku} tidak ada di Master SKU`);
    else if (p.status_aktif === false) alasan.push(`SKU ${kodeSku} tidak aktif`);
    let qty = parseInt0(sel('qty'));
    if (qty === null) alasan.push(`Qty harus angka, bukan "${String(sel('qty') ?? '')}"`);
    else if (qty <= 0) alasan.push('Qty harus lebih dari 0');
    if (qty !== null && p) {
      const q = keSatuanDasar(qty, sel('satuan'), p);
      if (q.alasan) alasan.push(q.alasan);
      else qty = q.qty;
    }
    let tanggal = ctx.D;
    if (!isKosong(sel('tanggal'))) {
      const t = normalizeDate(sel('tanggal'));
      if (t) tanggal = t;
      else alasan.push(`Tanggal tidak terbaca ("${String(sel('tanggal'))}")`);
    }
    if (alasan.length) {
      error.push({ baris, alasan: alasan.join('; ') });
      continue;
    }
    const k = `${kodeToko}|${tanggal}`;
    if (!kel.has(k)) kel.set(k, { kode_toko: kodeToko, tanggal, qty: new Map() });
    const g = kel.get(k)!.qty;
    g.set(kodeSku, (g.get(kodeSku) ?? 0) + qty!);
  }

  const grup: GrupPo[] = [...kel.values()].map((g) => {
    const outlet = masterIdx.get(g.kode_toko);
    const keranjang = Object.fromEntries(g.qty);
    const v = validasiPO(keranjang, ctx.produk, outlet, ctx.outstanding?.(g.kode_toko) ?? 0, { channel: ctx.channel });
    const kredit = ctx.channel === 'GT' ? cekKredit(outlet, ctx.outstanding?.(g.kode_toko) ?? 0, v.total) : null;
    const nTertahan = ctx.channel === 'GT' ? (ctx.tertahan?.(g.kode_toko, g.tanggal).length ?? 0) : 0;
    const peringatan: string[] = [];
    if (nTertahan) peringatan.push(`${nTertahan} faktur overdue berstatus Partially Paid / Tidak Bayar (PO tetap disubmit)`);
    if (kredit?.peringatan) peringatan.push(kredit.peringatan);
    const sudahPo = !!ctx.sudahPo?.(g.kode_toko, g.tanggal);
    if (sudahPo) peringatan.push('Toko ini sudah punya PO di tanggal yang sama');
    const nMoq = Object.keys(v.catatanItem).length;
    if (nMoq) peringatan.push(`${nMoq} SKU di bawah min. order (catatan)`);
    return {
      kode_toko: g.kode_toko,
      nama_toko: outlet?.nama_toko ?? g.kode_toko,
      tanggal: g.tanggal,
      items: v.items,
      total: v.total,
      ditolak: null,
      tidakRelease: !!kredit?.peringatan,
      sudahPo,
      peringatan,
    };
  });
  grup.sort((a, b) => a.nama_toko.localeCompare(b.nama_toko));
  return { kolomHilang: [], grup, error, totalBaris, dilewati };
}

/** Toko coverage salesman: Master (kode_salesman sama) + PJP salesman. */
export function tokoSalesman(master: readonly MasterToko[], pjp: readonly { kode_salesman: string; kode_toko: string }[], kodeSalesman: string): Set<string> {
  const s = normKode(kodeSalesman);
  const out = new Set<string>();
  for (const m of master) if (normKode(m.kode_salesman) === s) out.add(normKode(m.kode_toko));
  for (const p of pjp) if (normKode(p.kode_salesman) === s) out.add(normKode(p.kode_toko));
  return out;
}

/**
 * Template upload PO + sheet Petunjuk. `banyakToko`: file berisi banyak toko (default GT); MT per toko tanpa kolom toko.
 * GT banyak toko juga punya kolom kode_toko (pembeda nama kembar) + sheet "Daftar Toko" dari `daftarToko`.
 */
export function templatePo(
  channel: ChannelPo,
  contoh: { kode_toko?: string; nama_toko?: string; kode_sku: string; qty: number }[],
  D: ISODate,
  banyakToko = channel === 'GT',
  daftarToko: readonly { kode_toko: string; nama_toko: string }[] = [],
): XLSX.WorkBook {
  const pakaiKode = banyakToko && channel === 'GT';
  const wb = XLSX.utils.book_new();
  const header = banyakToko ? ['tanggal', ...(pakaiKode ? ['kode_toko'] : []), 'nama_toko', 'kode_sku', 'qty', 'satuan'] : ['kode_sku', 'qty', 'satuan'];
  const rows = contoh.map((c) => (banyakToko ? [D, ...(pakaiKode ? [c.kode_toko ?? ''] : []), c.nama_toko ?? '', c.kode_sku, c.qty, 'PCS'] : [c.kode_sku, c.qty, 'PCS']));
  const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
  ws['!cols'] = header.map(() => ({ wch: 14 }));
  XLSX.utils.book_append_sheet(wb, ws, 'PO');
  const petunjuk = XLSX.utils.aoa_to_sheet([
    ['Kolom', 'Wajib', 'Keterangan'],
    ...(banyakToko
      ? [
          ['tanggal', 'opsional', 'Tanggal PO (DD-MM-YYYY / YYYY-MM-DD). Kosong = tanggal yang dipilih di aplikasi.'],
          ...(pakaiKode
            ? [
                ['kode_toko', 'WAJIB salah satu', 'Kode toko (lihat sheet Daftar Toko). Dipakai lebih dulu; wajib bila ada nama toko kembar.'],
                ['nama_toko', 'WAJIB salah satu', 'Nama toko seperti di aplikasi. Satu file boleh berisi banyak toko; 1 PO dibuat per toko.'],
              ]
            : [
                ['nama_toko', 'WAJIB', 'Nama toko persis seperti di aplikasi (huruf besar/kecil tidak masalah). Satu file boleh berisi banyak toko; 1 PO dibuat per toko.'],
                ['kode_toko', 'opsional', 'Hanya bila ada nama toko kembar: tambahkan kolom ini sebagai pembeda.'],
              ]),
        ]
      : []),
    ['kode_sku', 'WAJIB', 'Kode SKU di Master SKU.'],
    ['qty', 'WAJIB', 'Jumlah pesanan (angka > 0).'],
    ['satuan', 'opsional', 'PCS (default) atau CAR (dikali isi karton).'],
    [],
    ['Harga mengikuti harga SKU di aplikasi. Baris dengan toko + SKU yang sama dijumlahkan.'],
    channel === 'GT'
      ? ['Toko di luar coverage Anda dan toko dengan faktur overdue berstatus Partially Paid / Tidak Bayar tidak ikut dibuat.']
      : banyakToko
        ? ['Toko di luar coverage Anda tidak ikut dibuat. Toko yang sudah punya PO di tanggal yang sama tidak tercentang otomatis.']
        : ['Semua baris masuk ke keranjang PO toko yang sedang dibuka.'],
  ]);
  petunjuk['!cols'] = [{ wch: 12 }, { wch: 16 }, { wch: 80 }];
  XLSX.utils.book_append_sheet(wb, petunjuk, 'Petunjuk');
  if (pakaiKode && daftarToko.length) {
    const daftar = XLSX.utils.aoa_to_sheet([['kode_toko', 'nama_toko'], ...daftarToko.map((t) => [t.kode_toko, t.nama_toko])]);
    daftar['!cols'] = [{ wch: 16 }, { wch: 44 }];
    XLSX.utils.book_append_sheet(wb, daftar, 'Daftar Toko');
  }
  return wb;
}
