import { describe, expect, it } from 'vitest';
import { addDays } from './dates';
import {
  compliance,
  daftarSkuMSL,
  indexMsl,
  indexTransaksi,
  labelWarning,
  ringkasPrincipal,
  teksTerakhirOrder,
  type KonteksMSL,
} from './msl';
import { gabungProduk } from './order';
import type { HistoriSales, MslListing, PurchaseOrder } from './types';

const D = '2026-11-09';
const produk = gabungProduk(
  [
    { kode_sku: 'DAN-1', nama_sku: 'SGM Eksplor', divisi: 'Danone', kategori: 'Susu', harga: 48_500 },
    { kode_sku: 'DAN-2', nama_sku: 'Bebelac', divisi: 'Danone', kategori: 'Susu', harga: 142_000 },
    { kode_sku: 'DAN-3', nama_sku: 'Nutrilon (non-aktif)', divisi: 'Danone', harga: 285_000, status_aktif: false },
    { kode_sku: 'YUP-1', nama_sku: 'Yupi Gummy', divisi: 'Yupi', kategori: 'Permen', harga: 52_000 },
    { kode_sku: 'YUP-2', nama_sku: 'Yupi Burger', divisi: 'Yupi', harga: 46_000 },
    { kode_sku: 'HUK-1', nama_sku: 'Huki Botol', divisi: 'Huki', harga: 19_500 },
    { kode_sku: 'KOE-1', nama_sku: 'Koepoe Pewarna', divisi: 'Koepoe-Koepoe', harga: 6_500 },
  ],
  [{ kode_sku: 'YUP-1', satuan: 'Box', moq: 4, kelipatan: 2 }],
);
const msl: MslListing[] = [
  { kode_toko: 'MT001', kode_sku: 'DAN-1', status_listed: true }, // order 45 hari lalu → warning
  { kode_toko: 'MT001', kode_sku: 'DAN-2', status_listed: true }, // 30 hari → aman
  { kode_toko: 'MT001', kode_sku: 'DAN-3', status_listed: true }, // non-aktif → tidak tampil
  { kode_toko: 'MT001', kode_sku: 'YUP-1', status_listed: true }, // 31 hari → warning
  { kode_toko: 'mt001 ', kode_sku: 'huk-1', status_listed: true }, // belum pernah → warning
  { kode_toko: 'MT001', kode_sku: 'KOE-1', status_listed: false }, // tidak listed, tidak pernah beli → tidak tampil
  { kode_toko: 'MT002', kode_sku: 'YUP-2', status_listed: true }, // toko lain
];
const h = (toko: string, sku: string, hariLalu: number): HistoriSales => ({ kode_toko: toko, kode_sku: sku, tanggal_po: addDays(D, -hariLalu), qty: 1 });
const histori: HistoriSales[] = [
  h('MT001', 'DAN-1', 45),
  h('MT001', 'DAN-1', 80),
  h('MT001', 'DAN-2', 30),
  h('MT001', 'YUP-1', 31),
  h('MT001', 'YUP-2', 5), // tidak listed tapi pernah dibeli → tampil tanpa warning
];
const ctx = (po: PurchaseOrder[] = []): KonteksMSL => ({ produk, mslIdx: indexMsl(msl), trxIdx: indexTransaksi(histori, po) });
const kode = (list: { kode_sku: string }[]) => list.map((s) => s.kode_sku);

describe('MSL: SKU Listing & Warning bulanan', () => {
  // D = 9 Nov 2026 → periode progres mulai 1 Nov. Semua order di histori jatuh sebelum 1 Nov.
  const list = daftarSkuMSL(ctx(), 'MT001', D);
  const sku = (k: string) => list.find((s) => s.kode_sku === k)!;

  it('hanya SKU listed atau pernah dibeli, dan aktif', () => {
    expect(kode(list).sort()).toEqual(['DAN-1', 'DAN-2', 'HUK-1', 'YUP-1', 'YUP-2']);
  });

  it('order terakhir sebelum awal bulan → "belum order bulan ini" + teks informatif', () => {
    expect(sku('DAN-1')).toMatchObject({ warning: 'BELUM_PERIODE', hariSejak: 45, lastOrder: '2026-09-25' });
    expect(teksTerakhirOrder(sku('DAN-1'))).toBe('Terakhir order: 25 Sep 2026 (45 hari lalu)');
    // 30 hari lalu (10 Okt) bukan lagi "aman": ukurannya bulan kalender, bukan 30 hari.
    expect(sku('DAN-2').warning).toBe('BELUM_PERIODE');
  });

  it('order di bulan berjalan menghilangkan warning', () => {
    const baru = daftarSkuMSL({ produk, mslIdx: indexMsl(msl), trxIdx: indexTransaksi([...histori, h('MT001', 'DAN-2', 7)]) }, 'MT001', D);
    expect(baru.find((s) => s.kode_sku === 'DAN-2')!.warning).toBeNull();
  });

  it('listed tapi belum pernah dibeli → warning "Belum pernah order"', () => {
    expect(sku('HUK-1')).toMatchObject({ warning: 'BELUM_PERNAH', lastOrder: null, hariSejak: null });
    expect(teksTerakhirOrder(sku('HUK-1'))).toBe('Belum pernah order');
    expect(labelWarning('BELUM_PERIODE')).toBe('Belum order bulan ini');
  });

  it('SKU tidak listed yang pernah dibeli tampil tanpa warning', () => {
    expect(sku('YUP-2')).toMatchObject({ listed: false, warning: null, hariSejak: 5 });
  });

  it('warning dipin di atas: belum pernah → terlama → ... lalu non-warning', () => {
    expect(kode(list)).toEqual(['HUK-1', 'DAN-1', 'YUP-1', 'DAN-2', 'YUP-2']);
  });

  it('counter per divisi & compliance toko', () => {
    expect(ringkasPrincipal(list)).toEqual([
      { principal: 'Danone', total: 2, listed: 2, warning: 2 },
      { principal: 'Huki', total: 1, listed: 1, warning: 1 },
      { principal: 'Yupi', total: 2, listed: 1, warning: 1 },
    ]);
    expect(compliance(list)).toEqual({ listed: 4, warning: 4, belumPernah: 1, aktif: 0, persen: 0 });
  });

  it('toko tanpa MSL & histori → daftar kosong, compliance 100%', () => {
    expect(daftarSkuMSL(ctx(), 'MT999', D)).toEqual([]);
    expect(compliance([]).persen).toBe(100);
  });
});

describe('MSL: periode bulan kalender dan reset manual', () => {
  // Listed aktif di MT001: DAN-1, DAN-2, YUP-1, HUK-1 (DAN-3 nonaktif, YUP-2 tidak listed).
  const hitung = (histori: HistoriSales[], hari: string, keranjang: Record<string, number> = {}, mulai?: string) =>
    daftarSkuMSL({ produk, mslIdx: indexMsl(msl), trxIdx: indexTransaksi(histori) }, 'MT001', hari, keranjang, mulai);
  const order = (tgl: string, sku = 'DAN-2'): HistoriSales => ({ kode_toko: 'MT001', kode_sku: sku, tanggal_po: tgl, qty: 1 });

  it('order 30 Nov dihitung di November; di 1 Des progres mulai 0 lagi', () => {
    expect(compliance(hitung([order('2026-11-30')], '2026-11-30')).aktif).toBe(1);
    const des = hitung([order('2026-11-30')], '2026-12-01');
    expect(compliance(des).aktif).toBe(0);
    expect(des.find((s) => s.kode_sku === 'DAN-2')).toMatchObject({ hariSejak: 1, warning: 'BELUM_PERIODE' });
  });

  it('order tanggal 1 langsung dihitung; bulan sama beda tahun tidak tercampur', () => {
    expect(compliance(hitung([order('2026-12-01')], '2026-12-01')).aktif).toBe(1);
    expect(compliance(hitung([order('2025-12-05')], '2026-12-01')).aktif).toBe(0);
  });

  it('riwayat bulan lalu tetap bisa dilihat dengan memilih tanggal di bulan itu', () => {
    const histori = [order('2026-11-20')];
    expect(compliance(hitung(histori, '2026-11-25')).aktif).toBe(1);
    expect(compliance(hitung(histori, '2026-12-05')).aktif).toBe(0);
  });

  it('reset manual: transaksi sebelum tanggal reset tidak dihitung, yang pada atau sesudahnya dihitung', () => {
    const awal = hitung([order('2026-12-05')], '2026-12-20');
    expect(compliance(awal).aktif).toBe(1);
    expect(compliance(hitung([order('2026-12-05')], '2026-12-20', {}, '2026-12-10')).aktif).toBe(0);
    expect(compliance(hitung([order('2026-12-10')], '2026-12-20', {}, '2026-12-10')).aktif).toBe(1);
  });

  it('keranjang PO ikut dihitung; SKU yang tidak listed tidak menambah progres', () => {
    expect(compliance(hitung([], '2026-12-01', { 'HUK-1': 2 })).aktif).toBe(1);
    expect(compliance(hitung([order('2026-12-01', 'YUP-2')], '2026-12-01')).aktif).toBe(0);
    expect(compliance(hitung([], '2026-12-01')).listed).toBe(4);
  });
});

describe('MSL: warning dinamis setelah PO', () => {
  const po = (tanggal: string, skus: string[]): PurchaseOrder => ({
    id: 'x',
    no_po: 'PO/1',
    kode_toko: 'MT001',
    kode_salesman: 'SLSM01',
    tanggal,
    items: skus.map((s) => ({ kode_sku: s, nama_sku: s, divisi: '', satuan: 'Pcs', qty: 1, harga: 1, subtotal: 1 })),
    total: 1,
    status: 'TERKIRIM',
    createdAt: '',
  });

  it('PO hari ini mereset warning SKU yang dipesan (dan hanya itu)', () => {
    const list = daftarSkuMSL(ctx([po(D, ['DAN-1', 'HUK-1'])]), 'MT001', D);
    const s = (k: string) => list.find((x) => x.kode_sku === k)!;
    expect(s('DAN-1')).toMatchObject({ warning: null, hariSejak: 0, lastOrder: D });
    expect(teksTerakhirOrder(s('DAN-1'))).toBe('Terakhir order: 9 Nov 2026 (hari ini)');
    expect(s('HUK-1').warning).toBeNull();
    expect(s('YUP-1').warning).toBe('BELUM_PERIODE');
    expect(compliance(list).warning).toBe(2);
  });

  it('PO bertanggal setelah D tapi masih di bulan yang sama tetap dihitung (progres bulan kalender)', () => {
    const list = daftarSkuMSL(ctx([po('2026-11-12', ['DAN-1'])]), 'MT001', D);
    expect(list.find((x) => x.kode_sku === 'DAN-1')).toMatchObject({ warning: null, hariSejak: 0 });
  });

  it('PO bertanggal bulan berikutnya tidak dihitung', () => {
    const list = daftarSkuMSL(ctx([po('2026-12-01', ['DAN-1'])]), 'MT001', D);
    expect(list.find((x) => x.kode_sku === 'DAN-1')!.warning).toBe('BELUM_PERIODE');
  });
});

describe('MSL: warning saat input PO (keranjang)', () => {
  it('SKU di keranjang: warning hilang (warningAwal tetap tercatat); compliance sebelum vs sesudah', () => {
    const list = daftarSkuMSL(ctx(), 'MT001', D, { 'DAN-1': 6, 'HUK-1': 0 });
    const s = (k: string) => list.find((x) => x.kode_sku === k)!;
    expect(s('DAN-1')).toMatchObject({ diPO: true, warning: null, warningAwal: 'BELUM_PERIODE' });
    expect(s('HUK-1')).toMatchObject({ diPO: false, warning: 'BELUM_PERNAH' }); // qty 0 = tidak dihitung
    expect(compliance(list, 'sebelum')).toMatchObject({ warning: 4, aktif: 0, persen: 0 });
    expect(compliance(list)).toMatchObject({ warning: 3, aktif: 1, persen: 25 });
    // Urutan: warning tersisa tetap di atas, lalu SKU yang masuk PO.
    expect(kode(list).slice(0, 3)).toEqual(['HUK-1', 'YUP-1', 'DAN-2']);
  });
});
