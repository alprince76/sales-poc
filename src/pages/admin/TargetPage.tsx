import { useMemo, useState } from 'react';
import { ExportMenu } from '../../components/ExportMenu';
import { Card, cn, EmptyState, ProgressBar, Select, SummaryCard } from '../../components/ui';
import { normKode } from '../../lib/billing';
import { ekspor, type FormatEkspor } from '../../lib/csv';
import { formatRupiah } from '../../lib/format';
import { bulanDari, normGroup } from '../../lib/target';
import { DEFAULT_DATE, useData } from '../../state';
import { AdminPage, Table } from './AdminLayout';

const labelBulan = (b: string) => new Date(`${b}-01T00:00:00Z`).toLocaleDateString('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export function TargetPage() {
  const { raw, produkMT, targetSales } = useData();
  const periode = useMemo(() => [...new Set(raw.target.map((t) => t.periode))].sort().reverse(), [raw.target]);
  const [pilihBulan, setPilihBulan] = useState('');
  const [group, setGroup] = useState('');
  // Default: bulan tanggal demo bila ada targetnya, selain itu periode terbaru.
  const bulan = periode.includes(pilihBulan) ? pilihBulan : periode.includes(bulanDari(DEFAULT_DATE)) ? bulanDari(DEFAULT_DATE) : (periode[0] ?? '');
  const namaSku = useMemo(() => new Map(produkMT.map((p) => [normKode(p.kode_sku), p.nama_sku])), [produkMT]);

  const semua = targetSales.laporan(bulan);
  const groups = [...new Map(semua.map((r) => [normGroup(r.group), r.group]))];
  const rows = semua.filter((r) => !group || normGroup(r.group) === group);
  const tot = rows.reduce((a, r) => ({ target: a.target + r.target, realisasi: a.realisasi + r.realisasi, sisa: a.sisa + r.sisa }), { target: 0, realisasi: 0, sisa: 0 });
  const tercapai = rows.filter((r) => r.sisa === 0).length;

  const exportData = (fmt: FormatEkspor) =>
    ekspor(
      fmt,
      `target-sales-mt-${bulan}`,
      rows.map((r) => ({
        periode: r.bulan,
        customer_group: r.group,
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
      description="Target per SKU per customer group. Realisasi = nilai PO terkirim dari semua outlet di group pada bulan itu."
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
          <Select label="Periode" value={bulan} onChange={setPilihBulan}>
            {periode.map((b) => (
              <option key={b} value={b}>
                {labelBulan(b)}
              </option>
            ))}
          </Select>
          <Select label="Customer group" value={group} onChange={setGroup}>
            <option value="">Semua group</option>
            {groups.map(([k, nama]) => (
              <option key={k} value={k}>
                {nama}
              </option>
            ))}
          </Select>
        </div>
        <Table
          empty={
            !rows.length && (
              <div className="p-4">
                <EmptyState title="Belum ada target">Upload di Data &amp; Upload → Data Target Sales MT.</EmptyState>
              </div>
            )
          }
          head={
            <tr>
              <th>Customer group</th>
              <th>SKU</th>
              <th className="text-right">Target</th>
              <th className="text-right">Realisasi</th>
              <th className="text-right">Sisa</th>
              <th className="min-w-[140px]">Pencapaian</th>
            </tr>
          }
        >
          {rows.map((r) => (
            <tr key={`${r.group}|${r.kode_sku}`}>
              <td className="font-medium text-slate-900">{r.group}</td>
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
      </Card>
    </AdminPage>
  );
}
