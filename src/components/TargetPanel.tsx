import { formatRupiah } from '../lib/format';
import type { PencapaianGT } from '../lib/target';
import { Card, cn, ProgressBar } from './ui';

/** Persen pencapaian + bar; null = tidak ada target. */
export function Pencapaian({ target, realisasi, persen }: { target: number; realisasi: number; persen: number | null }) {
  if (persen === null) return <span className="text-xs text-slate-400">Belum ada target</span>;
  return (
    <div className="min-w-[140px]">
      <div className="mb-1 whitespace-nowrap text-xs tabular text-slate-600">
        <b className="text-sm text-slate-900">{persen}%</b> dari {formatRupiah(target)}
      </div>
      <ProgressBar value={Math.max(0, realisasi)} max={target} tone="green" />
    </div>
  );
}

/** Target sales: total + rincian per principal. Dipakai Aktivitas sales GT dan Dashboard GT. */
export function TargetPanel({ judul, ket, data, polos }: { judul: string; ket?: string; data: PencapaianGT; polos?: boolean }) {
  const bertarget = data.divisi.filter((d) => d.persen !== null);
  const tanpa = data.divisi.filter((d) => d.persen === null && d.realisasi !== 0);
  const isi = (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="font-semibold text-slate-900">{judul}</h2>
        {data.persen !== null && (
          <span className="text-sm tabular text-slate-600">
            <b className={cn('text-base', data.persen >= 100 ? 'text-emerald-700' : 'text-slate-900')}>{data.persen}%</b> · {formatRupiah(data.realisasi)} / {formatRupiah(data.target)}
          </span>
        )}
      </div>
      {ket && <p className="text-xs text-slate-500">{ket}</p>}
      {data.persen === null ? (
        <p className="mt-2 text-sm text-slate-500">Belum ada target untuk bulan ini.</p>
      ) : (
        <ul className="mt-3 grid gap-x-8 gap-y-3 md:grid-cols-2">
          {bertarget.map((d) => (
            <li key={d.divisi}>
              <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
                <span className="min-w-0 truncate font-medium text-slate-800">{d.divisi}</span>
                <span className="shrink-0 font-semibold tabular text-slate-900">{d.persen}%</span>
              </div>
              <ProgressBar value={Math.max(0, d.realisasi)} max={d.target} tone="green" />
              <div className="mt-1 text-xs tabular text-slate-500">
                {formatRupiah(d.realisasi)} dari {formatRupiah(d.target)}
              </div>
            </li>
          ))}
        </ul>
      )}
      {data.persen !== null && tanpa.length > 0 && (
        <details className="mt-3 text-xs text-slate-500">
          <summary className="cursor-pointer select-none">{tanpa.length} principal tanpa target (tidak masuk pencapaian)</summary>
          <p className="mt-1">{tanpa.map((d) => `${d.divisi} ${formatRupiah(d.realisasi)}`).join(' · ')}</p>
        </details>
      )}
    </>
  );
  return polos ? <div>{isi}</div> : <Card className="p-4">{isi}</Card>;
}
