/** Revisi 15: format PO ERP (PO_NO, EXP, REQ_DELV, PAYMENT, BRANCH), Data Branch, SKU belum transaksi per principal. */
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { normalizeDate } from './dates';
import { bacaPayment, branchPO, indexBranch, kunciSales, paymentDefault, tglErp, validasiInfoPo } from './infoPo';
import { gabungProduk } from './order';
import { bacaWorkbook, parseSheet } from './parse';
import { belumPerPrincipal } from './ringkasMT';
import type { MasterToko } from './types';
import { bacaFilePo, kunciGrup, templatePo, tokoSalesman, type KonteksPo } from './uploadPo';

const produk = gabungProduk(
  [
    { kode_sku: '129227', nama_sku: 'Pringles Original', divisi: 'CP PRINGLES', harga: 20_000 },
    { kode_sku: '129228', nama_sku: 'Pringles Sour Cream', divisi: 'CP PRINGLES', harga: 21_000 },
  ],
  [],
);
const master = [
  { kode_salesman: '201028', nama_salesman: 'ACE', kode_toko: '104536', nama_toko: 'TOKO A', tipe_bayar: 'TUNAI' },
  { kode_salesman: '201028', nama_salesman: 'ACE', kode_toko: '104537', nama_toko: 'TOKO B', tipe_bayar: 'KREDIT' },
] as MasterToko[];
const ctx: KonteksPo = {
  channel: 'GT',
  kodeSalesman: '201028',
  D: '2026-12-30',
  produk,
  master,
  tokoBoleh: tokoSalesman(master, [], '201028'),
  outstanding: () => 0,
  sudahPo: () => false,
  branch: 'K16',
};
const HEADER = ['CUST_CODE', 'SALESMAN', 'BRANCH', 'PO_NO', 'PO_DATE', 'EXP_DATE', 'REQ_DELV DATE', 'PAYMENT', 'SKU', 'QTY', 'UOM'];
const ws = (rows: unknown[][]) => XLSX.utils.aoa_to_sheet([HEADER, ...rows]);

describe('tanggal yyyymmdd', () => {
  it('angka dan teks 8 digit dibaca sebagai yyyymmdd; serial Excel tetap jalan', () => {
    expect(normalizeDate(20261230)).toBe('2026-12-30');
    expect(normalizeDate('20270106')).toBe('2027-01-06');
    expect(normalizeDate(20261332)).toBeNull();
    expect(normalizeDate(46021)).toBe('2025-12-30');
    expect(tglErp('2026-12-30')).toBe('20261230');
  });
});

describe('upload PO format ERP', () => {
  it('dikelompokkan per toko + tanggal + PO_NO; info header tersimpan', () => {
    const h = bacaFilePo(
      ws([
        [104536, 201028, 'K16', 'D1301226', 20261230, 20270106, 20270106, 'K', 129227, 12, 'PC'],
        [104536, 201028, 'K16', 'D1301226', 20261230, 20270106, 20270106, 'K', 129228, 6, 'PC'],
        [104536, 201028, 'K16', 'D1301227', 20261230, '', '', '', 129227, 3, 'PC'],
        [104537, '', '', '', '', '', '', '', 129227, 1, ''],
      ]),
      ctx,
    );
    expect(h.error).toEqual([]);
    expect(h.grup).toHaveLength(3);
    const a = h.grup.find((g) => g.info.po_no_sales === 'D1301226')!;
    expect(a.items).toHaveLength(2);
    expect(a.tanggal).toBe('2026-12-30');
    expect(a.info).toEqual({ po_no_sales: 'D1301226', exp_date: '2027-01-06', req_delv_date: '2027-01-06', payment: 'K', branch: 'K16' });
    // PAYMENT kosong → dari tipe bayar toko (TUNAI → T); BRANCH kosong → Data Branch.
    expect(h.grup.find((g) => g.info.po_no_sales === 'D1301227')!.info.payment).toBe('T');
    const b = h.grup.find((g) => g.kode_toko === '104537')!;
    expect(b.info).toMatchObject({ payment: 'K', branch: 'K16' });
    expect(b.tanggal).toBe('2026-12-30');
    expect(new Set(h.grup.map(kunciGrup)).size).toBe(3);
  });

  it('SALESMAN lain, PAYMENT salah, tanggal tidak terbaca / sebelum PO_DATE → error baris', () => {
    const h = bacaFilePo(
      ws([
        [104536, 999, '', '', '', '', '', '', 129227, 1, ''],
        [104536, '', '', '', '', '', '', 'X', 129227, 1, ''],
        [104536, '', '', '', '', 'besok', '', '', 129227, 1, ''],
        [104536, '', '', '', 20261230, 20261201, '', '', 129227, 1, ''],
      ]),
      ctx,
    );
    expect(h.grup).toHaveLength(0);
    expect(h.error.map((e) => e.alasan)).toEqual([
      expect.stringContaining('bukan kode salesman Anda'),
      expect.stringContaining('PAYMENT harus K'),
      expect.stringContaining('EXP_DATE tidak terbaca'),
      expect.stringContaining('sebelum PO_DATE'),
    ]);
  });

  it('kode salesman tanpa nol depan tetap cocok; BRANCH beda dengan Data Branch → peringatan; isi beda dalam satu PO → peringatan', () => {
    const c: KonteksPo = { ...ctx, kodeSalesman: '0201028' };
    const h = bacaFilePo(
      ws([
        [104536, 201028, 'K17', 'P1', '', 20270101, '', 'K', 129227, 1, ''],
        [104536, 201028, 'K17', 'P1', '', 20270102, '', 'K', 129228, 1, ''],
      ]),
      c,
    );
    expect(h.error).toEqual([]);
    expect(h.grup[0].info.branch).toBe('K17');
    expect(h.grup[0].info.exp_date).toBe('2027-01-01');
    expect(h.grup[0].peringatan.join()).toMatch(/BRANCH K17 beda dengan Data Branch \(K16\)/);
    expect(h.grup[0].peringatan.join()).toMatch(/EXP_DATE berbeda antarbaris/);
  });

  it('MT selalu K; PAYMENT T diberi peringatan', () => {
    const h = bacaFilePo(ws([[104536, '', '', '', '', '', '', 'T', 129227, 1, '']]), { ...ctx, channel: 'MT' });
    expect(h.grup[0].info.payment).toBe('K');
    expect(h.grup[0].peringatan).toContain('PAYMENT MT selalu K (Kredit)');
  });

  it('sudahPo memakai PO_NO bila diisi', () => {
    const h = bacaFilePo(ws([[104536, '', '', 'P9', '', '', '', '', 129227, 1, '']]), { ...ctx, sudahPo: (_k, _t, no) => no === 'P9' });
    expect(h.grup[0].sudahPo).toBe(true);
    expect(h.grup[0].peringatan.join()).toMatch(/PO_NO P9 sudah pernah dibuat/);
  });

  it('template berheader ERP, terisi salesman/branch/payment, dan bisa di-upload balik', () => {
    const wb = bacaWorkbook(
      XLSX.write(
        templatePo('GT', [{ kode_toko: '104536', nama_toko: 'TOKO A', kode_sku: '129227', qty: 12 }], '2026-12-30', true, [], {
          kodeSalesman: '201028',
          branch: 'K16',
          payment: (k) => paymentDefault('GT', master.find((m) => m.kode_toko === k)?.tipe_bayar),
        }),
        { type: 'array', bookType: 'xlsx' },
      ),
    );
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets.PO, { header: 1 });
    expect(aoa[0]).toEqual(HEADER);
    expect(aoa[1]).toEqual(['104536', '201028', 'K16', '', 20261230, '', '', 'T', '129227', 12, 'PC']);
    const h = bacaFilePo(wb.Sheets.PO, ctx);
    expect(h.error).toEqual([]);
    expect(h.grup[0].info).toMatchObject({ payment: 'T', branch: 'K16' });
  });
});

describe('info PO', () => {
  it('payment default, baca payment, validasi tanggal', () => {
    expect(paymentDefault('MT', 'TUNAI')).toBe('K');
    expect(paymentDefault('GT', 'TUNAI')).toBe('T');
    expect(paymentDefault('GT', 'KREDIT')).toBe('K');
    expect(paymentDefault('GT', undefined)).toBe('K');
    expect(bacaPayment('kredit')).toBe('K');
    expect(bacaPayment('cash')).toBe('T');
    expect(bacaPayment('X')).toBeNull();
    expect(validasiInfoPo('2026-12-30', { exp_date: '2026-12-29' })).toHaveLength(1);
    expect(validasiInfoPo('2026-12-30', { exp_date: '2026-12-30', req_delv_date: '2027-01-02' })).toEqual([]);
  });
});

describe('Data Branch', () => {
  it('parse: alias header, duplikat salesman ditolak; index tanpa nol depan', () => {
    const r = parseSheet(
      'branch',
      XLSX.utils.aoa_to_sheet([
        ['kode_branch', 'kode_salesman', 'salesman'],
        ['k16', '002', 'ACE'],
        ['K16', '003', 'BUDI'],
        ['K17', '002', 'ACE LAGI'],
      ]),
    );
    expect(r.valid).toEqual([
      { kode_branch: 'K16', kode_salesman: '002', salesman: 'ACE' },
      { kode_branch: 'K16', kode_salesman: '003', salesman: 'BUDI' },
    ]);
    expect(r.error[0].alasan).toMatch(/sudah ada/);
    const idx = indexBranch(r.valid);
    expect(idx.get(kunciSales(2))).toBe('K16');
    expect(branchPO({ kode_salesman: '0003' }, idx)).toBe('K16');
    expect(branchPO({ kode_salesman: '0003', branch: 'K99' }, idx)).toBe('K99');
    expect(branchPO({ kode_salesman: '9' }, idx)).toBe('');
  });
});

describe('SKU belum transaksi per principal', () => {
  it('kelompok principal → SKU → toko, urut kode principal, SKU urut jumlah toko', () => {
    const sku: Record<string, { kode_sku: string; nama_sku: string; divisi: string; warning: boolean }[]> = {
      T1: [
        { kode_sku: 'A', nama_sku: 'Pringles A', divisi: 'CP PRINGLES', warning: true },
        { kode_sku: 'B', nama_sku: 'Pringles B', divisi: 'CP PRINGLES', warning: true },
        { kode_sku: 'C', nama_sku: 'Yupi C', divisi: 'CP YUPI', warning: false },
      ],
      T2: [
        { kode_sku: 'B', nama_sku: 'Pringles B', divisi: 'CP PRINGLES', warning: true },
        { kode_sku: 'D', nama_sku: 'Lain D', divisi: '', warning: true },
      ],
    };
    const r = belumPerPrincipal(
      [
        { kode_toko: 'T1', nama_toko: 'Toko 1' },
        { kode_toko: 'T2', nama_toko: 'Toko 2' },
      ],
      (k) => sku[k] ?? [],
    );
    const pr = r.find((x) => x.principal === 'CP PRINGLES')!;
    expect(pr.sku.map((x) => [x.kode, x.toko.length])).toEqual([
      ['B', 2],
      ['A', 1],
    ]);
    expect(pr.tokoSku).toBe(3);
    expect(pr.toko).toBe(2);
    expect(r.some((x) => x.principal === 'CP YUPI')).toBe(false);
    expect(r.find((x) => x.principal === 'Tanpa principal')!.sku[0].kode).toBe('D');
  });
});
