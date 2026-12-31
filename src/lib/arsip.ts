/**
 * Arsip PO: admin "menghapus" PO dengan menandainya, tanpa mengubah isinya. PO arsip hilang dari semua daftar dan hitungan
 * (dashboard, target, progres SKU, export) tetapi tetap tersimpan dan bisa dipulihkan.
 */
import type { PurchaseOrder } from './types';

export const poAktif = (po: readonly PurchaseOrder[]): PurchaseOrder[] => po.filter((p) => !p.dihapus);
/** PO di tab Dihapus (bisa dipulihkan); yang sudah dihapus permanen tidak ikut. */
export const poArsip = (po: readonly PurchaseOrder[]): PurchaseOrder[] => po.filter((p) => !!p.dihapus && !p.permanen);

/**
 * Hapus permanen PO arsip: isi PO (item, total, info ERP) dibuang. Yang tersisa hanya tanda kecil berisi nomor PO,
 * supaya perangkat lain ikut menghapusnya saat sinkron dan nomor PO tidak dipakai ulang. Hanya PO yang sudah di tab Dihapus.
 */
export function hapusPermanenPO(po: readonly PurchaseOrder[], ids: ReadonlySet<string>, oleh: string, waktu: string): PurchaseOrder[] {
  return po.map((p) => {
    if (!ids.has(p.id) || !p.dihapus || p.permanen) return p;
    return { id: p.id, no_po: p.no_po, kode_toko: p.kode_toko, kode_salesman: p.kode_salesman, tanggal: p.tanggal, items: [], total: 0, status: p.status, dihapus: p.dihapus, permanen: { waktu, oleh }, createdAt: p.createdAt };
  });
}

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
    if (!ids.has(p.id) || !p.dihapus || p.permanen) return p;
    const baru: PurchaseOrder = { ...p, dipulihkan: { waktu, oleh } };
    delete baru.dihapus;
    return baru;
  });
}
