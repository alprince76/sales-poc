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
import { bacaPayment, kunciSales, paymentDefault, tglErp, type InfoPo } from './infoPo';
import type { ItemPO, MasterToko, Payment } from './types';

export type ChannelPo = 'GT' | 'MT';

type KolomPo = 'kode_toko' | 'nama_toko' | 'kode_sku' | 'qty' | 'satuan' | 'tanggal' | 'salesman' | 'branch' | 'po_no' | 'exp_date' | 'req_delv_date' | 'payment';
export const ALIAS_PO: Record<KolomPo, string[]> = {
  kode_toko: ['kode_toko', 'kode_outlet', 'no_outlet', 'kd_outlet', 'cust_code', 'cust_code1', 'kode_customer'],
  nama_toko: ['nama_toko', 'nama_outlet', 'nama_customer', 'nama', 'toko', 'outlet', 'customer', 'outlet_name', 'customer_name'],
  kode_sku: ['kode_sku', 'sku', 'kode_material', 'material', 'kode_barang', 'item_code', 'kode_produk', 'kode_item'],
  qty: ['qty', 'quantity', 'jumlah', 'qty_order', 'order', 'qty_pcs', 'pcs'],
  satuan: ['satuan', 'uom', 'unit'],
  tanggal: ['tanggal', 'tgl', 'tanggal_po', 'tgl_po', 'po_date', 'tanggal_order', 'order_date', 'date'],
  salesman: ['salesman', 'kode_salesman', 'kode_sales', 'kd_salesman', 'salesman_code'],
  branch: ['branch', 'kode_branch', 'kd_branch', 'branch_code', 'cabang'],
  po_no: ['po_no', 'po_number', 'nomor_po', 'no_po_sales', 'po_no_sales'],
  exp_date: ['exp_date', 'expired_date', 'expiry_date', 'exp', 'tgl_exp'],
  req_delv_date: ['req_delv_date', 'req_delv', 'req_delivery_date', 'request_delivery_date', 'req_date', 'delivery_date'],
  payment: ['payment', 'pembayaran', 'payment_type'],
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
  /** Toko ini sudah punya PO di tanggal yang sama / PO_NO yang sama (upload ulang file yang sama bisa membuat PO dobel). */
  sudahPo: boolean;
  peringatan: string[];
  /** Header PO: PO_NO, EXP_DATE, REQ_DELV DATE, PAYMENT (selalu terisi), BRANCH. */
  info: InfoPo & { payment: Payment };
}

export const kunciGrup = (g: Pick<GrupPo, 'kode_toko' | 'tanggal'> & { info?: InfoPo }) => `${g.kode_toko}|${g.tanggal}|${g.info?.po_no_sales ?? ''}`;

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
  /** Toko yang sudah punya PO di tanggal itu, atau PO_NO itu bila diisi (peringatan saja). */
  sudahPo?: (kodeToko: string, tanggal: ISODate, poNo?: string) => boolean;
  /** Branch salesman dari Data Branch (kosong = belum ada). */
  branch?: string;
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
  return { qty, alasan: `Isi per karton SKU ${normKode(p.kode_sku)} belum diketahui (upload Data Isi Karton); atau tulis qty dalam ${p.satuan}` };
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
  // toko|tanggal|po_no → (sku → qty) + header dari baris pertama
  const kel = new Map<string, { kode_toko: string; tanggal: ISODate; qty: Map<string, number>; info: InfoPo; beda: Set<string> }>();
  const tglOpsional = (label: string, v: unknown, tanggal: ISODate, alasan: string[]): ISODate | undefined => {
    if (isKosong(v)) return undefined;
    const t = normalizeDate(v);
    if (!t) alasan.push(`${label} tidak terbaca ("${String(v)}")`);
    else if (t < tanggal) alasan.push(`${label} ${t} sebelum PO_DATE ${tanggal}`);
    return t ?? undefined;
  };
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
    const sm = sel('salesman');
    if (!isKosong(sm) && kunciSales(sm) !== kunciSales(ctx.kodeSalesman)) alasan.push(`SALESMAN ${String(sm).trim()} bukan kode salesman Anda (${ctx.kodeSalesman})`);
    const exp_date = tglOpsional('EXP_DATE', sel('exp_date'), tanggal, alasan);
    const req_delv_date = tglOpsional('REQ_DELV DATE', sel('req_delv_date'), tanggal, alasan);
    let payment: Payment | undefined;
    if (!isKosong(sel('payment'))) {
      const pm = bacaPayment(sel('payment'));
      if (pm) payment = pm;
      else alasan.push(`PAYMENT harus K (Kredit) atau T (Tunai), bukan "${String(sel('payment')).trim()}"`);
    }
    if (alasan.length) {
      error.push({ baris, alasan: alasan.join('; ') });
      continue;
    }
    const po_no_sales = isKosong(sel('po_no')) ? undefined : String(sel('po_no')).trim();
    const branch = isKosong(sel('branch')) ? undefined : normKode(String(sel('branch')));
    const info: InfoPo = { po_no_sales, exp_date, req_delv_date, payment, branch };
    // MT per toko: satu keranjang, semua baris digabung.
    const k = ctx.tokoTetap ? kodeToko : `${kodeToko}|${tanggal}|${po_no_sales ?? ''}`;
    if (!kel.has(k)) kel.set(k, { kode_toko: kodeToko, tanggal, qty: new Map(), info, beda: new Set() });
    const grp = kel.get(k)!;
    for (const [f, label] of [['exp_date', 'EXP_DATE'], ['req_delv_date', 'REQ_DELV DATE'], ['payment', 'PAYMENT'], ['branch', 'BRANCH'], ['po_no_sales', 'PO_NO']] as const)
      if ((info[f] ?? '') !== (grp.info[f] ?? '')) grp.beda.add(label);
    const g = grp.qty;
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
    const sudahPo = !!ctx.sudahPo?.(g.kode_toko, g.tanggal, g.info.po_no_sales);
    if (sudahPo) peringatan.push(g.info.po_no_sales ? `PO_NO ${g.info.po_no_sales} sudah pernah dibuat untuk toko ini` : 'Toko ini sudah punya PO di tanggal yang sama');
    const bawaan = paymentDefault(ctx.channel, outlet?.tipe_bayar);
    let payment = g.info.payment ?? bawaan;
    if (ctx.channel === 'MT' && payment !== 'K') {
      peringatan.push('PAYMENT MT selalu K (Kredit)');
      payment = 'K';
    }
    const branch = g.info.branch || ctx.branch || undefined;
    if (g.info.branch && ctx.branch && g.info.branch !== normKode(ctx.branch)) peringatan.push(`BRANCH ${g.info.branch} beda dengan Data Branch (${ctx.branch})`);
    if (g.beda.size) peringatan.push(`${[...g.beda].join(', ')} berbeda antarbaris; dipakai baris pertama`);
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
      info: { ...g.info, payment, branch },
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

/** Opsi isi contoh template format ERP. */
export interface OpsiTemplatePo {
  kodeSalesman?: string;
  branch?: string;
  /** Payment bawaan per toko (GT dari tipe bayar toko). */
  payment?: (kodeToko: string) => Payment;
}

/**
 * Template upload PO + sheet Petunjuk, header format ERP:
 * CUST_CODE, SALESMAN, BRANCH, PO_NO, PO_DATE, EXP_DATE, REQ_DELV DATE, PAYMENT, SKU, QTY, UOM.
 * `banyakToko`: file berisi banyak toko (default GT) + sheet "Daftar Toko"; MT per toko tanpa CUST_CODE.
 */
export function templatePo(
  channel: ChannelPo,
  contoh: { kode_toko?: string; nama_toko?: string; kode_sku: string; qty: number }[],
  D: ISODate,
  banyakToko = channel === 'GT',
  daftarToko: readonly { kode_toko: string; nama_toko: string }[] = [],
  opsi: OpsiTemplatePo = {},
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const kepala = ['SALESMAN', 'BRANCH', 'PO_NO', 'PO_DATE', 'EXP_DATE', 'REQ_DELV DATE', 'PAYMENT', 'SKU', 'QTY', 'UOM'];
  const header = banyakToko ? ['CUST_CODE', ...kepala] : kepala;
  const tgl = Number(tglErp(D));
  const pay = (k?: string) => (channel === 'MT' ? 'K' : (k && opsi.payment?.(k)) || 'K');
  const rows = contoh.map((c) => {
    const isi = [opsi.kodeSalesman ?? '', opsi.branch ?? '', '', tgl, '', '', pay(c.kode_toko), c.kode_sku, c.qty, 'PC'];
    return banyakToko ? [c.kode_toko ?? '', ...isi] : isi;
  });
  const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
  ws['!cols'] = header.map(() => ({ wch: 14 }));
  XLSX.utils.book_append_sheet(wb, ws, 'PO');
  const petunjuk = XLSX.utils.aoa_to_sheet([
    ['Kolom', 'Wajib', 'Keterangan'],
    ...(banyakToko ? [['CUST_CODE', 'WAJIB', 'Kode toko (lihat sheet Daftar Toko). Satu file boleh berisi banyak toko; 1 PO dibuat per toko + PO_NO.']] : []),
    ['SALESMAN', 'opsional', 'Kode salesman Anda. Bila diisi harus sama dengan akun yang login.'],
    ['BRANCH', 'opsional', 'Kode branch. Kosong = diambil dari Data Branch.'],
    ['PO_NO', 'opsional', 'Nomor PO dari toko/sales. Baris dengan PO_NO sama (toko + tanggal sama) jadi satu PO.'],
    ['PO_DATE', 'opsional', 'Tanggal PO (YYYYMMDD, DD-MM-YYYY, atau YYYY-MM-DD). Kosong = tanggal yang dipilih di aplikasi.'],
    ['EXP_DATE', 'opsional', 'Tanggal kedaluwarsa PO (format sama dengan PO_DATE), tidak boleh sebelum PO_DATE.'],
    ['REQ_DELV DATE', 'opsional', 'Tanggal kirim yang diminta (format sama dengan PO_DATE), tidak boleh sebelum PO_DATE.'],
    ['PAYMENT', 'opsional', channel === 'MT' ? 'K = Kredit. MT selalu K.' : 'K = Kredit, T = Tunai. Kosong = mengikuti tipe bayar toko.'],
    ['SKU', 'WAJIB', 'Kode SKU di Master SKU.'],
    ['QTY', 'WAJIB', 'Jumlah pesanan (angka > 0).'],
    ['UOM', 'opsional', 'PC/PCS (default) atau CAR (dikali isi karton).'],
    [],
    ['Harga mengikuti harga SKU di aplikasi. Baris dengan toko + SKU yang sama dalam satu PO dijumlahkan.'],
    banyakToko
      ? [
          channel === 'GT'
            ? 'Toko di luar coverage Anda tidak ikut dibuat. Faktur overdue hanya peringatan. Toko yang sudah punya PO di tanggal yang sama tidak tercentang otomatis.'
            : 'Toko di luar coverage Anda tidak ikut dibuat. Toko yang sudah punya PO di tanggal yang sama tidak tercentang otomatis.',
        ]
      : ['Semua baris masuk ke keranjang PO toko yang sedang dibuka.'],
  ]);
  petunjuk['!cols'] = [{ wch: 14 }, { wch: 12 }, { wch: 90 }];
  XLSX.utils.book_append_sheet(wb, petunjuk, 'Petunjuk');
  if (banyakToko && daftarToko.length) {
    const daftar = XLSX.utils.aoa_to_sheet([['kode_toko', 'nama_toko'], ...daftarToko.map((t) => [t.kode_toko, t.nama_toko])]);
    daftar['!cols'] = [{ wch: 16 }, { wch: 44 }];
    XLSX.utils.book_append_sheet(wb, daftar, 'Daftar Toko');
  }
  return wb;
}

export interface RingkasErrorPo {
  alasan: string;
  jumlah: number;
  /** Kode toko/SKU unik yang terkena (untuk alasan per toko/SKU). */
  kode: string[];
  jenis: 'toko' | 'sku' | null;
}

const POLA_ERROR: [RegExp, string, 'toko' | 'sku'][] = [
  [/^Toko (\S+) bukan toko Anda.*$/, 'Toko bukan toko Anda (tidak ada di coverage salesman)', 'toko'],
  [/^Toko (\S+) tidak ada di .*$/, 'Toko tidak terdaftar', 'toko'],
  [/^Toko "(.+)" tidak ditemukan.*$/, 'Nama toko tidak ditemukan', 'toko'],
  [/^SKU (\S+) tidak ada di Master SKU$/, 'SKU tidak ada di Master SKU', 'sku'],
  [/^SKU (\S+) tidak aktif$/, 'SKU tidak aktif', 'sku'],
];

/** Kelompokkan error upload PO per alasan (urut terbanyak), dengan daftar toko/SKU unik. */
export function ringkasErrorPo(error: readonly ErrorPo[]): RingkasErrorPo[] {
  const g = new Map<string, { jumlah: number; kode: Set<string>; jenis: 'toko' | 'sku' | null }>();
  for (const e of error)
    for (const a of e.alasan.split('; ')) {
      let kunci = a.replace(/\s*\(?"[^"]*"\)?/g, '').replace(/\s+\d+\s*$/, '').trim();
      let kode: string | null = null;
      let jenis: 'toko' | 'sku' | null = null;
      for (const [re, label, j] of POLA_ERROR) {
        const m = re.exec(a);
        if (m) {
          kunci = label;
          kode = m[1];
          jenis = j;
          break;
        }
      }
      const v = g.get(kunci) ?? { jumlah: 0, kode: new Set<string>(), jenis };
      v.jumlah++;
      if (kode) v.kode.add(kode);
      g.set(kunci, v);
    }
  return [...g].map(([alasan, v]) => ({ alasan, jumlah: v.jumlah, kode: [...v.kode], jenis: v.jenis })).sort((a, b) => b.jumlah - a.jumlah);
}
