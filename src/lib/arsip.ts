/**
 * Arsip PO: admin "menghapus" PO dengan menandainya, tanpa mengubah isinya. PO arsip hilang dari semua daftar dan hitungan
 * (dashboard, target, progres SKU, export) tetapi tetap tersimpan dan bisa dipulihkan.
 */
import type { PurchaseOrder } from './types';

export const poAktif = (po: readonly PurchaseOrder[]): PurchaseOrder[] => po.filter((p) => !p.dihapus);
export const poArsip = (po: readonly PurchaseOrder[]): PurchaseOrder[] => po.filter((p) => !!p.dihapus);

/** Tandai PO terpilih sebagai arsip. PO yang sudah arsip tidak berubah. */
export function arsipkanPO(po: readonly PurchaseOrder[], ids: ReadonlySet<string>, oleh: string, waktu: string): PurchaseOrder[] {
  return po.map((p) => {
    if (!ids.has(p.id) || p.dihapus) return p;
    const baru: PurchaseOrder = { ...p, dihapus: { waktu, oleh } };
    delete baru.dipulihkan;
    return baru;
  });
}

/** Kembalikan PO arsip terpilih; tercatat siapa dan kapan memulihkan. */
export function pulihkanPO(po: readonly PurchaseOrder[], ids: ReadonlySet<string>, oleh: string, waktu: string): PurchaseOrder[] {
  return po.map((p) => {
    if (!ids.has(p.id) || !p.dihapus) return p;
    const baru: PurchaseOrder = { ...p, dipulihkan: { waktu, oleh } };
    delete baru.dihapus;
    return baru;
  });
}
