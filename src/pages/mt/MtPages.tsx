import { Activity, AlertTriangle, CalendarX2, CheckCircle2, ChevronRight, PackageCheck, ReceiptText, Route as RouteIcon, Search, ShoppingCart, Store, UserRound } from 'lucide-react';
import { KotakAkunSales } from '../sales/SalesLayout';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { InfoPoTanggalLain, UploadPoBanyakToko } from '../../components/UploadPoSheet';
import { Badge, Button, Card, cn, EmptyState, Field, Input, ProgressBar, SectionTitle, Segmented, Select, Sheet, SummaryCard, useToast } from '../../components/ui';
import { normKode } from '../../lib/billing';
import { bulanDari, formatBulan, formatTanggal, todayJakarta } from '../../lib/dates';
import { formatRupiah } from '../../lib/format';
import { compliance, daftarSkuMSL } from '../../lib/msl';
import { formatJam, formatTimestamp, latestUpdate, useData } from '../../state';
import { SalesBody, SalesHeader, SalesLayout, type NavItem } from '../sales/SalesLayout';
import { useSalesSession } from '../sales/session';
import { AchievementToko } from './AchievementToko';
import { useMulaiProgres, useRuteMT, useSrSales, type BarisRuteMT } from './shared';

const NAV_MT: NavItem[] = [
  { to: '/mt', label: 'Rute', icon: RouteIcon, end: true },
  { to: '/mt/toko', label: 'Toko', icon: Store, end: true },
  { to: '/mt/order', label: 'Order', icon: ShoppingCart },
  { to: '/mt/aktivitas', label: 'Aktivitas', icon: Activity },
];

export function MtLayout() {
  return <SalesLayout nav={NAV_MT} />;
}

const MtBadge = () => (
  <span className="rounded bg-violet-100 px-1 py-px text-[10px] font-bold text-violet-700" aria-label="Modern Trade">
    MT
  </span>
);

const linkToko = (k: string) => `/mt/toko/${encodeURIComponent(k)}`;

function KartuTokoMT({ r, onClick }: { r: BarisRuteMT; onClick: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className={cn(
          'flex w-full items-start gap-3 rounded-2xl border bg-white p-3 text-left shadow-card transition-colors hover:bg-slate-50 active:bg-slate-100',
          r.warning ? 'border-red-200' : 'border-slate-200/80',
        )}
      >
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold tabular text-slate-600">{r.urutan ?? '–'}</span>
        <div className="min-w-0 flex-1">
          <div className="line-clamp-2 break-words font-semibold leading-snug text-slate-900">{r.nama_toko}</div>
          <div className="truncate text-xs text-slate-500">
            {r.kode_toko}
            {r.area && ` · ${r.area}`}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {r.warning > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                <AlertTriangle size={12} strokeWidth={2.5} /> Ada {r.warning} SKU Belum Transaksi
              </span>
            ) : r.listed === 0 ? (
              <Badge tone="gray">Belum ada SKU listed</Badge>
            ) : (
              <Badge tone="green">Semua SKU sudah transaksi</Badge>
            )}
            {r.keranjang > 0 && <Badge tone="brand">{r.keranjang} SKU di keranjang</Badge>}
            {r.poHariIni > 0 && <Badge tone="green">PO tersubmit</Badge>}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className="text-xs font-semibold tabular text-slate-700">{r.listed ? `${r.persen}%` : '–'}</span>
          <span className="text-[10px] text-slate-400">sudah transaksi</span>
          <ChevronRight size={18} className="text-slate-300" aria-hidden />
        </div>
      </button>
    </li>
  );
}

// ───────────────────────── Rute (PJP hari ini) ─────────────────────────

export function MtRutePage() {
  const { kode, D } = useSalesSession();
  const nav = useNavigate();
  const [urutan, setUrutan] = useState<'prioritas' | 'rute'>('prioritas');
  const [filter, setFilter] = useState<'semua' | 'warning'>('semua');
  const rows = useRuteMT(kode, D, urutan, true);
  const totWarning = rows.reduce((s, r) => s + r.warning, 0);
  const tokoWarning = rows.filter((r) => r.warning).length;
  const listed = rows.reduce((s, r) => s + r.listed, 0);
  const tampil = filter === 'warning' ? rows.filter((r) => r.warning) : rows;

  return (
    <>
      <SalesHeader title="Plan Visit Hari Ini" badge={<MtBadge />} />
      <SalesBody>
        <div className="grid grid-cols-2 gap-2">
          <SummaryCard label="Plan Visit" value={rows.length} hint="toko hari ini" />
          <SummaryCard label="Toko perlu follow-up" value={tokoWarning} accent={tokoWarning ? 'red' : undefined} />
          <SummaryCard label="SKU Belum Transaksi" value={totWarning} accent={totWarning ? 'red' : 'green'} hint={`dari ${listed} SKU Listed bulan ini`} />
          <SummaryCard
            label="Progress"
            value={`${listed ? Math.round(((listed - totWarning) / listed) * 100) : 100}%`}
            accent={!listed || totWarning === 0 ? 'green' : 'brand'}
            hint={`${listed - totWarning}/${listed} sudah transaksi`}
          />
        </div>
        {rows.length === 0 ? (
          <EmptyState icon={<CalendarX2 size={20} />} title="Tidak ada jadwal kunjungan hari ini">
            Coba pilih tanggal lain.
          </EmptyState>
        ) : (
          <>
            <Card className="p-3">
              <div className="mb-2 flex items-center justify-between text-sm">
                <span className="font-medium text-slate-700">SKU Listed sudah transaksi bulan ini</span>
                <span className="font-semibold tabular text-slate-900">
                  {listed - totWarning}/{listed} SKU
                </span>
              </div>
              <ProgressBar value={listed - totWarning} max={listed} tone="green" />
            </Card>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Segmented
                label="Filter"
                value={filter}
                onChange={setFilter}
                options={[
                  { value: 'semua', label: 'Semua' },
                  { value: 'warning', label: `Ada warning (${tokoWarning})` },
                ]}
              />
              <Segmented
                label="Urutan"
                value={urutan}
                onChange={setUrutan}
                options={[
                  { value: 'prioritas', label: 'Prioritas' },
                  { value: 'rute', label: 'Rute' },
                ]}
              />
            </div>
            {tampil.length === 0 ? (
              <EmptyState icon={<CheckCircle2 size={20} className="text-emerald-600" />} title="Semua SKU Listed toko sudah transaksi" />
            ) : (
              <ul className="space-y-2">
                {tampil.map((r) => (
                  <KartuTokoMT key={r.kode_toko} r={r} onClick={() => nav(linkToko(r.kode_toko))} />
                ))}
              </ul>
            )}
          </>
        )}
      </SalesBody>
    </>
  );
}

// ───────────────────────── Toko (coverage SR) ─────────────────────────

export function MtTokoListPage() {
  const { kode, D } = useSalesSession();
  const { data, produkMT: produk, mslIdx, trxIdx, targetSales, resetProgres, batalkanResetProgres } = useData();
  const { mulai, direset } = useMulaiProgres(kode, D);
  const toast = useToast();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [konfirmasi, setKonfirmasi] = useState(false);
  const semua = useMemo(() => {
    const jadwal = (k: string) => data.pjp.filter((p) => normKode(p.kode_salesman) === kode && p.kode_toko === k).map((p) => p.tanggal_kunjungan).sort();
    return data.master
      .filter((m) => normKode(m.kode_salesman) === kode)
      .map((m) => ({ m, c: compliance(daftarSkuMSL({ produk, mslIdx, trxIdx }, m.kode_toko, D, {}, mulai)), j: jadwal(m.kode_toko) }));
  }, [data, produk, mslIdx, trxIdx, kode, D, mulai]);
  const rows = useMemo(() => {
    const s = q.trim().toUpperCase();
    return semua
      .filter(({ m }) => !s || m.kode_toko.includes(s) || m.nama_toko.toUpperCase().includes(s))
      .sort((a, b) => b.c.warning - a.c.warning || a.m.nama_toko.localeCompare(b.m.nama_toko));
  }, [semua, q]);
  const totListed = semua.reduce((s, r) => s + r.c.listed, 0);
  const totSudah = totListed - semua.reduce((s, r) => s + r.c.warning, 0);

  return (
    <>
      <SalesHeader title="Toko Saya" badge={<MtBadge />} />
      <SalesBody>
        <Card className="p-3">
          <div className="mb-2 flex items-center justify-between text-sm">
            <span className="font-medium text-slate-700">Progres {formatBulan(bulanDari(D))}</span>
            <span className="font-semibold tabular text-slate-900">
              {totSudah}/{totListed} SKU
            </span>
          </div>
          <ProgressBar value={totSudah} max={totListed} tone="green" />
          <p className="mt-1.5 text-xs text-slate-500">
            SKU Listed yang sudah transaksi. {direset ? `Dihitung sejak reset ${formatTanggal(mulai)}.` : `Dihitung sejak ${formatTanggal(mulai)}, mulai 0 lagi tiap tanggal 1.`}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => setKonfirmasi(true)}>
              Reset progres
            </Button>
            {direset && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  batalkanResetProgres(kode);
                  toast('Progres kembali dihitung dari awal bulan');
                }}
              >
                Kembali ke awal bulan
              </Button>
            )}
          </div>
        </Card>
        <Sheet
          open={konfirmasi}
          onClose={() => setKonfirmasi(false)}
          title="Reset progres?"
          footer={
            <div className="flex gap-2">
              <Button block variant="secondary" onClick={() => setKonfirmasi(false)}>
                Batal
              </Button>
              <Button
                block
                variant="danger"
                onClick={() => {
                  resetProgres(kode);
                  setKonfirmasi(false);
                  toast('Progres dimulai dari hari ini');
                }}
              >
                Ya, reset
              </Button>
            </div>
          }
        >
          <p className="text-sm text-slate-600">
            Hitungan SKU yang sudah transaksi untuk semua toko Anda mulai dari hari ini ({formatTanggal(todayJakarta())}). Transaksi yang sudah ada tetap tersimpan dan tetap terlihat di admin.
          </p>
        </Sheet>
        <div className="relative">
          <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari kode / nama toko" className="pl-10" aria-label="Cari toko" />
        </div>
        <p className="text-sm text-slate-500">{rows.length} outlet MT</p>
        {rows.length === 0 ? (
          <EmptyState icon={<Store size={20} />} title="Toko tidak ditemukan" />
        ) : (
          <ul className="space-y-2">
            {rows.map(({ m, c, j }) => {
              const berikut = j.find((t) => t >= D);
              return (
                <li key={m.kode_toko}>
                  <button type="button" onClick={() => nav(linkToko(m.kode_toko))} className="flex w-full items-start gap-3 rounded-2xl border border-slate-200/80 bg-white p-3 text-left shadow-card hover:bg-slate-50">
                    <div className="min-w-0 flex-1">
                      <div className="line-clamp-2 break-words font-semibold leading-snug text-slate-900">{m.nama_toko}</div>
                      <div className="truncate text-xs text-slate-500">
                        {m.kode_toko}{targetSales.group(m.kode_toko) ? ` · ${targetSales.group(m.kode_toko)}` : ''}
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {c.warning > 0 ? (
                          <Badge tone="red">{c.warning} SKU belum transaksi bulan ini</Badge>
                        ) : c.listed === 0 ? (
                          <Badge tone="gray">Belum ada SKU listed</Badge>
                        ) : (
                          <Badge tone="green">Semua SKU sudah transaksi</Badge>
                        )}
                        {berikut && <Badge tone={berikut === D ? 'brand' : 'gray'} dot={berikut === D}>{berikut === D ? 'Jadwal hari ini' : `Jadwal ${formatTanggal(berikut)}`}</Badge>}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <span className="text-xs font-semibold tabular text-slate-700">{c.listed ? `${c.persen}%` : '–'}</span>
                      <ChevronRight size={18} className="text-slate-300" />
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </SalesBody>
    </>
  );
}

// ───────────────────────── Order (keranjang & PO) ─────────────────────────

export function MtOrderPage() {
  const { kode, D } = useSalesSession();
  const { keranjang, produkMT: produk, masterIdx, aktivitas } = useData();
  const nav = useNavigate();
  const harga = (sku: string) => produk.find((p) => p.kode_sku === sku)?.harga ?? 0;
  const draft = Object.entries(keranjang)
    .filter(([toko, k]) => Object.keys(k).length && normKode(masterIdx.get(toko)?.kode_salesman) === kode)
    .map(([toko, k]) => ({ toko, n: Object.keys(k).length, total: Object.entries(k).reduce((s, [sku, q]) => s + q * harga(sku), 0) }));
  const po = aktivitas.po.filter((p) => p.kode_salesman === kode && p.tanggal === D).slice().reverse();

  return (
    <>
      <SalesHeader title="Order" badge={<MtBadge />} />
      <SalesBody>
        <SectionTitle>Keranjang belum dikirim</SectionTitle>
        {draft.length === 0 ? (
          <EmptyState icon={<ShoppingCart size={20} />} title="Tidak ada keranjang">Tambahkan SKU dari halaman toko.</EmptyState>
        ) : (
          <ul className="space-y-2">
            {draft.map((d) => (
              <li key={d.toko}>
                <button type="button" onClick={() => nav(`${linkToko(d.toko)}?step=summary`)} className="flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3 text-left shadow-card hover:bg-slate-50">
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-slate-900">{masterIdx.get(d.toko)?.nama_toko ?? d.toko}</div>
                    <div className="text-xs text-slate-500">{d.n} SKU</div>
                  </div>
                  <span className="flex items-center gap-1 text-sm font-semibold tabular">
                    {formatRupiah(d.total)} <ChevronRight size={18} className="text-slate-300" />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <SectionTitle right={formatRupiah(po.reduce((s, p) => s + p.total, 0))}>PO tersubmit hari ini</SectionTitle>
        {po.length === 0 ? (
          <p className="text-sm text-slate-500">Belum ada PO hari ini.</p>
        ) : (
          <Card className="divide-y divide-slate-100 px-4">
            {po.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-2 py-3">
                <div className="min-w-0">
                  <div className="font-mono text-sm text-slate-900">{p.no_po}</div>
                  <div className="truncate text-xs text-slate-500">
                    {masterIdx.get(p.kode_toko)?.nama_toko} · {p.items.length} SKU
                  </div>
                </div>
                <span className="text-sm font-semibold tabular">{formatRupiah(p.total)}</span>
              </div>
            ))}
          </Card>
        )}
      </SalesBody>
    </>
  );
}

// ───────────────────────── Aktivitas ─────────────────────────

export function MtAktivitasPage() {
  const { kode, setKode, D, salesmen } = useSalesSession();
  const { aktivitas, masterIdx, updatedAt } = useData();
  const rows = useRuteMT(kode, D);
  const sr = useSrSales(kode);
  const po = aktivitas.po.filter((p) => p.kode_salesman === kode && p.tanggal === D);
  const stok = aktivitas.stok.filter((s) => s.kode_salesman === kode && s.tanggal === D);
  const nama = (k: string) => masterIdx.get(k)?.nama_toko ?? k;
  const riwayat = [
    ...po.map((p) => ({ id: p.id, t: p.createdAt, icon: PackageCheck, judul: `PO ${p.no_po} · ${formatRupiah(p.total)}`, sub: `${nama(p.kode_toko)} · ${p.items.length} SKU` })),
    ...stok.map((s) => ({ id: s.id, t: s.createdAt, icon: ReceiptText, judul: 'Cek stok', sub: `${nama(s.kode_toko)} · ${s.internal.length} SKU · ${s.kompetitor.length} kompetitor` })),
  ].sort((a, b) => b.t.localeCompare(a.t));
  const tokoPO = new Set(po.map((p) => p.kode_toko));
  const listed = rows.reduce((s, r) => s + r.listed, 0);
  const warning = rows.reduce((s, r) => s + r.warning, 0);

  return (
    <>
      <SalesHeader title="Aktivitas" badge={<MtBadge />} />
      <SalesBody>
        <UploadPoBanyakToko channel="MT" />
        <InfoPoTanggalLain kode={kode} D={D} />
        {sr && (
          <p className="text-xs text-slate-500" data-sr-sales>
            SR: <b className="text-slate-700">{sr.sr.join(', ')}</b> · SKU Listed & Achievement hanya principal SR ini
          </p>
        )}
        <div className="grid grid-cols-2 gap-2">
          <SummaryCard label="Toko order" value={`${rows.filter((r) => tokoPO.has(r.kode_toko)).length}/${rows.length}`} accent="green" />
          <SummaryCard label="SKU Listed aktif" value={`${listed ? Math.round(((listed - warning) / listed) * 100) : 100}%`} accent="green" />
          <SummaryCard label="PO tersubmit" value={po.length} accent="brand" />
          <SummaryCard label="Nilai PO" value={formatRupiah(po.reduce((s, p) => s + p.total, 0))} accent="brand" />
        </div>
        <AchievementToko sales={kode} bulan={bulanDari(D)} />
        <div>
          <SectionTitle>Riwayat hari ini</SectionTitle>
          {riwayat.length === 0 ? (
            <EmptyState title="Belum ada aktivitas">Buka toko di menu Rute, follow-up SKU yang ditandai warning, lalu kirim PO.</EmptyState>
          ) : (
            <Card className="divide-y divide-slate-100 px-4">
              {riwayat.map((e) => (
                <div key={e.id} className="flex items-start gap-3 py-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-600">
                    <e.icon size={16} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-slate-900">{e.judul}</div>
                    <div className="truncate text-xs text-slate-500">{e.sub}</div>
                  </div>
                  <span className="shrink-0 text-xs tabular text-slate-400">{formatJam(e.t)}</span>
                </div>
              ))}
            </Card>
          )}
        </div>
        <Card className="space-y-3 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
            <UserRound size={16} /> Akun
          </div>
          <KotakAkunSales />
          {salesmen.length > 1 && (
            <Field label="Lihat sebagai salesman (pratinjau)">
              <Select label="Ganti salesman" value={kode} onChange={setKode} className="w-full">
                {salesmen.map((s) => (
                  <option key={s.kode} value={s.kode}>
                    {s.nama} ({s.kode})
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <p className="text-xs text-slate-500">Data terakhir diperbarui: {formatTimestamp(latestUpdate(updatedAt))}</p>
        </Card>
      </SalesBody>
    </>
  );
}
