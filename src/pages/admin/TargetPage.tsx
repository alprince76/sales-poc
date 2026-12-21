import { useMemo, useState } from 'react';
import { ExportMenu } from '../../components/ExportMenu';
import { Card, cn, EmptyState, Input, ProgressBar, Segmented, Select, SummaryCard } from '../../components/ui';
import { normKode } from '../../lib/billing';
import { ekspor, type FormatEkspor } from '../../lib/csv';
import { formatRupiah } from '../../lib/format';
import { bulanDari, kunciGroup } from '../../lib/target';
import { DEFAULT_DATE, useData } from '../../state';
import { AdminPage, Table } from './AdminLayout';

const labelBulan = (b: string) => new Date(`${b}-01T00:00:00Z`).toLocaleDateString('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Target per toko bisa puluhan ribu baris; ringkasan & export tetap menghitung semuanya. */
const BATAS = 500;

export function TargetPage() {
  const { raw, produkMT, targetSales, targetToko, masterIdx } = useData();
  const [per, setPer] = useState<'group' | 'toko'>('group');
  const [cari, setCari] = useState('');
  const sumber: readonly { periode: string }[] = per === 'group' ? raw.target : raw.targettoko;
  const periode = useMemo(() => [...new Set(sumber.map((t) => t.periode))].sort().reverse(), [sumber]);
  const [pilihBulan, setPilihBulan] = useState('');
  const [group, setGroup] = useState('');
  // Default: bulan tanggal demo bila ada targetnya, selain itu periode terbaru.
  const bulan = periode.includes(pilihBulan) ? pilihBulan : periode.includes(bulanDari(DEFAULT_DATE)) ? bulanDari(DEFAULT_DATE) : (periode[0] ?? '');
  const namaSku = useMemo(() => new Map(produkMT.map((p) => [normKode(p.kode_sku), p.nama_sku])), [produkMT]);

  // `pemilik` = customer group atau toko.
  const semua = useMemo(
    () =>
      per === 'group'
        ? targetSales.laporan(bulan).map((r) => ({ ...r, kode: '', pemilik: r.group }))
        : targetToko.laporan(bulan).map((r) => ({ ...r, kode: r.kode_toko, pemilik: masterIdx.get(r.kode_toko)?.nama_toko || r.nama_toko || r.kode_toko })),
    [per, targetSales, targetToko, masterIdx, bulan],
  );
  const groups = per === 'group' ? [...new Map(semua.map((r) => [kunciGroup(r.pemilik), r.pemilik]))] : [];
  const q = cari.trim().toLowerCase();
  const rows = semua.filter((r) => (per === 'group' ? !group || kunciGroup(r.pemilik) === group : !q || r.pemilik.toLowerCase().includes(q) || r.kode.toLowerCase().includes(q)));
  const tot = rows.reduce((a, r) => ({ target: a.target + r.target, realisasi: a.realisasi + r.realisasi, sisa: a.sisa + r.sisa }), { target: 0, realisasi: 0, sisa: 0 });
  const tercapai = rows.filter((r) => r.sisa === 0).length;

  const exportData = (fmt: FormatEkspor) =>
    ekspor(
      fmt,
      `target-${per === 'group' ? 'sales' : 'toko'}-mt-${bulan}`,
      rows.map((r) => ({
        periode: r.bulan,
        ...(per === 'group' ? { customer_group: r.pemilik } : { kode_toko: r.kode, nama_toko: r.pemilik }),
        kode_sku: r.kode_sku,
        nama_sku: namaSku.get(r.kode_sku) ?? '',
        target_sales: r.target,
        realisasi: r.realisasi,
        sisa: r.sisa,
        persen: r.persen,
      })),
    );

  return (
    <AdminPage
      title="Target Sales MT"
      description="Target per SKU per customer group atau per toko. Realisasi = nilai PO terkirim pada bulan itu."
      actions={<ExportMenu onExport={exportData} disabled={!rows.length} />}
    >
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <SummaryCard label="Target" value={formatRupiah(tot.target)} />
        <SummaryCard label="Realisasi" value={formatRupiah(tot.realisasi)} accent="green" hint={tot.target ? `${Math.round((tot.realisasi / tot.target) * 100)}% dari target` : undefined} />
        <SummaryCard label="Sisa target" value={formatRupiah(tot.sisa)} accent={tot.sisa ? 'red' : undefined} />
        <SummaryCard label="SKU tercapai" value={`${tercapai}/${rows.length}`} />
      </div>

      <Card className="mt-5 min-w-0 overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
          <Segmented label="Jenis target" value={per} onChange={setPer} options={[{ value: 'group', label: 'Per group' }, { value: 'toko', label: 'Per toko' }]} />
          <Select label="Periode" value={bulan} onChange={setPilihBulan}>
            {periode.map((b) => (
              <option key={b} value={b}>
                {labelBulan(b)}
              </option>
            ))}
          </Select>
          {per === 'toko' && <Input value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari nama / kode toko" aria-label="Cari toko" className="h-10 !w-56 text-sm" />}
          {per === 'group' && <Select label="Customer group" value={group} onChange={setGroup}>
            <option value="">Semua group</option>
            {groups.map(([k, nama]) => (
              <option key={k} value={k}>
                {nama}
              </option>
            ))}
          </Select>}
        </div>
        <Table
          empty={
            !rows.length && (
              <div className="p-4">
                <EmptyState title="Belum ada target">Upload di Data &amp; Upload → {per === 'group' ? 'Data Target Sales MT' : 'Data Target Toko MT'}.</EmptyState>
              </div>
            )
          }
          head={
            <tr>
              <th>{per === 'group' ? 'Customer group' : 'Toko'}</th>
              <th>SKU</th>
              <th className="text-right">Target</th>
              <th className="text-right">Realisasi</th>
              <th className="text-right">Sisa</th>
              <th className="min-w-[140px]">Pencapaian</th>
            </tr>
          }
        >
          {rows.slice(0, BATAS).map((r) => (
            <tr key={`${r.kode || r.pemilik}|${r.kode_sku}`}>
              <td className="font-medium text-slate-900">
                {r.pemilik}
                {r.kode && <div className="font-mono text-xs font-normal text-slate-500">{r.kode}</div>}
              </td>
              <td>
                <div className="text-slate-900">{namaSku.get(r.kode_sku) ?? '–'}</div>
                <div className="font-mono text-xs text-slate-500">{r.kode_sku}</div>
              </td>
              <td className="whitespace-nowrap text-right tabular">{formatRupiah(r.target)}</td>
              <td className="whitespace-nowrap text-right tabular">{formatRupiah(r.realisasi)}</td>
              <td className={cn('whitespace-nowrap text-right tabular', r.sisa === 0 && 'font-semibold text-emerald-700')}>{r.sisa === 0 ? 'Tercapai' : formatRupiah(r.sisa)}</td>
              <td>
                <div className="mb-1 text-xs tabular text-slate-600">{r.persen}%</div>
                <ProgressBar value={Math.min(r.realisasi, r.target)} max={r.target} tone="green" />
              </td>
            </tr>
          ))}
        </Table>
        {rows.length > BATAS && <p className="px-4 py-2 text-center text-xs text-slate-500">Menampilkan {BATAS} dari {rows.length.toLocaleString('id-ID')}. Gunakan filter atau export untuk semua baris.</p>}
      </Card>
    </AdminPage>
  );
}
