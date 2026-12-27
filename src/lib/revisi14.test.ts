import { describe, expect, it } from 'vitest';
import { bandingPrincipal, kodePrincipal } from './principal';
import { ssPerPrincipal } from './ringkasMT';
import { ringkasSs } from './ss';

describe('kode principal', () => {
  it('cocok tanpa beda huruf besar/kecil & spasi; tidak dikenal = null', () => {
    expect(kodePrincipal('CP PRINGLES')).toBe('2X');
    expect(kodePrincipal('cp  sour sally')).toBe('2U');
    expect(kodePrincipal('CP Galenium. PL')).toBe('1R');
    expect(kodePrincipal('CP BEBELAC (NIS)')).toBe('74');
    expect(kodePrincipal('CP ENTAH')).toBeNull();
  });
  it('urut berdasarkan kode (teks), tanpa kode di bawah urut nama', () => {
    const l = ['CP ZETA', 'CP TILAPIA', 'CP PRINGLES', 'CP ALFA', 'CP Benfood', 'CP KOPI KENANGAN', 'CP Sari Husada (SH)'];
    expect(l.sort(bandingPrincipal)).toEqual(['CP Sari Husada (SH)', 'CP KOPI KENANGAN', 'CP PRINGLES', 'CP Benfood', 'CP TILAPIA', 'CP ALFA', 'CP ZETA']);
  });
});

describe('nilai principal dari item PO (RO)', () => {
  it('item PO diolah seperti SS: nilai, toko, tanda tidak listed', () => {
    const rows = [
      { kode_toko: 'T1', kode_sku: 'A', qty: 2, nilai: 20_000 },
      { kode_toko: 'T2', kode_sku: 'A', qty: 1, nilai: 10_000 },
      { kode_toko: 'T2', kode_sku: 'B', qty: 1, nilai: 5_000 },
    ];
    const m = ssPerPrincipal(rows, { boleh: () => true, divisi: (k) => (k === 'B' ? 'CP HUKI' : 'CP PRINGLES'), listed: (t) => new Set(t === 'T1' ? ['A'] : []) });
    expect(m.get('CP PRINGLES')).toMatchObject({ nilai: 30_000, toko: 2, nilaiTidakListed: 10_000 });
    expect(m.get('CP PRINGLES')!.sku[0]).toMatchObject({ kode_sku: 'A', toko: 2, tokoListed: 1 });
    expect(m.get('CP HUKI')).toMatchObject({ nilai: 5_000, toko: 1 });
  });
});

describe('SS GT per toko', () => {
  it('EC per tanggal, item memenuhi MOQ, retur tidak dihitung', () => {
    const produk = new Map([
      ['A', { moq: 1, punyaMoq: false }],
      ['B', { moq: 1, punyaMoq: false }],
    ]);
    const rows = [
      { tanggal: '2026-12-01', kode_toko: 'T1', kode_sku: 'A', qty: 2, nilai: 1 },
      { tanggal: '2026-12-01', kode_toko: 'T1', kode_sku: 'B', qty: 1, nilai: 1 },
      { tanggal: '2026-12-02', kode_toko: 'T1', kode_sku: 'A', qty: 1, nilai: 1 },
      { tanggal: '2026-12-03', kode_toko: 'T1', kode_sku: 'A', qty: -1, nilai: -1 },
    ];
    expect(ringkasSs(rows, produk, 'GT')).toEqual({ ec: 2, item: 3 });
  });
});

describe('rincian SS per toko (GT)', () => {
  it('principal → SKU, qty & nilai termasuk retur, item per baris memenuhi MOQ, principal urut kode', async () => {
    const { ssPerPrincipalToko } = await import('./ss');
    const produk = new Map([
      ['A', { moq: 6, punyaMoq: true }],
      ['B', { moq: 1, punyaMoq: false }],
    ]);
    const rows = [
      { tanggal: '2026-12-01', kode_toko: 'T1', kode_sku: 'A', qty: 2, nilai: 20 },
      { tanggal: '2026-12-02', kode_toko: 'T1', kode_sku: 'A', qty: 6, nilai: 60 },
      { tanggal: '2026-12-02', kode_toko: 'T1', kode_sku: 'B', qty: 1, nilai: 5 },
      { tanggal: '2026-12-03', kode_toko: 'T1', kode_sku: 'B', qty: -1, nilai: -5 },
    ];
    const div = (k: string) => (k === 'A' ? 'CP HUKI' : 'CP PRINGLES');
    const r = ssPerPrincipalToko(rows, { divisi: div, produk, channel: 'GT', banding: bandingPrincipal });
    expect(r.map((p) => p.principal)).toEqual(['CP PRINGLES', 'CP HUKI']);
    expect(r[1]).toEqual({ principal: 'CP HUKI', nilai: 80, sku: [{ kode_sku: 'A', qty: 8, nilai: 80, item: 1 }] });
    expect(r[0].sku[0]).toEqual({ kode_sku: 'B', qty: 0, nilai: 0, item: 1 });
  });
});

describe('exclude PPN', () => {
  it('nilai ÷ 1,11', async () => {
    const { tanpaPpn, formatRupiah } = await import('./format');
    expect(formatRupiah(tanpaPpn(398_931_394))).toBe('Rp 359.397.652');
    expect(tanpaPpn(0)).toBe(0);
  });
});

describe('price list exclude PPN', () => {
  it('parse: channel dinormalisasi, duplikat SKU+channel ditolak', async () => {
    const XLSX = await import('xlsx');
    const { parseSheet } = await import('./parse');
    const ws = XLSX.utils.aoa_to_sheet([
      ['kode_sku', 'harga_excl_ppn', 'channel'],
      ['A', 9000, 'gt'],
      ['A', 9100, ''],
      ['A', 9200, 'GT'],
      ['B', 'Rp 4.500', 'MT'],
    ]);
    const h = parseSheet('priceexcl', ws);
    expect(h.valid).toEqual([
      { kode_sku: 'A', harga: 9000, channel: 'GT' },
      { kode_sku: 'A', harga: 9100 },
      { kode_sku: 'B', harga: 4500, channel: 'MT' },
    ]);
    expect(h.error).toHaveLength(1);
  });
  it('indexHargaExcl: harga channel menang atas harga umum', async () => {
    const { indexHargaExcl } = await import('./ppn');
    const rows = [{ kode_sku: 'a', harga: 100 }, { kode_sku: 'A', harga: 90, channel: 'GT' }, { kode_sku: 'B', harga: 50, channel: 'MT' }];
    expect([...indexHargaExcl(rows, 'GT')]).toEqual([['A', 90]]);
    expect(indexHargaExcl(rows, 'MT')).toEqual(new Map([['A', 100], ['B', 50]]));
  });
  it('nilaiExclPpn: qty × harga, cadangan ÷ 1,11, retur mengurangi, hitung SKU tanpa harga', async () => {
    const { nilaiExclPpn, ketExclPpn } = await import('./ppn');
    const harga = new Map([['A', 100]]);
    const x = nilaiExclPpn([{ kode_sku: 'A', qty: 3, nilai: 333 }, { kode_sku: 'A', qty: -1, nilai: -111 }, { kode_sku: 'B', qty: 1, nilai: 111 }, { kode_sku: 'b', qty: 1, nilai: 111 }], harga);
    expect(x).toEqual({ nilai: 400, tanpaHarga: 1 });
    expect(ketExclPpn(x, true, 'Nilai SS')).toBe('1 SKU belum ada di price list excl. PPN (÷ 1,11)');
    expect(ketExclPpn({ nilai: 0, tanpaHarga: 0 }, true, 'Nilai SS')).toBe('Qty × harga excl. PPN');
    expect(ketExclPpn(x, false, 'Nilai SS')).toBe('Nilai SS ÷ 1,11 (price list excl. PPN belum di-upload)');
  });
});
