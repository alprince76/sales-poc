/** Salinan data di browser dipakai hanya bila jumlah barisnya cocok dengan server. */
import { describe, expect, it } from 'vitest';
import { cacheCocok } from './cache';

describe('cacheCocok', () => {
  it('jumlah cocok → dipakai', () => {
    const rows = [{ a: 1 }, { a: 2 }];
    expect(cacheCocok(rows, 2)).toBe(rows);
    expect(cacheCocok([], 0)).toEqual([]);
  });

  it('salinan usang (versi sama tapi isi lama, mis. 23.235 vs 37.109) → dibuang', () => {
    const lama = Array.from({ length: 23_235 }, (_, i) => i);
    expect(cacheCocok(lama, 37_109)).toBeNull();
  });

  it('tidak ada / bukan array → dibuang', () => {
    expect(cacheCocok(null, 5)).toBeNull();
    expect(cacheCocok(undefined, 5)).toBeNull();
    expect(cacheCocok({ length: 5 } as unknown as unknown[], 5)).toBeNull();
  });
});
