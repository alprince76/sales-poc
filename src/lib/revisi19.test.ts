/** Revisi 19: hapus permanen PO dari tab Dihapus. */
import { describe, expect, it } from 'vitest';
import { perubahanArsip } from '../../netlify/lib/aktivitas';
import { arsipkanPO, hapusPermanenPO, poAktif, poArsip, pulihkanPO } from './arsip';
import { nomorPOBanyak } from './sinkronAktivitas';
import type { PurchaseOrder } from './types';

const po = (id: string, no: string): PurchaseOrder => ({
  id,
  no_po: no,
  kode_toko: 'T1',
  kode_salesman: 'SLSM01',
  tanggal: '2026-12-30',
  items: [{ kode_sku: '1', nama_sku: 'A', divisi: 'X', satuan: 'Pcs', qty: 2, harga: 1000, subtotal: 2000 }],
  total: 2000,
  status: 'TERKIRIM',
  po_no_sales: 'D1',
  createdAt: '2026-12-30T01:00:00.000Z',
});

describe('hapus permanen PO', () => {
  const awal = [po('a', 'PO/2026/12/SLSM01-0001'), po('b', 'PO/2026/12/SLSM01-0002')];
  const arsip = arsipkanPO(awal, new Set(['a', 'b']), 'Admin', '2026-12-31T01:00:00.000Z');

  it('hanya PO di tab Dihapus; isi dibuang, nomor tetap; hilang dari tab Dihapus dan tidak bisa dipulihkan', () => {
    const aktifDulu = hapusPermanenPO(awal, new Set(['a']), 'Admin', 'w');
    expect(aktifDulu).toEqual(awal); // PO aktif tidak bisa langsung dihapus permanen
    const h = hapusPermanenPO(arsip, new Set(['a']), 'Admin', '2026-12-31T02:00:00.000Z');
    expect(h[0]).toEqual({ id: 'a', no_po: 'PO/2026/12/SLSM01-0001', kode_toko: 'T1', kode_salesman: 'SLSM01', tanggal: '2026-12-30', items: [], total: 0, status: 'TERKIRIM', dihapus: arsip[0].dihapus, permanen: { waktu: '2026-12-31T02:00:00.000Z', oleh: 'Admin' }, createdAt: '2026-12-30T01:00:00.000Z' });
    expect(poArsip(h).map((p) => p.id)).toEqual(['b']);
    expect(poAktif(h)).toEqual([]);
    expect(pulihkanPO(h, new Set(['a', 'b']), 'Admin', 'w').map((p) => [p.id, !!p.dihapus])).toEqual([['a', true], ['b', false]]);
  });

  it('nomor PO yang dihapus permanen tidak dipakai ulang', () => {
    const h = hapusPermanenPO(arsip, new Set(['a', 'b']), 'Admin', 'w');
    expect(nomorPOBanyak(h, [{ kode_salesman: 'SLSM01', tanggal: '2026-12-31' }])).toEqual(['PO/2026/12/SLSM01-0003']);
  });

  it('server mencatat hapus permanen terpisah dari arsip', () => {
    const sekarang = Date.parse('2026-12-31T02:01:00.000Z');
    const h = hapusPermanenPO(arsip, new Set(['a']), 'Admin', '2026-12-31T02:00:00.000Z');
    expect(perubahanArsip([{ jenis: 'po', id: 'a', data: h[0] }], sekarang)).toEqual({ arsip: [], pulih: [], permanen: ['PO/2026/12/SLSM01-0001'] });
  });
});
