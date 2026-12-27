/** Nilai exclude PPN dari Price List Exclude PPN, dengan cadangan ÷ 1,11. Pure. */
import { normKode } from './billing';
import { tanpaPpn } from './format';
import type { PriceList } from './types';

/** Harga excl. PPN per SKU untuk satu channel: harga channel didahulukan, lalu harga tanpa channel. */
export function indexHargaExcl(rows: readonly PriceList[], channel: 'GT' | 'MT'): Map<string, number> {
  const umum = new Map<string, number>();
  const ch = new Map<string, number>();
  for (const r of rows) {
    const k = normKode(r.kode_sku);
    if (!r.channel) umum.set(k, r.harga);
    else if (r.channel === channel) ch.set(k, r.harga);
  }
  for (const [k, v] of ch) umum.set(k, v);
  return umum;
}

export interface NilaiExcl {
  nilai: number;
  /** Jumlah SKU unik tanpa harga excl. PPN (pakai ÷ 1,11). */
  tanpaHarga: number;
}

/** Σ qty × harga excl. PPN; SKU tanpa harga memakai nilai ÷ 1,11. Retur (qty negatif) ikut mengurangi. */
export function nilaiExclPpn(baris: readonly { kode_sku: string; qty: number; nilai: number }[], harga: ReadonlyMap<string, number>): NilaiExcl {
  let nilai = 0;
  const tanpa = new Set<string>();
  for (const b of baris) {
    const h = harga.get(normKode(b.kode_sku));
    if (h === undefined) {
      nilai += tanpaPpn(b.nilai);
      tanpa.add(normKode(b.kode_sku));
    } else nilai += b.qty * h;
  }
  return { nilai, tanpaHarga: tanpa.size };
}

/** Keterangan kartu Nilai excl. PPN. */
export function ketExclPpn(x: NilaiExcl, adaPriceList: boolean, sumber: string): string {
  if (!adaPriceList) return `${sumber} ÷ 1,11 (price list excl. PPN belum di-upload)`;
  if (x.tanpaHarga) return `${x.tanpaHarga} SKU belum ada di price list excl. PPN (÷ 1,11)`;
  return 'Qty × harga excl. PPN';
}
