/** Rincian per toko untuk satu salesman GT (Dashboard GT). Pure. */
import { normKode } from './billing';
import type { ISODate } from './dates';
import { itemMemenuhiMoq, kunciEc, type ProdukLengkap } from './order';
import type { Aktivitas, CekStok, HistoriSales, Kunjungan, PurchaseOrder, StokKompetitor } from './types';

export interface OrderLama {
  tanggal: ISODate;
  nilai: number;
}

/** kode toko → nilai order per tanggal (histori qty × harga + PO aplikasi). Sekali hitung untuk semua toko. */
export type IndexRiwayat = Map<string, Map<ISODate, number>>;

export function indexRiwayat(histori: readonly HistoriSales[], po: readonly PurchaseOrder[], produk: ReadonlyMap<string, Pick<ProdukLengkap, 'harga'>>): IndexRiwayat {
  const idx: IndexRiwayat = new Map();
  const add = (toko: string, t: ISODate, v: number) => {
    const k = normKode(toko);
    let m = idx.get(k);
    if (!m) idx.set(k, (m = new Map()));
    m.set(t, (m.get(t) ?? 0) + v);
  };
  for (const h of histori) add(h.kode_toko, h.tanggal_po, h.qty * (produk.get(normKode(h.kode_sku))?.harga ?? 0));
  for (const p of po) add(p.kode_toko, p.tanggal, p.total);
  return idx;
}

export interface BarisToko {
  kode_toko: string;
  nama_toko: string;
  /** Collection (Paid + Partially Paid) di periode. */
  coll: number;
  /** Harian: 1/0 (ada PO). Bulanan: jumlah tanggal dengan PO. */
  ec: number;
  po: PurchaseOrder[];
  /** Baris SKU di semua PO periode ini. */
  sku: number;
  /** SKU yang qty-nya memenuhi MOQ. */
  item: number;
  nilai: number;
  /** 3 order terakhir sebelum periode. */
  riwayat: OrderLama[];
  /** Produk kompetitor dari cek stok terakhir (s.d. akhir periode). */
  kompetitor: StokKompetitor[];
  tanggalKompetitor: ISODate | null;
}

export interface MasukanRincian {
  sales: string;
  /** "YYYY-MM-DD" (harian) atau "YYYY-MM" (bulanan). */
  periode: string;
  pjp: readonly Kunjungan[];
  aktivitas: Pick<Aktivitas, 'po' | 'kunjungan' | 'penagihan' | 'stok'>;
  produk: ReadonlyMap<string, Pick<ProdukLengkap, 'moq' | 'punyaMoq'>>;
  channelToko: (kode: string) => 'GT' | 'MT';
  namaToko: (kode: string) => string;
  riwayat: IndexRiwayat;
}

/** Toko = terjadwal di PJP ∪ dikunjungi ∪ punya PO ∪ ada collection di periode. Jumlah kolom = angka baris salesman. */
export function rincianToko(x: MasukanRincian): BarisToko[] {
  const sa = normKode(x.sales);
  const punya = (r: { kode_salesman: string }, t: string) => t.startsWith(x.periode) && normKode(r.kode_salesman) === sa;
  const toko = new Map<string, BarisToko>();
  const baris = (kode: string): BarisToko => {
    const k = normKode(kode);
    let b = toko.get(k);
    if (!b) toko.set(k, (b = { kode_toko: k, nama_toko: x.namaToko(k), coll: 0, ec: 0, po: [], sku: 0, item: 0, nilai: 0, riwayat: [], kompetitor: [], tanggalKompetitor: null }));
    return b;
  };
  for (const p of x.pjp) if (punya(p, p.tanggal_kunjungan)) baris(p.kode_toko);
  for (const p of x.aktivitas.penagihan) if (punya(p, p.tanggal)) baris(p.kode_toko).coll += p.nominal;
  const po = x.aktivitas.po.filter((p) => punya(p, p.tanggal));
  for (const p of po) {
    const b = baris(p.kode_toko);
    b.po.push(p);
    b.nilai += p.total;
    b.sku += p.items.length;
    const ch = x.channelToko(p.kode_toko);
    b.item += p.items.filter((i) => itemMemenuhiMoq(i, x.produk, ch)).length;
  }
  for (const k of x.aktivitas.kunjungan) if (punya(k, k.tanggal)) baris(k.kode_toko);
  for (const k of kunciEc(po)) baris(k.slice(k.indexOf('|') + 1)).ec++;

  // Cek stok terakhir yang mencatat kompetitor; boleh dari salesman mana pun.
  const stok = new Map<string, CekStok>();
  for (const s of x.aktivitas.stok) {
    const k = normKode(s.kode_toko);
    // Awalan dibandingkan sebagai teks: "2026-12-07" ≤ "2026-12" + "~" untuk periode bulanan.
    if (!toko.has(k) || !s.kompetitor.length || s.tanggal > `${x.periode}~`) continue;
    const lama = stok.get(k);
    if (!lama || s.tanggal > lama.tanggal) stok.set(k, s);
  }
  for (const b of toko.values()) {
    const s = stok.get(b.kode_toko);
    if (s) {
      b.kompetitor = s.kompetitor;
      b.tanggalKompetitor = s.tanggal;
    }
    b.riwayat = [...(x.riwayat.get(b.kode_toko) ?? [])]
      .filter(([t]) => t < x.periode)
      .sort(([a], [c]) => c.localeCompare(a))
      .slice(0, 3)
      .map(([tanggal, nilai]) => ({ tanggal, nilai }));
  }
  return [...toko.values()].sort((a, b) => b.nilai - a.nilai || b.ec - a.ec || a.nama_toko.localeCompare(b.nama_toko));
}
