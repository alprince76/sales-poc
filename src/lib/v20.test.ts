/** v20: Store MT dipegang beberapa salesman (satu baris per toko + salesman), tanpa data hilang diam-diam. */
import { describe, expect, it } from 'vitest';
import { cekDuplikat } from './jenisData';
import type { MasterToko } from './types';
import { gabungMaster, gabungUpsert, ringkasUpload } from './upload';

const m = (kode_salesman: string, kode_toko: string, channel?: string): MasterToko => ({ kode_salesman, nama_salesman: kode_salesman, kode_toko, nama_toko: `Toko ${kode_toko}`, channel });
const perSales = (rows: MasterToko[]) => Object.fromEntries(Object.entries(rows.reduce<Record<string, number>>((a, r) => ((a[r.kode_salesman] = (a[r.kode_salesman] ?? 0) + 1), a), {})));

// Toko yang sama dipegang beberapa salesman, seperti file Store MT yang sebenarnya.
const file = [m('002', 'X'), m('002', 'Y'), m('001', 'X'), m('001', 'Y'), m('005', 'X'), m('009', 'X'), m('009', 'Y')];

describe('upload Store MT dengan toko yang dipegang beberapa salesman', () => {
  it('tambah & perbarui ke data kosong: semua salesman tetap punya tokonya', () => {
    const g = gabungUpsert('master', [], file, 'MT');
    expect(g.rows).toHaveLength(7);
    expect(perSales(g.rows)).toEqual({ '002': 2, '001': 2, '005': 1, '009': 2 });
    expect(g).toMatchObject({ baru: 7, diperbarui: 0, gandaDalamFile: 0, duplikatLama: 0 });
  });

  it('upload ulang file yang sama tidak mengubah apa pun', () => {
    const awal = gabungUpsert('master', [], file, 'MT').rows;
    const lagi = gabungUpsert('master', awal, file, 'MT');
    expect(lagi.rows).toEqual(awal);
    expect(lagi).toMatchObject({ baru: 0, diperbarui: 0, sama: 7, tetap: 0 });
  });

  it('kejadian nyata: data lama sudah ada baris ganda → tidak ada salesman yang kehilangan toko', () => {
    // Data lama: baris ganda satu toko untuk 002 (sisa upload lama) + semua relasi.
    const lama = [...file.map((r) => ({ ...r, channel: 'MT' })), { ...m('002', 'X'), channel: 'MT' }];
    const g = gabungUpsert('master', lama, file, 'MT');
    expect(perSales(g.rows)).toEqual({ '002': 2, '001': 2, '005': 1, '009': 2 });
    expect(g.duplikatLama).toBe(1);
    expect(g.rows).toHaveLength(7);
  });

  it('baris ganda dalam file (toko + salesman sama) digabung dan dilaporkan, bukan hilang diam-diam', () => {
    const g = gabungUpsert('master', [], [...file, m('002', 'X')], 'MT');
    expect(g.rows).toHaveLength(7);
    expect(g.gandaDalamFile).toBe(1);
  });

  it('toko baru untuk salesman lain ditambahkan tanpa menimpa salesman yang sudah punya toko itu', () => {
    const awal = gabungUpsert('master', [], [m('002', 'X')], 'MT').rows;
    const g = gabungUpsert('master', awal, [m('001', 'X')], 'MT');
    expect(perSales(g.rows)).toEqual({ '002': 1, '001': 1 });
    expect(g).toMatchObject({ baru: 1, diperbarui: 0, tetap: 1 });
  });

  it('Ganti seluruh data: semua relasi tetap; baris ganda dilaporkan; GT utuh', () => {
    const gt = { ...m('G1', 'GT1'), channel: 'GT' };
    const g = gabungMaster([gt], [...file, m('002', 'X')], 'MT');
    expect(g.rows).toHaveLength(8);
    expect(g.rows[0]).toEqual(gt);
    expect(g.dobel).toBe(1);
  });
});

describe('Store GT tetap satu salesman per toko', () => {
  it('toko GT yang pindah salesman menggantikan baris lama (tidak dobel)', () => {
    const lama = [{ ...m('A', 'T1'), channel: 'GT' }];
    const g = gabungUpsert('master', lama, [m('B', 'T1')], 'GT');
    expect(g.rows).toHaveLength(1);
    expect(g.rows[0].kode_salesman).toBe('B');
    expect(g).toMatchObject({ diperbarui: 1, baru: 0 });
  });

  it('toko GT dipindah ke MT: baris GT lama digantikan, salesman MT lain ditambah', () => {
    const lama = [{ ...m('A', 'T1'), channel: 'GT' }, { ...m('A', 'T2'), channel: 'GT' }];
    const g = gabungUpsert('master', lama, [m('S1', 'T1'), m('S2', 'T1')], 'MT');
    expect(g.rows.map((r) => `${r.kode_salesman}:${r.kode_toko}:${r.channel}`)).toEqual(['S1:T1:MT', 'A:T2:GT', 'S2:T1:MT']);
    expect(g.pindahChannel).toBe(1);
  });
});

describe('Master Data: tambah baris satu per satu', () => {
  it('toko MT yang sama boleh ditambah untuk salesman lain, tetapi tidak untuk salesman yang sama', () => {
    const rows = [{ ...m('002', 'X'), channel: 'MT' }] as Record<string, unknown>[];
    expect(cekDuplikat('master', rows, { ...m('001', 'X'), channel: 'MT' }, null)).toBeNull();
    expect(cekDuplikat('master', rows, { ...m('002', 'X'), channel: 'MT' }, null)).toMatch(/Kombinasi toko \+ salesman sudah ada/);
  });

  it('GT: kode toko yang sama ditolak', () => {
    const rows = [{ ...m('A', 'T1'), channel: 'GT' }] as Record<string, unknown>[];
    expect(cekDuplikat('master', rows, { ...m('B', 'T1'), channel: 'GT' }, null)).toMatch(/Kode toko sudah ada/);
  });
});

describe('upload tipe lain: kunci yang sama dalam satu file dilaporkan', () => {
  it('histori: dua baris toko + SKU + tanggal yang sama dicatat sebagai ganda (tidak diam-diam)', () => {
    const baris = { kode_toko: 'T', kode_sku: '1', tanggal_po: '2026-10-01', qty: 5 };
    const g = gabungUpsert('histori', [], [baris, { ...baris, qty: 3 }]);
    expect(g.gandaDalamFile).toBe(1);
  });

  it('ringkasan Store menampilkan relasi toko-salesman bila lebih banyak dari jumlah toko', () => {
    const data = { master: gabungUpsert('master', [], file, 'MT').rows, rovi: [], pjp: [], produk: [], rules: [], histori: [], msl: [], price: [], priceexcl: [], avgorder: [], target: [], targetgt: [], targettoko: [], branch: [], isikarton: [], sr: [], statuspo: [] };
    const r = ringkasUpload('master', data, { rupiah: String, tanggal: String });
    expect(r.baris).toEqual([
      { label: 'Salesman', nilai: '4' },
      { label: 'Toko', nilai: '2' },
      { label: 'Relasi toko-salesman', nilai: '7' },
    ]);
  });
});
