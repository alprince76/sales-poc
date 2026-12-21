/**
 * HK (hari kerja): semua hari kecuali Minggu dan hari libur nasional. Sabtu dan cuti bersama tetap HK.
 * Sumber: SKB 3 Menteri (setneg.go.id), dicocokkan dengan siaran pers Kemenko PMK (2027).
 * Tiap tahun baru: tambahkan daftarnya di sini. Tahun tanpa daftar → null, bukan angka yang salah.
 */
import { addDays, geserBulan, namaHari, todayJakarta, type ISODate } from './dates';

const LIBUR: Record<string, readonly string[]> = {
  '2026': ['01-01', '01-16', '02-17', '03-19', '03-21', '03-22', '04-03', '04-05', '05-01', '05-14', '05-27', '05-31', '06-01', '06-16', '08-17', '08-25', '12-25'],
  '2027': ['01-01', '01-05', '02-06', '03-08', '03-10', '03-11', '03-26', '03-28', '05-01', '05-06', '05-17', '05-20', '06-01', '06-06', '08-15', '08-17', '12-25', '12-26'],
};

/** Jumlah HK dari tanggal 1 s.d. `sampai` (dibatasi akhir bulan). null = daftar libur tahun itu belum ada. */
export function hariKerja(bulan: string, sampai: ISODate): number | null {
  const libur = LIBUR[bulan.slice(0, 4)];
  if (!libur) return null;
  let n = 0;
  for (let t = `${bulan}-01`; t.startsWith(bulan) && t <= sampai; t = addDays(t, 1)) if (namaHari(t) !== 'Minggu' && !libur.includes(t.slice(5))) n++;
  return n;
}

/** Batas HK berjalan: tanggal terpilih (harian); hari ini atau akhir bulan, mana yang lebih dulu (bulanan). */
export function batasHk(bulan: string, D: ISODate | null, hariIni: ISODate = todayJakarta()): ISODate {
  if (D) return D;
  const akhir = addDays(`${geserBulan(bulan, 1)}-01`, -1);
  return akhir < hariIni ? akhir : hariIni;
}

export interface EcHk {
  ec: number;
  hk: number | null;
  /** Pembagi jumlah salesman (1 = satu salesman). */
  salesman: number;
  /** null = HK tidak diketahui atau 0. */
  nilai: number | null;
}

/** EC ÷ HK ÷ jumlah salesman, 1 desimal. null bila HK tidak diketahui / 0 atau tidak ada salesman. */
export const ecPerHk = (ec: number, hk: number | null, salesman = 1): EcHk => ({ ec, hk, salesman, nilai: hk && salesman > 0 ? Math.round((ec / hk / salesman) * 10) / 10 : null });
