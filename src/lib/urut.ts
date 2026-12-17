/** Urutan tabel lewat judul kolom: klik = naik, klik lagi = turun, klik ketiga = urutan asal. */
export type Urutan<K extends string> = { kolom: K; arah: 'naik' | 'turun' } | null;

export const klikUrut = <K extends string>(u: Urutan<K>, kolom: K): Urutan<K> =>
  u?.kolom !== kolom ? { kolom, arah: 'naik' } : u.arah === 'naik' ? { kolom, arah: 'turun' } : null;

/** Angka dibandingkan sebagai angka, selain itu teks (angka di dalam teks ikut dihitung: "2" < "10"). Tanggal ISO urut sebagai teks. */
export function urutkan<T, K extends string>(rows: readonly T[], u: Urutan<K>, nilai: Record<K, (r: T) => string | number>): T[] {
  if (!u) return [...rows];
  const ambil = nilai[u.kolom];
  const tanda = u.arah === 'naik' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = ambil(a);
    const y = ambil(b);
    return tanda * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'id', { numeric: true }));
  });
}
