import type { ISODate } from './dates';

/** Satu baris Master Toko / Master Outlet (mapping salesman ↔ toko). */
export interface MasterToko {
  kode_salesman: string;
  nama_salesman: string;
  salesman_bw?: string;
  kode_toko: string;
  nama_toko: string;
  area?: string;
  alamat?: string;
  /** Bill address 1–4 (customer master); digabung untuk tampilan. */
  alamat_1?: string;
  alamat_2?: string;
  alamat_3?: string;
  alamat_4?: string;
  tipe_outlet?: string;
  /** Customer group MT, mis. "BORMA DAKOTA GROUP". */
  cust_group?: string;
  /** Average sales (kolom RPP13), rupiah. */
  rpp13?: number;
  /** Rupiah; kosong = tanpa limit. */
  limit_kredit?: number;
  status_blokir?: boolean;
  /** "GT" (General Trade) / "MT" (Modern Trade). Kosong = GT. */
  channel?: string;
  /** TUNAI / KREDIT. Kosong = KREDIT. */
  tipe_bayar?: string;
  /** Term of Payment (hari). 0 = tunai. */
  top_hari?: number;
}

/** Satu baris ROVI = satu faktur. Uang = integer rupiah. */
export interface Faktur {
  kode_toko: string;
  nama_toko: string;
  no_faktur: string;
  tanggal_faktur: ISODate;
  tanggal_jatuh_tempo: ISODate;
  nilai_faktur: number;
  sisa_tagihan: number;
  /** Kode divisi faktur, mis. DNE / CBN / MRS. */
  divisi?: string;
}

/** Satu baris PJP = satu jadwal kunjungan. */
export interface Kunjungan {
  kode_salesman: string;
  nama_salesman: string;
  /** '' = baris PJP mingguan (pakai minggu + hari), lihat src/lib/pjp.ts. */
  tanggal_kunjungan: ISODate;
  /** Minggu 1–4 dalam siklus (baris mingguan). */
  minggu?: number;
  hari?: string;
  kode_toko: string;
  nama_toko?: string;
  urutan?: number;
}

/** Master Produk (SKU). */
export interface Produk {
  kode_sku: string;
  nama_sku: string;
  divisi: string;
  kategori?: string;
  /** Sub brand, mis. "Perlengkapan Bayi". */
  sub_brand?: string;
  /** Nama lengkap SKU (kolom "new material"); bila ada dipakai sebagai nama. */
  new_material?: string;
  /** Price list terakhir, rupiah per satuan. */
  harga: number;
  /** "GT" = terdaftar di channel General Trade. */
  channel?: string;
  /** Kosong = aktif. */
  status_aktif?: boolean;
}

/** Mapping Toko – SKU Listing (Must Stock List). */
export interface MslListing {
  kode_toko: string;
  kode_sku: string;
  status_listed: boolean;
}

/** Master Order Rules. */
export interface OrderRule {
  kode_sku: string;
  satuan: string;
  moq: number;
  /** Tidak lagi dipakai untuk validasi (MOQ ≠ kelipatan); tetap diterima saat upload. */
  kelipatan?: number;
  /** Isi per karton (CAR) dalam satuan dasar. */
  isi_karton?: number;
}

/** Price List: harga per SKU, opsional per channel (kosong = semua channel). */
export interface PriceList {
  kode_sku: string;
  harga: number;
  channel?: string;
}

/** Data Branch: satu baris = satu salesman di satu branch (satu branch banyak salesman). */
export interface Branch {
  kode_branch: string;
  kode_salesman: string;
  salesman?: string;
}

/** Data Isi Karton: jumlah pcs (satuan dasar) per karton per SKU, GT & MT. Acuan utama isi karton. */
export interface IsiKarton {
  kode_sku: string;
  isi_karton: number;
}

/** Data SR: satu baris = satu principal yang dipegang salesman (via nama SR, mis. "SR COMBINE"). */
export interface SrSales {
  /** Kode salesman; boleh kosong bila kolom nama salesman diisi. */
  kode_salesman?: string;
  /** Nama salesman (mis. ACE), dipakai bila kode kosong. */
  salesman?: string;
  nama_sr: string;
  /** Principal = kolom principal (divisi) di Master SKU. */
  principal: string;
}

/** Status PO dari ERP (Service Level Report): satu baris = satu SKU di satu SO/PO. */
export interface StatusPo {
  kode_toko: string;
  no_po?: string;
  no_so?: string;
  tanggal: ISODate;
  kode_sku: string;
  nama_sku?: string;
  qty?: number;
  qty_reject?: number;
  status_so?: string;
  order_rejection?: string;
  pod_rejection?: string;
}

/** Historical Sales: satu baris = satu pembelian SKU oleh toko. */
export interface HistoriSales {
  kode_toko: string;
  kode_sku: string;
  tanggal_po: ISODate;
  qty: number;
}

/** Average order MT per toko + SKU (dari file upload), dalam satuan dasar (Pcs). */
export interface AvgOrder {
  kode_toko: string;
  kode_sku: string;
  avg_order: number;
}

/** Target Sales MT per customer group per SKU per bulan (rupiah). */
export interface TargetSales {
  customer_group: string;
  kode_sku: string;
  /** "YYYY-MM". */
  periode: string;
  target_sales: number;
}

/** Target Sales GT per salesman per principal per bulan (rupiah). */
export interface TargetGT {
  kode_salesman: string;
  /** Principal (field `divisi` di Master SKU). */
  divisi: string;
  /** "YYYY-MM". */
  periode: string;
  target_sales: number;
}

/** Target Sales MT per toko per SKU per bulan (rupiah, angka jadi dari admin). */
export interface TargetToko {
  kode_toko: string;
  nama_toko?: string;
  kode_sku: string;
  /** "YYYY-MM". */
  periode: string;
  target_sales: number;
}

/** Satu baris Secondary Sales (SDR37): total per toko + SKU + tanggal. Qty/nilai boleh negatif (retur). */
export interface SsRow {
  tanggal: ISODate;
  kode_toko: string;
  kode_sku: string;
  /** Satuan dasar (Pcs). */
  qty: number;
  nilai: number;
}

/** Total nilai PO per toko + bulan + SKU (untuk realisasi target dari salesman lain). */
export interface RealisasiRow {
  kode_toko: string;
  /** "YYYY-MM". */
  bulan: string;
  kode_sku: string;
  nilai: number;
}

export interface DataSet {
  master: MasterToko[];
  rovi: Faktur[];
  pjp: Kunjungan[];
  produk: Produk[];
  rules: OrderRule[];
  histori: HistoriSales[];
  msl: MslListing[];
  price: PriceList[];
  /** Price list exclude PPN (harga per pcs sebelum PPN), dipakai kartu Nilai excl. PPN. */
  priceexcl: PriceList[];
  avgorder: AvgOrder[];
  target: TargetSales[];
  targetgt: TargetGT[];
  targettoko: TargetToko[];
  /** Data Branch: kode salesman → kode branch (PO GT & MT). */
  branch: Branch[];
  /** Data Isi Karton (GT & MT). */
  isikarton: IsiKarton[];
  /** Data SR: principal yang dipegang tiap salesman MT. */
  sr: SrSales[];
  /** Status PO dari ERP (Historical PO kunjungan MT). */
  statuspo: StatusPo[];
}

export type StatusFaktur = 'OVERDUE' | 'JATUH_TEMPO_HARI_INI' | 'BELUM_JATUH_TEMPO';
export type StatusToko = 'OVERDUE' | 'JATUH_TEMPO_HARI_INI' | 'TIDAK_ADA_TAGIHAN';
export type UrutanMode = 'prioritas' | 'rute';

// ───────────────────────── Aktivitas SR (input di lapangan) ─────────────────────────

export type StatusBayar = 'PAID' | 'PARTIAL' | 'JANJI_BAYAR' | 'BAD_DEBT';

export interface Penagihan {
  id: string;
  no_faktur: string;
  kode_toko: string;
  kode_salesman: string;
  /** Tanggal kunjungan saat penagihan dicatat. */
  tanggal: ISODate;
  status: StatusBayar;
  /** Nominal yang diterima (PAID/PARTIAL); 0 untuk JANJI_BAYAR/BAD_DEBT. */
  nominal: number;
  tanggal_janji?: ISODate;
  alasan?: string;
  createdAt: string;
}

export interface StokInternal {
  kode_sku: string;
  display: number;
  backroom: number;
}

export type SatuanInput = 'CAR' | 'PCS';

export interface StokKompetitor {
  nama_produk: string;
  qty: number;
  /** Label satuan input (tanpa konversi). */
  satuan_input?: SatuanInput;
}

export interface CekStok {
  id: string;
  kode_toko: string;
  kode_salesman: string;
  tanggal: ISODate;
  internal: StokInternal[];
  kompetitor: StokKompetitor[];
  createdAt: string;
}

export interface ItemPO {
  kode_sku: string;
  nama_sku: string;
  divisi: string;
  satuan: string;
  /** Qty dalam satuan dasar. */
  qty: number;
  harga: number;
  subtotal: number;
  isi_karton?: number;
}

export type Payment = 'K' | 'T';

export interface PurchaseOrder {
  id: string;
  no_po: string;
  kode_toko: string;
  kode_salesman: string;
  tanggal: ISODate;
  items: ItemPO[];
  total: number;
  status: 'TERKIRIM';
  /** PO_NO dari sales/sistem toko (opsional; no_po tetap kunci aplikasi). */
  po_no_sales?: string;
  /** EXP_DATE PO (opsional). */
  exp_date?: ISODate;
  /** REQ_DELV DATE (opsional). */
  req_delv_date?: ISODate;
  /** PAYMENT: K = Kredit, T = Tunai. MT selalu K. */
  payment?: Payment;
  /** BRANCH saat PO dibuat (dari file upload atau Data Branch). */
  branch?: string;
  /** Toko diblokir saat PO dibuat → PO berpotensi tidak release. */
  berpotensi_tidak_release?: boolean;
  /** Diarsipkan (dihapus) admin: disembunyikan dari semua daftar dan hitungan, bisa dipulihkan (lihat arsip.ts). */
  dihapus?: { waktu: string; oleh: string };
  /** Terakhir dipulihkan dari arsip. */
  dipulihkan?: { waktu: string; oleh: string };
  /** Dihapus permanen dari tab Dihapus: isi PO dibuang, hanya nomor yang disimpan (tidak bisa dipulihkan). */
  permanen?: { waktu: string; oleh: string };
  createdAt: string;
}

export type LangkahKunjungan = 'stok' | 'retur' | 'collection' | 'po';

/** Retur barang di kunjungan GT: nilai (qty × harga SKU) memotong sisa tagihan satu faktur toko. */
export interface ItemRetur {
  kode_sku: string;
  nama_sku: string;
  /** Qty dalam satuan dasar (Pcs). */
  qty: number;
  harga: number;
  subtotal: number;
}
export interface Retur {
  id: string;
  kode_toko: string;
  kode_salesman: string;
  tanggal: ISODate;
  /** Faktur yang dipotong tagihannya; '' = retur dicatat tanpa memotong tagihan. */
  no_faktur: string;
  items: ItemRetur[];
  nominal: number;
  createdAt: string;
}
export type HasilLangkah = 'SELESAI' | 'DILEWATI';

export interface StatusKunjungan {
  kode_toko: string;
  kode_salesman: string;
  tanggal: ISODate;
  langkah: Partial<Record<LangkahKunjungan, HasilLangkah>>;
  selesaiAt?: string;
  /** GT: diisi saat kunjungan ditutup tanpa cek stok, collection, maupun PO. */
  alasan_tidak_dikunjungi?: string;
  /** GT: diisi saat toko dikunjungi tetapi tidak ada PO. */
  alasan_tidak_transaksi?: string;
}

/** Salesman mereset progres SKU Listed: hitungan di layarnya mulai dari `tanggal` (transaksi tidak dihapus). */
export interface ResetProgres {
  id: string;
  kode_salesman: string;
  tanggal: ISODate;
  createdAt: string;
}

export interface Aktivitas {
  penagihan: Penagihan[];
  stok: CekStok[];
  po: PurchaseOrder[];
  kunjungan: StatusKunjungan[];
  retur: Retur[];
  resetprogres: ResetProgres[];
}
