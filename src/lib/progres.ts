/**
 * Periode progres SKU Listed (MT): bulan kalender, dengan reset manual per salesman di layar salesman.
 * Reset hanya memajukan awal hitungan; transaksi tidak dihapus. Dashboard admin tidak memakai reset.
 */
import { normKode } from './billing';
import type { ISODate } from './dates';
import type { ResetProgres } from './types';

/** Tanggal 1 pada bulan D. */
export const awalBulan = (D: ISODate): ISODate => `${D.slice(0, 7)}-01`;

/**
 * Awal periode progres untuk salesman pada tanggal D: tanggal 1 bulan D, atau reset manual terakhir
 * salesman itu di bulan yang sama (reset di bulan lain atau setelah D diabaikan, jadi tiap tanggal 1 mulai 0 lagi).
 */
export function awalProgres(D: ISODate, kodeSalesman: string, reset: readonly ResetProgres[] = []): ISODate {
  const sales = normKode(kodeSalesman);
  const bulan = awalBulan(D);
  let mulai = bulan;
  for (const r of reset) if (normKode(r.kode_salesman) === sales && r.tanggal >= bulan && r.tanggal <= D && r.tanggal > mulai) mulai = r.tanggal;
  return mulai;
}
