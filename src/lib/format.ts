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

/** Tarif PPN efektif (12% × DPP 11/12). Nilai SS / PO dianggap sudah termasuk PPN. */
export const PPN = 0.11;
/** Nilai exclude PPN dari nilai yang sudah termasuk PPN. */
export const tanpaPpn = (n: number) => n / (1 + PPN);
