/** v18: Target Sales MT per customer group. */
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { handleAktivitas, memoryAktStore } from '../../netlify/lib/aktivitas';
import { sesiUji } from '../../netlify/lib/auth';
import { normalizeBulan } from './dates';
import { parseSheet } from './parse';
import { barisRealisasi, indexTargetSales } from './target';
import type { MasterToko, PurchaseOrder } from './types';
import { gabungUpsert } from './upload';

const toko = (kode_toko: string, cust_group?: string, channel = 'MT') => ({ kode_salesman: 'A', nama_salesman: 'A', kode_toko, nama_toko: kode_toko, cust_group, channel }) as MasterToko;
const master = [toko('DAKOTA', 'Borma Group'), toko('MARGA', 'BORMA  GROUP '), toko('LAIN', 'Yogya Group'), toko('TANPA'), toko('GT1', 'Borma Group', 'GT')];
const targets = [{ customer_group: 'Borma Group', kode_sku: 'P42', periode: '2026-11', target_sales: 100_000_000 }];
const po = (id: string, kode_salesman: string, kode_toko: string, subtotal: number, tanggal = '2026-11-10') =>
  ({ id, no_po: id, kode_salesman, kode_toko, tanggal, items: [{ kode_sku: 'P42', nama_sku: 'Pringles', divisi: 'X', satuan: 'Pcs', qty: 1, harga: subtotal, subtotal }], total: subtotal, status: 'TERKIRIM', createdAt: '' }) as PurchaseOrder;

describe('periode', () => {
  it('berbagai format → YYYY-MM', () => {
    for (const v of ['2026-11', '11-2026', '11/2026', 'Nov 2026', 'November 2026', 'Nov-26', '2026-11-01', '01/11/2026', 46_327]) expect(normalizeBulan(v), String(v)).toBe('2026-11');
    for (const v of ['2026-13', '2026', 'abc', 11]) expect(normalizeBulan(v), String(v)).toBeNull();
  });

  it('parse + baris ganda ditolak; upload ulang memperbarui', () => {
    const h = parseSheet(
      'target',
      XLSX.utils.aoa_to_sheet([
        ['group_outlet', 'sku', 'bulan', 'target'],
        ['Borma Group', 'p42', 'Nov 2026', '100.000.000'],
        ['borma group', 'P42', '2026-11', 1],
      ]),
    );
    expect(h.valid).toEqual([{ customer_group: 'Borma Group', kode_sku: 'P42', periode: '2026-11', target_sales: 100_000_000 }]);
    expect(h.error[0].alasan).toContain('sudah ada');
    const u = gabungUpsert('target', [{ ...targets[0], customer_group: 'BORMA GROUP', target_sales: 1 }], h.valid);
    expect(u.rows).toEqual(h.valid);
  });
});

describe('sisa target per group', () => {
  const cari = (semua: PurchaseOrder[]) => indexTargetSales(targets, master, barisRealisasi(semua, [], null));

  it('PO di satu outlet mengurangi target semua outlet se-group', () => {
    const idx = cari([po('1', 'A', 'DAKOTA', 10_000_000)]);
    for (const k of ['DAKOTA', 'MARGA']) expect(idx.cari(k, 'P42', '2026-11')).toMatchObject({ target: 100_000_000, realisasi: 10_000_000, sisa: 90_000_000, persen: 10 });
  });

  it('group lain, bulan lain, dan toko GT tidak ikut; terlampaui → sisa 0', () => {
    const idx = cari([po('1', 'A', 'LAIN', 5), po('2', 'A', 'GT1', 5), po('3', 'A', 'DAKOTA', 5, '2026-10-31'), po('4', 'A', 'MARGA', 120_000_000)]);
    expect(idx.cari('DAKOTA', 'P42', '2026-11')).toMatchObject({ realisasi: 120_000_000, sisa: 0, persen: 120 });
    expect(idx.cari('LAIN', 'P42', '2026-11')).toBeNull();
    expect(idx.cari('TANPA', 'P42', '2026-11')).toBeNull();
    expect(idx.cari('DAKOTA', 'P42', '2026-12')).toBeNull();
    expect(idx.laporan('2026-11')).toHaveLength(1);
  });

  it('akun terbatas: PO lokal dalam lingkup + total server, tanpa dobel', () => {
    const lokal = [po('1', 'A', 'DAKOTA', 10), po('basi', 'B', 'MARGA', 20)];
    const rows = barisRealisasi(lokal, [{ kode_toko: 'MARGA', bulan: '2026-11', kode_sku: 'P42', nilai: 20 }], ['A']);
    expect(indexTargetSales(targets, master, rows).cari('DAKOTA', 'P42', '2026-11')!.realisasi).toBe(30);
  });
});

describe('endpoint realisasi', () => {
  const req = () => new Request('http://x/api/aktivitas?realisasi=1');
  const isi = async () => {
    const s = memoryAktStore();
    await s.kirim(
      [po('1', 'A', 'DAKOTA', 10), po('2', 'B', 'MARGA', 20), po('3', 'C', 'MARGA', 5), po('4', 'B', 'MARGA', 99)].map((p) => ({ jenis: 'po' as const, id: p.id, data: p })),
    );
    await s.kirim([{ jenis: 'po', id: '4', data: { _hapus: true, kode_salesman: 'B' } }]);
    return s;
  };

  it('akun sales menerima total salesman lain saja, tanpa detail', async () => {
    const r = await handleAktivitas(req(), await isi(), sesiUji({ peran: 'sales_mt', kode_salesman: 'A' }));
    expect(r.status).toBe(200);
    expect((await r.json()).data).toEqual([{ kode_toko: 'MARGA', bulan: '2026-11', kode_sku: 'P42', nilai: 25 }]);
  });

  it('lingkup semua → kosong; tanpa izin MT / target → 403; belum login → 401', async () => {
    const s = await isi();
    expect((await (await handleAktivitas(req(), s, sesiUji({ lingkup: null }))).json()).data).toEqual([]);
    expect((await handleAktivitas(req(), s, sesiUji({ izin: {}, peran: 'kosong', lingkup: ['A'] }))).status).toBe(403);
    expect((await handleAktivitas(req(), s, null)).status).toBe(401);
  });
});
