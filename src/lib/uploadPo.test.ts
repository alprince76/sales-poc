/** v16: upload PO Excel (GT per hari, MT per toko). */
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { gabungProduk } from './order';
import { bacaWorkbook } from './parse';
import type { MasterToko } from './types';
import { bacaFilePo, kunciGrup, pilihAwal, templatePo, tokoSalesman, type KonteksPo } from './uploadPo';

const produk = gabungProduk(
  [
    { kode_sku: '114608', nama_sku: 'Yupi Albylicious Mini Bag', divisi: 'CP YUPI', harga: 2_853 },
    { kode_sku: '122121', nama_sku: 'NP Koepoe Pewarna', divisi: 'CP BELIBIS', harga: 6_500 },
    { kode_sku: '999999', nama_sku: 'Nonaktif', divisi: 'X', harga: 1, status_aktif: false },
  ],
  [{ kode_sku: '114608', satuan: 'Pcs', moq: 3, isi_karton: 12 }],
);
const master = [
  { kode_salesman: '000032', nama_salesman: 'Jajang', kode_toko: 'A01329', nama_toko: 'AL FAZZA', tipe_bayar: 'KREDIT', limit_kredit: 2_205_984 },
  { kode_salesman: '000032', nama_salesman: 'Jajang', kode_toko: 'A00001', nama_toko: 'KECIL', tipe_bayar: 'KREDIT', limit_kredit: 10_000 },
  { kode_salesman: '000033', nama_salesman: 'Yudha', kode_toko: 'B00001', nama_toko: 'MILIK YUDHA' },
] as MasterToko[];
const ctx: KonteksPo = {
  channel: 'GT',
  kodeSalesman: '000032',
  D: '2026-11-17',
  produk,
  master,
  tokoBoleh: tokoSalesman(master, [{ kode_salesman: '000032', kode_toko: 'P99' }], '000032'),
  outstanding: (k) => (k === 'A01329' ? 866_764 : 0),
  sudahPo: (k) => k === 'A01329',
};
const ws = (aoa: unknown[][]) => XLSX.utils.aoa_to_sheet(aoa);

describe('upload PO GT', () => {
  it('kelompok per toko, alias header, baris judul & TOTAL dilewati, CAR → Pcs, duplikat dijumlah', () => {
    const h = bacaFilePo(
      ws([
        ['PO HARIAN SALESMAN JAJANG'],
        [],
        ['Outlet', 'SKU', 'Quantity', 'UOM'],
        ['A01329', '114608', 1, 'CAR'],
        ['a01329', '114608', 3, ''],
        ['A01329', '122121', '2', 'PCS'],
        ['P99', '122121', 1, ''],
        ['', '', 7, ''],
      ]),
      ctx,
    );
    expect(h.kolomHilang).toEqual([]);
    expect(h.error).toEqual([]);
    expect(h.dilewati).toBe(1);
    const a = h.grup.find((g) => g.kode_toko === 'A01329')!;
    expect(a.items.map((i) => `${i.kode_sku}:${i.qty}`).sort()).toEqual(['114608:15', '122121:2']);
    expect(a.total).toBe(15 * 2_853 + 2 * 6_500);
    expect(a.tanggal).toBe('2026-11-17');
    expect(a.peringatan).toContain('Toko ini sudah punya PO di tanggal yang sama');
    expect(h.grup.map((g) => g.kode_toko).sort()).toEqual(['A01329', 'P99']);
  });

  it('error per baris dengan bahasa biasa; toko melebihi limit tetap bisa, ditandai', () => {
    const h = bacaFilePo(
      ws([
        ['kode_toko', 'kode_sku', 'qty', 'tanggal'],
        ['B00001', '114608', 1, ''],
        ['A01329', 'XXXX', 1, ''],
        ['A01329', '999999', 1, ''],
        ['A01329', '114608', 0, ''],
        ['A01329', '114608', 'dua', ''],
        ['A00001', '122121', 5, '18-11-2026'],
      ]),
      ctx,
    );
    expect(h.error.map((e) => [e.baris, e.alasan])).toEqual([
      [2, 'Toko B00001 bukan toko Anda (tidak ada di coverage salesman)'],
      [3, 'SKU XXXX tidak ada di Master SKU'],
      [4, 'SKU 999999 tidak aktif'],
      [5, 'Qty harus lebih dari 0'],
      [6, 'Qty harus angka, bukan "dua"'],
    ]);
    const kecil = h.grup.find((g) => g.kode_toko === 'A00001')!;
    expect(kecil.tanggal).toBe('2026-11-18');
    expect(kecil.ditolak).toBeNull();
    expect(kecil.tidakRelease).toBe(true);
    expect(kecil.peringatan.join()).toMatch(/Melebihi limit kredit/);
  });

  it('kolom wajib tidak ada → kolomHilang', () => {
    expect(bacaFilePo(ws([['sku', 'qty'], ['114608', 1]]), ctx).kolomHilang).toEqual(['nama_toko']);
  });

  it('template GT & MT bisa langsung di-upload balik tanpa error', () => {
    const wbGt = bacaWorkbook(XLSX.write(templatePo('GT', [{ kode_toko: 'A01329', nama_toko: 'AL FAZZA', kode_sku: '114608', qty: 3 }], '2026-11-17'), { type: 'array', bookType: 'xlsx' }));
    expect(bacaFilePo(wbGt.Sheets.PO, ctx)).toMatchObject({ error: [], kolomHilang: [] });
    const wbMt = bacaWorkbook(XLSX.write(templatePo('MT', [{ kode_sku: '122121', qty: 2 }], '2026-11-17'), { type: 'array', bookType: 'xlsx' }));
    const mt = bacaFilePo(wbMt.Sheets.PO, { ...ctx, channel: 'MT', tokoTetap: 'MT00001' });
    expect(mt.error).toEqual([]);
    expect(mt.grup).toHaveLength(1);
    expect(mt.grup[0]).toMatchObject({ kode_toko: 'MT00001', ditolak: null });
  });
});

describe('upload PO MT banyak toko', () => {
  const mtCtx: KonteksPo = { ...ctx, channel: 'MT', sudahPo: (k) => k === 'A01329', outstanding: () => 0 };

  it('dikelompokkan per toko, toko di luar coverage ditolak, CAR dikali isi karton, tanpa cek kredit', () => {
    const h = bacaFilePo(
      ws([
        ['kode_toko', 'kode_sku', 'qty', 'satuan'],
        ['A01329', '114608', 1, 'CAR'],
        ['A00001', '122121', 100000, 'PCS'],
        ['B00001', '122121', 1, 'PCS'],
        ['P99', '555555', 1, 'PCS'],
      ]),
      mtCtx,
    );
    expect(h.grup.map((g) => g.kode_toko).sort()).toEqual(['A00001', 'A01329']);
    expect(h.grup.find((g) => g.kode_toko === 'A01329')!.items[0].qty).toBe(12);
    expect(h.grup.every((g) => g.ditolak === null)).toBe(true);
    expect(h.error.length).toBeGreaterThanOrEqual(2);
  });

  it('pilihAwal: toko yang sudah punya PO di tanggal sama tidak tercentang; toko dengan faktur overdue tetap tercentang', () => {
    const h = bacaFilePo(ws([['kode_toko', 'kode_sku', 'qty'], ['A01329', '114608', 1], ['A00001', '122121', 1]]), mtCtx);
    const pilih = pilihAwal(h.grup);
    expect(h.grup.find((g) => g.kode_toko === 'A01329')!.sudahPo).toBe(true);
    expect([...pilih]).toEqual(['A00001|2026-11-17|']);
    const gt = bacaFilePo(ws([['kode_toko', 'kode_sku', 'qty'], ['A00001', '122121', 100]]), { ...ctx, sudahPo: () => false, tertahan: () => ['F1'] });
    // Faktur overdue tidak lagi menolak: tetap tercentang, hanya peringatan.
    expect(gt.grup[0].ditolak).toBeNull();
    expect(pilihAwal(gt.grup).has(kunciGrup(gt.grup[0]))).toBe(true);
  });

  it('template MT banyak toko punya kolom CUST_CODE dan bisa di-upload balik', () => {
    const wb = bacaWorkbook(XLSX.write(templatePo('MT', [{ kode_toko: 'A00001', nama_toko: 'KECIL', kode_sku: '122121', qty: 2 }], '2026-11-17', true), { type: 'array', bookType: 'xlsx' }));
    const h = bacaFilePo(wb.Sheets.PO, mtCtx);
    expect(h).toMatchObject({ error: [], kolomHilang: [] });
    expect(h.grup).toHaveLength(1);
  });
});

describe('upload PO banyak toko: acuan nama toko', () => {
  const ctxNama: KonteksPo = { ...ctx, sudahPo: () => false };
  const kodeGrup = (rows: unknown[][], c = ctxNama) => bacaFilePo(ws(rows), c);

  it('hanya nama_toko: dikelompokkan ke kode toko salesman; huruf, spasi, tanda baca tidak masalah', () => {
    const h = kodeGrup([
      ['nama_toko', 'kode_sku', 'qty'],
      ['al fazza', '114608', 1],
      ['  AL-FAZZA ', '122121', 2],
      ['Kecil', '122121', 1],
    ]);
    expect(h.error).toEqual([]);
    expect(h.grup.map((g) => g.kode_toko).sort()).toEqual(['A00001', 'A01329']);
    expect(h.grup.find((g) => g.kode_toko === 'A01329')!.items).toHaveLength(2);
  });

  it('nama tidak ada → error dengan saran; toko milik salesman lain tidak cocok', () => {
    const h = kodeGrup([
      ['nama_toko', 'kode_sku', 'qty'],
      ['AL FAZZ', '114608', 1],
      ['AL', '114608', 1],
      ['MILIK YUDHA', '114608', 1],
    ]);
    expect(h.grup).toHaveLength(0);
    expect(h.error).toHaveLength(3);
    expect(h.error[0].alasan).toContain('Mungkin: AL FAZZA');
    expect(h.error[1].alasan).toContain('tidak ditemukan');
    expect(h.error[2].alasan).toContain('tidak ditemukan');
  });

  it('nama kembar dalam coverage → minta kode_toko; dengan kode_toko tetap bisa', () => {
    const m2 = [...master, { kode_salesman: '000032', nama_salesman: 'Jajang', kode_toko: 'A09999', nama_toko: 'Al Fazza' }] as MasterToko[];
    const c2: KonteksPo = { ...ctxNama, master: m2, tokoBoleh: tokoSalesman(m2, [], '000032') };
    const h = kodeGrup([['nama_toko', 'kode_sku', 'qty'], ['AL FAZZA', '114608', 1]], c2);
    expect(h.error[0].alasan).toContain('lebih dari satu');
    const h2 = kodeGrup([['nama_toko', 'kode_toko', 'kode_sku', 'qty'], ['AL FAZZA', 'A09999', '114608', 1]], c2);
    expect(h2.error).toEqual([]);
    expect(h2.grup[0].kode_toko).toBe('A09999');
  });

  it('kolom kode_toko saja tetap bekerja; kolom "Outlet" berisi kode juga dikenali', () => {
    expect(kodeGrup([['kode_toko', 'kode_sku', 'qty'], ['A01329', '114608', 1]]).grup[0].kode_toko).toBe('A01329');
    expect(kodeGrup([['Outlet', 'SKU', 'Qty'], ['A01329', '114608', 1]]).grup[0].kode_toko).toBe('A01329');
  });
});

describe('template GT banyak toko: kolom kode_toko + Daftar Toko', () => {
  it('nama kembar bisa dibedakan lewat kode_toko dan template bisa di-upload balik', () => {
    const m2 = [...master, { kode_salesman: '000032', nama_salesman: 'Jajang', kode_toko: 'A09999', nama_toko: 'AL FAZZA' }] as MasterToko[];
    const c2: KonteksPo = { ...ctx, master: m2, tokoBoleh: tokoSalesman(m2, [], '000032'), sudahPo: () => false };
    const daftar = [{ kode_toko: 'A09999', nama_toko: 'AL FAZZA' }];
    const wb = bacaWorkbook(XLSX.write(templatePo('GT', [{ ...daftar[0], kode_sku: '122121', qty: 2 }], '2026-11-17', true, daftar), { type: 'array', bookType: 'xlsx' }));
    expect(XLSX.utils.sheet_to_json(wb.Sheets.PO, { header: 1 })[0]).toEqual(['CUST_CODE', 'SALESMAN', 'BRANCH', 'PO_NO', 'PO_DATE', 'EXP_DATE', 'REQ_DELV DATE', 'PAYMENT', 'SKU', 'QTY', 'UOM']);
    expect(XLSX.utils.sheet_to_json(wb.Sheets['Daftar Toko'])).toEqual(daftar);
    const h = bacaFilePo(wb.Sheets.PO, c2);
    expect(h.error).toEqual([]);
    expect(h.grup.map((g) => g.kode_toko)).toEqual(['A09999']);
  });

  it('template MT per toko tanpa CUST_CODE dan tanpa Daftar Toko; MT banyak toko pakai CUST_CODE + Daftar Toko', () => {
    const per = templatePo('MT', [{ kode_sku: '122121', qty: 2 }], '2026-11-17', false);
    expect(XLSX.utils.sheet_to_json(per.Sheets.PO, { header: 1 })[0]).toEqual(['SALESMAN', 'BRANCH', 'PO_NO', 'PO_DATE', 'EXP_DATE', 'REQ_DELV DATE', 'PAYMENT', 'SKU', 'QTY', 'UOM']);
    expect(per.SheetNames).toEqual(['PO', 'Petunjuk']);
    const wb = templatePo('MT', [{ kode_toko: 'A00001', nama_toko: 'KECIL', kode_sku: '122121', qty: 2 }], '2026-11-17', true, [{ kode_toko: 'A00001', nama_toko: 'KECIL' }]);
    expect(XLSX.utils.sheet_to_json(wb.Sheets.PO, { header: 1 })[0]).toContain('CUST_CODE');
    expect(wb.SheetNames).toEqual(['PO', 'Petunjuk', 'Daftar Toko']);
  });
});

describe('upload PO GT: faktur overdue tertahan', () => {
  it('toko dengan faktur tertahan tetap bisa disubmit, dengan peringatan; MT tidak memeriksa', () => {
    const rows = [['kode_toko', 'kode_sku', 'qty'], ['A01329', '114608', 3]];
    const c: KonteksPo = { ...ctx, sudahPo: () => false, tertahan: () => ['F1'] };
    const h = bacaFilePo(ws(rows), c);
    expect(h.grup[0].ditolak).toBeNull();
    expect(h.grup[0].peringatan.join()).toMatch(/1 faktur overdue/);
    expect(pilihAwal(h.grup).size).toBe(1);
    const mt = bacaFilePo(ws(rows), { ...c, channel: 'MT' }).grup[0];
    expect(mt.ditolak).toBeNull();
    expect(mt.peringatan.join()).not.toMatch(/overdue/);
  });
});
