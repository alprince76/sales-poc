import { ChevronDown } from 'lucide-react';
import { useId, useMemo, useState, type ReactNode } from 'react';
import { formatRupiah } from '../lib/format';
import type { NilaiSku, PencapaianGT, TargetDivisi, TotalTarget } from '../lib/target';
import { useData } from '../state';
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

/** Kotak angka achievement: persen besar, realisasi, bar. `t` null = datanya belum ada (`kosong` menjelaskan). */
export function KotakAchievement({ label, ket, t, kosong }: { label: string; ket: string; t: TotalTarget | null; kosong?: ReactNode }) {
  return (
    <div className="min-w-0 rounded-xl bg-slate-50 p-3">
      <div className="text-xs font-semibold text-slate-900">{label}</div>
      <div className="text-[11px] leading-tight text-slate-500">{ket}</div>
      {t ? (
        <>
          <div className={cn('mt-1.5 text-xl font-bold tabular', t.persen !== null && t.persen >= 100 ? 'text-emerald-700' : 'text-slate-900')}>{t.persen === null ? '–' : `${t.persen}%`}</div>
          <ProgressBar value={Math.max(0, t.realisasi)} max={t.target} tone="green" />
          <div className="mt-1 text-xs font-medium tabular text-slate-700">{formatRupiah(t.realisasi)}</div>
        </>
      ) : (
        <div className="mt-1.5 text-xs text-slate-500">{kosong}</div>
      )}
    </div>
  );
}

/** Nama SKU dari Master SKU (GT & MT), kodenya sendiri bila tidak terdaftar. */
export function useNamaSku(): (kode: string) => string {
  const { produk, produkMT } = useData();
  return useMemo(() => {
    const m = new Map([...produkMT, ...produk].map((p) => [p.kode_sku, p.nama_sku]));
    return (k) => m.get(k) ?? k;
  }, [produk, produkMT]);
}

/** Daftar SKU + nilai di dalam satu principal; `ket` = teks kecil per SKU (mis. target). */
export function DaftarNilaiSku<T extends NilaiSku>({ sku, ket }: { sku: readonly T[]; ket?: (s: T) => ReactNode }) {
  const nama = useNamaSku();
  return (
    <ul className="mt-1.5 divide-y divide-slate-200/70 rounded-lg bg-slate-50 px-2.5">
      {sku.map((s) => (
        <li key={s.kode_sku} className="flex items-start justify-between gap-3 py-1.5 text-xs">
          <span className="min-w-0">
            <span className="block break-words text-slate-800">{nama(s.kode_sku)}</span>
            <span className="text-slate-500">
              {s.kode_sku}
              {ket?.(s)}
            </span>
          </span>
          <span className="whitespace-nowrap font-semibold tabular text-slate-900">{formatRupiah(s.nilai)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Satu principal; bisa diklik untuk rincian SKU bila ada nilainya. */
function BarisPrincipal({ d }: { d: TargetDivisi }) {
  const [buka, setBuka] = useState(false);
  const id = useId();
  const bisa = d.sku.length > 0;
  return (
    <li className="min-w-0">
      <button type="button" disabled={!bisa} aria-expanded={bisa ? buka : undefined} aria-controls={bisa ? id : undefined} onClick={() => setBuka(!buka)} className="block w-full text-left">
        <span className="mb-1 flex items-center justify-between gap-2 text-sm">
          <span className="flex min-w-0 items-center gap-1 font-medium text-slate-800">
            <span className="truncate">{d.divisi}</span>
            {bisa && <ChevronDown size={14} className={cn('shrink-0 text-slate-400 transition-transform', buka && 'rotate-180')} aria-hidden />}
          </span>
          {d.persen !== null && <span className="shrink-0 font-semibold tabular text-slate-900">{d.persen}%</span>}
        </span>
        {d.persen !== null && <ProgressBar value={Math.max(0, d.realisasi)} max={d.target} tone="green" />}
        <span className="mt-1 block text-xs tabular text-slate-500">
          {formatRupiah(d.realisasi)}
          {d.persen !== null && ` dari ${formatRupiah(d.target)}`}
        </span>
      </button>
      {buka && (
        <div id={id}>
          <DaftarNilaiSku sku={d.sku} />
        </div>
      )}
    </li>
  );
}

/**
 * Target sales: total + rincian per principal → SKU. Dipakai Aktivitas sales GT dan Dashboard GT.
 * `ringkasan` menggantikan angka total di judul (Aktivitas: kotak RO & SS); `rincian` = keterangan di atas daftar principal.
 */
export function TargetPanel({ judul, ket, data, polos, ringkasan, rincian, satuKolom }: { judul: string; ket?: string; data: PencapaianGT | null; polos?: boolean; ringkasan?: ReactNode; rincian?: ReactNode; satuKolom?: boolean }) {
  const bertarget = data?.divisi.filter((d) => d.persen !== null) ?? [];
  const tanpa = data?.divisi.filter((d) => d.persen === null && d.realisasi !== 0) ?? [];
  const kisi = cn('mt-3 grid gap-x-8 gap-y-3', !satuKolom && 'md:grid-cols-2');
  const isi = (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="font-semibold text-slate-900">{judul}</h2>
        {!ringkasan && data && data.persen !== null && (
          <span className="text-sm tabular text-slate-600">
            <b className={cn('text-base', data.persen >= 100 ? 'text-emerald-700' : 'text-slate-900')}>{data.persen}%</b> · {formatRupiah(data.realisasi)} / {formatRupiah(data.target)}
          </span>
        )}
      </div>
      {ket && <p className="text-xs text-slate-500">{ket}</p>}
      {ringkasan}
      {rincian}
      {data && data.persen === null && <p className="mt-2 text-sm text-slate-500">Belum ada target untuk bulan ini.</p>}
      {bertarget.length > 0 && (
        <ul className={kisi}>
          {bertarget.map((d) => (
            <BarisPrincipal key={d.divisi} d={d} />
          ))}
        </ul>
      )}
      {tanpa.length > 0 && (
        <details className="mt-3" open={bertarget.length === 0}>
          <summary className="cursor-pointer select-none text-xs text-slate-500">{tanpa.length} principal tanpa target (tidak masuk pencapaian)</summary>
          <ul className={kisi}>
            {tanpa.map((d) => (
              <BarisPrincipal key={d.divisi} d={d} />
            ))}
          </ul>
        </details>
      )}
    </>
  );
  return polos ? <div>{isi}</div> : <Card className="p-4">{isi}</Card>;
}
