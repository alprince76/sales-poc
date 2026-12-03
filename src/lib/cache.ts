/**
 * Salinan data di browser (localStorage) hanya boleh dipakai bila isinya cocok dengan yang dicatat server.
 * Versi saja tidak cukup: bila menulis salinan baru gagal (penyimpanan penuh), isi lama tertinggal dengan versi baru di catatan.
 */
export function cacheCocok<T>(salinan: T[] | null | undefined, jumlahServer: number): T[] | null {
  return Array.isArray(salinan) && salinan.length === jumlahServer ? salinan : null;
}
