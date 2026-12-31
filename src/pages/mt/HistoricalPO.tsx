/** Langkah 1 kunjungan MT: Historical PO toko dari upload Status PO (ERP Service Level Report). */
import { ArrowRight, History } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ActionBar } from '../../components/ActionBar';
import { InfoOutletMT } from '../../components/DetailTokoView';
import { Badge, Button, Card, EmptyState, SectionTitle } from '../../components/ui';
import { normKode } from '../../lib/billing';
import { formatTanggal, geserBulan, type ISODate } from '../../lib/dates';
import { dalamSr, grupStatusPo } from '../../lib/sr';
import type { StatusPo } from '../../lib/types';
import { useData } from '../../state';
import { useSrSales } from './shared';

/** Jumlah bulan ke belakang yang ditampilkan (bulan berjalan + 2 bulan sebelumnya). */
const BULAN = 3;
const BATAS = 10;

const toneStatus = (s?: string) => {
  const x = (s ?? '').toUpperCase();
  if (/CANCEL|REJECT|BATAL|TOLAK/.test(x)) return 'red' as const;
  if (/CLOSE|FINISH|SELESAI|DELIVER/.test(x)) return 'green' as const;
  if (/SHIP|KIRIM/.test(x)) return 'brand' as const;
  if (/OPEN/.test(x)) return 'orange' as const;
  return 'gray' as const;
};

export function HistoricalPOStep({ kodeToko, sales, D, onNext }: { kodeToko: string; sales: string; D: ISODate; onNext: () => void }) {
  const { data, produkMT } = useData();
  const sr = useSrSales(sales);
  const [batas, setBatas] = useState(BATAS);
  const sejak = `${geserBulan(D.slice(0, 7), -(BULAN - 1))}-01`;
  const grup = useMemo(() => {
    const divisi = new Map(produkMT.map((p) => [p.kode_sku, p.divisi]));
    // SKU di luar Master SKU tetap tampil bila salesman belum punya SR.
    return grupStatusPo(data.statuspo, kodeToko, sejak, (sku) => dalamSr(sr, divisi.get(normKode(sku))));
  }, [data.statuspo, kodeToko, sejak, produkMT, sr]);
  const namaSku = useMemo(() => new Map(produkMT.map((p) => [p.kode_sku, p.nama_sku])), [produkMT]);
  const ditolak = grup.reduce((s, g) => s + g.ditolak, 0);

  return (
    <>
      <InfoOutletMT kodeToko={kodeToko} />
      {grup.length === 0 ? (
        <EmptyState icon={<History size={20} />} title="Belum ada data Status PO untuk toko ini">
          {data.statuspo.length ? `Tidak ada PO sejak ${formatTanggal(sejak)}${sr ? ` untuk principal ${sr.sr.join(', ')}` : ''}.` : 'Admin perlu upload data Status PO (laporan ERP).'}
        </EmptyState>
      ) : (
        <section aria-label="Historical PO">
          <SectionTitle right={`sejak ${formatTanggal(sejak)}`}>Historical PO</SectionTitle>
          <div className="mb-2 grid grid-cols-2 gap-2">
            <Card className="p-3">
              <div className="text-xs font-medium uppercase text-slate-500">PO</div>
              <div className="text-xl font-bold tabular text-slate-900">{grup.length}</div>
            </Card>
            <Card className="p-3">
              <div className="text-xs font-medium uppercase text-slate-500">SKU ditolak</div>
              <div className={ditolak ? 'text-xl font-bold tabular text-red-600' : 'text-xl font-bold tabular text-slate-900'}>{ditolak}</div>
            </Card>
          </div>
          <ul className="space-y-2">
            {grup.slice(0, batas).map((g) => (
              <li key={g.kunci} data-historical-po>
                <Card className="p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate font-mono text-sm font-semibold text-slate-900">{g.no_po || g.no_so || 'Tanpa No PO'}</div>
                      <div className="text-xs text-slate-500">
                        {formatTanggal(g.tanggal)}
                        {g.no_po && g.no_so ? ` · SO ${g.no_so}` : ''} · {g.baris.length} SKU
                      </div>
                    </div>
                    {g.ditolak > 0 && <Badge tone="red">{g.ditolak} ditolak</Badge>}
                  </div>
                  <ul className="mt-2 divide-y divide-slate-100 border-t border-slate-100">
                    {g.baris.map((r, i) => (
                      <BarisStatus key={`${r.kode_sku}|${i}`} r={r} nama={namaSku.get(normKode(r.kode_sku))} />
                    ))}
                  </ul>
                </Card>
              </li>
            ))}
          </ul>
          {grup.length > batas && (
            <Button block size="sm" variant="ghost" onClick={() => setBatas((b) => b + BATAS)}>
              Tampilkan lagi ({grup.length - batas} PO)
            </Button>
          )}
        </section>
      )}
      <ActionBar>
        <Button block size="lg" onClick={onNext}>
          SKU Listed <ArrowRight size={18} />
        </Button>
      </ActionBar>
    </>
  );
}

function BarisStatus({ r, nama }: { r: StatusPo; nama?: string }) {
  return (
    <li className="py-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-medium leading-snug text-slate-900">{nama || r.nama_sku || r.kode_sku}</div>
          <div className="text-xs tabular text-slate-500">
            {r.kode_sku}
            {r.qty !== undefined && ` · qty ${r.qty.toLocaleString('id-ID')}`}
            {r.qty_reject ? ` · ditolak ${r.qty_reject.toLocaleString('id-ID')}` : ''}
          </div>
        </div>
        {r.status_so && <Badge tone={toneStatus(r.status_so)}>{r.status_so}</Badge>}
      </div>
      {r.order_rejection && (
        <p className="mt-1 text-xs text-red-700">
          <span className="font-semibold">Order rejection:</span> {r.order_rejection}
        </p>
      )}
      {r.pod_rejection && (
        <p className="mt-1 text-xs text-red-700">
          <span className="font-semibold">POD rejection:</span> {r.pod_rejection}
        </p>
      )}
    </li>
  );
}
