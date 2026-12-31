/** Data SR: principal yang dipegang tiap salesman MT. Pure. */
import { normKode } from './billing';
import { kunciSales } from './infoPo';
import { normDivisi } from './target';
import type { MasterToko, SrSales, StatusPo } from './types';

export interface SrInfo {
  /** Nama SR (urut, unik), mis. ["SR COMBINE"]. */
  sr: string[];
  /** Principal (normDivisi). */
  principal: Set<string>;
}

/**
 * Peta kunciSales(kode salesman) → SR. Baris boleh memakai kode salesman atau nama salesman;
 * nama dicocokkan ke nama_salesman di Master Toko (satu nama bisa punya beberapa kode).
 */
export function indexSr(sr: readonly SrSales[], master: readonly Pick<MasterToko, 'kode_salesman' | 'nama_salesman'>[]): Map<string, SrInfo> {
  const kodeDariNama = new Map<string, Set<string>>();
  for (const m of master) {
    const n = normKode(m.nama_salesman);
    if (!n) continue;
    if (!kodeDariNama.has(n)) kodeDariNama.set(n, new Set());
    kodeDariNama.get(n)!.add(kunciSales(m.kode_salesman));
  }
  const out = new Map<string, SrInfo>();
  for (const r of sr) {
    const kode = r.kode_salesman ? [kunciSales(r.kode_salesman)] : [...(kodeDariNama.get(normKode(r.salesman)) ?? [])];
    for (const k of kode) {
      if (!out.has(k)) out.set(k, { sr: [], principal: new Set() });
      const x = out.get(k)!;
      if (!x.sr.includes(r.nama_sr)) x.sr = [...x.sr, r.nama_sr].sort();
      x.principal.add(normDivisi(r.principal));
    }
  }
  return out;
}

/** SR salesman; undefined = belum punya SR (semua principal tampil). */
export const srDari = (idx: ReadonlyMap<string, SrInfo>, kode: string | undefined): SrInfo | undefined => (kode ? idx.get(kunciSales(kode)) : undefined);

/** Principal masuk SR salesman (selalu true bila salesman belum punya SR). */
export const dalamSr = (info: SrInfo | undefined, principal: string | undefined): boolean => !info || info.principal.has(normDivisi(principal ?? ''));

/** Satu PO/SO di Historical PO. */
export interface GrupStatusPo {
  kunci: string;
  no_po?: string;
  no_so?: string;
  tanggal: string;
  baris: StatusPo[];
  /** SKU yang ditolak (order rejection atau POD rejection). */
  ditolak: number;
}

/** Status PO satu toko → per No PO/No SO + tanggal, terbaru dulu; `sejak` membatasi tanggal (inklusif). */
export function grupStatusPo(rows: readonly StatusPo[], kodeToko: string, sejak?: string, boleh: (kodeSku: string) => boolean = () => true): GrupStatusPo[] {
  const t = normKode(kodeToko);
  const peta = new Map<string, GrupStatusPo>();
  for (const r of rows) {
    if (normKode(r.kode_toko) !== t || (sejak && r.tanggal < sejak) || !boleh(r.kode_sku)) continue;
    const kunci = `${r.no_po ?? ''}|${r.no_so ?? ''}|${r.tanggal}`;
    if (!peta.has(kunci)) peta.set(kunci, { kunci, no_po: r.no_po, no_so: r.no_so, tanggal: r.tanggal, baris: [], ditolak: 0 });
    const g = peta.get(kunci)!;
    g.baris.push(r);
    if (r.order_rejection || r.pod_rejection) g.ditolak++;
  }
  return [...peta.values()].sort((a, b) => b.tanggal.localeCompare(a.tanggal) || (b.no_po ?? '').localeCompare(a.no_po ?? ''));
}
