import { AlertTriangle, ArrowLeft, Check, CheckCircle2, History, Info, PackagePlus, Plus, Sparkles, Trash2, Wallet } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { HarusDitagih, InfoOutlet, KelompokFaktur, useDetailToko } from '../../components/DetailTokoView';
import { ActionBar } from '../../components/ActionBar';
import { StokStep } from '../../components/StokStep';
import { PenagihanSheet } from '../../components/Penagihan';
import { Badge, Button, Card, cn, EmptyState, Field, Input, SectionTitle, Segmented, Sheet, StatusBayarBadge, useToast } from '../../components/ui';
import { QtyInline, QtyUnit } from '../../components/QtyUnit';
import { SkuPicker } from '../../components/SkuPicker';
import { normKode, type FakturDinilai } from '../../lib/billing';
import { fakturOverdueTertahan, ringkasPenagihan } from '../../lib/collection';
import { formatTanggal } from '../../lib/dates';
import { formatRupiah } from '../../lib/format';
import { formatQty, historiToko, labelMoq, suggestedQty, teksBiasaOrder, validasiPO, type HistoriSku, type ProdukLengkap } from '../../lib/order';
import type { ItemPO, LangkahKunjungan, Payment } from '../../lib/types';
import { bersihInfo, kunciSales, LABEL_PAYMENT, paymentDefault, validasiInfoPo, type InfoPo } from '../../lib/infoPo';
import type { ISODate } from '../../lib/dates';
import { cariKunjungan, isSelesai, LABEL_LANGKAH, LANGKAH, REASON, reasonWajib, teksReason, type JenisReason } from '../../lib/visit';
import { newId, useData } from '../../state';
import { useSalesSession } from './session';
import { BelumTerkirim } from './SalesLayout';

type Step = LangkahKunjungan | 'selesai';
const LABEL_STEP: Record<Step, string> = { stok: 'Stok', retur: 'Retur', collection: 'Collection', po: 'PO', selesai: 'Selesai' };
// Langkah Retur di-take out dari alur kunjungan (feedback 19).
const STEPS: Step[] = [...LANGKAH, 'selesai'];

export function VisitPage() {
  const { kode: kodeParam = '' } = useParams();
  const kodeToko = normKode(decodeURIComponent(kodeParam));
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const { kode: sales, D } = useSalesSession();
  const { aktivitas, masterIdx, data, tandai } = useData();
  const d = useDetailToko(kodeToko, D);
  const status = cariKunjungan(aktivitas.kunjungan, sales, kodeToko, D);
  const selesai = isSelesai(status);
  const step = (STEPS.includes(sp.get('step') as Step) ? sp.get('step') : 'stok') as Step;
  const go = (s: Step) => {
    setSp({ step: s }, { replace: true });
    window.scrollTo({ top: 0 });
  };
  const terjadwal = data.pjp.some((p) => normKode(p.kode_salesman) === sales && p.kode_toko === kodeToko && p.tanggal_kunjungan === D);

  if (!masterIdx.has(kodeToko) && !d.faktur.length) {
    return (
      <div className="mx-auto max-w-md p-4">
        <EmptyState title="Toko tidak ditemukan" action={<Button onClick={() => nav('/sales')}>Kembali ke Rute</Button>}>
          Kode {kodeToko}
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-slate-50 pb-36">
      <header className="sticky top-0 z-20 border-b border-slate-200/70 bg-white/95 backdrop-blur">
        <div className="mx-auto max-w-md px-4 pb-3 pt-2">
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => nav(-1)} aria-label="Kembali" className="-ml-2 flex h-10 w-10 items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100">
              <ArrowLeft size={20} />
            </button>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-base font-bold leading-tight text-slate-900">{d.nama_toko}</h1>
              <p className="truncate text-xs text-slate-500">
                {d.kode_toko}
                {d.area && ` · ${d.area}`} · {formatTanggal(D)}
              </p>
            </div>
            {selesai ? <Badge tone="green">Selesai</Badge> : !terjadwal ? <Badge tone="orange" dot={false}>Non Route</Badge> : null}
          </div>
          <Stepper step={step} status={status?.langkah ?? {}} selesai={selesai} onGo={go} />
          <BelumTerkirim inline />
        </div>
      </header>

      <main className="mx-auto max-w-md space-y-3 px-4 py-4">
        {step === 'stok' && (
          <StokStep
            kodeToko={kodeToko}
            sales={sales}
            D={D}
            channel="GT"
            onSelesai={(s) => {
              tandai(sales, kodeToko, D, 'stok', s);
              go('collection');
            }}
          />
        )}
        {step === 'collection' && <CollectionStep kodeToko={kodeToko} onNext={() => go('po')} />}
        {step === 'po' && <POStep kodeToko={kodeToko} onNext={() => go('selesai')} onGo={go} />}
        {step === 'selesai' && <SelesaiStep kodeToko={kodeToko} onGo={go} />}
      </main>
    </div>
  );
}

function Stepper({ step, status, selesai, onGo }: { step: Step; status: Partial<Record<LangkahKunjungan, string>>; selesai: boolean; onGo: (s: Step) => void }) {
  return (
    <ol className="mt-2 grid grid-cols-5 gap-0.5">
      {STEPS.map((s, i) => {
        const hasil = s === 'selesai' ? (selesai ? 'SELESAI' : undefined) : status[s];
        const active = s === step;
        return (
          <li key={s}>
            <button type="button" onClick={() => onGo(s)} aria-current={active ? 'step' : undefined} className="group flex w-full flex-col items-center gap-1 rounded-lg py-1">
              <span className="flex w-full items-center">
                <span className={cn('h-0.5 flex-1', i === 0 ? 'bg-transparent' : hasil || active ? 'bg-brand-300' : 'bg-slate-200')} />
                <span
                  className={cn(
                    'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ring-2 ring-white transition-colors',
                    hasil === 'SELESAI' ? 'bg-emerald-500 text-white' : hasil === 'DILEWATI' ? 'bg-slate-300 text-white' : active ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-500',
                  )}
                >
                  {hasil === 'SELESAI' ? <Check size={14} strokeWidth={3} /> : hasil === 'DILEWATI' ? '–' : i + 1}
                </span>
                <span className={cn('h-0.5 flex-1', i === STEPS.length - 1 ? 'bg-transparent' : hasil ? 'bg-brand-300' : 'bg-slate-200')} />
              </span>
              <span className={cn('text-[11px] font-medium leading-none', active ? 'text-brand-700' : 'text-slate-500')}>{LABEL_STEP[s]}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

// ───────────────────────── 3. Collection ─────────────────────────

function CollectionStep({ kodeToko, onNext }: { kodeToko: string; onNext: () => void }) {
  const { kode: sales, D } = useSalesSession();
  const { aktivitas, tandai } = useData();
  const d = useDetailToko(kodeToko, D);
  const [aktif, setAktif] = useState<FakturDinilai | null>(null);
  const log = aktivitas.penagihan.filter((p) => p.kode_toko === kodeToko && p.tanggal === D && p.kode_salesman === sales);
  const rp = ringkasPenagihan(log);

  const lanjut = () => {
    tandai(sales, kodeToko, D, 'collection', log.length || !d.perluDitagih ? 'SELESAI' : 'DILEWATI');
    onNext();
  };

  return (
    <>
      <InfoOutlet kodeToko={kodeToko} D={D} outstanding={d.totalOutstanding} />
      <HarusDitagih d={d} />
      {log.length > 0 && (
        <Card className="p-4">
          <SectionTitle right={<span className="font-semibold text-emerald-700">{formatRupiah(rp.terkumpul)}</span>}>Dicatat kunjungan ini</SectionTitle>
          <ul className="space-y-1.5">
            {log.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2">
                <span className="truncate font-mono text-[13px] text-slate-600">{p.no_faktur}</span>
                <StatusBayarBadge p={p} />
              </li>
            ))}
          </ul>
        </Card>
      )}
      {d.faktur.length > 0 && <p className="px-1 text-xs text-slate-500">Ketuk faktur untuk update status penagihan.</p>}
      <KelompokFaktur d={d} onPilih={setAktif} />
      <PenagihanSheet faktur={aktif} kodeSalesman={sales} D={D} onClose={() => setAktif(null)} />
      <ActionBar>
        <Button block size="lg" onClick={lanjut}>
          Lanjut ke PO
        </Button>
      </ActionBar>
    </>
  );
}

// ───────────────────────── 4. Purchase Order ─────────────────────────

/** Info histori yang mudah dibaca: "Biasa order ±4 Pcs/bulan · Terakhir 6 Pcs, 20 Okt 2026". */
export function InfoHistori({ h, p, tanpaBiasa }: { h?: HistoriSku; p: ProdukLengkap; tanpaBiasa?: boolean }) {
  if (!h) return null;
  const biasa = tanpaBiasa ? null : teksBiasaOrder(suggestedQty(h, p), p.satuan);
  return (
    <p className="text-xs text-slate-500">
      {biasa && <span className="font-medium text-slate-700">{biasa}</span>}
      {biasa && ' · '}Terakhir {formatQty(h.qtyTerakhir, p)}, {formatTanggal(h.terakhir)}
    </p>
  );
}

function POStep({ kodeToko, onNext, onGo }: { kodeToko: string; onNext: () => void; onGo: (s: Step) => void }) {
  const { kode: sales, D } = useSalesSession();
  const { data, produk, masterIdx, aktivitas, submitPO, tandai, branchSales } = useData();
  const toast = useToast();
  const d = useDetailToko(kodeToko, D);
  const outlet = masterIdx.get(kodeToko);
  // Faktur overdue berstatus Partially Paid / Tidak Bayar di Collection: peringatan saja, PO tetap bisa disubmit.
  const tertahan = fakturOverdueTertahan(d.overdue, aktivitas.penagihan.filter((p) => p.kode_toko === kodeToko && p.tanggal === D && p.kode_salesman === sales));
  const aktifProduk = useMemo(() => produk.filter((p) => p.status_aktif !== false), [produk]);
  const byKode = useMemo(() => new Map(produk.map((p) => [p.kode_sku, p])), [produk]);
  const hist = useMemo(() => historiToko(data.histori, kodeToko, D), [data.histori, kodeToko, D]);
  const histMap = useMemo(() => new Map(hist.map((h) => [h.kode_sku, h])), [hist]);
  const [keranjang, setKeranjang] = useState<Record<string, number>>({});
  const [urutanItem, setUrutanItem] = useState<string[]>([]);
  const [konfirmasi, setKonfirmasi] = useState(false);
  const poHariIni = aktivitas.po.filter((p) => p.kode_toko === kodeToko && p.tanggal === D);

  const v = validasiPO(keranjang, produk, outlet, d.totalOutstanding);
  const diKeranjang = new Set(Object.keys(keranjang).filter((k) => keranjang[k] > 0));
  const langganan = hist.filter((h) => byKode.get(h.kode_sku) && byKode.get(h.kode_sku)!.status_aktif !== false && !diKeranjang.has(h.kode_sku));

  // Input manual per satuan: tambah SKU selalu mulai dari 1; MOQ & "biasa order" hanya informasi.
  const tambah = (p: ProdukLengkap, qty = 1) => {
    setKeranjang((k) => ({ ...k, [p.kode_sku]: k[p.kode_sku] || qty }));
    setUrutanItem((u) => (u.includes(p.kode_sku) ? u : [p.kode_sku, ...u]));
  };
  const setQty = (kode: string, n: number) => setKeranjang((k) => ({ ...k, [kode]: n }));
  const hapus = (kode: string) => {
    setKeranjang(({ [kode]: _, ...rest }) => (void _, rest));
    setUrutanItem((u) => u.filter((x) => x !== kode));
  };
  const isiSaran = () => {
    for (const h of langganan) tambah(byKode.get(h.kode_sku)!);
  };

  const kirim = (info: InfoPo) => {
    const po = submitPO({
      id: newId(),
      kode_toko: kodeToko,
      kode_salesman: sales,
      tanggal: D,
      items: v.items,
      total: v.total,
      status: 'TERKIRIM',
      ...bersihInfo(info),
      ...(v.kredit.peringatan ? { berpotensi_tidak_release: true } : {}),
      createdAt: new Date().toISOString(),
    });
    tandai(sales, kodeToko, D, 'po', 'SELESAI');
    setKonfirmasi(false);
    setKeranjang({});
    setUrutanItem([]);
    toast(`${po.no_po} berhasil disubmit`);
    onNext();
  };
  const lewati = () => {
    tandai(sales, kodeToko, D, 'po', 'DILEWATI');
    onNext();
  };

  if (!produk.length) {
    return (
      <>
        <EmptyState title="Master SKU belum tersedia">Admin perlu upload data Master SKU & Order Rules.</EmptyState>
        <ActionBar>
          <Button block size="lg" variant="secondary" onClick={lewati}>
            Lewati
          </Button>
        </ActionBar>
      </>
    );
  }

  const items = urutanItem.filter((k) => diKeranjang.has(k) || keranjang[k] === 0).map((k) => byKode.get(k)!).filter(Boolean);

  return (
    <>
      {v.kredit.peringatan && <BlokirBanner sisaLimit={v.kredit.sisaLimit !== null && v.total > v.kredit.sisaLimit ? v.kredit.sisaLimit : null} />}
      {outlet?.tipe_bayar !== 'TUNAI' && outlet?.limit_kredit !== undefined && <KreditCard limit={outlet.limit_kredit} outstanding={d.totalOutstanding} totalPO={v.total} />}
      {tertahan.length > 0 && (
        <div role="status" className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <div className="flex items-start gap-2 font-semibold">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" /> Ada {tertahan.length} faktur overdue berstatus Partially Paid / Tidak Bayar. PO tetap bisa disubmit.
          </div>
          <p className="mt-1 text-xs">Sebaiknya tagih dulu atau perbarui status penagihannya di Collection.</p>
          <ul className="mt-1.5 space-y-0.5 font-mono text-xs">
            {tertahan.map((no) => (
              <li key={no}>{no}</li>
            ))}
          </ul>
          <Button className="mt-3" variant="secondary" block onClick={() => onGo('collection')}>
            Ke Collection
          </Button>
        </div>
      )}

      {poHariIni.length > 0 && (
        <Card className="p-3">
          <SectionTitle>PO hari ini</SectionTitle>
          {poHariIni.map((p) => (
            <div key={p.id} className="flex justify-between text-sm">
              <span className="font-mono text-slate-700">{p.no_po}</span>
              <span className="font-semibold tabular">{formatRupiah(p.total)}</span>
            </div>
          ))}
        </Card>
      )}

      <SkuPicker
        produk={aktifProduk}
        terpilih={diKeranjang}
        onPilih={(p) => tambah(p)}
        label="Cari SKU untuk PO"
        info={(p) => (labelMoq(p) ? <div className="text-xs font-medium text-brand-700">{labelMoq(p)}</div> : null)}
        renderExtra={(p) => (
          <QtyInline
            label={p.nama_sku}
            value={keranjang[p.kode_sku] ?? 0}
            isi={p.isi_karton}
            satuan={p.satuan}
            onChange={(n) => (n <= 0 ? hapus(p.kode_sku) : keranjang[p.kode_sku] ? setQty(p.kode_sku, n) : tambah(p, n))}
          />
        )}
      />

      {items.length > 0 && (
        <section>
          <SectionTitle right={`${v.items.length} SKU`}>Item PO</SectionTitle>
          <ul className="space-y-2">
            {items.map((p) => {
              const qty = keranjang[p.kode_sku] ?? 0;
              const e = v.errorItem[p.kode_sku];
              const c = v.catatanItem[p.kode_sku];
              return (
                <li key={p.kode_sku}>
                  <Card className={cn('p-3', e && 'border-red-200')}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold leading-snug text-slate-900">{p.nama_sku}</div>
                        <div className="text-xs text-slate-500">
                          {p.kode_sku} · {p.divisi} · {formatRupiah(p.harga)}/{p.satuan}
                        </div>
                      </div>
                      <button type="button" aria-label={`Hapus ${p.nama_sku}`} onClick={() => hapus(p.kode_sku)} className="-mr-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600">
                        <Trash2 size={15} />
                      </button>
                    </div>
                    <div className="mt-1.5 space-y-1">
                      {labelMoq(p) && (
                        <Badge tone="brand" dot={false}>
                          {labelMoq(p)}
                        </Badge>
                      )}
                      <InfoHistori h={histMap.get(p.kode_sku)} p={p} />
                    </div>
                    <div className="mt-2 flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
                      <QtyUnit label={`qty ${p.nama_sku}`} value={qty} isi={p.isi_karton} satuan={p.satuan} moq={1} invalid={!!e} onChange={(n) => setQty(p.kode_sku, n)} />
                      <span className="ml-auto whitespace-nowrap pt-2 text-sm font-semibold tabular text-slate-900">{formatRupiah(qty * p.harga)}</span>
                    </div>
                    {e && (
                      <p role="alert" className="mt-2 flex items-start gap-1.5 rounded-lg bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700">
                        <AlertTriangle size={14} className="mt-px shrink-0" /> {e}
                      </p>
                    )}
                    {!e && c && (
                      <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800">
                        <Info size={14} className="mt-px shrink-0" /> {c}
                      </p>
                    )}
                  </Card>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {langganan.length > 0 && (
        <section>
          <SectionTitle
            right={
              <button type="button" onClick={isiSaran} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700">
                <Sparkles size={14} /> Isi semua
              </button>
            }
          >
            <span className="inline-flex items-center gap-1.5">
              <History size={15} /> History pembelian
            </span>
          </SectionTitle>
          <Card className="divide-y divide-slate-100 px-3">
            {langganan.map((h) => {
              const p = byKode.get(h.kode_sku)!;
              return (
                <div key={h.kode_sku} className="flex items-center gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-slate-900">{p.nama_sku}</div>
                    <InfoHistori h={h} p={p} />
                    {labelMoq(p) && <p className="text-xs font-medium text-brand-700">{labelMoq(p)}</p>}
                  </div>
                  <button type="button" onClick={() => tambah(p)} className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg bg-brand-50 px-2.5 text-xs font-semibold text-brand-700 hover:bg-brand-100" aria-label={`Tambah ${p.nama_sku}`}>
                    <Plus size={14} /> Tambah
                  </button>
                </div>
              );
            })}
          </Card>
        </section>
      )}

      {items.length === 0 && langganan.length === 0 && <EmptyState title="Belum ada item">Cari SKU berdasarkan kode atau nama untuk mulai input PO.</EmptyState>}

      <ActionBar>
        <div className="min-w-0 flex-1">
          <div className="text-xs text-slate-500">{v.items.length} SKU</div>
          <div className="whitespace-nowrap text-base font-bold tabular text-slate-900">{formatRupiah(v.total)}</div>
        </div>
        <Button variant="ghost" size="lg" className="px-3" onClick={lewati}>
          Lewati
        </Button>
        <Button size="lg" disabled={!v.bolehSubmit} onClick={() => setKonfirmasi(true)}>
          <PackagePlus size={18} /> Submit
        </Button>
      </ActionBar>

      <KonfirmasiPO open={konfirmasi} onClose={() => setKonfirmasi(false)} items={v.items} total={v.total} peringatan={[tertahan.length ? `${tertahan.length} faktur overdue berstatus Partially Paid / Tidak Bayar.` : null, v.kredit.peringatan].filter(Boolean).join(' ') || null} catatan={v.catatanItem}
        channel="GT"
        tanggal={D}
        paymentAwal={paymentDefault('GT', outlet?.tipe_bayar)}
        branch={branchSales.get(kunciSales(sales))}
        onSubmit={kirim}
      />
    </>
  );
}

/** Sheet konfirmasi PO (GT & MT): item + info PO (PO No, EXP, Req. kirim, Payment, Branch). */
export function KonfirmasiPO({
  open,
  onClose,
  items,
  total,
  peringatan,
  catatan,
  channel,
  tanggal,
  paymentAwal,
  branch,
  awal,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  items: ItemPO[];
  total: number;
  peringatan?: string | null;
  /** Flag MOQ per item (GT) — informasi saja. */
  catatan?: Record<string, string>;
  channel: 'GT' | 'MT';
  /** PO_DATE. */
  tanggal: ISODate;
  /** GT: dari tipe bayar toko; MT selalu K. */
  paymentAwal: Payment;
  /** Dari Data Branch (atau file upload). */
  branch?: string;
  /** Isi awal dari Upload PO (MT per toko). */
  awal?: InfoPo;
  onSubmit: (info: InfoPo) => void;
}) {
  const mulai = (): InfoPo => ({ ...awal, payment: channel === 'MT' ? 'K' : (awal?.payment ?? paymentAwal), branch: awal?.branch || branch });
  const [info, setInfo] = useState<InfoPo>(mulai);
  // Isi ulang tiap sheet dibuka (toko / file upload bisa berganti).
  useEffect(() => {
    if (open) setInfo(mulai());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const salah = validasiInfoPo(tanggal, info);
  const ubah = (p: Partial<InfoPo>) => setInfo((x) => ({ ...x, ...p }));
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Konfirmasi Purchase Order"
      footer={
        <Button block size="lg" onClick={() => onSubmit(info)} disabled={salah.length > 0}>
          Submit PO · {formatRupiah(total)}
        </Button>
      }
    >
      <div className="mb-3 space-y-3 rounded-xl border border-slate-200 p-3" aria-label="Info PO">
        <Field label="PO No (opsional)">
          <Input value={info.po_no_sales ?? ''} onChange={(e) => ubah({ po_no_sales: e.target.value })} placeholder="Nomor PO dari toko" maxLength={40} aria-label="PO No" />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="EXP Date">
            <Input type="date" min={tanggal} value={info.exp_date ?? ''} onChange={(e) => ubah({ exp_date: e.target.value || undefined })} aria-label="EXP Date" />
          </Field>
          <Field label="Req. Delivery Date">
            <Input type="date" min={tanggal} value={info.req_delv_date ?? ''} onChange={(e) => ubah({ req_delv_date: e.target.value || undefined })} aria-label="Req. Delivery Date" />
          </Field>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-medium text-slate-700">Payment</span>
          {channel === 'MT' ? (
            <span className="rounded-lg bg-slate-100 px-3 py-1.5 text-sm font-medium text-slate-700" data-payment-terkunci>
              Kredit (K)
            </span>
          ) : (
            <Segmented
              label="Payment"
              value={info.payment ?? paymentAwal}
              onChange={(p) => ubah({ payment: p })}
              options={(['K', 'T'] as const).map((p) => ({ value: p, label: `${LABEL_PAYMENT[p]} (${p})` }))}
            />
          )}
        </div>
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>PO Date {formatTanggal(tanggal)}</span>
          <span>Branch {info.branch || '– (Data Branch belum ada)'}</span>
        </div>
        {salah.length > 0 && (
          <p role="alert" className="text-sm text-red-600">
            {salah.join('. ')}
          </p>
        )}
      </div>
      {peringatan && (
        <p className="mb-2 flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" /> {peringatan}
        </p>
      )}
      <ul className="divide-y divide-slate-100">
        {items.map((i) => (
          <li key={i.kode_sku} className="flex items-start justify-between gap-3 py-2.5">
            <div className="min-w-0">
              <div className="text-sm font-medium text-slate-900">{i.nama_sku}</div>
              <div className="text-xs tabular text-slate-500">
                {i.kode_sku} · {formatQty(i.qty, { satuan: i.satuan, isi_karton: i.isi_karton ?? 1 })} × {formatRupiah(i.harga)}
              </div>
              {catatan?.[i.kode_sku] && <div className="text-xs font-medium text-amber-700">{catatan[i.kode_sku]}</div>}
            </div>
            <div className="shrink-0 text-sm font-semibold tabular">{formatRupiah(i.subtotal)}</div>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex items-center justify-between border-t border-slate-200 pt-3 text-sm text-slate-600">
        <span>Total item (memenuhi min. order)</span>
        <span className="font-semibold tabular text-slate-900">{items.length - Object.keys(catatan ?? {}).length}</span>
      </div>
      <div className="flex items-center justify-between pt-2 text-base font-bold">
        <span>Total</span>
        <span className="tabular">{formatRupiah(total)}</span>
      </div>
    </Sheet>
  );
}

/** Toko diblokir / lewat limit kredit: PO tetap bisa disubmit, tapi berpotensi tidak release. */
export function BlokirBanner({ sisaLimit = null }: { sisaLimit?: number | null }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
      <AlertTriangle size={20} className="mt-0.5 shrink-0 text-amber-600" />
      <div>
        <div className="font-semibold">PO berpotensi tidak release</div>
        <div className="text-sm">
          {sisaLimit !== null && `Melebihi limit kredit (sisa ${formatRupiah(Math.max(0, sisaLimit))}). `}Selesaikan tagihan atau hubungi admin.
        </div>
      </div>
    </div>
  );
}

export function KreditCard({ limit, outstanding, totalPO }: { limit: number; outstanding: number; totalPO: number }) {
  const sisaSetelah = limit - outstanding - totalPO;
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
        <Wallet size={16} /> Limit kredit
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
        <div>
          <div className="text-slate-500">Limit</div>
          <div className="font-semibold tabular text-slate-900">{formatRupiah(limit)}</div>
        </div>
        <div>
          <div className="text-slate-500">Outstanding</div>
          <div className="font-semibold tabular text-slate-900">{formatRupiah(outstanding)}</div>
        </div>
        <div>
          <div className="text-slate-500">Sisa limit</div>
          <div className={cn('font-semibold tabular', sisaSetelah < 0 ? 'text-red-600' : 'text-emerald-700')}>{formatRupiah(sisaSetelah)}</div>
        </div>
      </div>
      <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-slate-100">
        <div className={cn('h-full rounded-full', sisaSetelah < 0 ? 'bg-red-500' : 'bg-brand-500')} style={{ width: `${Math.min(100, ((outstanding + totalPO) / Math.max(1, limit)) * 100)}%` }} />
      </div>
    </Card>
  );
}

// ───────────────────────── 5. Selesai ─────────────────────────

function SelesaiStep({ kodeToko, onGo }: { kodeToko: string; onGo: (s: Step) => void }) {
  const { kode: sales, D } = useSalesSession();
  const { aktivitas, selesaikanKunjungan } = useData();
  const nav = useNavigate();
  const toast = useToast();
  const status = cariKunjungan(aktivitas.kunjungan, sales, kodeToko, D);
  const pen = aktivitas.penagihan.filter((p) => p.kode_toko === kodeToko && p.tanggal === D && p.kode_salesman === sales);
  const stok = aktivitas.stok.find((s) => s.kode_toko === kodeToko && s.tanggal === D && s.kode_salesman === sales);
  const po = aktivitas.po.filter((p) => p.kode_toko === kodeToko && p.tanggal === D && p.kode_salesman === sales);
  const rp = ringkasPenagihan(pen);

  const row =(l: LangkahKunjungan, detail: string) => {
    const h = status?.langkah[l];
    return (
      <button key={l} type="button" onClick={() => onGo(l)} className="flex w-full items-center gap-3 py-3 text-left">
        <span className={cn('flex h-8 w-8 items-center justify-center rounded-full', h === 'SELESAI' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500')}>
          {h === 'SELESAI' ? <Check size={16} strokeWidth={3} /> : '–'}
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-slate-900">{LABEL_LANGKAH[l]}</div>
          <div className="truncate text-xs text-slate-500">{h ? detail : 'Belum diisi'}</div>
        </div>
        <Badge tone={h === 'SELESAI' ? 'green' : 'gray'}>{h === 'SELESAI' ? 'Selesai' : h === 'DILEWATI' ? 'Dilewati' : 'Belum'}</Badge>
      </button>
    );
  };

  const selesai = isSelesai(status);
  const wajib = reasonWajib({ stok: !!stok, collection: pen.length > 0, po: po.length > 0 });
  // Pilihan dikosongkan otomatis bila jenis reason yang wajib berubah.
  const [isian, setIsian] = useState({ jenis: wajib, pilih: '', lain: '' });
  const { pilih, lain } = isian.jenis === wajib ? isian : { pilih: '', lain: '' };
  const reason = teksReason(pilih, lain);
  const tercatat = (Object.keys(REASON) as JenisReason[]).filter((j) => status?.[j] && !(j === 'alasan_tidak_transaksi' && po.length));
  return (
    <>
      <Card className="divide-y divide-slate-100 px-4">
        {row('stok', stok ? `${stok.internal.length} SKU · ${stok.kompetitor.length} produk kompetitor` : 'Dilewati')}
        {row('collection', pen.length ? `${pen.length} faktur diupdate · terkumpul ${formatRupiah(rp.terkumpul)}` : 'Tidak ada penagihan')}
        {row('po', po.length ? `${po.length} PO · ${formatRupiah(po.reduce((s, p) => s + p.total, 0))}` : 'Tidak ada order')}
      </Card>
      {selesai ? (
        <EmptyState icon={<CheckCircle2 size={20} className="text-emerald-600" />} title="Kunjungan sudah selesai" action={<Button onClick={() => nav('/sales')}>Kembali ke Rute</Button>} />
      ) : (
        <p className="px-1 text-sm text-slate-500">Langkah yang belum diisi akan dicatat sebagai dilewati.</p>
      )}
      {selesai &&
        tercatat.map((j) => (
          <Card key={j} className="p-4">
            <div className="text-xs text-slate-500">{REASON[j].label}</div>
            <div className="text-sm font-semibold text-slate-900">{status?.[j]}</div>
          </Card>
        ))}
      {!selesai && wajib && (
        <Card className="space-y-3 p-4">
          <Field label={`${REASON[wajib].label} (wajib)`}>
            <select
              value={pilih}
              onChange={(e) => setIsian({ jenis: wajib, pilih: e.target.value, lain })}
              className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
            >
              <option value="">Pilih alasan…</option>
              {REASON[wajib].pilihan.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </Field>
          {pilih === 'Lainnya' && (
            <Field label="Alasan lainnya">
              <Input value={lain} onChange={(e) => setIsian({ jenis: wajib, pilih, lain: e.target.value })} placeholder="Tulis alasan" autoFocus />
            </Field>
          )}
        </Card>
      )}
      {!selesai && (
        <ActionBar>
          <Button
            block
            size="lg"
            variant="success"
            disabled={!!wajib && !reason}
            onClick={() => {
              selesaikanKunjungan(sales, kodeToko, D, wajib && reason ? { [wajib]: reason } : undefined);
              toast('Kunjungan selesai');
              nav('/sales');
            }}
          >
            <CheckCircle2 size={18} /> Selesai Kunjungan
          </Button>
        </ActionBar>
      )}
    </>
  );
}

