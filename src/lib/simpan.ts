/** Penyimpanan lokal dan sikap saat server tidak terjangkau. */

/** Tulis; bila penuh, jalankan langkah pembebas ruang satu per satu (cache yang bisa diunduh ulang) lalu coba lagi. */
export function tulisAman(tulis: () => boolean, ...bebaskan: (() => void)[]): boolean {
  if (tulis()) return true;
  for (const b of bebaskan) {
    b();
    if (tulis()) return true;
  }
  return false;
}

/** Berapa kali pengecekan server gagal berturut-turut sebelum aplikasi dianggap putus (satu gangguan sesaat tidak cukup). */
export const PUTUS_SETELAH = 2;

/**
 * Mode lokal (perubahan hanya di browser) hanya untuk dev tanpa database.
 * Di produksi perubahan yang tidak sampai ke server harus ditolak: kalau tidak, hilang saat reload.
 */
export const bolehSimpanLokal = (produksi: boolean) => !produksi;
export const PESAN_PUTUS = 'Tidak tersambung ke database, perubahan belum tersimpan. Periksa koneksi lalu coba lagi.';
