import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ambilData, ambilMeta, JEDA_ULANG, RemoteError, ubahBaris } from './remote';
import { bolehSimpanLokal, tulisAman } from './simpan';
import { kirimAkt, tarikAkt } from './sinkronAktivitas';

const json = (data: unknown, status = 200) => new Response(JSON.stringify({ ok: status < 400, data }), { status, headers: { 'content-type': 'application/json' } });
const putus = () => Promise.reject(new TypeError('Failed to fetch'));
/** fetch palsu: jawaban berurutan (fungsi dipanggil, nilai lain dikembalikan apa adanya). */
const urut = (...j: (() => Promise<Response>)[]) => {
  const f = vi.fn();
  j.forEach((x) => f.mockImplementationOnce(x));
  return f as unknown as typeof fetch & ReturnType<typeof vi.fn>;
};

const asli = [...JEDA_ULANG];
beforeEach(() => JEDA_ULANG.splice(0, JEDA_ULANG.length, 1, 1));
afterEach(() => JEDA_ULANG.splice(0, JEDA_ULANG.length, ...asli));

describe('percobaan ulang untuk gangguan sesaat', () => {
  it('meta dan data: gagal 2× (jaringan putus, 502) lalu berhasil', async () => {
    const f = urut(putus, () => Promise.resolve(json(null, 502)), () => Promise.resolve(json({ master: { version: 3, jumlah: 5, updatedAt: 'x' } })));
    expect((await ambilMeta(f)).master?.version).toBe(3);
    expect(f).toHaveBeenCalledTimes(3);
    const g = urut(() => Promise.resolve(json(null, 503)), () => Promise.resolve(json([{ a: 1 }])));
    expect(await ambilData('master', g)).toEqual([{ a: 1 }]);
  });

  it('menyerah setelah jeda habis, dan tidak mengulang error biasa (401/404/400)', async () => {
    const f = urut(putus, putus, putus);
    await expect(ambilMeta(f)).rejects.toMatchObject({ status: 0 });
    expect(f).toHaveBeenCalledTimes(3);
    const g = urut(() => Promise.resolve(json(null, 404)));
    await expect(ambilMeta(g)).rejects.toMatchObject({ status: 404 });
    expect(g).toHaveBeenCalledTimes(1);
  });

  it('server tidak ada (HTML, mode dev) tidak diulang', async () => {
    const f = urut(() => Promise.resolve(new Response('<html></html>', { headers: { 'content-type': 'text/html' } })));
    await expect(ambilMeta(f)).rejects.toThrow('Server data tidak tersedia');
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('aktivitas: tarik dan kirim ikut diulang', async () => {
    const f = urut(putus, () => Promise.resolve(json({ items: [], seq: 1, reset: 0, lanjut: false })));
    expect((await tarikAkt(0, f)).seq).toBe(1);
    const g = urut(() => Promise.resolve(json(null, 500)), () => Promise.resolve(json({ seq: 9 })));
    expect((await kirimAkt([{ jenis: 'po', id: 'a', data: {}, t: 1 }], g)).seq).toBe(9);
  });

  it('hapus baris: 404 saat diulang = percobaan pertama sebenarnya sudah masuk', async () => {
    const info = { version: 4, jumlah: 2, updatedAt: 'x' };
    const f = urut(putus, () => Promise.resolve(json(null, 404)), () => Promise.resolve(json({ master: info })));
    expect(await ubahBaris('master', { op: 'hapus', lama: { a: 1 } }, f)).toEqual(info);
    // 404 pada percobaan pertama = memang tidak ada, tetap error.
    const g = urut(() => Promise.resolve(json(null, 404)));
    await expect(ubahBaris('master', { op: 'hapus', lama: { a: 1 } }, g)).rejects.toBeInstanceOf(RemoteError);
  });

  it('tambah baris tidak pernah diulang (bisa dobel)', async () => {
    const f = urut(putus, putus);
    await expect(ubahBaris('master', { op: 'tambah', baru: { a: 1 } }, f)).rejects.toMatchObject({ status: 0 });
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe('penyimpanan penuh dan mode lokal', () => {
  it('tulisAman: bebaskan ruang bertahap lalu coba lagi', () => {
    let ruang = 0;
    const tulis = vi.fn(() => ruang >= 2);
    const langkah1 = vi.fn(() => void ruang++);
    const langkah2 = vi.fn(() => void ruang++);
    expect(tulisAman(tulis, langkah1, langkah2)).toBe(true);
    expect(langkah1).toHaveBeenCalledOnce();
    expect(langkah2).toHaveBeenCalledOnce();
    expect(tulisAman(() => true, langkah1)).toBe(true);
    expect(langkah1).toHaveBeenCalledOnce(); // langsung berhasil: tidak ada yang dikorbankan
    expect(tulisAman(() => false, langkah1)).toBe(false);
  });

  it('di produksi perubahan tidak pernah disimpan hanya-lokal; dev tanpa database boleh', () => {
    expect(bolehSimpanLokal(true)).toBe(false);
    expect(bolehSimpanLokal(false)).toBe(true);
  });
});
