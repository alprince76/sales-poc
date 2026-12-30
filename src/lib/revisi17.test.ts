/** Revisi 17: upload PO besar tanpa hang (submit massal), ringkasan error, pencatat error klien + /api/log. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleLog, MAKS_LOG_BYTE } from '../../netlify/lib/log';
import { aturPengirim, bersihKonteks, kirimLog, logError, resetLog, riwayatLog, serialEntri, type EntriLog } from './log';
import { bedaAkt, nomorPO, nomorPOBanyak } from './sinkronAktivitas';
import type { Aktivitas, PurchaseOrder } from './types';
import { ringkasErrorPo } from './uploadPo';

const po = (no_po: string, i = 0) => ({ id: `id${i}`, no_po, kode_toko: `T${i}`, kode_salesman: 'SLSM01', tanggal: '2026-12-30', items: [], total: 0, status: 'TERKIRIM', createdAt: '' }) as PurchaseOrder;

describe('nomorPOBanyak', () => {
  it('melanjutkan nomor per prefix salesman + bulan, tanpa dobel, sama dengan nomorPO satu per satu', () => {
    const lama = [po('PO/2026/12/SLSM01-0007'), po('PO/2026/12/SLSM01-0003'), po('PO/2026/11/SLSM01-0050'), po('PO/2026/12/000024-0002')];
    const baru = [
      { kode_salesman: 'slsm01', tanggal: '2026-12-01' },
      { kode_salesman: 'SLSM01', tanggal: '2026-12-30' },
      { kode_salesman: 'SLSM01', tanggal: '2026-11-02' },
      { kode_salesman: '000024', tanggal: '2026-12-05' },
      { kode_salesman: 'BARU', tanggal: '2026-12-05' },
    ];
    expect(nomorPOBanyak(lama, baru)).toEqual(['PO/2026/12/SLSM01-0008', 'PO/2026/12/SLSM01-0009', 'PO/2026/11/SLSM01-0051', 'PO/2026/12/000024-0003', 'PO/2026/12/BARU-0001']);
    // Hasil sama dengan memanggil nomorPO berulang (perilaku lama).
    const semua = [...lama];
    const satuSatu = baru.map((b, i) => {
      const n = nomorPO(semua, b.kode_salesman, b.tanggal);
      semua.push(po(n, 100 + i));
      return n;
    });
    expect(nomorPOBanyak(lama, baru)).toEqual(satuSatu);
  });

  it('1.500 PO: unik, cepat, dan satu bedaAkt berisi 1.500 item', () => {
    const t0 = performance.now();
    const nomor = nomorPOBanyak([], Array.from({ length: 1500 }, () => ({ kode_salesman: 'SLSM01', tanggal: '2026-12-30' })));
    expect(new Set(nomor).size).toBe(1500);
    expect(nomor.at(-1)).toBe('PO/2026/12/SLSM01-1500');
    const kosong = { penagihan: [], stok: [], po: [], kunjungan: [], retur: [], resetprogres: [] } as unknown as Aktivitas;
    const isi = { ...kosong, po: nomor.map((n, i) => po(n, i)) };
    expect(bedaAkt(kosong, isi)).toHaveLength(1500);
    expect(performance.now() - t0).toBeLessThan(1000);
  });
});

describe('ringkasErrorPo', () => {
  it('kelompok per alasan + kode unik, urut terbanyak', () => {
    const r = ringkasErrorPo([
      { baris: 2, alasan: 'Toko 102478 bukan toko Anda (tidak ada di coverage salesman)' },
      { baris: 3, alasan: 'Toko 102478 bukan toko Anda (tidak ada di coverage salesman)' },
      { baris: 4, alasan: 'Toko 102479 bukan toko Anda (tidak ada di coverage salesman); SKU X1 tidak ada di Master SKU' },
      { baris: 5, alasan: 'Qty harus angka, bukan "dua"' },
    ]);
    expect(r[0]).toEqual({ alasan: 'Toko bukan toko Anda (tidak ada di coverage salesman)', jumlah: 3, kode: ['102478', '102479'], jenis: 'toko' });
    expect(r.find((x) => x.jenis === 'sku')).toMatchObject({ jumlah: 1, kode: ['X1'] });
    expect(r.find((x) => x.alasan.startsWith('Qty'))).toMatchObject({ alasan: 'Qty harus angka, bukan', jumlah: 1 });
  });
});

describe('log klien', () => {
  afterEach(() => {
    aturPengirim(null);
    resetLog();
    vi.restoreAllMocks();
  });
  const entri = (pesan: string): EntriLog => ({ level: 'error', scope: 'uji', pesan, url: '/', waktu: 'x' });

  it('Console + riwayat + kirim; entri sama tidak dikirim ulang dalam 60 detik; maks 20/menit', () => {
    const kirim: string[] = [];
    aturPengirim((b) => kirim.push(b));
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    logError('upload-po', new Error('gagal'), { file: 'a.xlsx', pin: '123456' });
    expect(err).toHaveBeenCalledWith('[svdi:upload-po] Error: gagal', { file: 'a.xlsx' }, expect.any(Error));
    expect(riwayatLog()).toHaveLength(1);
    expect(JSON.parse(kirim[0])).toMatchObject({ scope: 'upload-po', pesan: 'Error: gagal', konteks: { file: 'a.xlsx' } });
    expect(kirim[0]).not.toContain('123456');
    logError('upload-po', new Error('gagal'));
    expect(kirim).toHaveLength(1);
    resetLog();
    for (let i = 0; i < 25; i++) kirimLog(entri(`e${i}`), 1_000);
    expect(kirim).toHaveLength(1 + 20);
    expect(kirimLog(entri('baru'), 62_000)).toBe(true);
  });

  it('payload dipotong ≤ 4 KB dan kunci rahasia dibuang', () => {
    const s = serialEntri({ ...entri('x'), stack: 'a'.repeat(20_000) });
    expect(s.length).toBeLessThanOrEqual(4000);
    expect(bersihKonteks({ password: 'x', token: 'y', ok: 1 })).toEqual({ ok: 1 });
  });
});

describe('/api/log', () => {
  const req = (body: string, method = 'POST') => new Request('http://x/api/log', { method, body: method === 'POST' ? body : undefined, headers: { 'user-agent': 'UjiHP' } });
  it('204 + ditulis ke log server; 413 bila terlalu besar; 400 bukan JSON; 405 selain POST', async () => {
    const tulis = vi.fn();
    const r = await handleLog(req(JSON.stringify({ level: 'warn', scope: 'lambat', pesan: 'Halaman macet 5000 ms', url: '/sales' })), null, tulis);
    expect(r.status).toBe(204);
    expect(tulis.mock.calls[0][0]).toBe('[client]');
    expect(JSON.parse(tulis.mock.calls[0][1])).toMatchObject({ level: 'warn', scope: 'lambat', ua: 'UjiHP', pengguna: null });
    expect((await handleLog(req('x'.repeat(MAKS_LOG_BYTE + 1)), null, tulis)).status).toBe(413);
    expect((await handleLog(req('bukan json'), null, tulis)).status).toBe(400);
    expect((await handleLog(req('', 'GET'), null, tulis)).status).toBe(405);
    expect(tulis).toHaveBeenCalledTimes(1);
  });
});
