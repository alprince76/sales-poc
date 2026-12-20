/** Upload Secondary Sales (SDR37) dari Excel: format mirip upload PO banyak toko + kolom nilai (Rp). Pure. */
import * as XLSX from 'xlsx';
import { normKode } from './billing';
import { normalizeDate } from './dates';
import type { ProdukLengkap } from './order';
import { parseInt0 } from './parse';
import type { MasterToko, SsRow } from './types';
import { ALIAS_PO, cariToko, isKosong, keSatuanDasar, petaHeader, petaNamaToko, type ChannelPo, type ErrorPo } from './uploadPo';

const ALIAS = {
  ...ALIAS_PO,
  tanggal: [...ALIAS_PO.tanggal, 'tgl_faktur', 'tanggal_faktur', 'tgl_invoice', 'invoice_date', 'billing_date'],
  nilai: ['nilai', 'nilai_ss', 'nilai_rp', 'value', 'net_value', 'amount', 'rupiah', 'netto', 'net_sales', 'sales', 'secondary_sales', 'total'],
};

export interface HasilSs {
  kolomHilang: string[];
  rows: SsRow[];
  error: ErrorPo[];
  totalBaris: number;
  dilewati: number;
  /** Baris tanpa nilai di file: nilai = qty × harga SKU di aplikasi. */
  dariHarga: number;
  /** Baris dengan tanggal + toko + SKU sama yang dijumlahkan ke baris lain. */
  digabung: number;
  bulan: string[];
  total: number;
}

export function bacaFileSs(ws: XLSX.WorkSheet, ctx: { channel: ChannelPo; produk: readonly ProdukLengkap[]; master: readonly MasterToko[] }): HasilSs {
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: null, blankrows: true });
  const awal = XLSX.utils.decode_range(ws['!ref'] ?? 'A1').s.r + 1;
  const { i: iHeader, pos } = petaHeader(aoa, ALIAS);
  const kosong: HasilSs = { kolomHilang: [], rows: [], error: [], totalBaris: 0, dilewati: 0, dariHarga: 0, digabung: 0, bulan: [], total: 0 };
  const kolomHilang: string[] = (['tanggal', 'kode_sku', 'qty'] as const).filter((k) => pos[k] === undefined);
  if (pos.kode_toko === undefined && pos.nama_toko === undefined) kolomHilang.push('kode_toko / nama_toko');
  if (kolomHilang.length) return { ...kosong, kolomHilang };

  const byKode = new Map(ctx.produk.map((p) => [normKode(p.kode_sku), p]));
  const boleh = new Set(ctx.master.filter((m) => (m.channel === 'MT' ? 'MT' : 'GT') === ctx.channel).map((m) => normKode(m.kode_toko)));
  const nama = petaNamaToko(ctx.master, boleh);
  const out = new Map<string, SsRow>();
  const h = { ...kosong, error: [] as ErrorPo[] };
  for (let r = iHeader + 1; r < aoa.length; r++) {
    const v = aoa[r] ?? [];
    if (v.every(isKosong)) continue;
    const sel = (k: keyof typeof ALIAS) => (pos[k] === undefined ? null : v[pos[k]!]);
    // Baris judul / subtotal / total laporan.
    if (isKosong(sel('kode_sku'))) {
      if (isKosong(sel('kode_toko')) || isKosong(sel('tanggal'))) {
        h.dilewati++;
        continue;
      }
    }
    h.totalBaris++;
    const alasan: string[] = [];
    const toko = cariToko(sel('kode_toko'), sel('nama_toko'), boleh, nama, `Data Store ${ctx.channel}`);
    if (toko.alasan) alasan.push(toko.alasan);
    const sku = normKode(String(sel('kode_sku') ?? ''));
    const p = byKode.get(sku);
    if (!sku) alasan.push('Kode SKU kosong');
    else if (!p) alasan.push(`SKU ${sku} tidak ada di Master SKU`);
    const tanggal = isKosong(sel('tanggal')) ? null : normalizeDate(sel('tanggal'));
    if (!tanggal) alasan.push(isKosong(sel('tanggal')) ? 'Tanggal kosong' : `Tanggal tidak terbaca ("${String(sel('tanggal'))}")`);
    let qty = parseInt0(sel('qty'));
    if (qty === null) alasan.push(`Qty harus angka, bukan "${String(sel('qty') ?? '')}"`);
    else if (p) {
      const q = keSatuanDasar(qty, sel('satuan'), p);
      if (q.alasan) alasan.push(q.alasan);
      else qty = q.qty;
    }
    const adaNilai = !isKosong(sel('nilai'));
    const nilaiFile = adaNilai ? parseInt0(sel('nilai')) : null;
    if (adaNilai && nilaiFile === null) alasan.push(`Nilai harus angka, bukan "${String(sel('nilai'))}"`);
    if (alasan.length || !tanggal || qty === null || !p) {
      h.error.push({ baris: awal + r, alasan: alasan.join('; ') });
      continue;
    }
    if (!adaNilai) h.dariHarga++;
    const nilai = nilaiFile ?? qty * p.harga;
    const k = `${tanggal}|${toko.kode}|${sku}`;
    const ada = out.get(k);
    if (ada) {
      h.digabung++;
      ada.qty += qty;
      ada.nilai += nilai;
    } else out.set(k, { tanggal, kode_toko: toko.kode, kode_sku: sku, qty, nilai });
  }
  const rows = [...out.values()];
  return { ...h, rows, bulan: [...new Set(rows.map((x) => x.tanggal.slice(0, 7)))].sort(), total: rows.reduce((a, x) => a + x.nilai, 0) };
}

export function templateSs(channel: ChannelPo, contoh: { tanggal: string; kode_toko: string; nama_toko: string; kode_sku: string; qty: number; nilai: number }[]): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const header = ['tanggal', 'kode_toko', 'nama_toko', 'kode_sku', 'qty', 'satuan', 'nilai'];
  const ws = XLSX.utils.aoa_to_sheet([header, ...contoh.map((c) => [c.tanggal, c.kode_toko, c.nama_toko, c.kode_sku, c.qty, 'PCS', c.nilai])]);
  ws['!cols'] = header.map((h) => ({ wch: h === 'nama_toko' ? 32 : 14 }));
  XLSX.utils.book_append_sheet(wb, ws, 'SS');
  const petunjuk = XLSX.utils.aoa_to_sheet([
    ['Kolom', 'Wajib', 'Keterangan'],
    ['tanggal', 'WAJIB', 'Tanggal penjualan (DD-MM-YYYY / YYYY-MM-DD).'],
    ['kode_toko', 'WAJIB salah satu', `Kode toko di Data Store ${channel}. Dipakai lebih dulu.`],
    ['nama_toko', 'WAJIB salah satu', 'Dipakai bila kode_toko kosong atau tidak dikenal. Nama kembar harus memakai kode_toko.'],
    ['kode_sku', 'WAJIB', 'Kode SKU di Master SKU.'],
    ['qty', 'WAJIB', 'Jumlah terjual. Retur ditulis minus.'],
    ['satuan', 'opsional', 'PCS (default) atau CAR (dikali isi karton).'],
    ['nilai', 'opsional', 'Nilai penjualan dalam rupiah. Kosong = qty x harga SKU di aplikasi.'],
    [],
    ['Baris dengan tanggal + toko + SKU yang sama dijumlahkan. Upload ulang menimpa data dengan tanggal + toko + SKU yang sama.'],
  ]);
  petunjuk['!cols'] = [{ wch: 12 }, { wch: 16 }, { wch: 80 }];
  XLSX.utils.book_append_sheet(wb, petunjuk, 'Petunjuk');
  return wb;
}
