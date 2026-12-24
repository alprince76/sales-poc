/** v21: EC baru, rincian toko GT, target GT & toko, tipe outlet MT, Secondary Sales. */
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { sesiUji } from '../../netlify/lib/auth';
import { handleSs, memorySsStore } from '../../netlify/lib/ss';
import { memoryStore } from '../../netlify/lib/store';
import type { SkuMSL } from './msl';
import { kunciEc, ringkasPO, type ProdukLengkap } from './order';
import { indexTipeMT, tipeMT } from './outlet';
import { parseSheet } from './parse';
import { indexRiwayat, rincianToko } from './rincianToko';
import { ringkasStoreMT, ringkasTipe, targetPerToko } from './ringkasMT';
import { nilaiGTdariSs, realisasiSs, ssPerToko } from './ss';
import { barisRealisasi, indexTargetToko, nilaiDariPO, pencapaianGT } from './target';
import type { CekStok, HistoriSales, MasterToko, Penagihan, PurchaseOrder, StatusKunjungan } from './types';
import { bacaFileSs, templateSs } from './uploadSs';
import { callPlanBulan, nonRoute } from './visit';

const produk = [
  { kode_sku: 'A', nama_sku: 'Pringles', divisi: 'CP PRINGLES', harga: 1000, satuan: 'Pcs', moq: 3, isi_karton: 12, punyaMoq: true },
  { kode_sku: 'B', nama_sku: 'Yupi', divisi: 'CP Yupi', harga: 500, satuan: 'Pcs', moq: 1, isi_karton: 1, punyaMoq: true },
] as ProdukLengkap[];
const pm = new Map(produk.map((p) => [p.kode_sku, p]));
const po = (id: string, toko: string, tanggal: string, items: [string, number][], sales = 'S1') => {
  const it = items.map(([k, qty]) => ({ kode_sku: k, nama_sku: k, divisi: pm.get(k)!.divisi, satuan: 'Pcs', qty, harga: pm.get(k)!.harga, subtotal: qty * pm.get(k)!.harga }));
  return { id, no_po: id, kode_salesman: sales, kode_toko: toko, tanggal, items: it, total: it.reduce((a, i) => a + i.subtotal, 0), status: 'TERKIRIM', createdAt: '' } as PurchaseOrder;
};
const kunjungan = (toko: string, tanggal: string, x: Partial<StatusKunjungan> = {}) => ({ kode_salesman: 'S1', kode_toko: toko, tanggal, langkah: {}, selesaiAt: 'x', ...x }) as StatusKunjungan;

describe('EC = ada PO; Call = kunjungan selesai', () => {
  const D = '2026-12-07';
  it('EC 1 per toko per tanggal dengan PO, walau ada beberapa PO', () => {
    expect([...kunciEc([po('1', 'T1', D, [['A', 3]]), po('2', 'T2', D, [['A', 3]]), po('3', 't2', D, [['B', 1]])])].sort()).toEqual([`${D}|T1`, `${D}|T2`]);
  });
  it('Non Route harian: hanya yang selesai, di luar jadwal, salesman & tanggal itu', () => {
    const l = [kunjungan('T1', D), kunjungan('X1', D), kunjungan('X2', D, { alasan_tidak_dikunjungi: 'Toko Tutup' }), kunjungan('X3', D, { selesaiAt: undefined }), kunjungan('X4', '2026-12-08'), kunjungan('X5', D, { kode_salesman: 'S2' })];
    expect(nonRoute(l, 's1', D, ['T1', 'T9'])).toBe(2);
  });
  it('Call/Plan bulanan: jadwal 10, selesai 8 + 1 Non Route = 9/11', () => {
    const jadwal = Array.from({ length: 10 }, (_, i) => ({ kode_salesman: 'S1', kode_toko: `T${i}`, tanggal_kunjungan: D }));
    const l = [...jadwal.slice(0, 8).map((j) => kunjungan(j.kode_toko, D)), kunjungan('X1', D), kunjungan('T9', D, { selesaiAt: undefined }), kunjungan('X2', '2026-11-30')];
    expect(callPlanBulan(l, jadwal, 'S1', '2026-12')).toEqual({ selesai: 9, total: 11 });
    // Toko jadwal yang dikunjungi di tanggal lain = Non Route.
    expect(callPlanBulan([kunjungan('T0', '2026-12-08')], jadwal, 'S1', '2026-12')).toEqual({ selesai: 1, total: 11 });
  });
  it('toko sama di dua tanggal = 2 EC', () => {
    const r = ringkasPO([po('1', 'T1', '2026-12-07', [['A', 3]]), po('2', 'T1', '2026-12-14', [['A', 1]])], pm);
    expect(r).toMatchObject({ ec: 2, totalItem: 1, itemPerEc: 0.5, nilai: 4000 });
  });
});

describe('rincian toko GT', () => {
  const daftarPO = [po('1', 'T1', '2026-12-07', [['A', 3], ['B', 2]]), po('2', 'T1', '2026-12-14', [['A', 1]]), po('3', 'T1', '2026-11-30', [['A', 5]]), po('9', 'T1', '2026-12-07', [['A', 9]], 'S2')];
  const akt = {
    po: daftarPO,
    kunjungan: [kunjungan('T3', '2026-12-07')],
    penagihan: [{ kode_toko: 'T2', kode_salesman: 'S1', tanggal: '2026-12-07', nominal: 700, status: 'PARTIAL' } as Penagihan],
    stok: [
      { kode_toko: 'T1', tanggal: '2026-12-01', kompetitor: [{ nama_produk: 'Lama', qty: 1 }] },
      { kode_toko: 'T1', tanggal: '2026-12-07', kompetitor: [{ nama_produk: 'Haribo', qty: 5 }] },
      { kode_toko: 'T1', tanggal: '2026-12-08', kompetitor: [{ nama_produk: 'Besok', qty: 5 }] },
    ] as CekStok[],
  };
  const jalankan = (periode: string) =>
    rincianToko({
      sales: 'S1',
      periode,
      pjp: [{ kode_salesman: 'S1', nama_salesman: '', tanggal_kunjungan: '2026-12-07', kode_toko: 'T4' }],
      aktivitas: akt,
      produk: pm,
      channelToko: () => 'GT',
      namaToko: (k) => k,
      riwayat: indexRiwayat([['B', '2026-10-01', 4], ['Z', '2026-10-05', 7], ['A', '2025-01-02', 9], ['b', '2026-12-20', 1], ['B', '2026-08-01', 2], ['B', '2026-07-01', 1]].map(([kode_sku, tanggal_po, qty]) => ({ kode_toko: 'T1', kode_sku, tanggal_po, qty }) as HistoriSales)),
    });

  it('harian: PJP, PO, collection, kunjungan; riwayat sebelum periode; kompetitor terakhir', () => {
    const r = Object.fromEntries(jalankan('2026-12-07').map((x) => [x.kode_toko, x]));
    expect(Object.keys(r).sort()).toEqual(['T1', 'T2', 'T3', 'T4']);
    expect(r.T1).toMatchObject({ ec: 1, sku: 2, item: 2, nilai: 4000, tanggalKompetitor: '2026-12-07' });
    expect(r.T1.kompetitor[0].nama_produk).toBe('Haribo');
    // Semua histori upload tanpa batas jumlah order / periode; PO aplikasi tidak ikut.
    expect(r.T1.riwayat.map((h) => [h.principal, h.nilai, h.sku.map((x) => [x.kode_sku, x.qty, x.nilai])])).toEqual([
      ['CP PRINGLES', 9000, [['A', 9, 9000]]],
      ['CP Yupi', 4000, [['B', 8, 4000]]],
      ['Tanpa principal', 0, [['Z', 7, null]]],
    ]);
    expect(r.T2).toMatchObject({ coll: 700, ec: 0 });
    expect(r.T3.ec).toBe(0); // dikunjungi tanpa PO
    expect(r.T4).toMatchObject({ ec: 0, nilai: 0 });
  });
  it('jumlah rincian = total salesman (bulanan)', () => {
    const r = jalankan('2026-12');
    const t = ringkasPO(daftarPO.filter((p) => p.kode_salesman === 'S1' && p.tanggal.startsWith('2026-12')), pm, () => 'GT');
    const jml = (f: 'ec' | 'item' | 'nilai') => r.reduce((a, x) => a + x[f], 0);
    expect([jml('ec'), jml('item'), jml('nilai')]).toEqual([t.ec, t.totalItem, t.nilai]);
    expect(r.find((x) => x.kode_toko === 'T1')!.kompetitor[0].nama_produk).toBe('Besok');
  });
});

describe('target', () => {
  it('GT: principal cocok tanpa "CP "/huruf besar; total hanya principal bertarget', () => {
    const targets = [
      { kode_salesman: 'S1', divisi: 'pringles', periode: '2026-12', target_sales: 10_000 },
      { kode_salesman: 'S2', divisi: 'CP PRINGLES', periode: '2026-12', target_sales: 5_000 },
      { kode_salesman: 'S1', divisi: 'pringles', periode: '2026-11', target_sales: 99 },
    ];
    const nilai = nilaiDariPO([po('1', 'T1', '2026-12-07', [['A', 3], ['B', 2]])]);
    const s1 = pencapaianGT(targets, nilai, '2026-12', 's1');
    expect(s1).toMatchObject({ target: 10_000, realisasi: 3_000, persen: 30 });
    expect(s1.divisi.map((d) => [d.divisi, d.persen])).toEqual([['pringles', 30], ['CP Yupi', null]]);
    expect(pencapaianGT(targets, nilai, '2026-12')).toMatchObject({ target: 15_000, realisasi: 3_000, persen: 20 });
    expect(pencapaianGT([], nilai, '2026-12').persen).toBeNull();
  });
  it('GT: "CP Pringles" dan "Pringles" di file = baris ganda', () => {
    const h = parseSheet('targetgt', XLSX.utils.aoa_to_sheet([['kode_sr', 'principal', 'bulan', 'target'], ['s1', 'Pringles', 'Des 2026', '250.000.000'], ['S1', 'CP PRINGLES', '2026-12', 1]]));
    expect(h.valid).toEqual([{ kode_salesman: 'S1', divisi: 'Pringles', periode: '2026-12', target_sales: 250_000_000 }]);
    expect(h.error[0].alasan).toContain('sudah ada');
  });
  it('per toko + SKU: hanya PO toko, SKU, dan bulan itu', () => {
    const idx = indexTargetToko([{ kode_toko: 'T1', kode_sku: 'A', periode: '2026-12', target_sales: 6_000 }], barisRealisasi([po('1', 'T1', '2026-12-07', [['A', 3], ['B', 2]]), po('2', 'T2', '2026-12-07', [['A', 3]]), po('3', 'T1', '2026-11-07', [['A', 3]])], [], null));
    expect(idx.cari('t1', 'a', '2026-12')).toMatchObject({ realisasi: 3_000, sisa: 3_000, persen: 50 });
    expect(idx.cari('T2', 'A', '2026-12')).toBeNull();
    expect(targetPerToko(idx.laporan('2026-12')).get('T1')).toEqual({ target: 6_000, realisasi: 3_000, persen: 50 });
  });
});

describe('dashboard MT', () => {
  it('channel: MTI-CP / MTKA / MMKA / MTI-DC (nama lama MTI & MTI-GT diterima), variasi penulisan, selain itu belum diisi', () => {
    expect(['MTI', 'MTI-CP', 'mt-ka', 'MT KA', 'MMKA', 'mm-ka', 'MTI-GT', 'mti gt', 'MTI-DC', 'Minimarket', '', undefined].map(tipeMT)).toEqual(['MTICP', 'MTICP', 'MTKA', 'MTKA', 'MMKA', 'MMKA', 'MTIDC', 'MTIDC', 'MTIDC', 'LAIN', 'LAIN', 'LAIN']);
    const m = (tipe_outlet?: string, channel = 'MT') => ({ kode_toko: 'M1', channel, tipe_outlet });
    expect(indexTipeMT([m('MTI'), m('')]).get('M1')).toBe('MTICP');
    expect(indexTipeMT([m('MTI', 'GT')]).size).toBe(0);
  });
  it('toko yang dipegang beberapa SR dihitung sekali', () => {
    const sku = [{ listed: true, warning: 'BELUM_PERNAH' }, { listed: true, warning: null }, { listed: false, warning: null }] as SkuMSL[];
    const rows = ringkasStoreMT({ toko: ['M1', 'M1', 'M1', 'M2'], nama: (k) => k, tipe: () => 'MTICP', sku: (k) => (k === 'M1' ? sku : []), transaksi: new Map([['M1', { nilai: 10, jumlah: 1 }]]), target: new Map() });
    expect(rows.map((r) => r.kode_toko)).toEqual(['M1', 'M2']);
    expect(ringkasTipe(rows)).toMatchObject({ toko: 2, listed: 2, aktif: 1, persen: 50, target: { persen: null } });
    expect(ringkasTipe([]).persen).toBeNull();
  });
});

const master = [
  { kode_toko: 'T1', nama_toko: 'TOKO SATU', kode_salesman: 'S1', channel: 'GT' },
  { kode_toko: 'T2', nama_toko: 'TOKO DUA', kode_salesman: 'S2', channel: 'GT' },
  { kode_toko: 'M1', nama_toko: 'BORMA', kode_salesman: 'S3', channel: 'MT' },
] as MasterToko[];

describe('upload Secondary Sales', () => {
  const baca = (rows: unknown[][]) => bacaFileSs(XLSX.utils.aoa_to_sheet(rows), { channel: 'GT', produk, master });
  const H = ['Tanggal', 'Kode Toko', 'Nama Toko', 'Kode SKU', 'Qty', 'Satuan', 'Nilai'];

  it('nilai dari file; kosong = qty × harga; CAR; retur minus; baris kembar dijumlahkan', () => {
    const h = baca([
      ['LAPORAN SDR37'],
      H,
      ['07-12-2026', 'T1', '', 'A', 2, 'PCS', 1900],
      ['07-12-2026', 'T1', '', 'A', -1, '', '-950'],
      ['07-12-2026', '', 'toko dua', 'A', 1, 'CAR', null],
      ['01-01-2027', 'T1', '', 'B', 1, '', 0],
      ['TOTAL', null, null, null, 2, null, 950],
    ]);
    expect(h.error).toEqual([]);
    expect(h.rows).toEqual([
      { tanggal: '2026-12-07', kode_toko: 'T1', kode_sku: 'A', qty: 1, nilai: 950 },
      { tanggal: '2026-12-07', kode_toko: 'T2', kode_sku: 'A', qty: 12, nilai: 12_000 },
      { tanggal: '2027-01-01', kode_toko: 'T1', kode_sku: 'B', qty: 1, nilai: 0 },
    ]);
    expect(h).toMatchObject({ dariHarga: 1, digabung: 1, dilewati: 1, bulan: ['2026-12', '2027-01'], total: 12_950 });
  });
  it('baris salah ditolak dengan alasan; kolom wajib hilang', () => {
    const h = baca([H, ['07-12-2026', 'M1', '', 'A', 1], ['', 'T1', '', 'A', 1], ['07-12-2026', 'T1', '', 'X', 1], ['07-12-2026', 'T1', '', 'A', 'dua', '', 'abc'], ['07-12-2026', 'T1', '', 'B', 1, 'CAR']]);
    expect(h.rows).toEqual([]);
    expect(h.error.map((e) => e.baris)).toEqual([2, 3, 4, 5, 6]);
    expect(h.error[0].alasan).toContain('Data Store GT');
    expect(h.error[1].alasan).toBe('Tanggal kosong');
    expect(h.error[3].alasan).toMatch(/Qty harus angka.*Nilai harus angka/);
    expect(baca([['kode_sku', 'qty'], ['A', 1]]).kolomHilang).toEqual(['tanggal', 'kode_toko / nama_toko']);
  });
  it('template bisa langsung di-upload', () => {
    const wb = templateSs('GT', [{ tanggal: '2026-12-07', kode_toko: 'T1', nama_toko: 'TOKO SATU', kode_sku: 'A', qty: 3, nilai: 3000 }]);
    const h = bacaFileSs(wb.Sheets.SS, { channel: 'GT', produk, master });
    expect(h.error).toEqual([]);
    expect(h.total).toBe(3000);
  });
  it('hitungan dashboard', () => {
    const rows = [{ tanggal: '2026-12-07', kode_toko: 'T1', kode_sku: 'A', qty: 1, nilai: 10 }, { tanggal: '2026-12-08', kode_toko: 'T1', kode_sku: 'A', qty: 1, nilai: 5 }];
    expect(ssPerToko(rows)).toEqual([{ kode_toko: 'T1', nilai: 15, qty: 2, sku: 1 }]);
    expect(nilaiGTdariSs(rows.slice(0, 1), () => undefined, () => 'X')).toEqual([{ kode_salesman: '', divisi: 'X', kode_sku: 'A', nilai: 10 }]);
    expect(realisasiSs(rows)[1]).toEqual({ kode_toko: 'T1', kode_sku: 'A', bulan: '2026-12', nilai: 5 });
  });
});

describe('API /api/ss', () => {
  const x = (tanggal: string, kode_toko: string, nilai: number) => ({ tanggal, kode_toko, kode_sku: 'A', qty: 1, nilai });
  const post = (body: unknown) => new Request('http://x/api/ss', { method: 'POST', body: JSON.stringify(body) });
  const get = (q = 'channel=GT&bulan=2026-12') => new Request(`http://x/api/ss?${q}`);
  const SA = sesiUji();
  const siap = async () => {
    const s = memorySsStore();
    const d = memoryStore();
    await d.simpan('master', JSON.stringify(master), master.length);
    expect((await handleSs(post({ channel: 'GT', items: [x('2026-12-07', 'T1', 10), x('2026-12-08', 'T2', 20), x('2026-11-01', 'T1', 5)] }), s, d, SA)).status).toBe(200);
    const isi = async (sesi = SA, q?: string) => ((await (await handleSs(get(q), s, d, sesi)).json()).data as unknown[][]).map((r) => [r[0], r[1], r[4]]);
    return { s, d, isi };
  };

  it('upload ulang tidak dobel; ganti hanya menghapus bulan di file; channel terpisah', async () => {
    const { s, d, isi } = await siap();
    await handleSs(post({ channel: 'GT', items: [x('2026-12-07', 'T1', 11)] }), s, d, SA);
    expect(await isi()).toEqual([['2026-12-07', 'T1', 11], ['2026-12-08', 'T2', 20]]);
    await handleSs(post({ channel: 'GT', ganti: true, items: [x('2026-12-09', 'T1', 1)] }), s, d, SA);
    expect(await isi()).toEqual([['2026-12-09', 'T1', 1]]);
    expect(await isi(SA, 'channel=GT&bulan=2026-11')).toHaveLength(1);
    expect(await isi(SA, 'channel=MT&bulan=2026-12')).toEqual([]);
  });
  it('lingkup akun: hanya toko salesman-nya', async () => {
    const { isi } = await siap();
    expect(await isi(sesiUji({ peran: 'spv', lingkup: ['S2'] }))).toEqual([['2026-12-08', 'T2', 20]]);
  });
  it('izin & validasi', async () => {
    const { s, d } = await siap();
    const spv = sesiUji({ peran: 'spv', izin: { 'dashboard.gt': { lihat: true } } });
    expect((await handleSs(get(), s, d, null)).status).toBe(401);
    expect((await handleSs(get(), s, d, spv)).status).toBe(200);
    expect((await handleSs(get('channel=MT&bulan=2026-12'), s, d, spv)).status).toBe(403);
    const salesGt = sesiUji({ peran: 'sales', lingkup: ['S1'], izin: { 'app.gt': { lihat: true } } });
    const r = await handleSs(get(), s, d, salesGt);
    expect(((await r.json()).data as unknown[][]).map((x) => x[1])).toEqual(['T1']); // hanya tokonya sendiri
    expect((await handleSs(get('channel=MT&bulan=2026-12'), s, d, salesGt)).status).toBe(403);
    expect((await handleSs(post({ channel: 'GT', items: [x('2026-12-07', 'T1', 1)] }), s, d, salesGt)).status).toBe(403);
    expect((await handleSs(post({ channel: 'GT', items: [x('2026-12-07', 'T1', 1)] }), s, d, spv)).status).toBe(403);
    expect((await handleSs(get('channel=GT&bulan=2026-13'), s, d, SA)).status).toBe(400);
    for (const items of [[], [x('2026-02-30', 'T1', 1)], [x('2026-12-07', 'T1', 1.5)], [x('2026-12-07', '', 1)]]) expect((await handleSs(post({ channel: 'GT', items }), s, d, SA)).status).toBe(400);
  });
});
