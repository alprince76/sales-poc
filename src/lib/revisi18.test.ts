/** Revisi 18: Data Isi Karton (GT & MT), Data SR per salesman, Status PO (Historical PO MT). */
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { gabungProduk } from './order';
import { parseSheet } from './parse';
import { dalamSr, grupStatusPo, indexSr, srDari } from './sr';
import type { MasterToko } from './types';
import { keSatuanDasar } from './uploadPo';
import { bacaFileSs } from './uploadSs';

const sheet = (aoa: unknown[][]) => XLSX.utils.aoa_to_sheet(aoa);

describe('Data Isi Karton', () => {
  it('parse header Material / Numerator (deskripsi diabaikan), isi < 1 ditolak, SKU ganda ditolak', () => {
    const r = parseSheet(
      'isikarton',
      sheet([
        ['Material', 'Material Description', 'Numerator'],
        ['125416', 'Puck Processed Cheese Sticks 18x6x18g', 18],
        ['125418', 'Puck Jars 24x140g', 24],
        ['125419', 'X', 0],
        ['125416', 'dobel', 12],
      ]),
    );
    expect(r.valid).toEqual([
      { kode_sku: '125416', isi_karton: 18 },
      { kode_sku: '125418', isi_karton: 24 },
    ]);
    expect(r.error.map((e) => e.alasan)).toEqual([expect.stringMatching(/minimal 1/), expect.stringMatching(/sudah ada/)]);
  });

  it('isi karton upload mengalahkan MOQ GT dan nama SKU, GT & MT', () => {
    const produk = [{ kode_sku: '125416', nama_sku: 'Puck 18x6x18g', divisi: 'NIS', harga: 1000 }];
    const rules = [{ kode_sku: '125416', satuan: 'Pcs', moq: 1, isi_karton: 6 }];
    const isi = [{ kode_sku: '125416', isi_karton: 18 }];
    expect(gabungProduk(produk, rules, [], 'GT', isi)[0].isi_karton).toBe(18);
    expect(gabungProduk(produk, rules, [], 'MT', isi)[0].isi_karton).toBe(18);
    // Tanpa upload: sumber lama tetap.
    expect(gabungProduk(produk, rules, [], 'GT')[0].isi_karton).toBe(6);
  });

  it('upload SS dengan satuan CAR tidak ditolak setelah ada isi karton', () => {
    const produk0 = [{ kode_sku: '112777', nama_sku: 'Tanpa angka', divisi: 'NIS', harga: 1000 }];
    const master = [{ kode_salesman: '002', nama_salesman: 'ACE', kode_toko: '103387', nama_toko: 'BORMA', channel: 'MT' }] as MasterToko[];
    const ws = () =>
      sheet([
        ['tanggal', 'kode_toko', 'kode_sku', 'qty', 'satuan'],
        ['2026-12-01', '103387', '112777', 2, 'CAR'],
      ]);
    const tanpa = bacaFileSs(ws(), { channel: 'MT', produk: gabungProduk(produk0, [], [], 'MT'), master });
    expect(tanpa.error[0].alasan).toMatch(/Isi per karton SKU 112777 belum diketahui \(upload Data Isi Karton\)/);
    const dengan = bacaFileSs(ws(), { channel: 'MT', produk: gabungProduk(produk0, [], [], 'MT', [{ kode_sku: '112777', isi_karton: 24 }]), master });
    expect(dengan.error).toEqual([]);
    expect(dengan.rows[0]).toMatchObject({ qty: 48, nilai: 48_000 });
    expect(keSatuanDasar(3, 'CTN', { kode_sku: '1', satuan: 'Pcs', isi_karton: 12 })).toEqual({ qty: 36, alasan: null });
  });
});

describe('Data SR', () => {
  const master = [
    { kode_salesman: '0002', nama_salesman: 'ACE', kode_toko: 'T1', nama_toko: 'A', channel: 'MT' },
    { kode_salesman: '0009', nama_salesman: 'ARIL', kode_toko: 'T2', nama_toko: 'B', channel: 'MT' },
  ] as MasterToko[];

  it('parse: kode atau nama salesman wajib salah satu; duplikat ditolak; nama SR huruf besar', () => {
    const r = parseSheet(
      'sr',
      sheet([
        ['Salesman', 'Nama SR', 'Principal'],
        ['ACE', 'sr combine', 'PT Distriversa Buanamas'],
        ['ACE', 'SR COMBINE', 'PT. ANGGANA CATUR PRIMA'],
        ['', 'SR PURINA', 'NESTLE PURINA'],
        ['ACE', 'SR COMBINE', 'PT Distriversa Buanamas'],
      ]),
    );
    expect(r.valid).toHaveLength(2);
    expect(r.valid[0]).toEqual({ salesman: 'ACE', nama_sr: 'SR COMBINE', principal: 'PT Distriversa Buanamas' });
    expect(r.error.map((e) => e.alasan)).toEqual([expect.stringMatching(/salah satu/), expect.stringMatching(/sudah ada/)]);
  });

  it('index: cocok via kode (tanpa nol depan) atau nama; salesman tanpa SR = semua principal', () => {
    const idx = indexSr(
      [
        { salesman: 'ACE', nama_sr: 'SR COMBINE', principal: 'PT DISTRIVERSA BUANAMAS' },
        { kode_salesman: '9', nama_sr: 'SR PURINA', principal: 'Nestle Purina' },
      ],
      master,
    );
    const ace = srDari(idx, '002');
    expect(ace?.sr).toEqual(['SR COMBINE']);
    expect(dalamSr(ace, 'pt distriversa  buanamas')).toBe(true);
    expect(dalamSr(ace, 'NESTLE PURINA')).toBe(false);
    expect(dalamSr(srDari(idx, '0009'), 'NESTLE PURINA')).toBe(true);
    expect(srDari(idx, '777')).toBeUndefined();
    expect(dalamSr(srDari(idx, '777'), 'APA SAJA')).toBe(true);
  });
});

describe('Status PO', () => {
  it('parse header laporan ERP (Customer, Tgl SO, Product, Order Rejection Desc, POD Rejection Desc)', () => {
    const r = parseSheet(
      'statuspo',
      sheet([
        ['Customer', 'No PO', 'No SO', 'Tgl SO', 'Product', 'Product Desc', 'Qty Order', 'Status SO', 'Order Rejection Desc', 'POD Rejection Desc', 'Kolom Lain'],
        ['103387', 'D1', 'SO1', '24 Dec 2026', '125481', 'Olatte Peach', 30, 'Close', 'Salah Harga/Discount', '', 'x'],
        ['103387', 'D1', 'SO1', '24 Dec 2026', '125482', 'Olatte Apple', 30, 'Shipped', '', 'Toko tutup', 'x'],
      ]),
    );
    expect(r.error).toEqual([]);
    expect(r.valid[0]).toEqual({ kode_toko: '103387', no_po: 'D1', no_so: 'SO1', tanggal: '2026-12-24', kode_sku: '125481', nama_sku: 'Olatte Peach', qty: 30, status_so: 'Close', order_rejection: 'Salah Harga/Discount' });
    expect(r.valid[1]).toMatchObject({ status_so: 'Shipped', pod_rejection: 'Toko tutup' });
  });

  it('grup per PO/SO + tanggal, terbaru dulu, filter toko/tanggal/SKU, hitung ditolak', () => {
    const rows = [
      { kode_toko: 'T1', no_po: 'A', tanggal: '2026-10-01', kode_sku: '1' },
      { kode_toko: 'T1', no_po: 'B', tanggal: '2026-12-20', kode_sku: '1', order_rejection: 'Salah harga' },
      { kode_toko: 'T1', no_po: 'B', tanggal: '2026-12-20', kode_sku: '2', pod_rejection: 'Ditolak toko' },
      { kode_toko: 'T1', no_po: 'B', tanggal: '2026-12-20', kode_sku: '3' },
      { kode_toko: 'T1', no_po: 'C', tanggal: '2026-12-28', kode_sku: '9' },
      { kode_toko: 'T2', no_po: 'D', tanggal: '2026-12-28', kode_sku: '1' },
    ];
    const g = grupStatusPo(rows, 't1', '2026-11-01', (sku) => sku !== '9');
    expect(g.map((x) => x.no_po)).toEqual(['B']);
    expect(g[0]).toMatchObject({ ditolak: 2, tanggal: '2026-12-20' });
    expect(g[0].baris).toHaveLength(3);
    expect(grupStatusPo(rows, 'T1').map((x) => x.no_po)).toEqual(['C', 'B', 'A']);
  });
});
