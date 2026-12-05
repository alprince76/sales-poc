/** Daftar salesman (dropdown "Lihat sebagai salesman", rute, filter admin). */
import { describe, expect, it } from 'vitest';
import { daftarSalesman } from './salesman';
import type { Kunjungan, MasterToko } from './types';

const m = (kode_salesman: string, kode_toko: string, channel = 'MT'): MasterToko => ({ kode_salesman, nama_salesman: `SR ${kode_salesman}`, kode_toko, nama_toko: kode_toko, channel });
const pjp = (kode_salesman: string, kode_toko: string): Kunjungan => ({ kode_salesman, nama_salesman: `SR ${kode_salesman}`, tanggal_kunjungan: '', minggu: 1, hari: 'Senin', kode_toko });

describe('daftarSalesman', () => {
  it('semua salesman muncul walau tokonya dipegang bersama; channel dari baris Store salesman itu', () => {
    // Toko X dipegang 005, 006, dan 008 (juga oleh 001 yang sudah ada).
    const master = [m('001', 'X'), m('005', 'X'), m('006', 'X'), m('008', 'X'), m('009', 'X'), m('010', 'Y', 'GT')];
    const hasil = daftarSalesman(master, [], () => 'MT');
    expect([...hasil.keys()].sort()).toEqual(['001', '005', '006', '008', '009', '010']);
    expect(hasil.get('005')).toEqual({ nama: 'SR 005', channel: 'MT' });
    expect(hasil.get('010')?.channel).toBe('GT');
  });

  it('salesman yang hanya ada di PJP memakai channel tokonya', () => {
    const hasil = daftarSalesman([m('001', 'X')], [pjp('007', 'X'), pjp('001', 'X')], (k) => (k === 'X' ? 'MT' : 'GT'));
    expect(hasil.get('007')).toEqual({ nama: 'SR 007', channel: 'MT' });
    expect(hasil.size).toBe(2);
  });

  it('kode dinormalkan (huruf besar, spasi) dan satu entri per salesman', () => {
    const hasil = daftarSalesman([m(' slsm01 ', 'X'), m('SLSM01', 'Y')], [], () => 'GT');
    expect([...hasil.keys()]).toEqual(['SLSM01']);
  });
});
