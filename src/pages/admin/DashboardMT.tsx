import { AlertOctagon, ChevronDown, ListChecks, ShoppingCart, Store, Target } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { StatusSs, useSs } from '../../components/DataSs';
import { Pencapaian, useNamaSku } from '../../components/TargetPanel';
import { TombolUploadSs } from '../../components/UploadSsSheet';
import { Badge, Card, cn, EmptyState, Input, ProgressBar, Segmented, SummaryCard } from '../../components/ui';
import { normKode } from '../../lib/billing';
import { addDays, formatBulan, geserBulan, todayJakarta, type ISODate } from '../../lib/dates';
import { formatRupiah } from '../../lib/format';
import { ketExclPpn, nilaiExclPpn } from '../../lib/ppn';
import { daftarSkuMSL, indexTransaksi, teksTerakhirOrder, type SkuMSL } from '../../lib/msl';
import { DAFTAR_TIPE_MT, indexTipeMT, LABEL_TIPE_MT, type TipeMT } from '../../lib/outlet';
import { bandingPrincipal, kodePrincipal } from '../../lib/principal';
import { belumPerPrincipal, ringkasStoreMT, ringkasTipe, ssPerPrincipal, targetPerToko, type BarisStoreMT, type SsPrincipal } from '../../lib/ringkasMT';
import { realisasiSs, ssPerToko, TANPA_PRINCIPAL } from '../../lib/ss';
import { barisRealisasi, indexTargetToko } from '../../lib/target';
import type { SsRow } from '../../lib/types';
import { useData } from '../../state';
import { AdminPage, Table } from './AdminLayout';
import { PilihSumber, usePeriode, useSumber, type PeriodeDashboard } from './dashboardUmum';

/** Tanggal acuan compliance. Bulanan: hari ini bila bulan berjalan, selain itu akhir bulan. */
function tanggalAcuan(D: ISODate, bulan: string | null): ISODate {
  if (!bulan) return D;
  const akhir = addDays(`${geserBulan(bulan, 1)}-01`, -1);
  const hariIni = todayJakarta();
  return akhir < hariIni ? akhir : hariIni;
}

type TokoPrincipal = { kode: string; nama: string; listed: number; belum: SkuMSL[]; sudah: SkuMSL[] };

/** Baris transaksi untuk nilai per principal: SS, atau item PO (RO). */
type BarisNilai = { kode_toko: string; kode_sku: string; qty: number; nilai: number };

/** % SKU listed yang sudah transaksi per principal, semua toko ber-SKU listed (bukan hanya PJP). Principal → toko → SKU. `sumber` = asal nilai Rp (SS atau PO). */
function AchievementPrincipal({ sku, boleh, periode, ss, sumber }: { sku: (kode: string) => readonly SkuMSL[]; boleh: (kode: string) => boolean; periode: string; ss: readonly BarisNilai[]; sumber: 'SS' | 'PO' }) {
  const { mslIdx, masterIdx, produkMT } = useData();
  const namaSku = useNamaSku();
  // Nilai per principal → SKU, termasuk SKU yang terjual tetapi tidak listed di toko itu.
  const perSs = useMemo(() => {
    const divisi = new Map(produkMT.map((p) => [p.kode_sku, p.divisi]));
    return ssPerPrincipal(ss, { boleh: (k) => masterIdx.has(k) && boleh(k), divisi: (k) => divisi.get(k) ?? TANPA_PRINCIPAL, listed: (k) => mslIdx.get(k) });
  }, [ss, produkMT, masterIdx, boleh, mslIdx]);
  const [pilih, setPilih] = useState('');
  const [buka, setBuka] = useState('');
  // Toko di SKU Listed yang belum ada di Store MT (tanpa nama & salesman) tidak dihitung.
  const belumTerdaftar = useMemo(() => [...mslIdx.keys()].filter((k) => !masterIdx.has(k)).sort(), [mslIdx, masterIdx]);
  const unduhBelumTerdaftar = () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(belumTerdaftar.map((k) => ({ kode_toko: k }))), 'Belum_di_Store_MT');
    XLSX.writeFile(wb, 'Toko_SKU_Listed_belum_di_Store_MT.xlsx');
  };
  const daftar = useMemo(() => {
    const m = new Map<string, TokoPrincipal[]>();
    for (const kode of mslIdx.keys()) {
      if (!masterIdx.has(kode) || !boleh(kode)) continue;
      const perToko = new Map<string, TokoPrincipal>();
      for (const s of sku(kode)) {
        if (!s.listed) continue;
        const t = perToko.get(s.divisi) ?? { kode, nama: masterIdx.get(kode)?.nama_toko || kode, listed: 0, belum: [], sudah: [] };
        t.listed++;
        (s.warning ? t.belum : t.sudah).push(s);
        perToko.set(s.divisi, t);
      }
      for (const [principal, t] of perToko) m.set(principal, [...(m.get(principal) ?? []), t]);
    }
    // Principal yang terjual tetapi tidak punya SKU listed tetap tampil (listed 0).
    for (const nama of perSs.keys()) if (!m.has(nama)) m.set(nama, []);
    return [...m]
      .map(([nama, toko]) => {
        const listed = toko.reduce((a, t) => a + t.listed, 0);
        const aktif = listed - toko.reduce((a, t) => a + t.belum.length, 0);
        return { nama, kode: kodePrincipal(nama), toko, listed, aktif, ss: perSs.get(nama) ?? null };
      })
      // Urut kode principal; principal tanpa kode di bawah, urut nama.
      .sort((a, b) => bandingPrincipal(a.nama, b.nama));
  }, [mslIdx, masterIdx, sku, boleh, perSs]);
  const persen = (aktif: number, listed: number) => (listed ? Math.round((aktif / listed) * 100) : 0);
  const kolom = 'grid-cols-[minmax(0,13rem)_1fr_9rem_12rem]';
  const rasio = (t: TokoPrincipal) => (t.listed - t.belum.length) / t.listed;
  const dipilih = daftar.find((p) => p.nama === pilih);
  const toko = dipilih ? [...dipilih.toko].sort((a, b) => rasio(a) - rasio(b) || a.nama.localeCompare(b.nama)) : [];

  return (
    <Card className="mt-5 p-4">
      <h2 className="font-semibold text-slate-900">Achievement Principal · {periode}</h2>
      <p className="text-sm text-slate-500">
        SKU listed yang sudah transaksi di semua toko dengan SKU listed (tidak hanya toko PJP). Klik principal, lalu klik toko untuk melihat SKU yang belum transaksi.
        {` Kolom ${sumber}: nilai ${sumber === 'SS' ? 'penjualan' : 'PO'} principal bulan ini, termasuk SKU yang tidak listed di toko itu (tidak masuk persen). Urut berdasarkan kode principal.`}
      </p>
      {belumTerdaftar.length > 0 && (
        <p className="mt-1 text-sm text-amber-700">
          {belumTerdaftar.length} toko di SKU Listed belum ada di Store MT, tidak dihitung.{' '}
          <button type="button" onClick={unduhBelumTerdaftar} className="font-semibold underline underline-offset-2">
            Unduh daftar
          </button>
        </p>
      )}
      {daftar.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">Belum ada SKU listed maupun {sumber === 'SS' ? 'penjualan SS' : 'PO'}.</p>
      ) : (
        <ul className="mt-3 max-h-80 overflow-auto">
          {daftar.map((p) => (
            <li key={p.nama}>
              <button
                type="button"
                aria-expanded={p.nama === pilih}
                onClick={() => {
                  setPilih(p.nama === pilih ? '' : p.nama);
                  setBuka('');
                }}
                className={`grid w-full ${kolom} items-center gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-slate-50 ${p.nama === pilih ? 'bg-brand-50' : ''}`}
              >
                <span className="truncate font-medium text-slate-800">
                  {p.kode && <span className="font-mono text-xs text-slate-500">{`${p.kode} · `}</span>}
                  {p.nama}
                </span>
                {p.listed ? <ProgressBar value={p.aktif} max={p.listed} tone="green" /> : <span className="text-xs text-slate-400">Tidak ada SKU listed</span>}
                <span className="text-right text-xs tabular text-slate-600">
                  {p.listed ? (
                    <>
                      <b className="text-sm text-slate-900">{persen(p.aktif, p.listed)}%</b> · {p.aktif}/{p.listed}
                    </>
                  ) : (
                    '–'
                  )}
                </span>
                <span className="text-right text-xs tabular text-slate-600">
                  {p.ss ? (
                    <>
                      <b className="text-sm text-slate-900">{formatRupiah(p.ss.nilai)}</b> · {p.ss.toko} toko
                    </>
                  ) : (
                    <span className="text-slate-400">Tidak ada {sumber}</span>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {dipilih && <RincianSsPrincipal nama={dipilih.nama} ss={dipilih.ss} namaSku={namaSku} sumber={sumber} />}
      {dipilih && dipilih.toko.length > 0 && (
        <div className="mt-4 border-t border-slate-100 pt-3">
          <h3 className="text-sm font-semibold text-slate-900">{dipilih.nama} per toko</h3>
          <p className="text-xs text-slate-500">
            {toko.filter((t) => t.belum.length < t.listed).length} dari {toko.length} toko sudah transaksi · urut dari persentase terendah
          </p>
          <ul className="mt-2 max-h-96 space-y-1 overflow-auto">
            {toko.map((t) => (
              <li key={t.kode}>
                <button
                  type="button"
                  aria-expanded={t.kode === buka}
                  onClick={() => setBuka(t.kode === buka ? '' : t.kode)}
                  className={`grid w-full grid-cols-[minmax(0,16rem)_1fr_9rem] items-center gap-3 rounded-lg px-2 py-1 text-left text-sm hover:bg-slate-50 ${t.kode === buka ? 'bg-brand-50' : ''}`}
                >
                  <span className="truncate text-slate-800">{t.nama}</span>
                  <ProgressBar value={t.listed - t.belum.length} max={t.listed} tone="green" />
                  <span className="text-right text-xs tabular text-slate-600">
                    <b className="text-sm text-slate-900">{persen(t.listed - t.belum.length, t.listed)}%</b> · {t.listed - t.belum.length}/{t.listed} SKU
                  </span>
                </button>
                {t.kode === buka && (
                  <div className="mb-2 ml-4 mt-1 space-y-2">
                    <DaftarSkuToko judul={`Belum transaksi (${t.belum.length})`} sku={t.belum} tone="red" kosong="Semua SKU sudah transaksi." />
                    <DaftarSkuToko judul={`Sudah transaksi (${t.sudah.length})`} sku={t.sudah} tone="green" kosong="Belum ada SKU yang transaksi." />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

function DaftarSkuToko({ judul, sku, tone, kosong }: { judul: string; sku: readonly SkuMSL[]; tone: 'red' | 'green'; kosong: string }) {
  return (
    <div className={cn('border-l-2 pl-3', tone === 'red' ? 'border-red-200' : 'border-emerald-200')}>
      <div className={cn('text-xs font-semibold', tone === 'red' ? 'text-red-700' : 'text-emerald-700')}>{judul}</div>
      {sku.length ? (
        <ul className="mt-0.5 space-y-1">
          {sku.map((s) => (
            <li key={s.kode_sku} className="text-sm">
              <span className="text-slate-800">{s.nama_sku}</span>
              <span className="ml-2 text-xs text-slate-500">
                {s.kode_sku} · {teksTerakhirOrder(s)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-500">{kosong}</p>
      )}
    </div>
  );
}

/** SKU principal yang terjual (SS) / di-PO (RO); SKU yang tidak listed di toko itu ditandai. */
function RincianSsPrincipal({ nama, ss, namaSku, sumber }: { nama: string; ss: SsPrincipal | null; namaSku: (k: string) => string; sumber: 'SS' | 'PO' }) {
  return (
    <div className="mt-4 border-t border-slate-100 pt-3">
      <h3 className="text-sm font-semibold text-slate-900">
        {nama} di {sumber}
      </h3>
      {!ss ? (
        <p className="text-sm text-slate-500">Tidak ada {sumber === 'SS' ? 'penjualan SS' : 'PO'} untuk principal ini di periode ini.</p>
      ) : (
        <>
          <p className="text-xs text-slate-500">
            {formatRupiah(ss.nilai)} di {ss.toko} toko · {ss.sku.length} SKU
            {ss.nilaiTidakListed !== 0 && ` · ${formatRupiah(ss.nilaiTidakListed)} dari SKU yang tidak listed di toko itu`}
          </p>
          <ul className="mt-2 max-h-72 divide-y divide-slate-100 overflow-auto">
            {ss.sku.map((s) => (
              <li key={s.kode_sku} className="flex items-start justify-between gap-3 px-2 py-1.5 text-sm">
                <span className="min-w-0">
                  <span className="text-slate-800">{namaSku(s.kode_sku)}</span>
                  <span className="ml-2 text-xs text-slate-500">
                    {s.kode_sku} · {s.toko} toko
                  </span>
                  {s.tokoListed < s.toko && (
                    <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                      {s.tokoListed ? `tidak listed di ${s.toko - s.tokoListed} toko` : 'tidak listed'}
                    </span>
                  )}
                </span>
                <span className="whitespace-nowrap font-semibold tabular text-slate-900">{formatRupiah(s.nilai)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export function DashboardMTPage() {
  const { p, kontrol } = usePeriode();
  const [sumber, setSumber] = useSumber();
  const ss = useSs('MT', p.bulan, sumber === 'ss');
  return (
    <AdminPage
      title={`Dashboard MT · ${sumber === 'ss' ? 'SS' : 'RO'}`}
      description={sumber === 'ss' ? 'Secondary Sales: data upload SDR37.' : 'Real Order: PO salesman, SKU Listed compliance, dan pencapaian target.'}
      actions={
        <>
          <PilihSumber value={sumber} onChange={setSumber} />
          {kontrol}
          {sumber === 'ss' && <TombolUploadSs channel="MT" onSelesai={ss.muatUlang} />}
        </>
      }
    >
      {sumber === 'ro' ? (
        <IsiMT p={p} ss={null} />
      ) : !ss.rows ? (
        <StatusSs ss={ss} />
      ) : ss.rows.length ? (
        <IsiMT p={p} ss={ss.rows} />
      ) : (
        <EmptyState title="Belum ada Secondary Sales MT di bulan ini">Klik Upload SS untuk mengunggah data SDR37.</EmptyState>
      )}
    </AdminPage>
  );
}

/** Isi dashboard; `ss` null = RO (PO salesman). */
function IsiMT({ p, ss }: { p: PeriodeDashboard; ss: SsRow[] | null }) {
  const { raw, data, salesmen, aktivitas, produkMT, mslIdx, trxIdx: trxRO, masterIdx, channelToko, targetSales, hargaExclMT } = useData();
  const [tipe, setTipe] = useState<'' | TipeMT>('');
  const [cari, setCari] = useState('');
  const { mode, D, bulan, awalan } = p;
  const bulanan = mode === 'bulan';
  const acuan = tanggalAcuan(D, bulanan ? bulan : null);

  const tipeToko = useMemo(() => indexTipeMT(raw.master), [raw.master]);
  /** Akun berlingkup hanya melihat toko salesman-nya. */
  const tokoMT = useMemo(() => {
    const sr = new Set(salesmen.filter((s) => s.channel === 'MT').map((s) => s.kode));
    return new Set(raw.master.filter((m) => m.channel === 'MT' && sr.has(normKode(m.kode_salesman))).map((m) => normKode(m.kode_toko)));
  }, [raw.master, salesmen]);

  // SKU per toko dihitung sekali lalu dipakai tabel, Performance, dan Achievement Principal.
  const sku = useMemo(() => {
    const trxIdx = ss ? indexTransaksi(ss.filter((r) => r.qty > 0 && (bulanan || r.tanggal <= D)).map((r) => ({ kode_toko: r.kode_toko, kode_sku: r.kode_sku, tanggal_po: r.tanggal, qty: r.qty }))) : trxRO;
    const memo = new Map<string, SkuMSL[]>();
    return (kode: string) => {
      let l = memo.get(kode);
      if (!l) memo.set(kode, (l = daftarSkuMSL({ produk: produkMT, mslIdx, trxIdx }, kode, acuan)));
      return l;
    };
  }, [ss, trxRO, produkMT, mslIdx, acuan, bulanan, D]);

  const semua = useMemo(() => {
    const masukTarget = (t: ISODate) => t.startsWith(bulan) && (bulanan || t <= D);
    const realisasi = ss ? realisasiSs(ss.filter((r) => masukTarget(r.tanggal))) : barisRealisasi(aktivitas.po.filter((x) => masukTarget(x.tanggal)), [], null);
    const target = targetPerToko(indexTargetToko(raw.targettoko, realisasi).laporan(bulan));
    const transaksi = new Map<string, { nilai: number; jumlah: number }>();
    if (ss) for (const t of ssPerToko(ss.filter((r) => r.tanggal.startsWith(awalan)))) transaksi.set(t.kode_toko, { nilai: t.nilai, jumlah: t.sku });
    else
      for (const x of aktivitas.po) {
        if (!x.tanggal.startsWith(awalan)) continue;
        const k = normKode(x.kode_toko);
        const t = transaksi.get(k) ?? { nilai: 0, jumlah: 0 };
        transaksi.set(k, { nilai: t.nilai + x.total, jumlah: t.jumlah + 1 });
      }
    const ringkas = (toko: Iterable<string>) =>
      ringkasStoreMT({ toko, nama: (k) => masterIdx.get(k)?.nama_toko ?? k, tipe: (k) => tipeToko.get(k) ?? 'LAIN', sku, transaksi, target });
    const pjp = data.pjp.filter((x) => x.tanggal_kunjungan.startsWith(awalan)).map((x) => normKode(x.kode_toko)).filter((k) => tokoMT.has(k));
    // Tabel: toko PJP periode ini + toko yang bertransaksi di periode ini walau di luar PJP (Non Route):
    // SS semua toko MT; RO toko MT yang dipegang salesman dalam lingkup (PO upload sering ke toko non-PJP).
    const luarPjp = [...transaksi.keys()].filter((k) => (ss ? channelToko(k) === 'MT' : tokoMT.has(k)));
    const tabel = ringkas([...pjp, ...luarPjp]);
    return { tabel, performa: ringkas(tokoMT), pjp: new Set(pjp) };
  }, [ss, aktivitas.po, raw.targettoko, data.pjp, masterIdx, tipeToko, tokoMT, channelToko, sku, bulan, bulanan, D, awalan]);

  // Nilai per principal: sebulan (bulanan) atau tanggal 1 s.d. tanggal terpilih (harian). SS, atau item PO MT (RO).
  const nilaiPrincipal = useMemo<BarisNilai[]>(
    () =>
      ss
        ? ss.filter((r) => bulanan || r.tanggal <= D)
        : aktivitas.po
            .filter((x) => x.tanggal.startsWith(bulan) && (bulanan || x.tanggal <= D))
            .flatMap((x) => x.items.map((i) => ({ kode_toko: normKode(x.kode_toko), kode_sku: i.kode_sku, qty: i.qty, nilai: i.subtotal }))),
    [ss, aktivitas.po, bulan, bulanan, D],
  );
  const tidakCocok = useMemo(() => targetSales.tidakCocok(bulan), [targetSales, bulan]);
  const cocokTipe = useCallback((kode: string) => !tipe || (tipeToko.get(kode) ?? 'LAIN') === tipe, [tipe, tipeToko]);
  const bolehPrincipal = useCallback((kode: string) => tokoMT.has(kode) && cocokTipe(kode), [tokoMT, cocokTipe]);
  const rows = semua.tabel.filter((r) => cocokTipe(r.kode_toko));
  const performa = semua.performa.filter((r) => cocokTipe(r.kode_toko));
  const r = ringkasTipe(rows);
  const targetSemua = ringkasTipe(performa).target;
  const nilai = rows.reduce((a, x) => a + x.nilai, 0);
  // Nilai excl. PPN: transaksi toko di tabel Per Store (periode & filter channel yang sama dengan kartu Nilai).
  const tokoTabel = new Set(rows.map((x) => x.kode_toko));
  const exclPpn = nilaiExclPpn(
    ss
      ? ss.filter((r) => r.tanggal.startsWith(awalan) && tokoTabel.has(r.kode_toko))
      : aktivitas.po.filter((x) => x.tanggal.startsWith(awalan) && tokoTabel.has(normKode(x.kode_toko))).flatMap((x) => x.items.map((i) => ({ kode_sku: i.kode_sku, qty: i.qty, nilai: i.subtotal }))),
    hargaExclMT,
  );
  const tokoTransaksi = rows.filter((x) => x.jumlah > 0).length;
  const q = cari.trim().toLowerCase();
  const tampil = rows.filter((x) => !q || x.nama_toko.toLowerCase().includes(q) || x.kode_toko.toLowerCase().includes(q));
  const adaLain = semua.performa.some((x) => x.tipe === 'LAIN');
  const pilihan: TipeMT[] = [...DAFTAR_TIPE_MT, ...(adaLain ? (['LAIN'] as const) : [])];
  const [bukaSku, setBukaSku] = useState('');
  const [bukaPr, setBukaPr] = useState('');

  const belum = useMemo(() => belumPerPrincipal(semua.tabel.filter((t) => cocokTipe(t.kode_toko)), sku, TANPA_PRINCIPAL), [semua.tabel, cocokTipe, sku]);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-slate-600">Channel</span>
        <Segmented label="Channel" value={tipe} onChange={setTipe} options={[{ value: '', label: 'Semua' }, ...pilihan.map((t) => ({ value: t, label: LABEL_TIPE_MT[t] }))]} />
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <SummaryCard label={ss ? 'Toko aktif' : 'Toko order'} icon={<Store size={12} />} value={ss ? tokoTransaksi : `${tokoTransaksi}/${rows.length}`} accent="green" hint={ss ? 'Toko dengan transaksi SS' : 'Ber-PO / PJP + Non Route'} />
        <SummaryCard label="SKU Listed compliance" icon={<ListChecks size={12} />} value={r.persen === null ? '–' : `${r.persen}%`} hint={`${r.aktif}/${r.listed} SKU listed aktif`} />
        <SummaryCard label="SKU belum transaksi" icon={<AlertOctagon size={12} />} value={r.listed - r.aktif} accent={r.listed - r.aktif ? 'red' : undefined} hint={`Listed, belum transaksi di ${formatBulan(bulan)}`} />
        <SummaryCard label={ss ? 'Nilai SS' : 'Nilai PO'} icon={<ShoppingCart size={12} />} value={formatRupiah(nilai)} accent="brand" hint={ss ? p.label : `${rows.reduce((a, x) => a + x.jumlah, 0)} PO`} />
        <SummaryCard label={ss ? 'Nilai SS excl. PPN' : 'Nilai PO excl. PPN'} icon={<ShoppingCart size={12} />} value={formatRupiah(exclPpn.nilai)} accent="brand" hint={ketExclPpn(exclPpn, hargaExclMT.size > 0, ss ? 'Nilai SS' : 'Nilai PO')} />
        <SummaryCard label="Target sales" icon={<Target size={12} />} value={targetSemua.persen === null ? '–' : `${targetSemua.persen}%`} hint={targetSemua.persen === null ? 'Belum ada target toko' : `Target ${formatRupiah(targetSemua.target)}`} />
      </div>

      {tidakCocok.tanpaToko.length > 0 && (
        <p role="status" className="mt-5 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">
          Target Sales MT {formatBulan(bulan)}: {tidakCocok.tanpaToko.length} customer group tidak ditemukan di Store MT, jadi targetnya tidak tampil di sales: <b>{tidakCocok.tanpaToko.join(', ')}</b>.
          {tidakCocok.tanpaTarget.length > 0 && <> Group di Store MT yang belum punya target: {tidakCocok.tanpaTarget.join(', ')}. Samakan nama group di kedua data.</>}
        </p>
      )}
      <Performance rows={semua.performa} pilihan={pilihan} tipe={tipe} p={p} />
      <AchievementPrincipal sku={sku} boleh={bolehPrincipal} periode={p.label} ss={nilaiPrincipal} sumber={ss ? 'SS' : 'PO'} />

      <div className="mt-5 space-y-5">
        <Card className="min-w-0 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3">
            <h2 className="font-semibold text-slate-900">Per Store · {p.label}</h2>
            <Link to="/admin/msl" className="text-sm font-medium text-brand-700 hover:underline">
              SKU Listed Compliance
            </Link>
          </div>
          <div className="border-t border-slate-100 p-3">
            <Input value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari nama / kode toko" aria-label="Cari toko" className="h-10 text-sm" />
          </div>
          <Table
            maxH=""
            empty={!tampil.length && <div className="p-4 text-sm text-slate-500">Tidak ada toko {ss ? '' : 'PJP '}untuk filter ini.</div>}
            head={
              <tr>
                <th>Toko</th>
                <th>Channel</th>
                <th>SKU Listed compliance</th>
                <th className="text-right">SKU belum transaksi</th>
                <th>Target sales</th>
                <th className="text-right">{ss ? 'Nilai SS' : 'PO'}</th>
              </tr>
            }
          >
            {tampil.slice(0, 200).map((x) => (
              <tr key={x.kode_toko}>
                <td>
                  <div className="font-medium text-slate-900">
                    {x.nama_toko}
                    {!semua.pjp.has(x.kode_toko) && (
                      <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-500" title="Tidak ada di PJP periode ini">
                        Non Route
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500">{x.kode_toko}</div>
                </td>
                <td className={cn('whitespace-nowrap', x.tipe === 'LAIN' ? 'text-xs text-slate-400' : 'text-slate-800')}>{LABEL_TIPE_MT[x.tipe]}</td>
                <td className="min-w-[140px]">
                  <div className="mb-1 text-xs tabular text-slate-600">
                    {x.persen}% · {x.listed - x.warning}/{x.listed} SKU
                  </div>
                  <ProgressBar value={x.listed - x.warning} max={x.listed} tone="green" />
                </td>
                <td className={cn('text-right tabular', x.warning ? 'font-semibold text-red-600' : 'text-slate-400')}>{x.warning}</td>
                <td>
                  <Pencapaian {...x.target} />
                </td>
                <td className="whitespace-nowrap text-right tabular">
                  {formatRupiah(x.nilai)}
                  <div className="text-xs text-slate-500">
                    {x.jumlah} {ss ? 'SKU' : 'PO'}
                  </div>
                </td>
              </tr>
            ))}
          </Table>
          {tampil.length > 200 && <p className="px-4 py-2 text-center text-xs text-slate-500">Menampilkan 200 dari {tampil.length}. Gunakan filter / pencarian.</p>}
        </Card>

        <section aria-label="SKU belum transaksi per principal">
        <Card className="p-4">
          <h2 className="font-semibold text-slate-900">SKU paling banyak belum transaksi</h2>
          <p className="text-sm text-slate-500">Per principal, dari toko di tabel Per Store dengan warning. Klik principal untuk melihat SKU-nya, lalu klik jumlah toko untuk melihat tokonya.</p>
          {belum.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">Tidak ada SKU warning.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200">
              {belum.map((pr) => {
                const buka = bukaPr === pr.principal;
                return (
                  <li key={pr.principal}>
                    <button
                      type="button"
                      aria-expanded={buka}
                      onClick={() => setBukaPr(buka ? '' : pr.principal)}
                      className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-sm hover:bg-slate-50"
                    >
                      <span className="min-w-0 truncate font-medium text-slate-800">
                        {pr.kode && <span className="font-mono text-xs text-slate-500">{`${pr.kode} · `}</span>}
                        {pr.principal}
                      </span>
                      <span className="flex shrink-0 items-center gap-2 text-xs text-slate-500">
                        <span>{pr.sku.length} SKU</span>
                        <Badge tone="red" dot={false}>
                          {pr.toko} toko
                        </Badge>
                        <ChevronDown size={14} className={cn('transition-transform', buka && 'rotate-180')} aria-hidden />
                      </span>
                    </button>
                    {buka && (
                      <ul className="grid gap-x-6 gap-y-2.5 bg-slate-50/60 px-3 py-3 md:grid-cols-2 xl:grid-cols-3" aria-label={`SKU belum transaksi ${pr.principal}`}>
                        {pr.sku.map((x) => {
                          const kunci = `${pr.principal}|${x.kode}`;
                          return (
                            <li key={x.kode} className="text-sm">
                              <div className="flex items-start justify-between gap-3">
                                <span className="min-w-0">
                                  <span className="block truncate font-medium text-slate-800">{x.nama}</span>
                                  <span className="text-xs text-slate-500">{x.kode}</span>
                                </span>
                                <button type="button" aria-expanded={bukaSku === kunci} onClick={() => setBukaSku(bukaSku === kunci ? '' : kunci)} className="shrink-0 rounded-full hover:opacity-80">
                                  <Badge tone="red" dot={false}>
                                    {x.toko.length} toko <ChevronDown size={12} className={cn('inline transition-transform', bukaSku === kunci && 'rotate-180')} aria-hidden />
                                  </Badge>
                                </button>
                              </div>
                              {bukaSku === kunci && (
                                <ul className="mt-1.5 max-h-60 space-y-0.5 overflow-auto border-l-2 border-red-200 pl-3" aria-label={`Toko belum transaksi ${x.nama}`}>
                                  {x.toko.map((t) => (
                                    <li key={t.kode} className="text-xs">
                                      <span className="text-slate-800">{t.nama}</span>
                                      <span className="ml-1.5 text-slate-500">{t.kode}</span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        </section>
      </div>
    </>
  );
}

/** Performance per channel (semua toko di Store MT, bukan hanya PJP). */
function Performance({ rows, pilihan, tipe, p }: { rows: BarisStoreMT[]; pilihan: TipeMT[]; tipe: '' | TipeMT; p: PeriodeDashboard }) {
  return (
    <Card className="mt-5 p-4">
      <h2 className="font-semibold text-slate-900">Performance per channel · {p.label}</h2>
      <p className="text-sm text-slate-500">Semua toko di Data Store MT (tidak hanya PJP).{p.mode === 'hari' && ' Target dihitung dari tanggal 1 sampai tanggal terpilih.'}</p>
      <div className={cn('mt-3 grid gap-3 md:grid-cols-2', pilihan.length > 4 ? 'xl:grid-cols-5' : 'xl:grid-cols-4')}>
        {pilihan
          .filter((t) => !tipe || t === tipe)
          .map((t) => {
            const x = ringkasTipe(rows.filter((r) => r.tipe === t));
            return (
              <section key={t} className="rounded-xl border border-slate-200 p-3" aria-label={LABEL_TIPE_MT[t]}>
                <div className="flex items-baseline justify-between">
                  <h3 className="font-semibold text-slate-900">{LABEL_TIPE_MT[t]}</h3>
                  <span className="text-xs text-slate-500">{x.toko} toko</span>
                </div>
                {x.toko === 0 ? (
                  <p className="mt-2 text-sm text-slate-500">Belum ada toko. Isi kolom tipe_outlet dengan {LABEL_TIPE_MT[t]} di Data Store MT.</p>
                ) : (
                  <dl className="mt-2 space-y-3">
                    <div>
                      <dt className="text-xs text-slate-500">SKU Listed compliance</dt>
                      <dd>
                        {x.persen === null ? (
                          <span className="text-xs text-slate-400">Belum ada SKU listed</span>
                        ) : (
                          <>
                            <div className="mb-1 text-xs tabular text-slate-600">
                              <b className="text-sm text-slate-900">{x.persen}%</b> · {x.aktif}/{x.listed} SKU
                            </div>
                            <ProgressBar value={x.aktif} max={x.listed} tone="green" />
                          </>
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Achievement target sales</dt>
                      <dd>
                        <Pencapaian {...x.target} />
                      </dd>
                    </div>
                  </dl>
                )}
              </section>
            );
          })}
      </div>
    </Card>
  );
}
