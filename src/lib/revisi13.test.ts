/** Revisi setelah rev 7-12: HK, EC/ITEM SS, customer group, achievement RO/SS, stok MT. */
import { describe, expect, it } from 'vitest';
import { batasHk, ecPerHk, hariKerja } from './hariKerja';
import type { ProdukLengkap } from './order';
import { achievementToko, ssPerPrincipal } from './ringkasMT';
import { nilaiGTdariSs, realisasiSs, ringkasSs } from './ss';
import { daftarSkuStok } from './stock';
import { groupPerToko, indexTargetSales, indexTargetToko, pencapaianGT } from './target';
import type { MasterToko, SsRow } from './types';

const ss = (tanggal: string, kode_toko: string, kode_sku: string, qty: number, nilai: number): SsRow => ({ tanggal, kode_toko, kode_sku, qty, nilai });
const mt = (kode_toko: string, cust_group?: string, kode_salesman = 'M1') => ({ kode_toko, nama_toko: kode_toko, kode_salesman, channel: 'MT', cust_group }) as MasterToko;

describe('HK', () => {
  it('tanpa Minggu & libur nasional; Sabtu dan cuti bersama terhitung', () => {
    expect(hariKerja('2026-12', '2026-12-21')).toBe(18);
    expect(hariKerja('2026-12', '2026-12-24')).toBe(21); // cuti bersama tetap HK
    expect(hariKerja('2026-12', '2026-12-26')).toBe(22);
    expect(hariKerja('2026-12', '2027-01-15')).toBe(26); // tidak lewat akhir bulan
    expect(hariKerja('2026-12', '2026-11-30')).toBe(0);
    expect(hariKerja('2027-01', '2027-01-31')).toBe(24); // 31 − 5 Minggu − 2 libur
    expect(hariKerja('2028-01', '2028-01-31')).toBeNull();
  });
  it('batas: harian = tanggal; bulan berjalan = hari ini; bulan lampau = akhir bulan', () => {
    expect(batasHk('2026-12', '2026-12-05', '2026-12-21')).toBe('2026-12-05');
    expect(batasHk('2026-12', null, '2026-12-21')).toBe('2026-12-21');
    expect(batasHk('2026-11', null, '2026-12-21')).toBe('2026-11-30');
  });
  it('EC/HK 1 desimal; HK 0 / tidak diketahui = null', () => {
    expect(ecPerHk(50, 18).nilai).toBe(2.8);
    expect(ecPerHk(5, 0).nilai).toBeNull();
    expect(ecPerHk(5, null).nilai).toBeNull();
  });
});

it('SS: EC per toko per tanggal, ITEM memenuhi MOQ, retur tidak dihitung', () => {
  const pm = new Map([['A', { moq: 6, punyaMoq: true }]]);
  const rows = [ss('2026-12-01', 'T1', 'A', 6, 60), ss('2026-12-01', 'T1', 'B', 1, 10), ss('2026-12-02', 'T1', 'A', 5, 50), ss('2026-12-03', 'T2', 'A', -6, -60)];
  expect(ringkasSs(rows, pm, 'GT')).toEqual({ ec: 2, item: 2 });
});

describe('customer group MT', () => {
  const master = [mt('R', 'BORMA DAKOTA'), mt('R', 'YOGYA', 'M2'), mt('R', 'Borma Dkt', 'M3'), mt('C', 'BORMA CIJERAH'), mt('S', 'GRIYA'), mt('S', 'YOGYA', 'M2')];
  const target = (customer_group: string, periode = '2026-12') => ({ customer_group, kode_sku: 'A', periode, target_sales: 1000 });
  it('singkatan = nama lengkap; group terbanyak, seri = baris pertama', () => {
    const g = groupPerToko(master);
    expect(['R', 'C', 'S'].map((k) => g.get(k)?.nama)).toEqual(['BORMA DAKOTA', 'BORMA CIJERAH', 'GRIYA']);
  });
  it('target DKT tampil di toko DAKOTA; PO toko mengurangi sisa', () => {
    const idx = indexTargetSales([target('BORMA DKT'), target('BORMA INDP')], master, [{ kode_toko: 'R', kode_sku: 'A', bulan: '2026-12', nilai: 300 }]);
    expect(idx.cari('R', 'A', '2026-12')).toMatchObject({ group: 'BORMA DKT', target: 1000, sisa: 700 });
    expect(idx.adaTarget('R', '2026-12')).toBe(true);
    expect(idx.adaTarget('R', '2026-11')).toBe(false);
    expect(idx.tidakCocok('2026-12')).toEqual({ tanpaToko: ['BORMA INDP'], tanpaTarget: ['BORMA CIJERAH', 'GRIYA'] });
  });
});

it('GT: rincian SKU per principal dari SS berjumlah sama dengan total principal', () => {
  const rows = [ss('2026-12-01', 'T1', 'Y1', 1, 100), ss('2026-12-02', 'T1', 'Y1', 1, 50), ss('2026-12-02', 'T2', 'Y2', 1, 400), ss('2026-12-02', 'T3', 'Y2', 1, 999)];
  const nilai = nilaiGTdariSs(rows, (t) => (t === 'T3' ? 'S2' : 'S1'), () => 'CP Yupi');
  const [yupi] = pencapaianGT([{ kode_salesman: 'S1', divisi: 'Yupi', periode: '2026-12', target_sales: 1000 }], nilai, '2026-12', 'S1').divisi;
  expect(yupi).toMatchObject({ realisasi: 550, persen: 55, sku: [{ kode_sku: 'Y2', nilai: 400 }, { kode_sku: 'Y1', nilai: 150 }] });
});

it('MT: achievement toko; SKU tanpa target terlihat tetapi tidak menaikkan persen', () => {
  const target = [{ kode_toko: 'R', kode_sku: 'A', periode: '2026-12', target_sales: 1000 }, { kode_toko: 'X', kode_sku: 'A', periode: '2026-12', target_sales: 1 }];
  const [r, c] = achievementToko({
    toko: ['C', 'R', 'R'],
    nama: (k) => k,
    targetRo: indexTargetToko(target, [{ kode_toko: 'R', kode_sku: 'A', bulan: '2026-12', nilai: 250 }]).laporan('2026-12'),
    ss: realisasiSs([ss('2026-12-01', 'R', 'A', 1, 300), ss('2026-12-02', 'R', 'A', 1, 200), ss('2026-12-02', 'R', 'B', 1, 700), ss('2026-12-02', 'X', 'A', 1, 5)]),
    divisi: () => 'Yupi',
  });
  expect(r).toMatchObject({ kode_toko: 'R', ro: { target: 1000, persen: 25 }, ss: { realisasi: 500, persen: 50 }, nilaiSs: 1200 });
  expect(r.principal).toMatchObject([{ principal: 'Yupi', nilai: 1200, capaian: { persen: 50 }, sku: [{ kode_sku: 'B', nilai: 700, target: null }, { kode_sku: 'A', nilai: 500, target: 1000 }] }]);
  expect(c).toMatchObject({ kode_toko: 'C', ss: { persen: null }, nilaiSs: 0, principal: [] });
});

it('stok MT: semua SKU MT, SKU listed toko didahulukan', () => {
  const p = (kode_sku: string, channel: string) => ({ kode_sku, channel, divisi: 'D', nama_sku: kode_sku }) as ProdukLengkap;
  const produk = [p('A', 'MT'), p('B', 'MT'), p('G', 'GT')];
  expect(daftarSkuStok(produk, [], 'MT', new Set(['B'])).map((x) => x.kode_sku)).toEqual(['B', 'A', 'G']);
  expect(daftarSkuStok(produk, []).map((x) => x.kode_sku)).toEqual(['G']);
});

it('EC/HK dibagi jumlah salesman', () => {
  expect(ecPerHk(838, 19, 3)).toMatchObject({ nilai: 14.7, salesman: 3 });
  expect(ecPerHk(838, 19).nilai).toBe(44.1);
  expect(ecPerHk(10, 19, 0).nilai).toBeNull();
});

it('SS per principal: SKU yang terjual tetapi tidak listed tetap terlihat, dipisah', () => {
  const listed = new Map([['T1', new Set(['P1'])], ['T2', new Set<string>()]]);
  const rows = [ss('2026-12-01', 'T1', 'P1', 2, 100), ss('2026-12-01', 'T1', 'P2', 1, 50), ss('2026-12-02', 'T2', 'P1', 3, 300), ss('2026-12-02', 'T2', 'P1', -1, -20), ss('2026-12-02', 'LUAR', 'P1', 9, 999)];
  const m = ssPerPrincipal(rows, { boleh: (t) => t !== 'LUAR', divisi: () => 'CP PRINGLES', listed: (t) => listed.get(t) });
  expect(m.get('CP PRINGLES')).toEqual({
    principal: 'CP PRINGLES',
    nilai: 430,
    toko: 2,
    nilaiTidakListed: 330,
    sku: [{ kode_sku: 'P1', nilai: 380, toko: 2, tokoListed: 1 }, { kode_sku: 'P2', nilai: 50, toko: 1, tokoListed: 0 }],
  });
});
