/** "Rp 1.250.000" — uang selalu integer rupiah. */
export function formatRupiah(n: number): string {
  const neg = n < 0;
  const s = Math.round(Math.abs(n))
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${neg ? '-' : ''}Rp ${s}`;
}

/** Selalu 2 angka di belakang koma, mis. 7,99 / 8,00. */
export const formatDesimal2 = (n: number): string => n.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
