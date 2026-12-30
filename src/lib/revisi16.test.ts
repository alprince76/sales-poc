/** Revisi 16: export PO ERP ringkas (CUST_CODE … UOM) + filter rentang Tgl PO. */
import { describe, expect, it } from 'vitest';
import { barisErp, dalamRentang, HEADER_ERP, rapikanRentang } from './infoPo';
import type { ItemPO } from './types';

const item = (kode_sku: string, qty: number, satuan: string) => ({ kode_sku, nama_sku: 'X', divisi: 'D', qty, satuan, harga: 1, subtotal: qty }) as ItemPO;

describe('barisErp', () => {
  it('satu baris per SKU, persis 11 kolom ERP berurutan, tanggal yyyymmdd, UOM PC', () => {
    const r = barisErp(
      { kode_toko: '104536', kode_salesman: '201028', po_no_sales: 'D1301226', tanggal: '2026-12-30', exp_date: '2027-01-06', req_delv_date: '2027-01-06', items: [item('129227', 12, 'Pcs'), item('129228', 2, 'car')] },
      { branch: 'K16', payment: 'K' },
    );
    expect(r).toHaveLength(2);
    expect(Object.keys(r[0])).toEqual([...HEADER_ERP]);
    expect(r[0]).toEqual({ CUST_CODE: '104536', SALESMAN: '201028', BRANCH: 'K16', PO_NO: 'D1301226', PO_DATE: '20261230', EXP_DATE: '20270106', 'REQ_DELV DATE': '20270106', PAYMENT: 'K', SKU: '129227', QTY: 12, UOM: 'PC' });
    expect(r[1].UOM).toBe('CAR');
  });

  it('field opsional kosong → string kosong', () => {
    const [r] = barisErp({ kode_toko: 'T', kode_salesman: 'S', tanggal: '2026-12-01', items: [item('A', 1, '')] }, { branch: '', payment: 'T' });
    expect(r).toMatchObject({ PO_NO: '', EXP_DATE: '', 'REQ_DELV DATE': '', BRANCH: '', PAYMENT: 'T', UOM: 'PC' });
  });
});

describe('rentang Tgl PO', () => {
  it('dari > sampai ditukar; batas kosong terbuka', () => {
    expect(rapikanRentang('2026-12-30', '2026-12-01')).toEqual(['2026-12-01', '2026-12-30']);
    expect(rapikanRentang('2026-12-01', '')).toEqual(['2026-12-01', '']);
    expect(dalamRentang('2026-12-15', '2026-12-01', '2026-12-30')).toBe(true);
    expect(dalamRentang('2026-11-30', '2026-12-01', '2026-12-30')).toBe(false);
    expect(dalamRentang('2026-12-30', '2026-12-01', '2026-12-30')).toBe(true);
    expect(dalamRentang('2020-01-01', '', '')).toBe(true);
  });
});
