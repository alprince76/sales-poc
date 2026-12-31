import { Check, Minus, Search } from 'lucide-react';
import { useAuth, useIzin } from '../../auth';
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BayarBadge, DetailTokoView } from '../../components/DetailTokoView';
import { useKunjungan } from '../../components/KunjunganPanel';
import { DivisiChip, usePenagihanTerakhir } from '../../components/Penagihan';
import { Badge, Button, Card, cn, DateNav, EmptyState, Input, Segmented, Select, Sheet, StatusBayarBadge, StatusTokoBadge, SummaryCard, ProgressBar, useToast } from '../../components/ui';
import { klikUrut, urutkan, type Urutan } from '../../lib/urut';
import { daftarToko } from '../../lib/billing';
import { getPenagihanTerakhir, LABEL_STATUS_BAYAR, ringkasPenagihan } from '../../lib/collection';
import { ekspor, type FormatEkspor } from '../../lib/csv';
import { ExportMenu } from '../../components/ExportMenu';
import { formatQty, itemMemenuhiMoq } from '../../lib/order';
import { formatTanggal, todayJakarta } from '../../lib/dates';
import { formatRupiah } from '../../lib/format';
import { barisErp, branchPO, dalamRentang, LABEL_PAYMENT, paymentDefault, rapikanRentang, tglErp } from '../../lib/infoPo';
import type { PurchaseOrder, StatusBayar, StatusFaktur } from '../../lib/types';
import { cariKunjungan, isSelesai, progres } from '../../lib/visit';
import { laporanKunjungan } from '../../lib/laporanKunjungan';
import { DEFAULT_DATE, formatTimestamp, useData } from '../../state';
import { AdminPage, Table } from './AdminLayout';
import { teksTerakhirOrder } from '../../lib/msl';
import { useMslToko, useRuteMT, WarningBadge } from '../mt/shared';

function SalesSelect({ value, onChange, semua = true, channel }: { value: string; onChange: (v: string) => void; semua?: boolean; channel?: 'GT' | 'MT' }) {
  const { salesmen } = useData();
  return (
    <Select label="Salesman" value={value} onChange={onChange}>
      {semua && <option value="">Semua salesman</option>}
      {(channel ? [channel] : (['GT', 'MT'] as const)).map((ch) => (
        <optgroup key={ch} label={ch === 'GT' ? 'General Trade' : 'Modern Trade'}>
          {salesmen
            .filter((s) => s.channel === ch)
            .map((s) => (
              <option key={s.kode} value={s.kode}>
                {s.nama} ({s.kode})
              </option>
            ))}
        </optgroup>
      ))}
    </Select>
  );
}

function SearchInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative min-w-0 flex-1 sm:max-w-xs">
      <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
      <Input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} className="h-10 pl-9 text-sm" />
    </div>
  );
}

const namaTokoFn = (masterIdx: Map<string, { nama_toko: string }>) => (k: string) => masterIdx.get(k)?.nama_toko ?? k;

// ───────────────────────── Toko & Faktur ─────────────────────────

const PILIHAN_STATUS: { value: '' | StatusFaktur; label: string }[] = [
  { value: '', label: 'Semua status' },
  { value: 'OVERDUE', label: 'Overdue' },
  { value: 'JATUH_TEMPO_HARI_INI', label: 'Jatuh Tempo Hari Ini' },
  { value: 'BELUM_JATUH_TEMPO', label: 'Belum Jatuh Tempo' },
];

export function TokoFakturPage() {
  const { data, masterIdx } = useData();
  const last = usePenagihanTerakhir();
  const [D, setD] = useState(DEFAULT_DATE);
  const [status, setStatus] = useState<'' | StatusFaktur>('');
  const [sales, setSales] = useState('');
  const [cari, setCari] = useState('');
  const [dipilih, setDipilih] = useState<string | null>(null);

  const rows = useMemo(() => daftarToko(data, D, { status: status || undefined, kodeSalesman: sales || undefined, cari }), [data, D, status, sales, cari]);
  const terakhirToko = (kode: string) =>
    rows
      .find((r) => r.kode_toko === kode)
      ?.faktur.map((f) => getPenagihanTerakhir(last, f.no_faktur))
      .filter(Boolean)
      .sort((a, b) => b!.createdAt.localeCompare(a!.createdAt))[0];

  const exportCSV = (fmt: FormatEkspor) =>
    ekspor(
      fmt,
      `toko-faktur-${D}`,
      (
        rows.map((r) => ({
          kode_toko: r.kode_toko,
          nama_toko: r.nama_toko,
          salesman: r.kode_salesman,
          tipe_outlet: masterIdx.get(r.kode_toko)?.tipe_outlet ?? '',
          tipe_bayar: masterIdx.get(r.kode_toko)?.tipe_bayar ?? '',
          top_hari: masterIdx.get(r.kode_toko)?.top_hari ?? '',
          faktur_aktif: r.jumlahFakturAktif,
          total_outstanding: r.totalOutstanding,
          total_overdue: r.totalOverdue,
          total_harus_ditagih: r.totalHarusDitagih,
          max_hari_overdue: r.maxHariOverdue,
          status: r.statusLabel,
        }))
      ),
    );

  return (
    <AdminPage
      title="Toko & Faktur"
      description="Semesta toko beserta piutang (AR DI AWAL setelah pembayaran tercatat)."
      actions={
        <ExportMenu onExport={exportCSV} />
      }
    >
      <div className="grid gap-4 xl:grid-cols-[1fr_400px]">
        <Card className="min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
            <div className="w-full sm:w-64">
              <DateNav value={D} onChange={setD} />
            </div>
            <Select label="Filter status" value={status} onChange={(v) => setStatus(v as '' | StatusFaktur)}>
              {PILIHAN_STATUS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </Select>
            <SalesSelect value={sales} onChange={setSales} />
            <SearchInput value={cari} onChange={setCari} placeholder="Cari kode / nama toko" />
          </div>
          <p className="px-3 pt-2 text-xs text-slate-500">
            {rows.length.toLocaleString('id-ID')} toko · status relatif terhadap {formatTanggal(D)}
          </p>
          <Table
            empty={!rows.length && <p className="py-10 text-center text-sm text-slate-500">Tidak ada toko yang cocok dengan filter.</p>}
            head={
              <tr>
                <th>Toko</th>
                <th>Salesman</th>
                <th>Bayar</th>
                <th className="text-right">Faktur</th>
                <th className="text-right">Outstanding</th>
                <th className="text-right">Overdue</th>
                <th>Status</th>
                <th>Penagihan terakhir</th>
              </tr>
            }
          >
            {rows.slice(0, 500).map((r) => {
              const t = terakhirToko(r.kode_toko);
              const m = masterIdx.get(r.kode_toko);
              return (
                <tr key={r.kode_toko} onClick={() => setDipilih(r.kode_toko)} className={cn('cursor-pointer hover:bg-slate-50', dipilih === r.kode_toko && 'bg-brand-50/60')}>
                  <td>
                    <div className="font-medium text-slate-900">{r.nama_toko}</div>
                    <div className="text-xs text-slate-500">
                      <span className="font-mono">{r.kode_toko}</span>
                      {m?.tipe_outlet && ` · ${m.tipe_outlet}`}
                      {m?.status_blokir && <span className="ml-1 font-semibold text-red-600">· Blokir</span>}
                    </div>
                  </td>
                  <td className="whitespace-nowrap text-slate-600">{r.nama_salesman || '–'}</td>
                  <td>
                    <BayarBadge tipe={m?.tipe_bayar} top={m?.top_hari} />
                  </td>
                  <td className="text-right tabular">{r.jumlahFakturAktif}</td>
                  <td className="whitespace-nowrap text-right tabular">{formatRupiah(r.totalOutstanding)}</td>
                  <td className="whitespace-nowrap text-right tabular">{r.totalOverdue ? formatRupiah(r.totalOverdue) : '–'}</td>
                  <td>
                    <StatusTokoBadge status={r.status} label={r.statusLabel} />
                  </td>
                  <td>{t ? <StatusBayarBadge p={t} /> : <span className="text-slate-400">–</span>}</td>
                </tr>
              );
            })}
          </Table>
          {rows.length > 500 && <p className="px-3 py-2 text-xs text-slate-500">Menampilkan 500 dari {rows.length}. Persempit dengan filter.</p>}
        </Card>
        <Card className="p-4 xl:sticky xl:top-6 xl:self-start">
          {dipilih ? <DetailTokoView kodeToko={dipilih} D={D} onBack={() => setDipilih(null)} /> : <p className="py-10 text-center text-sm text-slate-500">Klik toko untuk melihat detail faktur.</p>}
        </Card>
      </div>
    </AdminPage>
  );
}

// ───────────────────────── Rute Salesman ─────────────────────────

export function RuteAdminPage() {
  const { salesmen } = useData();
  const [sales, setSales] = useState(salesmen[0]?.kode ?? '');
  const [D, setD] = useState(DEFAULT_DATE);
  const isMT = salesmen.find((s) => s.kode === sales)?.channel === 'MT';
  const actions = (
    <>
      <SalesSelect value={sales} onChange={setSales} semua={false} />
      <div className="w-64">
        <DateNav value={D} onChange={setD} />
      </div>
    </>
  );
  return isMT ? <RuteMT sales={sales} D={D} actions={actions} /> : <RuteGT sales={sales} D={D} actions={actions} />;
}

function RuteMT({ sales, D, actions }: { sales: string; D: string; actions: ReactNode }) {
  const { aktivitas } = useData();
  const rows = useRuteMT(sales, D, 'rute');
  const [dipilih, setDipilih] = useState<string | null>(null);
  const po = aktivitas.po.filter((p) => p.kode_salesman === sales && p.tanggal === D);
  const listed = rows.reduce((s, r) => s + r.listed, 0);
  const warning = rows.reduce((s, r) => s + r.warning, 0);
  const tokoPO = new Set(po.map((p) => p.kode_toko));
  return (
    <AdminPage title="Rute Salesman" description="Modern Trade: kunjungan & status SKU Listed per toko." actions={actions}>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <SummaryCard label="Kunjungan" value={rows.length} hint={`${rows.filter((r) => tokoPO.has(r.kode_toko)).length} toko sudah order`} />
        <SummaryCard label="SKU Listed aktif" value={`${listed ? Math.round(((listed - warning) / listed) * 100) : 100}%`} accent="green" hint={`${listed - warning}/${listed} SKU`} />
        <SummaryCard label="SKU Belum Transaksi" value={warning} accent={warning ? 'red' : undefined} />
        <SummaryCard label="PO" value={formatRupiah(po.reduce((s, p) => s + p.total, 0))} accent="brand" hint={`${po.length} PO`} />
      </div>
      <div className="mt-5 grid gap-4 xl:grid-cols-[1fr_360px]">
        <Card className="min-w-0 overflow-hidden">
          {rows.length === 0 ? (
            <div className="p-4">
              <EmptyState title="Tidak ada jadwal kunjungan">Pilih tanggal lain.</EmptyState>
            </div>
          ) : (
            <Table
              head={
                <tr>
                  <th className="w-10">#</th>
                  <th>Toko</th>
                  <th className="text-right">Listed</th>
                  <th className="text-right">Belum Transaksi</th>
                  <th className="min-w-[140px]">SKU Listed aktif</th>
                  <th>PO hari ini</th>
                </tr>
              }
            >
              {rows.map((r) => (
                <tr key={r.kode_toko} onClick={() => setDipilih(r.kode_toko)} className={cn('cursor-pointer hover:bg-slate-50', dipilih === r.kode_toko && 'bg-brand-50/60')}>
                  <td className="tabular text-slate-500">{r.urutan ?? '–'}</td>
                  <td>
                    <div className="font-medium text-slate-900">{r.nama_toko}</div>
                    <div className="font-mono text-xs text-slate-500">{r.kode_toko}</div>
                  </td>
                  <td className="text-right tabular">{r.listed}</td>
                  <td className={cn('text-right tabular', r.warning > 0 && 'font-semibold text-red-600')}>{r.warning}</td>
                  <td>
                    <div className="mb-1 text-xs tabular text-slate-600">{r.persen}%</div>
                    <ProgressBar value={r.listed - r.warning} max={r.listed} tone="green" />
                  </td>
                  <td className="whitespace-nowrap text-xs">
                    {tokoPO.has(r.kode_toko) ? formatRupiah(po.filter((p) => p.kode_toko === r.kode_toko).reduce((s, p) => s + p.total, 0)) : <span className="text-slate-400">–</span>}
                  </td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
        <Card className="p-4 xl:sticky xl:top-6 xl:self-start">
          {dipilih ? <MslTokoDetail kodeToko={dipilih} D={D} /> : <p className="py-10 text-center text-sm text-slate-500">Klik toko untuk melihat SKU listed & warning.</p>}
        </Card>
      </div>
    </AdminPage>
  );
}

function MslTokoDetail({ kodeToko, D }: { kodeToko: string; D: string }) {
  const { masterIdx } = useData();
  const list = useMslToko(kodeToko, D);
  return (
    <>
      <h2 className="font-semibold text-slate-900">{masterIdx.get(kodeToko)?.nama_toko ?? kodeToko}</h2>
      <p className="text-sm text-slate-500">{kodeToko}</p>
      <ul className="mt-3 divide-y divide-slate-100">
        {list.map((s) => (
          <li key={s.kode_sku} className="py-2">
            <div className="flex items-start justify-between gap-2">
              <span className="text-sm text-slate-900">{s.nama_sku}</span>
              <WarningBadge s={s} />
            </div>
            <div className={cn('text-xs', s.warning ? 'text-red-600' : 'text-slate-500')}>
              {s.divisi}
              {s.warning !== 'BELUM_PERNAH' && ` · ${teksTerakhirOrder(s)}`}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

function RuteGT({ sales, D, actions }: { sales: string; D: string; actions: ReactNode }) {
  const { aktivitas, masterIdx } = useData();
  const [dipilih, setDipilih] = useState<string | null>(null);
  const hasil = useKunjungan(sales, D, 'rute');
  const prog = progres(aktivitas.kunjungan, sales, D, hasil.baris.map((b) => b.kode_toko));
  const pen = aktivitas.penagihan.filter((p) => p.kode_salesman === sales && p.tanggal === D);
  const rp = ringkasPenagihan(pen);
  const po = aktivitas.po.filter((p) => p.kode_salesman === sales && p.tanggal === D);

  const Langkah = ({ h }: { h?: string }) =>
    h === 'SELESAI' ? (
      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-100 text-emerald-700" title="Selesai">
        <Check size={14} strokeWidth={3} />
      </span>
    ) : h === 'DILEWATI' ? (
      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-100 text-slate-500" title="Dilewati">
        <Minus size={14} />
      </span>
    ) : (
      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-dashed border-slate-300" title="Belum" />
    );

  return (
    <AdminPage
      title="Rute Salesman"
      description="General Trade: rute, penagihan, dan hasil kunjungan."
      actions={
        <>
          {actions}
          <ExportMenu
            label="Export Kunjungan"
            disabled={!hasil.baris.length}
            onExport={(f) => ekspor(f, `kunjungan-gt-${sales}-${D}`, laporanKunjungan(hasil.baris, aktivitas, sales, D))}
          />
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <SummaryCard label="Kunjungan" value={hasil.jumlahKunjungan} hint={`${hasil.jumlahPerluDitagih} perlu ditagih`} />
        <div className="col-span-1 rounded-2xl border border-slate-200/80 bg-white px-3 py-2.5 shadow-card">
          <div className="text-[11px] font-medium uppercase text-slate-500">Selesai</div>
          <div className="mt-1 text-lg font-semibold tabular text-emerald-700">
            {prog.selesai}/{prog.total}
          </div>
          <ProgressBar value={prog.selesai} max={prog.total} tone="green" />
        </div>
        <SummaryCard label="Sisa harus ditagih" value={formatRupiah(hasil.totalTagihan)} accent={hasil.totalTagihan ? 'red' : undefined} />
        <SummaryCard label="Terkumpul" value={formatRupiah(rp.terkumpul)} accent="green" hint={`${rp.jumlahJanji} janji · ${rp.jumlahBadDebt} bad debt`} />
        <SummaryCard label="PO" value={formatRupiah(po.reduce((s, p) => s + p.total, 0))} accent="brand" hint={`${po.length} PO`} />
      </div>

      <div className="mt-5 grid gap-4 xl:grid-cols-[1fr_400px]">
        <Card className="min-w-0 overflow-hidden">
          {hasil.jumlahKunjungan === 0 ? (
            <div className="p-4">
              <EmptyState title="Tidak ada jadwal kunjungan">Pilih tanggal lain.</EmptyState>
            </div>
          ) : (
            <Table
              head={
                <tr>
                  <th className="w-10">#</th>
                  <th>Toko</th>
                  <th>Status tagihan</th>
                  <th className="text-right">Harus ditagih</th>
                  <th className="text-center">Coll.</th>
                  <th className="text-center">Stok</th>
                  <th className="text-center">PO</th>
                  <th>Hasil</th>
                </tr>
              }
            >
              {hasil.baris.map((b) => {
                const k = cariKunjungan(aktivitas.kunjungan, sales, b.kode_toko, D);
                const tp = pen.filter((p) => p.kode_toko === b.kode_toko);
                const tpo = po.filter((p) => p.kode_toko === b.kode_toko);
                return (
                  <tr key={b.kode_toko} onClick={() => setDipilih(b.kode_toko)} className={cn('cursor-pointer hover:bg-slate-50', dipilih === b.kode_toko && 'bg-brand-50/60')}>
                    <td className="tabular text-slate-500">{b.urutan ?? '–'}</td>
                    <td>
                      <div className="font-medium text-slate-900">{b.nama_toko}</div>
                      <div className="text-xs text-slate-500">
                        <span className="font-mono">{b.kode_toko}</span>
                        {b.area && ` · ${b.area}`}
                        {masterIdx.get(b.kode_toko)?.status_blokir && <span className="ml-1 font-semibold text-red-600">· Blokir</span>}
                      </div>
                    </td>
                    <td>
                      <StatusTokoBadge status={b.status} label={b.statusLabel} />
                    </td>
                    <td className="whitespace-nowrap text-right tabular">{b.perluDitagih ? formatRupiah(b.totalHarusDitagih) : '–'}</td>
                    <td className="text-center">
                      <Langkah h={k?.langkah.collection} />
                    </td>
                    <td className="text-center">
                      <Langkah h={k?.langkah.stok} />
                    </td>
                    <td className="text-center">
                      <Langkah h={k?.langkah.po} />
                    </td>
                    <td className="text-xs text-slate-600">
                      {isSelesai(k) && <Badge tone="green">Selesai</Badge>}
                      {k?.alasan_tidak_dikunjungi && <div className="mt-1 text-amber-700">Tidak dikunjungi: {k.alasan_tidak_dikunjungi}</div>}
                      {k?.alasan_tidak_transaksi && !tpo.length && <div className="mt-1 text-amber-700">Tidak transaksi: {k.alasan_tidak_transaksi}</div>}
                      {tp.length > 0 && <div className="mt-1">{formatRupiah(ringkasPenagihan(tp).terkumpul)} terkumpul</div>}
                      {tpo.length > 0 && <div>PO {formatRupiah(tpo.reduce((s, p) => s + p.total, 0))}</div>}
                    </td>
                  </tr>
                );
              })}
            </Table>
          )}
        </Card>
        <Card className="p-4 xl:sticky xl:top-6 xl:self-start">
          {dipilih ? (
            <>
              <DetailTokoView kodeToko={dipilih} D={D} onBack={() => setDipilih(null)} />
              {pen.some((p) => p.kode_toko === dipilih) && (
                <div className="mt-4">
                  <h3 className="mb-2 text-sm font-semibold text-slate-700">Penagihan kunjungan ini</h3>
                  <ul className="space-y-1.5">
                    {pen
                      .filter((p) => p.kode_toko === dipilih)
                      .map((p) => (
                        <li key={p.id} className="flex items-center justify-between gap-2 text-sm">
                          <span className="font-mono text-xs text-slate-600">{p.no_faktur}</span>
                          <StatusBayarBadge p={p} />
                        </li>
                      ))}
                  </ul>
                </div>
              )}
            </>
          ) : (
            <p className="py-10 text-center text-sm text-slate-500">Klik toko untuk melihat detail.</p>
          )}
        </Card>
      </div>
    </AdminPage>
  );
}

// ───────────────────────── Penagihan ─────────────────────────

export function PenagihanPage() {
  const { aktivitas, masterIdx, salesmen, raw } = useData();
  const divisiFaktur = useMemo(() => new Map(raw.rovi.map((f) => [f.no_faktur, f.divisi ?? ''])), [raw.rovi]);
  const [sales, setSales] = useState('');
  const [status, setStatus] = useState<'' | StatusBayar>('');
  const [tgl, setTgl] = useState('');
  // Retur di-take out (feedback 19): tab disembunyikan, kode dipertahankan agar mudah diaktifkan lagi.
  const [tab] = useState<'penagihan' | 'retur'>('penagihan');
  const retur = (aktivitas.retur ?? [])
    .filter((x) => (!sales || x.kode_salesman === sales) && (!tgl || x.tanggal === tgl))
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const nama = namaTokoFn(masterIdx);
  const namaSR = (k: string) => salesmen.find((s) => s.kode === k)?.nama ?? k;

  const rows = aktivitas.penagihan
    .filter((p) => (!sales || p.kode_salesman === sales) && (!status || p.status === status) && (!tgl || p.tanggal === tgl))
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const r = ringkasPenagihan(rows);

  const exportCSV = (fmt: FormatEkspor) =>
    tab === 'retur'
      ? ekspor(
          fmt,
          `retur${tgl ? `-${tgl}` : ''}`,
          retur.flatMap((x) =>
            x.items.map((i) => ({
              waktu: x.createdAt,
              tanggal_kunjungan: x.tanggal,
              kode_salesman: x.kode_salesman,
              kode_toko: x.kode_toko,
              nama_toko: nama(x.kode_toko),
              no_faktur: x.no_faktur,
              kode_sku: i.kode_sku,
              nama_sku: i.nama_sku,
              qty: i.qty,
              harga: i.harga,
              subtotal: i.subtotal,
              total_retur: x.nominal,
            })),
          ),
        )
      : ekspor(
      fmt,
      `collection${tgl ? `-${tgl}` : ''}`,
      (
        rows.map((p) => ({
          waktu: p.createdAt,
          tanggal_kunjungan: p.tanggal,
          kode_salesman: p.kode_salesman,
          kode_toko: p.kode_toko,
          nama_toko: nama(p.kode_toko),
          no_faktur: p.no_faktur,
          divisi: divisiFaktur.get(p.no_faktur) ?? '',
          status: LABEL_STATUS_BAYAR[p.status],
          nominal: p.nominal,
          tanggal_janji: p.tanggal_janji ?? '',
          alasan: p.alasan ?? '',
        }))
      ),
    );

  return (
    <AdminPage
      title="Collection"
      description="Log update status penagihan (collection) dari salesman."
      actions={<ExportMenu onExport={exportCSV} disabled={tab === 'retur' ? !retur.length : !rows.length} />}
    >
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <SummaryCard label="Terkumpul" value={formatRupiah(r.terkumpul)} accent="green" />
        <SummaryCard label="Paid" value={r.jumlahPaid} />
        <SummaryCard label="Partially Paid" value={r.jumlahPartial} />
        <SummaryCard label="Janji Bayar" value={r.jumlahJanji} />
        <SummaryCard label="Tidak Bayar" value={r.jumlahBadDebt} accent={r.jumlahBadDebt ? 'red' : undefined} />
      </div>
      <Card className="mt-5 overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
          <SalesSelect value={sales} onChange={setSales} />
          {tab === 'penagihan' && (
          <Select label="Status" value={status} onChange={(v) => setStatus(v as '' | StatusBayar)}>
            <option value="">Semua status</option>
            {(Object.keys(LABEL_STATUS_BAYAR) as StatusBayar[]).map((s) => (
              <option key={s} value={s}>
                {LABEL_STATUS_BAYAR[s]}
              </option>
            ))}
          </Select>
          )}
          <Input type="date" value={tgl} onChange={(e) => setTgl(e.target.value)} aria-label="Tanggal kunjungan" className="h-10 w-auto text-sm" />
          {tgl && (
            <Button size="sm" variant="ghost" onClick={() => setTgl('')}>
              Semua tanggal
            </Button>
          )}
        </div>
        {tab === 'retur' ? (
          <Table
            empty={!retur.length && <div className="p-4"><EmptyState title="Belum ada retur">Retur dicatat salesman di langkah Retur saat kunjungan.</EmptyState></div>}
            head={
              <tr>
                <th>Waktu</th>
                <th>Salesman</th>
                <th>Toko</th>
                <th>Faktur dipotong</th>
                <th>Barang</th>
                <th className="text-right">Nilai retur</th>
              </tr>
            }
          >
            {retur.map((x) => (
              <tr key={x.id}>
                <td className="whitespace-nowrap text-xs text-slate-600">{formatTimestamp(x.createdAt)}</td>
                <td className="whitespace-nowrap">{namaSR(x.kode_salesman)}</td>
                <td>
                  <div className="font-medium text-slate-900">{nama(x.kode_toko)}</div>
                  <div className="font-mono text-xs text-slate-500">{x.kode_toko}</div>
                </td>
                <td className="font-mono text-xs">{x.no_faktur || <span className="font-sans text-slate-400">Tanpa potong tagihan</span>}</td>
                <td className="text-xs text-slate-700">
                  {x.items.map((i) => (
                    <div key={i.kode_sku}>
                      {i.nama_sku} × {i.qty} @ {formatRupiah(i.harga)}
                    </div>
                  ))}
                </td>
                <td className="text-right font-semibold tabular">{formatRupiah(x.nominal)}</td>
              </tr>
            ))}
          </Table>
        ) : (
        <Table
          empty={!rows.length && <div className="p-4"><EmptyState title="Belum ada penagihan">Update status dilakukan salesman dari menu Collection / Tagihan.</EmptyState></div>}
          head={
            <tr>
              <th>Waktu</th>
              <th>Salesman</th>
              <th>Toko</th>
              <th>Faktur</th>
              <th>Hasil</th>
            </tr>
          }
        >
          {rows.map((p) => (
            <tr key={p.id}>
              <td className="whitespace-nowrap text-xs text-slate-600">{formatTimestamp(p.createdAt)}</td>
              <td className="whitespace-nowrap">{namaSR(p.kode_salesman)}</td>
              <td>
                <div className="font-medium text-slate-900">{nama(p.kode_toko)}</div>
                <div className="font-mono text-xs text-slate-500">{p.kode_toko}</div>
              </td>
              <td className="font-mono text-xs">
                {divisiFaktur.get(p.no_faktur) && <DivisiChip kode={divisiFaktur.get(p.no_faktur)!} />} {p.no_faktur}
              </td>
              <td>
                <StatusBayarBadge p={p} />
              </td>
            </tr>
          ))}
        </Table>
        )}
      </Card>
    </AdminPage>
  );
}

// ───────────────────────── Purchase Order ─────────────────────────

type KolomPO = 'cust' | 'nosales' | 'branch' | 'exp' | 'req' | 'payment' | 'item' | 'tanggal' | 'kodesales' | 'salesman' | 'toko' | 'sku' | 'total' | 'status';

export function POPage({ channel }: { channel: 'GT' | 'MT' }) {
  const izinPO = useIzin('ops.po');
  const { sesi } = useAuth();
  const toast = useToast();
  const { aktivitas, poArsip: semuaArsip, arsipkanPO, pulihkanPO, hapusPermanenPO, masterIdx, salesmen, channelToko, produk, branchSales } = useData();
  const branchDari = (p: PurchaseOrder) => branchPO(p, branchSales);
  const paymentDari = (p: PurchaseOrder) => p.payment ?? paymentDefault(channel, masterIdx.get(p.kode_toko)?.tipe_bayar);
  const poSemua = useMemo(() => aktivitas.po.filter((p) => channelToko(p.kode_toko) === channel), [aktivitas.po, channelToko, channel]);
  const poArsip = useMemo(() => semuaArsip.filter((p) => channelToko(p.kode_toko) === channel), [semuaArsip, channelToko, channel]);
  const produkMap = useMemo(() => new Map(produk.map((p) => [p.kode_sku, p])), [produk]);
  /** ITEM: SKU yang qty-nya memenuhi MOQ (hanya GT yang punya MOQ). */
  const jumlahItem = (p: PurchaseOrder) => p.items.filter((i) => itemMemenuhiMoq(i, produkMap, channel)).length;
  const [tab, setTab] = useState<'aktif' | 'dihapus'>('aktif');
  const [sales, setSales] = useState('');
  const [divisi, setDivisi] = useState('');
  const [branch, setBranch] = useState('');
  // Filter Tgl PO (dari s/d sampai), default awal bulan s/d hari ini.
  const [pakaiTgl, setPakaiTgl] = useState(true);
  const [tglDari, setTglDari] = useState(() => `${todayJakarta().slice(0, 8)}01`);
  const [tglSampai, setTglSampai] = useState(() => todayJakarta());
  const [dari, sampai] = rapikanRentang(tglDari, tglSampai);
  const geser = useRef<HTMLDivElement>(null);
  const [buka, setBuka] = useState<string | null>(null);
  const [pilih, setPilih] = useState<Set<string>>(new Set());
  const [konfirmasi, setKonfirmasi] = useState<false | 'aksi' | 'permanen'>(false);
  const [urut, setUrut] = useState<Urutan<KolomPO>>(null);
  const nama = namaTokoFn(masterIdx);
  const namaSR = (k: string) => salesmen.find((s) => s.kode === k)?.nama ?? k;
  const bolehHapus = izinPO.hapus;
  /** Checkbox baris: untuk hapus/pulihkan dan untuk export terpilih. */
  const bolehPilih = bolehHapus || izinPO.ubah;
  const dihapus = tab === 'dihapus';
  const sumber = dihapus ? poArsip : poSemua;
  const tersaring = sumber
    .filter(
      (p) =>
        (!sales || p.kode_salesman === sales) &&
        (!divisi || p.items.some((i) => i.divisi === divisi)) &&
        (!branch || branchDari(p) === branch) &&
        (!pakaiTgl || dalamRentang(p.tanggal, dari, sampai)),
    )
    // Default: PO Date terbaru, lalu waktu dibuat terbaru.
    .sort((a, b) => b.tanggal.localeCompare(a.tanggal) || b.createdAt.localeCompare(a.createdAt));
  const rows = urutkan(tersaring, urut, {
    cust: (p) => p.kode_toko,
    nosales: (p) => p.po_no_sales ?? '',
    branch: branchDari,
    exp: (p) => p.exp_date ?? '',
    req: (p) => p.req_delv_date ?? '',
    payment: paymentDari,
    item: jumlahItem,
    tanggal: (p) => p.tanggal,
    kodesales: (p) => p.kode_salesman,
    salesman: (p) => namaSR(p.kode_salesman),
    toko: (p) => nama(p.kode_toko),
    sku: (p) => p.items.length,
    total: (p) => p.total,
    status: (p) => (p.berpotensi_tidak_release ? 1 : 0),
  });
  const judul = (kolom: KolomPO, teks: string, kanan = false, kelas?: string) => (
    <th className={cn(kanan && 'text-right', kelas)} aria-sort={urut?.kolom === kolom ? (urut.arah === 'naik' ? 'ascending' : 'descending') : undefined}>
      <button type="button" onClick={() => setUrut((u) => klikUrut(u, kolom))} className="inline-flex items-center gap-1 uppercase tracking-wide hover:text-slate-900">
        {teks}
        <span aria-hidden className={urut?.kolom === kolom ? 'text-brand-700' : 'text-slate-300'}>
          {urut?.kolom !== kolom ? '↕' : urut.arah === 'naik' ? '▲' : '▼'}
        </span>
      </button>
    </th>
  );
  const semuaDivisi = Array.from(new Set(sumber.flatMap((p) => p.items.map((i) => i.divisi)))).sort();
  const semuaBranch = Array.from(new Set(sumber.map(branchDari).filter(Boolean))).sort();

  // Pilihan dibersihkan saat tab atau filter berganti.
  useEffect(() => setPilih(new Set()), [tab, sales, divisi, branch, pakaiTgl, dari, sampai]);
  const terpilih = rows.filter((p) => pilih.has(p.id));
  const semuaTerpilih = rows.length > 0 && terpilih.length === rows.length;
  const sebagian = terpilih.length > 0 && !semuaTerpilih;
  const totalPilih = terpilih.reduce((s, p) => s + p.total, 0);
  const ubahPilih = (id: string) =>
    setPilih((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const jalankan = () => {
    const ids = terpilih.map((p) => p.id);
    const oleh = sesi?.pengguna.nama ?? 'Admin';
    if (konfirmasi === 'permanen') hapusPermanenPO(ids, oleh);
    else (dihapus ? pulihkanPO : arsipkanPO)(ids, oleh);
    setPilih(new Set());
    setKonfirmasi(false);
    toast(konfirmasi === 'permanen' ? `${ids.length} PO dihapus permanen` : dihapus ? `${ids.length} PO dipulihkan` : `${ids.length} PO dihapus. Bisa dipulihkan di tab Dihapus`);
  };
  const perDivisi = semuaDivisi.map((d) => ({ d, nilai: rows.flatMap((p) => p.items).filter((i) => i.divisi === d).reduce((s, i) => s + i.subtotal, 0) }));
  const total = rows.reduce((s, p) => s + p.total, 0);

  // Export: baris tercentang saja bila ada, selain itu semua yang tampil; urutan sama dengan tabel.
  const diekspor = terpilih.length ? terpilih : rows;
  const exportCSV = (fmt: FormatEkspor) =>
    ekspor(
      fmt,
      `purchase-order-${channel.toLowerCase()}-erp${pakaiTgl && (dari || sampai) ? `-${tglErp(dari) || 'awal'}-${tglErp(sampai) || 'akhir'}` : ''}`,
      diekspor.flatMap((p) => barisErp(p, { branch: branchDari(p), payment: paymentDari(p) })),
    );

  return (
    <AdminPage
      title={`Purchase Order ${channel}`}
      description="PO yang dikirim salesman. Export = payload untuk ERP pusat (simulasi), format CSV / TXT / Excel."
      actions={
        izinPO.ubah && !dihapus ? <ExportMenu onExport={exportCSV} disabled={!rows.length} label={terpilih.length ? `Export ke ERP (${terpilih.length} dipilih)` : 'Export ke ERP'} /> : undefined
      }
    >
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <SummaryCard label="Jumlah PO" value={rows.length} />
        <SummaryCard label="Nilai PO" value={formatRupiah(total)} accent="brand" />
        {perDivisi.slice(0, 2).map((x) => (
          <SummaryCard key={x.d} label={x.d} value={formatRupiah(x.nilai)} />
        ))}
      </div>
      <Card className="mt-5 overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
          {bolehHapus && (
            <Segmented
              label="Tampilan PO"
              value={tab}
              onChange={setTab}
              options={[
                { value: 'aktif', label: `Aktif (${poSemua.length})` },
                { value: 'dihapus', label: `Dihapus (${poArsip.length})` },
              ]}
            />
          )}
          <SalesSelect value={sales} onChange={setSales} channel={channel} />
          <Select label="Principal" value={divisi} onChange={setDivisi}>
            <option value="">Semua principal</option>
            {semuaDivisi.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </Select>
          <Select label="Branch" value={branch} onChange={setBranch}>
            <option value="">Semua branch</option>
            {semuaBranch.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </Select>
          <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-sm" role="group" aria-label="Filter Tgl PO">
            <label className="flex items-center gap-1.5 whitespace-nowrap font-medium text-slate-700">
              <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={pakaiTgl} onChange={(e) => setPakaiTgl(e.target.checked)} aria-label="Pakai filter Tgl PO" />
              Tgl PO
            </label>
            <Input type="date" aria-label="Tgl PO dari" className="h-9 w-[150px] px-2 text-sm" value={tglDari} disabled={!pakaiTgl} onChange={(e) => setTglDari(e.target.value)} />
            <span className="text-slate-500">s/d</span>
            <Input type="date" aria-label="Tgl PO sampai" className="h-9 w-[150px] px-2 text-sm" value={tglSampai} disabled={!pakaiTgl} onChange={(e) => setTglSampai(e.target.value)} />
          </div>
          <div className="ml-auto flex gap-1">
            <Button size="sm" variant="secondary" aria-label="Geser tabel ke kiri" onClick={() => geser.current?.scrollBy({ left: -400, behavior: 'smooth' })}>
              ◀
            </Button>
            <Button size="sm" variant="secondary" aria-label="Geser tabel ke kanan" onClick={() => geser.current?.scrollBy({ left: 400, behavior: 'smooth' })}>
              ▶
            </Button>
          </div>
        </div>
        {bolehPilih && terpilih.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-brand-50/60 px-3 py-2 text-sm">
            <span className="font-medium text-slate-800">
              {terpilih.length} dipilih · {formatRupiah(totalPilih)}
            </span>
            {!dihapus && izinPO.ubah && <span className="text-xs text-slate-500">Export ke ERP hanya memuat PO yang dipilih.</span>}
            {bolehHapus && (
              <Button size="sm" variant={dihapus ? 'primary' : 'danger'} onClick={() => setKonfirmasi('aksi')}>
                {dihapus ? 'Pulihkan' : 'Hapus'}
              </Button>
            )}
            {bolehHapus && dihapus && (
              <Button size="sm" variant="danger" onClick={() => setKonfirmasi('permanen')}>
                Hapus permanen
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => setPilih(new Set())}>
              Batal pilih
            </Button>
          </div>
        )}
        <Table
          scrollRef={geser}
          geserX
          empty={
            !rows.length && (
              <div className="p-4">
                <EmptyState title={dihapus ? 'Belum ada PO yang dihapus' : 'Belum ada PO'}>
                  {dihapus ? 'PO yang dihapus muncul di sini dan bisa dipulihkan.' : 'PO dibuat salesman di langkah Purchase Order saat kunjungan.'}
                </EmptyState>
              </div>
            )
          }
          head={
            <tr>
              {bolehPilih && (
                <th className="sticky left-0 z-20 w-10 min-w-10 bg-slate-50">
                  <input
                    type="checkbox"
                    aria-label="Pilih semua PO yang tampil"
                    className="h-4 w-4 accent-brand-600"
                    checked={semuaTerpilih}
                    ref={(el) => {
                      if (el) el.indeterminate = sebagian;
                    }}
                    onChange={() => setPilih(semuaTerpilih ? new Set() : new Set(rows.map((p) => p.id)))}
                  />
                </th>
              )}
              {judul('cust', 'Cust Code', false, cn('sticky z-20 bg-slate-50 shadow-[1px_0_0_#e2e8f0]', bolehPilih ? 'left-10' : 'left-0'))}
              {judul('nosales', 'PO No')}
              {judul('branch', 'Branch')}
              {judul('tanggal', 'PO Date')}
              {judul('exp', 'EXP Date')}
              {judul('req', 'Req. Delv')}
              {judul('payment', 'Payment')}
              {judul('kodesales', 'Kode Sales')}
              {judul('salesman', 'Salesman')}
              {judul('toko', 'Toko')}
              {judul('sku', 'SKU', true)}
              {channel === 'GT' && judul('item', 'Item', true)}
              {judul('total', 'Total', true)}
              {judul('status', 'Status')}
            </tr>
          }
        >
          {rows.map((p) => (
            <Fragment key={p.id}>
              <tr onClick={() => setBuka(buka === p.id ? null : p.id)} className={cn('group cursor-pointer', pilih.has(p.id) ? 'bg-brand-50' : 'hover:bg-slate-50')}>
                {bolehPilih && (
                  <td onClick={(e) => e.stopPropagation()} className={cn('sticky left-0 z-[5]', pilih.has(p.id) ? 'bg-brand-50' : 'bg-white group-hover:bg-slate-50')}>
                    <input
                      type="checkbox"
                      aria-label={`Pilih ${p.no_po}`}
                      className="h-4 w-4 accent-brand-600"
                      checked={pilih.has(p.id)}
                      onChange={() => ubahPilih(p.id)}
                    />
                  </td>
                )}
                <td
                  className={cn('sticky z-[5] whitespace-nowrap font-mono text-xs font-medium text-slate-900 shadow-[1px_0_0_#e2e8f0]', bolehPilih ? 'left-10' : 'left-0', pilih.has(p.id) ? 'bg-brand-50' : 'bg-white group-hover:bg-slate-50')}
                >
                  {p.kode_toko}
                </td>
                <td className="font-mono text-xs">{p.po_no_sales || <span className="text-slate-400">–</span>}</td>
                <td className="whitespace-nowrap">{branchDari(p) || <span className="text-slate-400">–</span>}</td>
                <td className="whitespace-nowrap">{formatTanggal(p.tanggal)}</td>
                <td className="whitespace-nowrap">{p.exp_date ? formatTanggal(p.exp_date) : <span className="text-slate-400">–</span>}</td>
                <td className="whitespace-nowrap">{p.req_delv_date ? formatTanggal(p.req_delv_date) : <span className="text-slate-400">–</span>}</td>
                <td className="whitespace-nowrap" title={LABEL_PAYMENT[paymentDari(p)]}>
                  {paymentDari(p)}
                </td>
                <td className="whitespace-nowrap font-mono text-xs">{p.kode_salesman}</td>
                <td className="whitespace-nowrap">{namaSR(p.kode_salesman)}</td>
                <td className="max-w-[220px] truncate" title={nama(p.kode_toko)}>
                  {nama(p.kode_toko)}
                </td>
                <td className="text-right tabular">{p.items.length}</td>
                {channel === 'GT' && (
                  <td className="text-right tabular" title="SKU yang qty-nya memenuhi MOQ">
                    {jumlahItem(p)}
                  </td>
                )}
                <td className="whitespace-nowrap text-right font-semibold tabular">{formatRupiah(p.total)}</td>
                <td>
                  <div className="flex flex-wrap gap-1">
                    {p.dihapus ? <Badge tone="gray">Dihapus</Badge> : <Badge tone="green">Submitted</Badge>}
                    {p.berpotensi_tidak_release && <Badge tone="orange">Berpotensi tidak release</Badge>}
                  </div>
                  {p.dihapus && (
                    <div className="mt-1 text-xs text-slate-500">
                      oleh {p.dihapus.oleh} · {formatTimestamp(p.dihapus.waktu)}
                    </div>
                  )}
                </td>
              </tr>
              {buka === p.id && (
                <tr className="bg-slate-50/70">
                  <td colSpan={(bolehPilih ? 14 : 13) + (channel === 'GT' ? 1 : 0)}>
                    <p className="pb-1 text-xs text-slate-500">
                      No PO aplikasi <span className="font-mono text-slate-700">{p.no_po}</span>
                    </p>
                    <ul className="divide-y divide-slate-200/70">
                      {p.items.map((i) => (
                        <li key={i.kode_sku} className="flex justify-between gap-3 py-1.5 text-xs">
                          <span>
                            <span className="font-mono text-slate-500">{i.kode_sku}</span> {i.nama_sku} <span className="text-slate-500">· {i.divisi}</span>
                            {!itemMemenuhiMoq(i, produkMap, channel) && <span className="ml-1.5 font-medium text-amber-700">di bawah MOQ {produkMap.get(i.kode_sku)?.moq}</span>}
                          </span>
                          <span className="whitespace-nowrap tabular">
                            {formatQty(i.qty, { satuan: i.satuan, isi_karton: i.isi_karton ?? 1 })} × {formatRupiah(i.harga)} = <span className="font-semibold">{formatRupiah(i.subtotal)}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </Table>
      </Card>
      <Sheet
        open={!!konfirmasi}
        onClose={() => setKonfirmasi(false)}
        title={konfirmasi === 'permanen' ? `Hapus permanen ${terpilih.length} PO?` : dihapus ? `Pulihkan ${terpilih.length} PO?` : `Hapus ${terpilih.length} PO?`}
        footer={
          <div className="flex gap-2">
            <Button block variant="secondary" onClick={() => setKonfirmasi(false)}>
              Batal
            </Button>
            <Button block variant={dihapus && konfirmasi !== 'permanen' ? 'primary' : 'danger'} onClick={jalankan}>
              {konfirmasi === 'permanen' ? 'Ya, hapus permanen' : dihapus ? 'Ya, pulihkan' : 'Ya, hapus'}
            </Button>
          </div>
        }
      >
        <p className="text-sm text-slate-600">
          {konfirmasi === 'permanen'
            ? `${terpilih.length} PO senilai ${formatRupiah(totalPilih)} dihapus permanen dari semua perangkat dan tidak bisa dipulihkan. Isi PO (SKU, qty, nilai) hilang; hanya nomor PO yang disimpan supaya tidak dipakai ulang.`
            : dihapus
            ? `${terpilih.length} PO senilai ${formatRupiah(totalPilih)} kembali tampil di daftar, dashboard, target, dan progres SKU.`
            : `${terpilih.length} PO senilai ${formatRupiah(totalPilih)} disembunyikan dari daftar, dashboard, target, progres SKU, dan export. PO tetap tersimpan dan bisa dipulihkan di tab Dihapus.`}
        </p>
      </Sheet>
    </AdminPage>
  );
}

// ───────────────────────── Cek Stok ─────────────────────────

export function StokPage() {
  const { aktivitas, masterIdx, produk, salesmen } = useData();
  const [sales, setSales] = useState('');
  const [buka, setBuka] = useState<string | null>(null);
  const nama = namaTokoFn(masterIdx);
  const namaSR = (k: string) => salesmen.find((s) => s.kode === k)?.nama ?? k;
  const sku = useMemo(() => new Map(produk.map((p) => [p.kode_sku, p])), [produk]);
  const rows = aktivitas.stok.filter((s) => !sales || s.kode_salesman === sales).slice().reverse();

  const kompetitor = useMemo(() => {
    const m = new Map<string, { qty: number; toko: Set<string> }>();
    for (const s of rows)
      for (const k of s.kompetitor) {
        const key = k.nama_produk.trim().toUpperCase();
        const x = m.get(key) ?? { qty: 0, toko: new Set() };
        x.qty += k.qty;
        x.toko.add(s.kode_toko);
        m.set(key, x);
      }
    return [...m].map(([nama, x]) => ({ nama, qty: x.qty, toko: x.toko.size })).sort((a, b) => b.toko - a.toko || b.qty - a.qty);
  }, [rows]);

  const exportCSV = (fmt: FormatEkspor) =>
    ekspor(
      fmt,
      'cek-stok',
      ([
        ...rows.flatMap((s) =>
          s.internal.map((i) => ({ tanggal: s.tanggal, kode_salesman: s.kode_salesman, kode_toko: s.kode_toko, jenis: 'INTERNAL', produk: `${i.kode_sku} ${sku.get(i.kode_sku)?.nama_sku ?? ''}`.trim(), display: i.display, backroom: i.backroom, qty: i.display + i.backroom, satuan: sku.get(i.kode_sku)?.satuan ?? 'Pcs' })),
        ),
        ...rows.flatMap((s) => s.kompetitor.map((k) => ({ tanggal: s.tanggal, kode_salesman: s.kode_salesman, kode_toko: s.kode_toko, jenis: 'KOMPETITOR', produk: k.nama_produk, display: '', backroom: '', qty: k.qty, satuan: k.satuan_input ?? 'PCS' }))),
      ]),
    );

  return (
    <AdminPage
      title="Cek Stok"
      description="Stok produk Tigaraksa (display & backroom) dan produk kompetitor yang dicatat di toko."
      actions={
        <>
          <SalesSelect value={sales} onChange={setSales} />
          <ExportMenu onExport={exportCSV} disabled={!rows.length} />
        </>
      }
    >
      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <Card className="min-w-0 overflow-hidden">
          <Table
            empty={!rows.length && <div className="p-4"><EmptyState title="Belum ada cek stok">Dicatat salesman di langkah Cek Stok saat kunjungan.</EmptyState></div>}
            head={
              <tr>
                <th>Tanggal</th>
                <th>Salesman</th>
                <th>Toko</th>
                <th className="text-right">SKU</th>
                <th className="text-right">Display</th>
                <th className="text-right">Backroom</th>
                <th className="text-right">Kompetitor</th>
              </tr>
            }
          >
            {rows.map((s) => (
              <Fragment key={s.id}>
                <tr onClick={() => setBuka(buka === s.id ? null : s.id)} className="cursor-pointer hover:bg-slate-50">
                  <td className="whitespace-nowrap">{formatTanggal(s.tanggal)}</td>
                  <td className="whitespace-nowrap">{namaSR(s.kode_salesman)}</td>
                  <td>{nama(s.kode_toko)}</td>
                  <td className="text-right tabular">{s.internal.length}</td>
                  <td className="text-right tabular">{s.internal.reduce((a, i) => a + i.display, 0)}</td>
                  <td className="text-right tabular">{s.internal.reduce((a, i) => a + i.backroom, 0)}</td>
                  <td className="text-right tabular">{s.kompetitor.length}</td>
                </tr>
                {buka === s.id && (
                  <tr className="bg-slate-50/70">
                    <td colSpan={7}>
                      <div className="grid gap-3 py-1 md:grid-cols-2">
                        <ul className="space-y-1 text-xs">
                          {s.internal.map((i) => (
                            <li key={i.kode_sku} className="flex justify-between gap-2">
                              <span>{sku.get(i.kode_sku)?.nama_sku ?? i.kode_sku}</span>
                              <span className="whitespace-nowrap tabular">
                                D {i.display} · B {i.backroom}
                              </span>
                            </li>
                          ))}
                          {!s.internal.length && <li className="text-slate-500">Tidak ada stok internal.</li>}
                        </ul>
                        <ul className="space-y-1 text-xs">
                          {s.kompetitor.map((k, i) => (
                            <li key={i} className="flex justify-between gap-2">
                              <span>{k.nama_produk}</span>
                              <span className="tabular">{k.qty}</span>
                            </li>
                          ))}
                          {!s.kompetitor.length && <li className="text-slate-500">Tidak ada produk kompetitor.</li>}
                        </ul>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </Table>
        </Card>
        <Card className="p-4 xl:self-start">
          <h2 className="font-semibold text-slate-900">Produk kompetitor terbanyak</h2>
          <p className="text-sm text-slate-500">Berdasarkan jumlah toko yang menjual.</p>
          {kompetitor.length ? (
            <ul className="mt-3 space-y-2">
              {kompetitor.slice(0, 10).map((k) => (
                <li key={k.nama} className="flex items-center justify-between gap-2 text-sm">
                  <span className="truncate">{k.nama}</span>
                  <span className="shrink-0 text-xs tabular text-slate-500">
                    {k.toko} toko · {k.qty} pcs
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-slate-400">Belum ada data.</p>
          )}
        </Card>
      </div>
    </AdminPage>
  );
}

