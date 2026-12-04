/** Periode progres SKU Listed: bulan kalender + reset manual per salesman. */
import { describe, expect, it } from 'vitest';
import { awalBulan, awalProgres } from './progres';
import type { ResetProgres } from './types';

const reset = (kode_salesman: string, tanggal: string): ResetProgres => ({ id: `${kode_salesman}${tanggal}`, kode_salesman, tanggal, createdAt: '' });

describe('awalProgres', () => {
  it('tanpa reset → tanggal 1 bulan D', () => {
    expect(awalBulan('2026-12-17')).toBe('2026-12-01');
    expect(awalProgres('2026-12-17', '001')).toBe('2026-12-01');
    expect(awalProgres('2026-12-17', '001', [])).toBe('2026-12-01');
  });

  it('reset di bulan yang sama dipakai; yang terakhir menang', () => {
    expect(awalProgres('2026-12-17', '001', [reset('001', '2026-12-05')])).toBe('2026-12-05');
    expect(awalProgres('2026-12-17', '001', [reset('001', '2026-12-05'), reset('001', '2026-12-10'), reset('001', '2026-12-07')])).toBe('2026-12-10');
  });

  it('tiap tanggal 1 mulai lagi: reset bulan lalu diabaikan', () => {
    expect(awalProgres('2027-01-01', '001', [reset('001', '2026-12-28')])).toBe('2027-01-01');
  });

  it('reset setelah tanggal yang dilihat tidak berlaku (melihat tanggal sebelum reset)', () => {
    expect(awalProgres('2026-12-08', '001', [reset('001', '2026-12-10')])).toBe('2026-12-01');
  });

  it('reset salesman lain tidak berpengaruh; kode dibandingkan tanpa peduli huruf besar/kecil dan spasi', () => {
    expect(awalProgres('2026-12-17', '001', [reset('002', '2026-12-10')])).toBe('2026-12-01');
    expect(awalProgres('2026-12-17', ' slsm01 ', [reset('SLSM01', '2026-12-10')])).toBe('2026-12-10');
  });
});
