import { AlertOctagon, CalendarDays, CheckCircle2, ChevronDown, HandCoins, Layers, ShoppingCart, Store, Target, Users } from 'lucide-react';
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ExportMenu } from '../../components/ExportMenu';
import { StatusSs, useSs } from '../../components/DataSs';
import { Pencapaian, TargetPanel } from '../../components/TargetPanel';
import { TombolUploadSs } from '../../components/UploadSsSheet';
import { Button, Card, cn, EmptyState, Input, ProgressBar, SummaryCard } from '../../components/ui';
import { hitungKunjungan, indexFaktur, nilaiFaktur, normKode, type FakturDinilai } from '../../lib/billing';
import { ringkasPenagihan } from '../../lib/collection';
import { batasHk, ecPerHk, hariKerja, type EcHk } from '../../lib/hariKerja';
import { ekspor, type FormatEkspor } from '../../lib/csv';
import { formatTanggal, type ISODate } from '../../lib/dates';
import { formatDesimal2, formatRupiah } from '../../lib/format';
import { ketExclPpn, nilaiExclPpn } from '../../lib/ppn';
import { formatQty, itemMemenuhiMoq, kunciEc, ringkasPO, type ProdukLengkap } from '../../lib/order';
import { indexRiwayat, rincianToko, type BarisToko, type IndexRiwayat, type PrincipalOrderLama } from '../../lib/rincianToko';
import { bandingPrincipal } from '../../lib/principal';
import { nilaiGTdariSs, ringkasSs, ssPerPrincipalToko, ssPerToko, TANPA_SALES } from '../../lib/ss';
import { nilaiDariPO, pencapaianGT, type NilaiGT } from '../../lib/target';
import type { SsRow } from '../../lib/types';
import { callPlanBulan, nonRoute, progres } from '../../lib/visit';
import { useData } from '../../state';
import { AdminPage, Table } from './AdminLayout';
import { PilihSumber, usePeriode, useSumber, type PeriodeDashboard } from './dashboardUmum';

const BUCKET = [
  { label: 'Belum JT', test: (f: FakturDinilai) => f.status === 'BELUM_JATUH_TEMPO', color: 'bg-sky-400' },
  { label: 'JT hari ini', test: (f: FakturDinilai) => f.status === 'JATUH_TEMPO_HARI_INI', color: 'bg-orange-400' },
  { label: '1–7 hari', test: (f: FakturDinilai) => f.status === 'OVERDUE' && f.hariTerlambat <= 7, color: 'bg-red-300' },
  { label: '8–30 hari', test: (f: FakturDinilai) => f.status === 'OVERDUE' && f.hariTerlambat > 7 && f.hariTerlambat <= 30, color: 'bg-red-500' },
  { label: '> 30 hari', test: (f: FakturDinilai) => f.status === 'OVERDUE' && f.hariTerlambat > 30, color: 'bg-red-700' },
];
const BATAS = 50;

/** Ringkasan harian per salesman GT: AR, collection, kunjungan, PO. */
function useRingkasanHari(D: ISODate, aktif: boolean) {
  const { raw, data, fakturIdx, masterIdx, salesmen, aktivitas, produk, channelToko } = useData();
  return useMemo(() => {
    if (!aktif) return [];
    const produkMap = new Map(produk.map((p) => [p.kode_sku, p]));
    const rawIdx = indexFaktur(raw.rovi);
    return salesmen
      .filter((s) => s.channel === 'GT')
      .map((s) => {
        const awal = hitungKunjungan(raw, s.kode, D, { fakturIdx: rawIdx, masterIdx });
        const kini = hitungKunjungan(data, s.kode, D, { fakturIdx, masterIdx });
        const milik = (x: { kode_salesman: string; tanggal: string }) => x.kode_salesman === s.kode && x.tanggal === D;
        return {
          ...s,
          selesai: progres(aktivitas.kunjungan, s.kode, D, awal.baris.map((b) => b.kode_toko)).selesai,
          nonRoute: nonRoute(aktivitas.kunjungan, s.kode, D, awal.baris.map((b) => b.kode_toko)),
          kunjungan: awal.jumlahKunjungan,
          perluDitagih: awal.jumlahPerluDitagih,
          totalAR: awal.totalTagihan,
          belumTertagih: kini.totalTagihan,
          coll: ringkasPenagihan(aktivitas.penagihan.filter(milik)).terkumpul,
          ...ringkasPO(aktivitas.po.filter(milik), produkMap, channelToko),
        };
      });
  }, [raw, data, fakturIdx, masterIdx, salesmen, aktivitas, D, produk, channelToko, aktif]);
}

/** Resume bulanan per salesman GT (tanpa AR/aging yang dihitung per hari). */
function useRingkasanBulan(bulan: string, aktif: boolean) {
  const { data, salesmen, aktivitas, produk, channelToko } = useData();
  return useMemo(() => {
    if (!aktif) return [];
    const produkMap = new Map(produk.map((p) => [p.kode_sku, p]));
    return salesmen
      .filter((s) => s.channel === 'GT')
      .map((s) => {
        const milik = (x: { kode_salesman: string; tanggal: string }) => x.kode_salesman === s.kode && x.tanggal.startsWith(bulan);
        const call = callPlanBulan(aktivitas.kunjungan, data.pjp, s.kode, bulan);
        return {
          ...s,
          selesai: call.selesai,
          kunjungan: call.total,
          nonRoute: 0,
          perluDitagih: 0,
          totalAR: 0,
          belumTertagih: 0,
          coll: ringkasPenagihan(aktivitas.penagihan.filter(milik)).terkumpul,
          ...ringkasPO(aktivitas.po.filter(milik), produkMap, channelToko),
        };
      });
  }, [data.pjp, salesmen, aktivitas, produk, channelToko, bulan, aktif]);
}

export function DashboardGTPage() {
  const { p, kontrol } = usePeriode();
  const [sumber, setSumber] = useSumber();
  const ss = useSs('GT', p.bulan, sumber === 'ss');
  return (
    <AdminPage
      title={`Dashboard GT · ${sumber === 'ss' ? 'SS' : 'RO'}`}
      description={sumber === 'ss' ? 'Secondary Sales: data upload SDR37.' : 'Real Order: PO salesman, call vs plan, AR collection, EC & item.'}
      actions={
        <>
          <PilihSumber value={sumber} onChange={setSumber} />
          {kontrol}
          {sumber === 'ss' && <TombolUploadSs channel="GT" onSelesai={ss.muatUlang} />}
        </>
      }
    >
      {sumber === 'ro' ? <RealOrder p={p} /> : ss.rows ? <SecondarySales p={p} rows={ss.rows} /> : <StatusSs ss={ss} />}
    </AdminPage>
  );
}

const ketTarget = (p: PeriodeDashboard) => (p.mode === 'bulan' ? `Realisasi ${p.label}` : `Realisasi tanggal 1 s.d. ${p.label}, dibanding target sebulan`);

/** Sel nama salesman yang membuka rincian toko. */
function SelSalesman({ nama, kode, buka, onClick }: { nama: string; kode: string; buka: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-expanded={buka} onClick={onClick} className="flex items-center gap-2 text-left">
      <ChevronDown size={16} className={cn('shrink-0 text-slate-400 transition-transform', !buka && '-rotate-90')} aria-hidden />
      <span>
        <span className="block font-medium text-slate-900">{nama}</span>
        <span className="block text-xs text-slate-500">{kode}</span>
      </span>
    </button>
  );
}

// ───────────────────────── RO ─────────────────────────

function RealOrder({ p }: { p: PeriodeDashboard }) {
  const { data, raw, channelToko, aktivitas, salesmen, hargaExclGT } = useData();
  const bulanan = p.mode === 'bulan';
  const hari = useRingkasanHari(p.D, !bulanan);
  const bulan = useRingkasanBulan(p.bulan, bulanan);
  const rows = bulanan ? bulan : hari;
  const [buka, setBuka] = useState('');
  const jml = (f: (r: (typeof rows)[number]) => number) => rows.reduce((a, r) => a + f(r), 0);
  const ec = jml((r) => r.ec);
  const item = jml((r) => r.totalItem);
  const totalAR = jml((r) => r.totalAR);
  const coll = jml((r) => r.coll);
  const belum = jml((r) => r.belumTertagih);

  const { mode, D, bulan: bulanTarget } = p;
  // PO GT dari tanggal 1 s.d. tanggal terpilih (harian) atau sebulan (bulanan): dasar target dan EC/HK.
  const poBulan = useMemo(() => {
    const gt = new Set(salesmen.filter((s) => s.channel === 'GT').map((s) => s.kode));
    return aktivitas.po.filter((x) => gt.has(x.kode_salesman) && x.tanggal.startsWith(bulanTarget) && (mode === 'bulan' || x.tanggal <= D));
  }, [aktivitas.po, salesmen, bulanTarget, mode, D]);
  const nilai = useMemo<NilaiGT[]>(() => nilaiDariPO(poBulan), [poBulan]);
  // EC sejak tanggal 1 per salesman; jumlahnya sama dengan cara kartu TOTAL EC menjumlah.
  const ecBulan = useMemo(() => {
    const m = new Map<string, number>();
    for (const k of new Set(poBulan.flatMap((x) => [...kunciEc([x])].map((e) => `${x.kode_salesman}|${e}`)))) {
      const s = k.slice(0, k.indexOf('|'));
      m.set(s, (m.get(s) ?? 0) + 1);
    }
    return m;
  }, [poBulan]);
  const hk = hkBerjalan(p);
  const { gabungan, perSales } = useTargetGT(nilai, bulanTarget);
  // Nilai excl. PPN: PO yang sama dengan kartu TOTAL NILAI PO (tanggal D, atau sebulan).
  const exclPpn = useMemo(() => {
    const gt = new Set(rows.map((r) => r.kode));
    const po = aktivitas.po.filter((x) => gt.has(x.kode_salesman) && (bulanan ? x.tanggal.startsWith(bulanTarget) : x.tanggal === D));
    return nilaiExclPpn(po.flatMap((x) => x.items.map((i) => ({ kode_sku: i.kode_sku, qty: i.qty, nilai: i.subtotal }))), hargaExclGT);
  }, [rows, aktivitas.po, bulanan, bulanTarget, D, hargaExclGT]);

  const riwayat = useMemo(() => indexRiwayat(raw.histori), [raw.histori]);

  const aging = useMemo(() => {
    if (bulanan) return null;
    const f = data.rovi
      .filter((x) => channelToko(x.kode_toko) === 'GT')
      .map((x) => nilaiFaktur(x, D))
      .filter((x): x is FakturDinilai => !!x);
    return {
      total: f.reduce((s, x) => s + x.sisa_tagihan, 0),
      buckets: BUCKET.map((b) => {
        const g = f.filter(b.test);
        return { ...b, nilai: g.reduce((s, x) => s + x.sisa_tagihan, 0), n: g.length };
      }),
    };
  }, [data.rovi, D, channelToko, bulanan]);

  const kolom = bulanan ? 10 : 12;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <SummaryCard label="CALL VS PLAN CALL" icon={<CheckCircle2 size={12} />} value={`${jml((r) => r.selesai)}/${jml((r) => r.kunjungan)}`} accent="green" hint={bulanan ? 'Termasuk Non Route' : 'Toko jadwal (On Route)'} />
        {!bulanan && <SummaryCard label="NON ROUTE" icon={<Store size={12} />} value={jml((r) => r.nonRoute)} accent="green" hint="Kunjungan selesai di luar jadwal" />}
        {!bulanan && <SummaryCard label="Total AR" icon={<HandCoins size={12} />} value={formatRupiah(totalAR)} hint="Rute hari ini (JT+OD)" />}
        <SummaryCard label="AR COLLECTION" icon={<HandCoins size={12} />} value={formatRupiah(coll)} accent="green" hint={bulanan ? undefined : `${totalAR ? Math.round((coll / totalAR) * 100) : 0}% dari Total AR`} />
        {!bulanan && <SummaryCard label="Belum tertagih" icon={<AlertOctagon size={12} />} value={formatRupiah(belum)} accent={belum ? 'red' : undefined} />}
        <SummaryCard label="TOTAL EC" icon={<Users size={12} />} value={ec} accent="brand" hint="Toko dengan PO" />
        <SummaryCard label="TOTAL ITEM" icon={<Layers size={12} />} value={item} accent="brand" hint="SKU memenuhi MOQ" />
        <SummaryCard label="ITEM/EC" value={formatDesimal2(ec ? item / ec : 0)} accent="brand" />
        <KartuEcHk x={ecPerHk(rows.reduce((a, r) => a + (ecBulan.get(r.kode) ?? 0), 0), hk, rows.length)} />
        <SummaryCard label="TOTAL NILAI PO" icon={<ShoppingCart size={12} />} value={formatRupiah(jml((r) => r.nilai))} accent="brand" />
        <SummaryCard label="NILAI PO EXCL. PPN" icon={<ShoppingCart size={12} />} value={formatRupiah(exclPpn.nilai)} accent="brand" hint={ketExclPpn(exclPpn, hargaExclGT.size > 0, 'Total nilai PO')} />
        <KartuTarget t={gabungan} />
      </div>

      <div className="mt-5">
        <TargetPanel judul="Target Sales GT · semua salesman" ket={ketTarget(p)} data={gabungan} />
      </div>

      <Card className="mt-5 overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <div>
            <h2 className="font-semibold text-slate-900">Per salesman · {p.label}</h2>
            <p className="text-xs text-slate-500">Klik salesman untuk rincian per toko.</p>
          </div>
          {!bulanan && (
            <Link to="/admin/rute" className="text-sm font-medium text-brand-700 hover:underline">
              Lihat rute
            </Link>
          )}
        </div>
        <Table
          maxH=""
          empty={!rows.length && <p className="p-4 text-sm text-slate-500">Belum ada salesman GT.</p>}
          head={
            <tr>
              <th>Salesman</th>
              <th>Call vs plan</th>
              {!bulanan && <th className="text-right">Total AR</th>}
              <th className="text-right">AR Collection</th>
              {!bulanan && <th className="text-right">Belum tertagih</th>}
              <th className="text-right">EC</th>
              <th className="text-right">Item</th>
              <th className="text-right">Item/EC</th>
              <th className="text-right" title="EC sejak tanggal 1 ÷ HK berjalan">EC/HK</th>
              <th className="text-right">Nilai PO</th>
              <th>Target sales</th>
            </tr>
          }
        >
          {rows.map((r) => (
            <Fragment key={r.kode}>
              <tr className={buka === r.kode ? 'bg-brand-50/50' : undefined}>
                <td>
                  <SelSalesman nama={r.nama} kode={r.kode} buka={buka === r.kode} onClick={() => setBuka(buka === r.kode ? '' : r.kode)} />
                </td>
                <td className="min-w-[140px]">
                  <div className="mb-1 whitespace-nowrap text-xs tabular text-slate-600">
                    {r.selesai}/{r.kunjungan} selesai{!bulanan && ` · ${r.perluDitagih} perlu ditagih`}
                    {r.nonRoute > 0 && <div className="text-emerald-700">+{r.nonRoute} Non Route</div>}
                  </div>
                  <ProgressBar value={r.selesai} max={r.kunjungan} tone="green" />
                </td>
                {!bulanan && <td className="whitespace-nowrap text-right tabular">{formatRupiah(r.totalAR)}</td>}
                <td className="whitespace-nowrap text-right font-medium tabular text-emerald-700">{formatRupiah(r.coll)}</td>
                {!bulanan && <td className="whitespace-nowrap text-right tabular">{formatRupiah(r.belumTertagih)}</td>}
                <td className="text-right tabular">{r.ec}</td>
                <td className="text-right tabular">{r.totalItem}</td>
                <td className="text-right tabular">{formatDesimal2(r.itemPerEc)}</td>
                <SelEcHk x={ecPerHk(ecBulan.get(r.kode) ?? 0, hk)} />
                <td className="whitespace-nowrap text-right tabular">{formatRupiah(r.nilai)}</td>
                <td>
                  <Pencapaian {...perSales(r.kode)} />
                </td>
              </tr>
              {buka === r.kode && (
                <tr className="bg-slate-50/70">
                  <td colSpan={kolom}>
                    <div className="space-y-4 py-2">
                      <TargetPanel polos judul={`Target ${r.nama} per principal`} ket={ketTarget(p)} data={perSales(r.kode)} />
                      <TabelTokoRO sales={r.kode} nama={r.nama} p={p} riwayat={riwayat} />
                    </div>
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </Table>
      </Card>

      {aging && (
        <Card className="mt-5 p-4">
          <h2 className="font-semibold uppercase tracking-wide text-slate-900">AR Outstanding</h2>
          <p className="text-sm text-slate-500">Total {formatRupiah(aging.total)} · toko GT</p>
          <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-slate-100">
            {aging.buckets.map((b) => (
              <div key={b.label} className={b.color} style={{ width: `${aging.total ? (b.nilai / aging.total) * 100 : 0}%` }} title={`${b.label}: ${formatRupiah(b.nilai)}`} />
            ))}
          </div>
          <ul className="mt-4 grid gap-x-8 gap-y-2.5 md:grid-cols-2">
            {aging.buckets.map((b) => (
              <li key={b.label} className="flex items-center justify-between gap-2 text-sm">
                <span className="inline-flex items-center gap-2 text-slate-700">
                  <span className={`h-2.5 w-2.5 rounded-sm ${b.color}`} aria-hidden />
                  {b.label}
                  <span className="text-xs text-slate-400">{b.n} faktur</span>
                </span>
                <span className="font-medium tabular text-slate-900">{formatRupiah(b.nilai)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

/** HK dari tanggal 1 s.d. tanggal terpilih (harian) atau s.d. hari ini / akhir bulan (bulanan). */
const hkBerjalan = (p: PeriodeDashboard) => hariKerja(p.bulan, batasHk(p.bulan, p.mode === 'hari' ? p.D : null));

const teksEcHk = (x: EcHk) => (x.nilai === null ? '–' : x.nilai.toLocaleString('id-ID', { maximumFractionDigits: 1 }));

/** Sel EC/HK satu salesman + EC sejak tanggal 1. */
function SelEcHk({ x }: { x: EcHk }) {
  return (
    <td className="whitespace-nowrap text-right tabular">
      {teksEcHk(x)}
      <div className="text-xs text-slate-500">EC {x.ec}</div>
    </td>
  );
}

function KartuEcHk({ x }: { x: EcHk }) {
  return (
    <SummaryCard
      label="EC/HK"
      icon={<CalendarDays size={12} />}
      value={teksEcHk(x)}
      accent="brand"
      hint={x.hk === null ? 'Daftar libur tahun ini belum ada' : `EC ${x.ec} ÷ HK ${x.hk} ÷ ${x.salesman} salesman, sejak tanggal 1`}
    />
  );
}

function KartuTarget({ t }: { t: { target: number; realisasi: number; persen: number | null } }) {
  return <SummaryCard label="Target sales" icon={<Target size={12} />} value={t.persen === null ? '–' : `${t.persen}%`} accent={t.persen !== null && t.persen >= 100 ? 'green' : undefined} hint={t.persen === null ? 'Belum ada target' : `Target ${formatRupiah(t.target)}`} />;
}

/** Pencapaian gabungan semua SR yang terlihat + per SR. */
function useTargetGT(nilai: NilaiGT[], bulan: string) {
  const { raw, salesmen } = useData();
  return useMemo(() => {
    const gt = salesmen.filter((s) => s.channel === 'GT').map((s) => s.kode);
    const targets = raw.targetgt.filter((t) => gt.includes(normKode(t.kode_salesman)));
    const per = new Map(gt.map((k) => [k, pencapaianGT(targets, nilai, bulan, k)]));
    const kosong = pencapaianGT([], [], bulan);
    return { gabungan: pencapaianGT(targets, nilai, bulan), perSales: (k: string) => per.get(k) ?? kosong };
  }, [raw.targetgt, salesmen, nilai, bulan]);
}

/** Kerangka tabel toko: cari, export, 50 baris + tampilkan lagi. */
function DaftarToko<T extends { kode_toko: string; nama_toko: string }>({ rows, judul, head, baris, onExport }: { rows: T[]; judul: string; head: ReactNode; baris: (r: T) => ReactNode; onExport: (fmt: FormatEkspor, rows: T[]) => void }) {
  const [cari, setCari] = useState('');
  const [batas, setBatas] = useState(BATAS);
  const q = cari.trim().toLowerCase();
  const tampil = q ? rows.filter((r) => r.nama_toko.toLowerCase().includes(q) || r.kode_toko.toLowerCase().includes(q)) : rows;
  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center gap-2 p-3">
        <h3 className="mr-auto text-sm font-semibold text-slate-900">
          {judul} <span className="font-normal text-slate-500">({tampil.length} toko)</span>
        </h3>
        <Input value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari nama / kode toko" aria-label="Cari toko" className="h-10 !w-56 text-sm" />
        <ExportMenu onExport={(f) => onExport(f, tampil)} disabled={!tampil.length} />
      </div>
      <Table head={head} empty={!tampil.length && <p className="p-4 text-sm text-slate-500">Tidak ada toko.</p>}>
        {tampil.slice(0, batas).map(baris)}
      </Table>
      {tampil.length > batas && (
        <div className="border-t border-slate-100 p-2 text-center">
          <Button size="sm" variant="ghost" onClick={() => setBatas((b) => b + BATAS)}>
            Tampilkan lagi ({tampil.length - batas} toko)
          </Button>
        </div>
      )}
    </div>
  );
}

function TabelTokoRO({ sales, nama, p, riwayat }: { sales: string; nama: string; p: PeriodeDashboard; riwayat: IndexRiwayat }) {
  const { data, aktivitas, produk, channelToko, masterIdx } = useData();
  const [buka, setBuka] = useState('');
  const produkMap = useMemo(() => new Map(produk.map((x) => [x.kode_sku, x])), [produk]);
  const rows = useMemo(
    () => rincianToko({ sales, periode: p.awalan, pjp: data.pjp, aktivitas, produk: produkMap, channelToko, namaToko: (k) => masterIdx.get(k)?.nama_toko ?? k, riwayat }),
    [sales, p.awalan, data.pjp, aktivitas, produkMap, channelToko, masterIdx, riwayat],
  );
  const teksKomp = (r: BarisToko) => r.kompetitor.map((k) => `${k.nama_produk} (${k.qty} ${k.satuan_input ?? 'PCS'})`).join(', ');
  return (
    <DaftarToko
      rows={rows}
      judul={`Toko ${nama} · ${p.label}`}
      onExport={(fmt, r) =>
        void ekspor(
          fmt,
          `rincian-toko-${sales}-${p.awalan}`,
          r.map((b) => ({
            kode_toko: b.kode_toko,
            nama_toko: b.nama_toko,
            coll: b.coll,
            ec: b.ec,
            sku: b.sku,
            item: b.item,
            value_po: b.nilai,
            historical_order: b.riwayat.map((h) => `${h.principal}: ${h.sku.map((s) => `${s.kode_sku} ${s.nama_sku} ${s.qty} ${s.satuan} = ${s.nilai ?? 'harga belum ada'}`).join(', ')}`).join('; '),
            produk_kompetitor: teksKomp(b),
          })),
        )
      }
      head={
        <tr>
          <th>Kode toko</th>
          <th>Nama toko</th>
          <th className="text-right">Coll</th>
          <th className="text-right">EC</th>
          <th className="text-right">SKU</th>
          <th className="text-right">Item</th>
          <th className="text-right">Value PO</th>
          <th title="Semua SKU yang pernah masuk ke toko di data Historical Order yang di-upload. Value = qty × harga sekarang.">Historical order (semua SKU)</th>
          <th>Produk kompetitor</th>
        </tr>
      }
      baris={(r) => (
        <Fragment key={r.kode_toko}>
          <tr>
            <td className="whitespace-nowrap font-mono text-xs text-slate-600">{r.kode_toko}</td>
            <td className="font-medium text-slate-900">{r.nama_toko}</td>
            <td className="whitespace-nowrap text-right tabular">{r.coll ? formatRupiah(r.coll) : '–'}</td>
            <td className={cn('text-right font-semibold tabular', r.ec ? 'text-emerald-700' : 'text-slate-400')}>{r.ec}</td>
            <td className="text-right">
              {r.sku ? (
                <button type="button" aria-expanded={buka === r.kode_toko} onClick={() => setBuka(buka === r.kode_toko ? '' : r.kode_toko)} className="inline-flex items-center gap-1 whitespace-nowrap font-semibold tabular text-brand-700 hover:underline">
                  {r.sku} SKU <ChevronDown size={14} className={cn('transition-transform', buka === r.kode_toko && 'rotate-180')} aria-hidden />
                </button>
              ) : (
                <span className="text-slate-400">0</span>
              )}
            </td>
            <td className="text-right tabular">{r.item}</td>
            <td className="whitespace-nowrap text-right font-semibold tabular">{formatRupiah(r.nilai)}</td>
            <td className="min-w-[260px] max-w-[340px] text-xs text-slate-600">
              {r.riwayat.length ? (
                <ul className="space-y-1">
                  {r.riwayat.map((h) => (
                    <HistoriPrincipal key={h.principal} h={h} />
                  ))}
                </ul>
              ) : (
                <span className="text-slate-400">Belum ada</span>
              )}
            </td>
            <td className="min-w-[160px] max-w-[260px] text-xs text-slate-600">
              {r.kompetitor.length ? (
                <>
                  {teksKomp(r)}
                  <div className="text-slate-400">cek {formatTanggal(r.tanggalKompetitor!)}</div>
                </>
              ) : (
                <span className="text-slate-400">–</span>
              )}
            </td>
          </tr>
          {buka === r.kode_toko && r.sku > 0 && (
            <tr className="bg-slate-50">
              <td colSpan={9}>
                {r.po.map((po) => (
                  <div key={po.id} className="py-1">
                    <p className="text-xs font-semibold text-slate-700">
                      <span className="font-mono">{po.no_po}</span> · {formatTanggal(po.tanggal)} · {formatRupiah(po.total)}
                    </p>
                    <ul className="divide-y divide-slate-200/70">
                      {po.items.map((i) => (
                        <li key={i.kode_sku} className="flex justify-between gap-3 py-1 text-xs">
                          <span>
                            <span className="font-mono text-slate-500">{i.kode_sku}</span> {i.nama_sku} <span className="text-slate-500">· {i.divisi}</span>
                            {!itemMemenuhiMoq(i, produkMap, channelToko(po.kode_toko)) && <span className="ml-1.5 font-medium text-amber-700">di bawah MOQ {produkMap.get(i.kode_sku)?.moq}</span>}
                          </span>
                          <span className="whitespace-nowrap tabular">
                            {formatQty(i.qty, { satuan: i.satuan, isi_karton: i.isi_karton ?? 1 })} × {formatRupiah(i.harga)} = <b>{formatRupiah(i.subtotal)}</b>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </td>
            </tr>
          )}
        </Fragment>
      )}
    />
  );
}

/** Principal di Historical Order; klik untuk SKU, qty, dan value. */
function HistoriPrincipal({ h }: { h: PrincipalOrderLama }) {
  const [buka, setBuka] = useState(false);
  const adaHarga = h.sku.some((s) => s.nilai !== null);
  return (
    <li>
      <button type="button" aria-expanded={buka} onClick={() => setBuka(!buka)} className="flex w-full items-start justify-between gap-2 text-left hover:text-slate-900">
        <span className="flex min-w-0 items-start gap-1">
          <ChevronDown size={14} className={cn('mt-px shrink-0 text-slate-400 transition-transform', !buka && '-rotate-90')} aria-hidden />
          <span>
            <span className="font-medium text-slate-800">{h.principal}</span> · {h.sku.length} SKU
          </span>
        </span>
        <span className="whitespace-nowrap font-semibold tabular text-slate-900">{adaHarga ? formatRupiah(h.nilai) : <TanpaHarga />}</span>
      </button>
      {buka && (
        <ul className="mt-1 divide-y divide-slate-200/70 rounded-lg bg-slate-50 px-2">
          {h.sku.map((s) => (
            <li key={s.kode_sku} className="flex justify-between gap-3 py-1">
              <span className="min-w-0 break-words">
                {s.nama_sku} <span className="text-slate-500">· {s.qty.toLocaleString('id-ID')} {s.satuan}</span>
              </span>
              <span className="whitespace-nowrap tabular text-slate-900">{s.nilai === null ? <TanpaHarga /> : formatRupiah(s.nilai)}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** Rincian SS satu toko: principal → SKU, seperti rincian principal di Dashboard MT. */
function RincianSkuSs({ rows, produkMap }: { rows: readonly SsRow[]; produkMap: ReadonlyMap<string, ProdukLengkap> }) {
  const daftar = useMemo(() => ssPerPrincipalToko(rows, { divisi: (k) => produkMap.get(k)?.divisi, produk: produkMap, channel: 'GT', banding: bandingPrincipal }), [rows, produkMap]);
  return (
    <div className="space-y-2 py-1" aria-label="Rincian SKU">
      {daftar.map((p) => (
        <div key={p.principal}>
          <p className="flex justify-between gap-3 text-xs font-semibold text-slate-700">
            <span>
              {p.principal} · {p.sku.length} SKU
            </span>
            <span className="tabular">{formatRupiah(p.nilai)}</span>
          </p>
          <ul className="divide-y divide-slate-200/70">
            {p.sku.map((s) => (
              <li key={s.kode_sku} className="flex justify-between gap-3 py-1 text-xs">
                <span>
                  <span className="font-mono text-slate-500">{s.kode_sku}</span> {produkMap.get(s.kode_sku)?.nama_sku ?? 'SKU tidak ada di Master SKU'}
                  {s.qty > 0 && !s.item && <span className="ml-1.5 font-medium text-amber-700">di bawah MOQ {produkMap.get(s.kode_sku)?.moq}</span>}
                  {s.qty <= 0 && <span className="ml-1.5 font-medium text-amber-700">retur</span>}
                </span>
                <span className="whitespace-nowrap tabular">
                  {s.qty.toLocaleString('id-ID')} pcs = <b>{formatRupiah(s.nilai)}</b>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

const TanpaHarga = () => <span className="font-normal text-amber-700">harga belum ada</span>;

// ───────────────────────── SS ─────────────────────────

function SecondarySales({ p, rows }: { p: PeriodeDashboard; rows: SsRow[] }) {
  const { salesmen, masterIdx, produk, hargaExclGT } = useData();
  const [buka, setBuka] = useState<string | null>(null);
  const [bukaToko, setBukaToko] = useState('');
  const { awalan, mode, D, bulan } = p;
  const salesToko = useMemo(() => {
    const gt = new Set(salesmen.filter((s) => s.channel === 'GT').map((s) => s.kode));
    // Salesman yang tidak lagi terdaftar di GT → kelompok "Tanpa salesman", supaya total tetap sama.
    return (toko: string) => {
      const k = normKode(masterIdx.get(toko)?.kode_salesman ?? '');
      return gt.has(k) ? k : TANPA_SALES;
    };
  }, [salesmen, masterIdx]);
  const periode = useMemo(() => rows.filter((r) => r.tanggal.startsWith(awalan)), [rows, awalan]);
  const exclPpn = useMemo(() => nilaiExclPpn(periode, hargaExclGT), [periode, hargaExclGT]);
  const sampai = useMemo(() => rows.filter((r) => mode === 'bulan' || r.tanggal <= D), [rows, mode, D]);
  const produkMap = useMemo(() => new Map(produk.map((x) => [x.kode_sku, x])), [produk]);
  const nilai = useMemo(() => nilaiGTdariSs(sampai, salesToko, (s) => produkMap.get(s)?.divisi), [sampai, salesToko, produkMap]);
  const { ec, item } = useMemo(() => ringkasSs(periode, produkMap, 'GT'), [periode, produkMap]);
  const hk = hkBerjalan(p);
  const jumlahSales = salesmen.filter((s) => s.channel === 'GT').length;
  const { gabungan, perSales } = useTargetGT(nilai, bulan);

  const perSR = useMemo(() => {
    const kelompok = (rs: readonly SsRow[]) => {
      const kel = new Map<string, SsRow[]>();
      for (const r of rs) {
        const s = salesToko(r.kode_toko);
        const l = kel.get(s);
        if (l) l.push(r);
        else kel.set(s, [r]);
      }
      return kel;
    };
    const kel = kelompok(periode);
    const kelBulan = kelompok(sampai);
    const daftar = [...salesmen.filter((s) => s.channel === 'GT'), ...(kel.has(TANPA_SALES) || kelBulan.has(TANPA_SALES) ? [{ kode: TANPA_SALES, nama: 'Tanpa salesman' }] : [])];
    return daftar.map((s) => {
      const baris = kel.get(s.kode) ?? [];
      const toko = ssPerToko(baris);
      const perToko = new Map<string, SsRow[]>();
      for (const r of baris) perToko.set(r.kode_toko, [...(perToko.get(r.kode_toko) ?? []), r]);
      return { kode: s.kode, nama: s.nama, toko: toko.map((t) => ({ ...t, ...ringkasSs(perToko.get(t.kode_toko) ?? [], produkMap, 'GT'), rows: perToko.get(t.kode_toko) ?? [], nama_toko: masterIdx.get(t.kode_toko)?.nama_toko ?? t.kode_toko })), nilai: toko.reduce((a, t) => a + t.nilai, 0), sku: new Set((kel.get(s.kode) ?? []).map((r) => r.kode_sku)).size, ...ringkasSs(kel.get(s.kode) ?? [], produkMap, 'GT'), ecBulan: ringkasSs(kelBulan.get(s.kode) ?? [], produkMap, 'GT').ec };
    });
  }, [periode, sampai, salesToko, salesmen, masterIdx, produkMap]);
  // Kartu: semua EC (termasuk toko tanpa salesman) ÷ HK ÷ jumlah salesman GT.
  const ecBulan = perSR.reduce((a, r) => a + r.ecBulan, 0);

  if (!rows.length) return <EmptyState title="Belum ada Secondary Sales GT di bulan ini">Klik Upload SS untuk mengunggah data SDR37.</EmptyState>;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <SummaryCard label="Nilai SS" icon={<ShoppingCart size={12} />} value={formatRupiah(periode.reduce((a, r) => a + r.nilai, 0))} accent="brand" hint={p.label} />
        <SummaryCard label="Nilai SS excl. PPN" icon={<ShoppingCart size={12} />} value={formatRupiah(exclPpn.nilai)} accent="brand" hint={ketExclPpn(exclPpn, hargaExclGT.size > 0, 'Nilai SS')} />
        <KartuTarget t={gabungan} />
        <SummaryCard label="TOTAL EC" icon={<Users size={12} />} value={ec} accent="brand" hint="Toko dengan penjualan SS per tanggal" />
        <SummaryCard label="TOTAL ITEM" icon={<Layers size={12} />} value={item} accent="brand" hint="SKU memenuhi MOQ" />
        <SummaryCard label="ITEM/EC" value={formatDesimal2(ec ? item / ec : 0)} accent="brand" />
        <KartuEcHk x={ecPerHk(ecBulan, hk, jumlahSales)} />
        <SummaryCard label="Toko aktif" icon={<Store size={12} />} value={new Set(periode.map((r) => r.kode_toko)).size} hint="Toko dengan transaksi SS" />
        <SummaryCard label="SKU terjual" icon={<Layers size={12} />} value={new Set(periode.map((r) => r.kode_sku)).size} />
      </div>
      <div className="mt-5">
        <TargetPanel judul="Target Sales GT · semua salesman" ket={ketTarget(p)} data={gabungan} />
      </div>
      <Card className="mt-5 overflow-hidden">
        <div className="px-4 py-3">
          <h2 className="font-semibold text-slate-900">Per salesman · {p.label}</h2>
          <p className="text-xs text-slate-500">Salesman mengikuti pemegang toko di Data Store GT. Klik untuk rincian per toko.</p>
        </div>
        <Table
          maxH=""
          head={
            <tr>
              <th>Salesman</th>
              <th className="text-right">Toko aktif</th>
              <th className="text-right">SKU</th>
              <th className="text-right">EC</th>
              <th className="text-right">Item</th>
              <th className="text-right">Item/EC</th>
              <th className="text-right" title="EC sejak tanggal 1 ÷ HK berjalan">EC/HK</th>
              <th className="text-right">Nilai SS</th>
              <th>Target sales</th>
            </tr>
          }
        >
          {perSR.map((r) => (
            <Fragment key={r.kode}>
              <tr className={buka === r.kode ? 'bg-brand-50/50' : undefined}>
                <td>
                  <SelSalesman nama={r.nama} kode={r.kode} buka={buka === r.kode} onClick={() => setBuka(buka === r.kode ? null : r.kode)} />
                </td>
                <td className="text-right tabular">{r.toko.length}</td>
                <td className="text-right tabular">{r.sku}</td>
                <td className="text-right tabular">{r.ec}</td>
                <td className="text-right tabular">{r.item}</td>
                <td className="text-right tabular">{formatDesimal2(r.ec ? r.item / r.ec : 0)}</td>
                {r.kode === TANPA_SALES ? <td className="text-right text-slate-400">–</td> : <SelEcHk x={ecPerHk(r.ecBulan, hk)} />}
                <td className="whitespace-nowrap text-right font-semibold tabular">{formatRupiah(r.nilai)}</td>
                <td>
                  <Pencapaian {...perSales(r.kode)} />
                </td>
              </tr>
              {buka === r.kode && (
                <tr className="bg-slate-50/70">
                  <td colSpan={9}>
                    <div className="space-y-4 py-2">
                      {r.kode !== TANPA_SALES && <TargetPanel polos judul={`Target ${r.nama} per principal`} ket={ketTarget(p)} data={perSales(r.kode)} />}
                      <DaftarToko
                        rows={r.toko}
                        judul={`Toko ${r.nama} · ${p.label}`}
                        onExport={(fmt, t) => void ekspor(fmt, `ss-toko-${r.kode || 'tanpa-salesman'}-${p.awalan}`, t.map((x) => ({ kode_toko: x.kode_toko, nama_toko: x.nama_toko, ec: x.ec, sku: x.sku, item: x.item, item_ec: x.ec ? Number((x.item / x.ec).toFixed(2)) : 0, qty: x.qty, nilai_ss: x.nilai })))}
                        head={
                          <tr>
                            <th>Kode toko</th>
                            <th>Nama toko</th>
                            <th className="text-right">EC</th>
                            <th className="text-right">SKU</th>
                            <th className="text-right">Item</th>
                            <th className="text-right">Item/EC</th>
                            <th className="text-right">Qty (Pcs)</th>
                            <th className="text-right">Nilai SS</th>
                          </tr>
                        }
                        baris={(t) => (
                          <Fragment key={t.kode_toko}>
                            <tr>
                              <td className="font-mono text-xs text-slate-600">{t.kode_toko}</td>
                              <td className="font-medium text-slate-900">{t.nama_toko}</td>
                              <td className={cn('text-right font-semibold tabular', t.ec ? 'text-emerald-700' : 'text-slate-400')}>{t.ec}</td>
                              <td className="text-right">
                                <button type="button" aria-expanded={bukaToko === t.kode_toko} onClick={() => setBukaToko(bukaToko === t.kode_toko ? '' : t.kode_toko)} className="inline-flex items-center gap-1 whitespace-nowrap font-semibold tabular text-brand-700 hover:underline">
                                  {t.sku} SKU <ChevronDown size={14} className={cn('transition-transform', bukaToko === t.kode_toko && 'rotate-180')} aria-hidden />
                                </button>
                              </td>
                              <td className="text-right tabular">{t.item}</td>
                              <td className="text-right tabular">{formatDesimal2(t.ec ? t.item / t.ec : 0)}</td>
                              <td className="text-right tabular">{t.qty.toLocaleString('id-ID')}</td>
                              <td className="whitespace-nowrap text-right font-semibold tabular">{formatRupiah(t.nilai)}</td>
                            </tr>
                            {bukaToko === t.kode_toko && (
                              <tr className="bg-slate-50">
                                <td colSpan={8}>
                                  <RincianSkuSs rows={t.rows} produkMap={produkMap} />
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        )}
                      />
                    </div>
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </Table>
      </Card>
    </>
  );
}
