import { AlertTriangle, CheckCircle2, Plus } from 'lucide-react';
import { useMemo } from 'react';
import { Badge, cn } from '../../components/ui';
import { QtyUnit } from '../../components/QtyUnit';
import { normKode } from '../../lib/billing';
import { formatBulan, type ISODate } from '../../lib/dates';
import { bulanDari } from '../../lib/target';
import { formatRupiah } from '../../lib/format';
import { compliance, daftarSkuMSL, labelWarning, teksTerakhirOrder, type SkuMSL } from '../../lib/msl';
import { awalBulan, awalProgres } from '../../lib/progres';
import { formatQty, historiToko, suggestedQty, validasiQty, type ProdukLengkap } from '../../lib/order';
import { dalamSr, srDari, type SrInfo } from '../../lib/sr';
import { useData } from '../../state';

/** SR salesman (Data SR); undefined = belum punya SR → semua principal. */
export function useSrSales(kodeSalesman: string | undefined): SrInfo | undefined {
  const { srSales } = useData();
  return srDari(srSales, kodeSalesman);
}

/**
 * Daftar SKU MSL satu toko di tanggal D. Dinamis: PO yang sudah disubmit + keranjang PO yang sedang dibuat
 * (SKU di keranjang = akan ditransaksikan → warning hilang; `warningAwal` menyimpan kondisi sebelum PO).
 */
export function useMslToko(kodeToko: string, D: ISODate, pakaiKeranjang = true, kodeSalesman?: string): SkuMSL[] {
  const { produkMT: produk, mslIdx, trxIdx, keranjang, aktivitas } = useData();
  // Layar salesman: hanya principal SR-nya (Data SR).
  const sr = useSrSales(kodeSalesman);
  const k = pakaiKeranjang ? keranjang[kodeToko] : undefined;
  // Reset manual hanya berlaku di layar salesman (kodeSalesman diisi); admin selalu bulan kalender.
  const mulai = kodeSalesman ? awalProgres(D, kodeSalesman, aktivitas.resetprogres) : undefined;
  return useMemo(() => daftarSkuMSL({ produk, mslIdx, trxIdx }, kodeToko, D, k ?? {}, mulai).filter((s) => dalamSr(sr, s.divisi)), [produk, mslIdx, trxIdx, kodeToko, D, k, mulai, sr]);
}

/** Awal periode progres salesman dan apakah ia sedang memakai reset manual (bukan tanggal 1). */
export function useMulaiProgres(kodeSalesman: string, D: ISODate): { mulai: ISODate; direset: boolean } {
  const { aktivitas } = useData();
  const mulai = awalProgres(D, kodeSalesman, aktivitas.resetprogres);
  return { mulai, direset: mulai !== awalBulan(D) };
}

export interface BarisRuteMT {
  kode_toko: string;
  nama_toko: string;
  area: string;
  urutan: number | null;
  warning: number;
  listed: number;
  persen: number;
  keranjang: number;
  poHariIni: number;
}

/** Rute PJP SR MT pada D + ringkasan MSL per toko. */
export function useRuteMT(sales: string, D: ISODate, urutan: 'prioritas' | 'rute' = 'prioritas', denganReset = false): BarisRuteMT[] {
  const { data, produkMT: produk, mslIdx, trxIdx, masterIdx, keranjang, aktivitas } = useData();
  const sr = useSrSales(sales);
  return useMemo(() => {
    const sa = normKode(sales);
    // Layar salesman memakai reset manual; admin selalu bulan kalender.
    const mulai = denganReset ? awalProgres(D, sales, aktivitas.resetprogres) : undefined;
    const rows = data.pjp
      .filter((p) => normKode(p.kode_salesman) === sa && p.tanggal_kunjungan === D)
      .map((p) => {
        const kode = normKode(p.kode_toko);
        const c = compliance(daftarSkuMSL({ produk, mslIdx, trxIdx }, kode, D, keranjang[kode] ?? {}, mulai).filter((s) => dalamSr(sr, s.divisi)));
        const m = masterIdx.get(kode);
        return {
          kode_toko: kode,
          nama_toko: m?.nama_toko || p.nama_toko || kode,
          area: m?.area ?? '',
          urutan: typeof p.urutan === 'number' ? p.urutan : null,
          warning: c.warning,
          listed: c.listed,
          persen: c.persen,
          keranjang: Object.keys(keranjang[kode] ?? {}).length,
          poHariIni: aktivitas.po.filter((x) => x.kode_toko === kode && x.tanggal === D).length,
        };
      });
    const rute = (a: BarisRuteMT, b: BarisRuteMT) => (a.urutan ?? 1e9) - (b.urutan ?? 1e9) || a.kode_toko.localeCompare(b.kode_toko);
    return rows.sort(urutan === 'rute' ? rute : (a, b) => b.warning - a.warning || rute(a, b));
  }, [data.pjp, produk, mslIdx, trxIdx, masterIdx, keranjang, aktivitas.po, aktivitas.resetprogres, sales, D, urutan, denganReset, sr]);
}

export function WarningBadge({ s }: { s: Pick<SkuMSL, 'warning'> }) {
  if (!s.warning) return null;
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-semibold text-white">
      <AlertTriangle size={12} strokeWidth={2.5} /> {labelWarning(s.warning)}
    </span>
  );
}

/** "Avg order: 12 Pcs" dari upload Data Avg Order MT; tanpa data → tidak tampil. */
export function AvgOrderInfo({ qty, p }: { qty: number | undefined; p: Pick<ProdukLengkap, 'satuan' | 'isi_karton'> }) {
  if (qty === undefined) return null;
  return (
    <div className="my-0.5">
      <span className="inline-block rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-semibold text-violet-800">Avg order: {formatQty(qty, p)}</span>
    </div>
  );
}

/** Sisa target bulan D: customer group (berkurang oleh PO semua outlet se-group) dan toko ini sendiri. */
export function TargetInfo({ kodeToko, kodeSku, D }: { kodeToko: string; kodeSku: string; D: ISODate }) {
  const { targetSales, targetToko } = useData();
  const group = targetSales.cari(kodeToko, kodeSku, bulanDari(D));
  const toko = targetToko.cari(kodeToko, kodeSku, bulanDari(D));
  return (
    <>
      {group && <BadgeTarget nama={`Target ${group.group}`} t={group} />}
      {toko && <BadgeTarget nama="Target toko ini" t={toko} />}
    </>
  );
}

/** Catatan bila customer group toko belum punya target sama sekali di bulan D (supaya jelas kenapa target group tidak tampil). */
export function GroupTanpaTarget({ kodeToko, D }: { kodeToko: string; D: ISODate }) {
  const { targetSales, raw } = useData();
  const bulan = bulanDari(D);
  const group = targetSales.group(kodeToko);
  // Admin belum mengisi target group bulan ini untuk siapa pun: tidak perlu catatan.
  if (!group || targetSales.adaTarget(kodeToko, bulan) || !raw.target.some((t) => t.periode === bulan)) return null;
  return (
    <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
      Group {group} belum punya target {formatBulan(bulan)}. Hubungi admin bila seharusnya ada.
    </p>
  );
}

function BadgeTarget({ nama, t }: { nama: string; t: { target: number; realisasi: number; sisa: number } }) {
  const tercapai = t.sisa === 0;
  return (
    <div className="my-0.5">
      <span className={cn('inline-block rounded-lg px-2 py-0.5 text-[11px] font-semibold tabular', tercapai ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900')}>
        {tercapai
          ? `${nama} tercapai: ${formatRupiah(t.realisasi)} dari ${formatRupiah(t.target)}`
          : `${nama}: sisa ${formatRupiah(t.sisa)} dari ${formatRupiah(t.target)}`}
      </span>
    </div>
  );
}

/** Satu baris SKU: info + warning + Add to PO (atau stepper bila sudah di keranjang). */
export function SkuRow({ s, kodeToko, D }: { s: SkuMSL; kodeToko: string; D: ISODate }) {
  const { keranjang, setQtyKeranjang, data, avgIdx } = useData();
  const qty = keranjang[kodeToko]?.[s.kode_sku] ?? 0;
  const err = qty ? validasiQty(qty, s, { channel: 'MT' }) : null;
  const tambah = () => {
    const h = historiToko(data.histori, kodeToko, D).find((x) => x.kode_sku === s.kode_sku);
    const saran = suggestedQty(h, { moq: 1 }).qty;
    setQtyKeranjang(kodeToko, s.kode_sku, saran || 1);
  };
  return (
    <li className={cn('rounded-2xl border bg-white p-3 shadow-card', s.warning ? 'border-red-200 ring-1 ring-red-100' : s.diPO ? 'border-emerald-200' : 'border-slate-200/80')}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          {s.warning ? (
            <div className="mb-1.5">
              <WarningBadge s={s} />
            </div>
          ) : (
            s.diPO &&
            s.warningAwal && (
              <div className="mb-1.5">
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                  <CheckCircle2 size={12} strokeWidth={2.5} /> Masuk PO · warning teratasi
                </span>
              </div>
            )
          )}
          <div className="text-sm font-semibold leading-snug text-slate-900">{s.nama_sku}</div>
          <AvgOrderInfo qty={avgIdx.get(`${normKode(kodeToko)}|${s.kode_sku}`)} p={s} />
          <TargetInfo kodeToko={kodeToko} kodeSku={s.kode_sku} D={D} />
          <div className="mt-0.5 text-xs text-slate-500">
            {s.kode_sku} · {s.sub_brand ?? s.kategori ?? s.divisi} · <span className="font-medium tabular text-slate-700">{formatRupiah(s.harga)}</span>/{s.satuan}
          </div>
          {s.warningAwal !== 'BELUM_PERNAH' && <div className={cn('mt-1 text-xs', s.warning ? 'font-medium text-red-700' : 'text-slate-500')}>{teksTerakhirOrder(s)}</div>}
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {s.listed ? <Badge tone="brand" dot={false}>SKU Listed</Badge> : <Badge tone="gray" dot={false}>Tidak listed</Badge>}
          </div>
        </div>
        {qty === 0 && (
          <div className="shrink-0 self-center">
            <button
              type="button"
              onClick={tambah}
              aria-label={`Add to PO ${s.nama_sku}`}
              className={cn(
                'flex h-11 items-center gap-1 rounded-xl px-3 text-sm font-semibold transition-colors active:scale-[0.97]',
                s.warning ? 'bg-red-600 text-white hover:bg-red-700' : 'bg-brand-50 text-brand-700 hover:bg-brand-100',
              )}
            >
              <Plus size={16} strokeWidth={2.5} /> PO
            </button>
          </div>
        )}
      </div>
      {qty > 0 && (
        <div className="mt-2 flex flex-wrap items-start justify-between gap-x-2 gap-y-1 border-t border-slate-100 pt-2">
          <QtyUnit label={`qty ${s.nama_sku}`} value={qty} isi={s.isi_karton} satuan={s.satuan} moq={1} invalid={!!err} onChange={(n) => setQtyKeranjang(kodeToko, s.kode_sku, n)} />
          <span className="ml-auto whitespace-nowrap pt-2 text-sm font-semibold tabular text-slate-900">{formatRupiah(qty * s.harga)}</span>
        </div>
      )}
      {err && (
        <p role="alert" className="mt-2 flex items-start gap-1.5 rounded-lg bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700">
          <AlertTriangle size={14} className="mt-px shrink-0" /> {err}
        </p>
      )}
    </li>
  );
}
