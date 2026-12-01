/**
 * PJP mingguan: siklus 4 minggu (Minggu 1–4 + hari) yang berulang terus mengikuti kalender.
 * Baris mingguan (tanggal_kunjungan kosong) dibentangkan menjadi baris bertanggal; layar lain cukup membaca tanggal.
 */
import { normKode } from './billing';
import { addDays, diffDays, type ISODate } from './dates';
import type { Kunjungan } from './types';

/** Senin awal Minggu 1 (acuan PJP SDR18). Ubah bila kalender PJP tim sales memakai awal siklus lain. */
export const ACUAN_MINGGU1: ISODate = '2026-11-02';
export const SIKLUS_MINGGU = 4;
const HARI_SIKLUS = SIKLUS_MINGGU * 7;

export const NAMA_HARI_PJP = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];

/** "Senin" / "SEN" / "Monday" / 1–7 (1 = Senin) → indeks 0–6; null bila tidak dikenal. */
export function indeksHari(v: unknown): number | null {
  const s = String(v ?? '').trim().toLowerCase().replace(/'/g, '');
  if (/^[1-7]$/.test(s)) return Number(s) - 1;
  const alias = [
    ['senin', 'sen', 'monday', 'mon'],
    ['selasa', 'sel', 'tuesday', 'tue'],
    ['rabu', 'rab', 'wednesday', 'wed'],
    ['kamis', 'kam', 'thursday', 'thu'],
    ['jumat', 'jum', 'friday', 'fri'],
    ['sabtu', 'sab', 'saturday', 'sat'],
    ['minggu', 'ahad', 'min', 'sunday', 'sun'],
  ];
  const i = alias.findIndex((a) => a.includes(s));
  return i < 0 ? null : i;
}

const mod = (a: number, n: number) => ((a % n) + n) % n;

/** Minggu ke berapa (1–4) dalam siklus untuk tanggal D. */
export const mingguKe = (D: ISODate) => Math.floor(mod(diffDays(D, ACUAN_MINGGU1), HARI_SIKLUS) / 7) + 1;

export const barisMingguan = (k: Kunjungan) => !k.tanggal_kunjungan;

/**
 * Baris bertanggal apa adanya + baris mingguan diulang tiap 4 minggu di rentang [dari, sampai].
 * Bila salesman + tanggal + toko sama, baris bertanggal yang dipakai.
 */
export function bentangPjp(rows: readonly Kunjungan[], dari: ISODate, sampai: ISODate): Kunjungan[] {
  const kunci = (k: Kunjungan, d: ISODate) => `${normKode(k.kode_salesman)}|${d}|${normKode(k.kode_toko)}`;
  const out = rows.filter((k) => !barisMingguan(k));
  const ada = new Set(out.map((k) => kunci(k, k.tanggal_kunjungan)));
  for (const k of rows) {
    const hari = indeksHari(k.hari);
    if (!barisMingguan(k) || !k.minggu || hari === null) continue;
    const pertama = addDays(ACUAN_MINGGU1, (k.minggu - 1) * 7 + hari);
    for (let d = addDays(pertama, Math.ceil(diffDays(dari, pertama) / HARI_SIKLUS) * HARI_SIKLUS); d <= sampai; d = addDays(d, HARI_SIKLUS)) {
      if (!ada.has(kunci(k, d))) out.push({ ...k, tanggal_kunjungan: d });
    }
  }
  return out;
}
