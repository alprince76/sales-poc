/** Info header PO format ERP: PO_NO, EXP_DATE, REQ_DELV DATE, PAYMENT, BRANCH. */
import { normKode } from './billing';
import type { ISODate } from './dates';
import type { Branch, Payment, PurchaseOrder } from './types';

export interface InfoPo {
  po_no_sales?: string;
  exp_date?: ISODate;
  req_delv_date?: ISODate;
  payment?: Payment;
  branch?: string;
}

export const LABEL_PAYMENT: Record<Payment, string> = { K: 'Kredit', T: 'Tunai' };

/** Header Export ke ERP / template Upload PO (urutan persis format sales). */
export const HEADER_ERP = ['CUST_CODE', 'SALESMAN', 'BRANCH', 'PO_NO', 'PO_DATE', 'EXP_DATE', 'REQ_DELV DATE', 'PAYMENT', 'SKU', 'QTY', 'UOM'] as const;

/** MT selalu Kredit; GT mengikuti tipe bayar toko (TUNAI → T, selain itu K). */
export function paymentDefault(channel: string | undefined, tipeBayar: string | undefined): Payment {
  if (String(channel ?? '').trim().toUpperCase() === 'MT') return 'K';
  return String(tipeBayar ?? '').trim().toUpperCase() === 'TUNAI' ? 'T' : 'K';
}

/** "K"/"KREDIT"/"CREDIT" → K, "T"/"TUNAI"/"CASH" → T; selain itu null. */
export function bacaPayment(v: unknown): Payment | null {
  const s = String(v ?? '').trim().toUpperCase();
  if (['K', 'KREDIT', 'CREDIT', 'TOP', 'TEMPO'].includes(s)) return 'K';
  if (['T', 'TUNAI', 'CASH', 'C', 'COD', 'CBD'].includes(s)) return 'T';
  return null;
}

/** Kode salesman dibandingkan tanpa nol di depan ("002" = "2", sel Excel angka membuang nol). */
export const kunciSales = (k: unknown) => normKode(String(k ?? '')).replace(/^0+(?=.)/, '');

/** Peta kode salesman → kode branch. */
export function indexBranch(rows: readonly Branch[]): Map<string, string> {
  return new Map(rows.map((b) => [kunciSales(b.kode_salesman), normKode(b.kode_branch)]));
}

/** Branch PO: yang tersimpan, atau dari Data Branch untuk salesman-nya. */
export function branchPO(po: Pick<PurchaseOrder, 'branch' | 'kode_salesman'>, idx: ReadonlyMap<string, string>): string {
  return po.branch || idx.get(kunciSales(po.kode_salesman)) || '';
}

/** Pesan error bila EXP / REQ_DELV sebelum PO_DATE. */
export function validasiInfoPo(tanggal: ISODate, info: InfoPo): string[] {
  const e: string[] = [];
  if (info.exp_date && info.exp_date < tanggal) e.push('EXP Date tidak boleh sebelum PO Date');
  if (info.req_delv_date && info.req_delv_date < tanggal) e.push('Req. Delivery Date tidak boleh sebelum PO Date');
  return e;
}

/** Buang field kosong (PO_NO dipangkas). */
export function bersihInfo(info: InfoPo): InfoPo {
  const out: InfoPo = {};
  const no = info.po_no_sales?.trim();
  if (no) out.po_no_sales = no;
  if (info.exp_date) out.exp_date = info.exp_date;
  if (info.req_delv_date) out.req_delv_date = info.req_delv_date;
  if (info.payment) out.payment = info.payment;
  if (info.branch) out.branch = info.branch;
  return out;
}

/** ISO → yyyymmdd (format ERP). */
export const tglErp = (d?: string) => (d ? d.replace(/-/g, '') : '');

export type BarisErp = Record<(typeof HEADER_ERP)[number], string | number>;

/** Satu PO → baris export ERP (satu baris per SKU), hanya kolom CUST_CODE … UOM. */
export function barisErp(
  po: Pick<PurchaseOrder, 'kode_toko' | 'kode_salesman' | 'po_no_sales' | 'tanggal' | 'exp_date' | 'req_delv_date' | 'items'>,
  o: { branch: string; payment: Payment },
): BarisErp[] {
  return po.items.map((i) => ({
    CUST_CODE: po.kode_toko,
    SALESMAN: po.kode_salesman,
    BRANCH: o.branch,
    PO_NO: po.po_no_sales ?? '',
    PO_DATE: tglErp(po.tanggal),
    EXP_DATE: tglErp(po.exp_date),
    'REQ_DELV DATE': tglErp(po.req_delv_date),
    PAYMENT: o.payment,
    SKU: i.kode_sku,
    QTY: i.qty,
    UOM: !i.satuan || /^pcs?$/i.test(i.satuan) ? 'PC' : i.satuan.toUpperCase(),
  }));
}

/** Rentang tanggal PO; dari > sampai ditukar. */
export function rapikanRentang(dari: string, sampai: string): [string, string] {
  return dari && sampai && dari > sampai ? [sampai, dari] : [dari, sampai];
}

/** Tanggal di dalam rentang (batas kosong = terbuka). */
export const dalamRentang = (t: string, dari: string, sampai: string) => (!dari || t >= dari) && (!sampai || t <= sampai);
