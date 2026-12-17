import { describe, expect, it } from 'vitest';
import { klikUrut, urutkan } from './urut';

const rows = [
  { toko: 'borma 10', total: 900 },
  { toko: 'ALFA', total: 10_000 },
  { toko: 'borma 2', total: 50 },
];
const nilai = { toko: (r: (typeof rows)[number]) => r.toko, total: (r: (typeof rows)[number]) => r.total };

describe('urut kolom tabel', () => {
  it('naik, turun, lalu kembali ke urutan asal', () => {
    const a = klikUrut<'toko'>(null, 'toko');
    const b = klikUrut(a, 'toko');
    expect([a?.arah, b?.arah, klikUrut(b, 'toko')]).toEqual(['naik', 'turun', null]);
    expect(urutkan(rows, null, nilai)).toEqual(rows);
  });
  it('teks mengabaikan huruf besar dan mengurutkan angka di dalamnya; angka sebagai angka', () => {
    expect(urutkan(rows, { kolom: 'toko', arah: 'naik' }, nilai).map((r) => r.toko)).toEqual(['ALFA', 'borma 2', 'borma 10']);
    expect(urutkan(rows, { kolom: 'total', arah: 'turun' }, nilai).map((r) => r.total)).toEqual([10_000, 900, 50]);
  });
});
