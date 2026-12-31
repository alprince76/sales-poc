/** Achievement toko MT di Aktivitas: target per toko vs RO (PO aplikasi) dan SS (upload), dirinci principal → SKU. */
import { ChevronDown } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { StatusSs, useSs } from '../../components/DataSs';
import { DaftarNilaiSku, KotakAchievement } from '../../components/TargetPanel';
import { Button, Card, cn, Input } from '../../components/ui';
import { normKode } from '../../lib/billing';
import { formatBulan } from '../../lib/dates';
import { formatRupiah } from '../../lib/format';
import { achievementToko, type PrincipalAchievement, type TokoAchievement } from '../../lib/ringkasMT';
import { TANPA_PRINCIPAL } from '../../lib/ss';
import { jumlahTarget } from '../../lib/target';
import { dalamSr } from '../../lib/sr';
import { useData } from '../../state';
import { useSrSales } from './shared';

const BATAS = 10;
const persen = (p: number | null) => (p === null ? '–' : `${p}%`);

export function AchievementToko({ sales, bulan }: { sales: string; bulan: string }) {
  const { data, masterIdx, targetToko, produkMT, channelToko } = useData();
  const ss = useSs('MT', bulan, true);
  const [cari, setCari] = useState('');
  const [batas, setBatas] = useState(BATAS);
  const sr = useSrSales(sales);
  const semua = useMemo(() => {
    const divisi = new Map(produkMT.map((p) => [p.kode_sku, p.divisi]));
    // Data SR: hanya principal yang dipegang salesman.
    const boleh = (sku: string) => dalamSr(sr, divisi.get(normKode(sku)) ?? TANPA_PRINCIPAL);
    return achievementToko({
      toko: data.master.filter((m) => normKode(m.kode_salesman) === sales && channelToko(m.kode_toko) === 'MT').map((m) => normKode(m.kode_toko)),
      nama: (k) => masterIdx.get(k)?.nama_toko ?? k,
      targetRo: targetToko.laporan(bulan).filter((t) => boleh(t.kode_sku)),
      ss: (ss.rows ?? []).filter((r) => boleh(r.kode_sku)),
      divisi: (k) => divisi.get(k) ?? TANPA_PRINCIPAL,
    });
  }, [data.master, sales, channelToko, masterIdx, targetToko, bulan, ss.rows, produkMT, sr]);
  // Toko tanpa target maupun SS tidak menambah informasi.
  const isi = semua.filter((t) => t.ss.persen !== null || t.nilaiSs !== 0);
  const q = cari.trim().toLowerCase();
  const tampil = q ? isi.filter((t) => t.nama_toko.toLowerCase().includes(q) || t.kode_toko.toLowerCase().includes(q)) : isi;
  const adaSs = !!ss.rows?.length;
  const total = jumlahTarget(isi.map((t) => t.ro));

  return (
    <Card className="p-4">
      <h2 className="font-semibold text-slate-900">Achievement Toko {formatBulan(bulan)}</h2>
      <p className="text-xs text-slate-500">Pencapaian toko yang Anda pegang, gabungan semua salesman.{total.persen !== null && ` Target ${formatRupiah(total.target)}.`}</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <KotakAchievement label="Achievement RO" ket="PO aplikasi" t={total} />
        <KotakAchievement label="Achievement SS" ket="Data upload SS" t={adaSs ? jumlahTarget(isi.map((t) => t.ss)) : null} kosong={ss.rows ? 'Belum ada data SS bulan ini' : ss.error ? 'Gagal dimuat' : 'Memuat…'} />
      </div>
      {ss.error && (
        <div className="mt-3">
          <StatusSs ss={ss} />
        </div>
      )}
      {isi.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">Belum ada target toko maupun data SS untuk bulan ini.</p>
      ) : (
        <>
          {isi.length > BATAS && <Input type="search" value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari kode / nama toko" aria-label="Cari toko achievement" className="mt-3" />}
          <p className="mt-3 text-xs text-slate-500">Klik toko, lalu principal, untuk melihat SKU dari data SS.</p>
          <ul className="mt-1 divide-y divide-slate-100">
            {tampil.slice(0, batas).map((t) => (
              <BarisToko key={t.kode_toko} t={t} adaSs={adaSs} />
            ))}
          </ul>
          {!tampil.length && <p className="py-3 text-sm text-slate-500">Toko tidak ditemukan.</p>}
          {tampil.length > batas && (
            <Button block size="sm" variant="ghost" onClick={() => setBatas((b) => b + BATAS)}>
              Tampilkan lagi ({tampil.length - batas} toko)
            </Button>
          )}
        </>
      )}
    </Card>
  );
}

function BarisToko({ t, adaSs }: { t: TokoAchievement; adaSs: boolean }) {
  const [buka, setBuka] = useState(false);
  const id = useId();
  const luar = t.nilaiSs - t.ss.realisasi;
  return (
    <li>
      <button type="button" aria-expanded={buka} aria-controls={id} onClick={() => setBuka(!buka)} className="flex w-full items-start justify-between gap-2 py-3 text-left">
        <span className="min-w-0">
          <span className="block break-words text-sm font-semibold leading-snug text-slate-900">{t.nama_toko}</span>
          <span className="block text-xs text-slate-500">{t.kode_toko}</span>
          <span className="mt-1 block text-xs tabular text-slate-600">
            RO <b className="text-slate-900">{persen(t.ro.persen)}</b> · SS <b className="text-slate-900">{adaSs ? persen(t.ss.persen) : '–'}</b>
            {t.ss.persen === null ? ' · belum ada target' : ` · target ${formatRupiah(t.ss.target)}`}
          </span>
        </span>
        <ChevronDown size={18} className={cn('mt-0.5 shrink-0 text-slate-400 transition-transform', buka && 'rotate-180')} aria-hidden />
      </button>
      {buka && (
        <div id={id} className="pb-3">
          <dl className="space-y-1 rounded-lg bg-slate-50 px-2.5 py-2 text-xs tabular text-slate-600">
            <Angka label="RO (SKU bertarget)" nilai={t.ro.realisasi} />
            <Angka label="SS (SKU bertarget)" nilai={t.ss.realisasi} />
            {luar !== 0 && <Angka label="SS di luar target" nilai={luar} />}
          </dl>
          {!adaSs && <p className="mt-2 text-xs text-slate-500">Belum ada data SS bulan ini, jadi rincian SKU masih Rp 0.</p>}
          <ul className="mt-2 space-y-2.5">
            {t.principal.map((p) => (
              <BarisPrincipal key={p.principal} p={p} />
            ))}
          </ul>
        </div>
      )}
    </li>
  );
}

const Angka = ({ label, nilai }: { label: string; nilai: number }) => (
  <div className="flex justify-between gap-2">
    <dt>{label}</dt>
    <dd className="font-semibold text-slate-900">{formatRupiah(nilai)}</dd>
  </div>
);

function BarisPrincipal({ p }: { p: PrincipalAchievement }) {
  const [buka, setBuka] = useState(false);
  const id = useId();
  return (
    <li>
      <button type="button" aria-expanded={buka} aria-controls={id} onClick={() => setBuka(!buka)} className="flex w-full items-start justify-between gap-2 text-left text-sm">
        <span className="min-w-0">
          <span className="flex items-center gap-1 font-medium text-slate-800">
            {p.principal}
            <ChevronDown size={14} className={cn('shrink-0 text-slate-400 transition-transform', buka && 'rotate-180')} aria-hidden />
          </span>
          <span className="block text-xs text-slate-500">{p.capaian.persen === null ? 'Tanpa target' : `${p.capaian.persen}% dari target ${formatRupiah(p.capaian.target)}`}</span>
        </span>
        <span className="whitespace-nowrap font-semibold tabular text-slate-900">{formatRupiah(p.nilai)}</span>
      </button>
      {buka && (
        <div id={id}>
          <DaftarNilaiSku sku={p.sku} ket={(s) => (s.target === null ? ' · tanpa target' : ` · target ${formatRupiah(s.target)}`)} />
        </div>
      )}
    </li>
  );
}
