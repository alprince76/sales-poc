/** v19: PJP mingguan (siklus 4 minggu). */
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { hitungKunjungan } from './billing';
import { buatWorkbook, bacaWorkbook, parseSheet, pilihSheet } from './parse';
import { bentangPjp, indeksHari, mingguKe } from './pjp';
import type { Kunjungan } from './types';
import { gabungUpsert, ringkasUpload } from './upload';

const mingguan = (kode_toko: string, minggu: number, hari: string): Kunjungan => ({ kode_salesman: 'S1', nama_salesman: 'Arli', tanggal_kunjungan: '', minggu, hari, kode_toko });
const sheet = (aoa: unknown[][]) => parseSheet('pjp', XLSX.utils.aoa_to_sheet(aoa));

describe('kalender siklus', () => {
  it('minggu 1–4 berulang, termasuk sebelum acuan dan lintas tahun', () => {
    expect(['2026-11-02', '2026-11-08', '2026-11-09', '2026-11-23', '2026-11-29', '2026-11-30', '2026-12-01'].map(mingguKe)).toEqual([1, 1, 2, 4, 4, 1, 1]);
    expect(mingguKe('2026-11-01')).toBe(4);
    expect(mingguKe('2026-12-28')).toBe(1);
    expect(mingguKe('2027-01-04')).toBe(2);
  });

  it('nama hari', () => {
    expect(['Senin', 'SEL', "Jum'at", 'Sunday', 6, 'Minggu'].map(indeksHari)).toEqual([0, 1, 4, 6, 5, 6]);
    expect(['', 'Libur', 0, 8].map(indeksHari)).toEqual([null, null, null, null]);
  });
});

describe('bentangPjp', () => {
  it('berulang tiap 4 minggu di rentang', () => {
    const r = bentangPjp([mingguan('T1', 1, 'Selasa')], '2026-11-01', '2027-01-01');
    expect(r.map((x) => x.tanggal_kunjungan)).toEqual(['2026-11-03', '2026-12-01', '2026-12-29']);
  });

  it('rentang mulai sebelum acuan dan tepat di batas', () => {
    const r = bentangPjp([mingguan('T1', 1, 'Senin')], '2026-10-05', '2026-11-02');
    expect(r.map((x) => x.tanggal_kunjungan)).toEqual(['2026-10-05', '2026-11-02']);
  });

  it('baris bertanggal tetap ada dan menang bila bentrok; rute per tanggal terbaca', () => {
    const tanggal: Kunjungan = { kode_salesman: 'S1', nama_salesman: 'Arli', tanggal_kunjungan: '2026-12-01', kode_toko: 'T1', urutan: 9 };
    const pjp = bentangPjp([tanggal, mingguan('T1', 1, 'Selasa'), mingguan('T2', 1, 'Selasa')], '2026-12-01', '2026-12-01');
    const h = hitungKunjungan({ master: [], rovi: [], pjp }, 'S1', '2026-12-01', { urutan: 'rute' });
    expect(h.baris.map((b) => [b.kode_toko, b.urutan])).toEqual([['T1', 9], ['T2', null]]);
  });
});

describe('upload PJP mingguan', () => {
  it('minggu + hari tanpa tanggal; salah isi → error', () => {
    const h = sheet([
      ['kode_salesman', 'nama_salesman', 'minggu', 'hari', 'kode_toko'],
      ['S1', 'Arli', 1, 'senin', 't1'],
      ['S1', 'Arli', 5, 'Senin', 'T2'],
      ['S1', 'Arli', 2, 'Libur', 'T3'],
      ['S1', 'Arli', '', '', 'T4'],
    ]);
    expect(h.kolomHilang).toEqual([]);
    expect(h.valid).toEqual([{ kode_salesman: 'S1', nama_salesman: 'Arli', minggu: 1, hari: 'Senin', kode_toko: 'T1', tanggal_kunjungan: '' }]);
    expect(h.error.map((e) => e.alasan)).toEqual(['Minggu harus 1–4', expect.stringContaining('Hari harus'), expect.stringContaining('Isi minggu')]);
  });

  it('file lama per tanggal tetap valid; template mingguan bisa di-upload balik', () => {
    expect(sheet([['kode_salesman', 'nama_salesman', 'tanggal', 'kode_toko'], ['S1', 'Arli', '2026-12-01', 'T1']]).valid[0].tanggal_kunjungan).toBe('2026-12-01');
    const wb = bacaWorkbook(XLSX.write(buatWorkbook('pjp', [mingguan('T1', 3, 'Rabu')]), { type: 'array', bookType: 'xlsx' }));
    const r = parseSheet('pjp', pilihSheet(wb, 'pjp')!);
    expect(r.error).toEqual([]);
    expect(r.valid).toEqual([expect.objectContaining({ minggu: 3, hari: 'Rabu', tanggal_kunjungan: '' })]);
  });

  it('upload ulang memperbarui per minggu + hari + toko; ringkasan menampilkan minggu hari ini', () => {
    const u = gabungUpsert('pjp', [mingguan('T1', 1, 'Senin')], [{ ...mingguan('T1', 1, 'Senin'), urutan: 2 }, mingguan('T1', 2, 'Senin')]);
    expect(u.rows).toHaveLength(2);
    const data = { master: [], rovi: [], pjp: u.rows as Kunjungan[], produk: [], rules: [], histori: [], msl: [], price: [], priceexcl: [], avgorder: [], target: [], targetgt: [], targettoko: [], branch: [], isikarton: [], sr: [], statuspo: [] };
    const r = ringkasUpload('pjp', data, { rupiah: String, tanggal: String });
    expect(r.baris.find((b) => b.label === 'Hari ini')!.nilai).toMatch(/Minggu [1-4]$/);
  });
});
