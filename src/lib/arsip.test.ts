/** Arsip PO (hapus yang bisa dipulihkan) dan hak akses barunya. */
import { describe, expect, it } from 'vitest';
import { izinPenuh, boleh, peranBawaan } from './akses';
import { arsipkanPO, poAktif, poArsip, pulihkanPO } from './arsip';
import { nomorPO } from './sinkronAktivitas';
import type { PurchaseOrder } from './types';

const po = (id: string, no_po: string, total = 1000): PurchaseOrder => ({
  id,
  no_po,
  kode_toko: 'T1',
  kode_salesman: '000033',
  tanggal: '2026-12-04',
  items: [],
  total,
  status: 'TERKIRIM',
  createdAt: '2026-12-04T03:00:00Z',
});
const semua = [po('a', 'PO/2026/12/000033-0001'), po('b', 'PO/2026/12/000033-0002'), po('c', 'PO/2026/12/000033-0003')];

describe('arsip PO', () => {
  it('arsipkan hanya yang dipilih; mencatat siapa dan kapan; daftar asli tidak berubah', () => {
    const hasil = arsipkanPO(semua, new Set(['b']), 'Admin Satu', '2026-12-04T05:00:00Z');
    expect(poAktif(hasil).map((p) => p.id)).toEqual(['a', 'c']);
    expect(poArsip(hasil)).toEqual([{ ...semua[1], dihapus: { waktu: '2026-12-04T05:00:00Z', oleh: 'Admin Satu' } }]);
    expect(semua.every((p) => !p.dihapus)).toBe(true);
  });

  it('PO yang sudah arsip tidak ditimpa penandanya', () => {
    const sekali = arsipkanPO(semua, new Set(['a']), 'Admin Satu', 't1');
    const dua = arsipkanPO(sekali, new Set(['a']), 'Admin Dua', 't2');
    expect(dua[0].dihapus).toEqual({ waktu: 't1', oleh: 'Admin Satu' });
  });

  it('pulihkan melepas penanda dan mencatat pemulihnya; PO aktif tidak disentuh', () => {
    const arsip = arsipkanPO(semua, new Set(['a', 'b']), 'Admin Satu', 't1');
    const pulih = pulihkanPO(arsip, new Set(['a', 'c']), 'Admin Dua', 't2');
    expect(poAktif(pulih).map((p) => p.id)).toEqual(['a', 'c']);
    expect(pulih[0]).toEqual({ ...semua[0], dipulihkan: { waktu: 't2', oleh: 'Admin Dua' } });
    expect(pulih[0].dihapus).toBeUndefined();
    expect(pulih[2]).toBe(semua[2]);
    expect(poArsip(pulih).map((p) => p.id)).toEqual(['b']);
  });

  it('diarsipkan lagi setelah dipulihkan: catatan pemulihan lama dibuang', () => {
    const lagi = arsipkanPO(pulihkanPO(arsipkanPO(semua, new Set(['a']), 'A', 't1'), new Set(['a']), 'B', 't2'), new Set(['a']), 'C', 't3');
    expect(lagi[0].dihapus).toEqual({ waktu: 't3', oleh: 'C' });
    expect(lagi[0].dipulihkan).toBeUndefined();
  });

  it('nomor PO baru tidak memakai ulang nomor PO yang sudah diarsipkan', () => {
    const arsip = arsipkanPO(semua, new Set(['c']), 'Admin', 't1');
    // Penomoran membaca semua PO (termasuk arsip), bukan hanya yang aktif.
    expect(nomorPO(arsip, '000033', '2026-12-05')).toBe('PO/2026/12/000033-0004');
    expect(nomorPO(poAktif(arsip), '000033', '2026-12-05')).toBe('PO/2026/12/000033-0003');
  });
});

describe('hak akses Hapus di menu Purchase Order', () => {
  it('Super Admin punya; Supervisor dan Sales tidak', () => {
    expect(boleh(izinPenuh(), 'ops.po', 'hapus')).toBe(true);
    for (const id of ['supervisor', 'sales_gt', 'sales_mt']) expect(boleh(peranBawaan().find((p) => p.id === id)!.izin, 'ops.po', 'hapus')).toBe(false);
  });
});
