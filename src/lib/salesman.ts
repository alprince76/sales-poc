/** Daftar salesman dari data Store dan PJP. Channel ditentukan dari baris Store milik salesman itu sendiri. */
import { normKode } from './billing';
import type { Kunjungan, MasterToko } from './types';

export type ChannelSalesman = 'GT' | 'MT';

/**
 * Satu entri per kode salesman. Baris Store menentukan nama dan channel (toko yang dipegang beberapa salesman
 * tidak membuat salesman lain ikut berganti channel); salesman yang hanya ada di PJP memakai channel tokonya.
 */
export function daftarSalesman(
  master: readonly MasterToko[],
  pjp: readonly Kunjungan[],
  channelToko: (kodeToko: string) => ChannelSalesman,
): Map<string, { nama: string; channel: ChannelSalesman }> {
  const seen = new Map<string, { nama: string; channel: ChannelSalesman }>();
  for (const m of master) {
    const k = normKode(m.kode_salesman);
    if (!seen.has(k)) seen.set(k, { nama: m.nama_salesman, channel: m.channel === 'MT' ? 'MT' : 'GT' });
  }
  for (const p of pjp) {
    const k = normKode(p.kode_salesman);
    if (!seen.has(k)) seen.set(k, { nama: p.nama_salesman, channel: channelToko(p.kode_toko) });
  }
  return seen;
}
