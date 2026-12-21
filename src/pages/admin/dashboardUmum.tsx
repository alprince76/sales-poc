/** Bagian bersama Dashboard GT & MT: periode dan pilihan RO/SS. */
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DateNav, Segmented } from '../../components/ui';
import { bulanDari, formatBulan, formatTanggal, geserBulan, type ISODate } from '../../lib/dates';
import { DEFAULT_DATE } from '../../state';

export type Mode = 'hari' | 'bulan';
export type Sumber = 'ro' | 'ss';

export interface PeriodeDashboard {
  mode: Mode;
  D: ISODate;
  /** Bulan target: bulan terpilih, atau bulan dari tanggal terpilih. */
  bulan: string;
  /** Awalan tanggal: "YYYY-MM-DD" (harian) / "YYYY-MM" (bulanan). */
  awalan: string;
  label: string;
  /** Tanggal masuk hitungan target: tanggal 1 s.d. tanggal terpilih (harian) atau sebulan penuh. */
  masukTarget: (t: ISODate) => boolean;
}

export function usePeriode() {
  const [D, setD] = useState(DEFAULT_DATE);
  const [mode, setMode] = useState<Mode>('hari');
  const [pilihBulan, setBulan] = useState(() => bulanDari(DEFAULT_DATE));
  const bulan = mode === 'bulan' ? pilihBulan : bulanDari(D);
  const p: PeriodeDashboard = {
    mode,
    D,
    bulan,
    awalan: mode === 'bulan' ? pilihBulan : D,
    label: mode === 'bulan' ? formatBulan(pilihBulan) : formatTanggal(D),
    masukTarget: (t) => t.startsWith(bulan) && (mode === 'bulan' || t <= D),
  };
  const kontrol = (
    <>
      <Segmented label="Periode" value={mode} onChange={setMode} options={[{ value: 'hari', label: 'Harian' }, { value: 'bulan', label: 'Bulanan' }]} />
      {mode === 'bulan' ? (
        <div className="flex items-center rounded-xl border border-slate-200 bg-white">
          <button type="button" aria-label="Bulan sebelumnya" onClick={() => setBulan(geserBulan(pilihBulan, -1))} className="flex h-10 w-9 items-center justify-center text-slate-600 hover:bg-slate-50">
            <ChevronLeft size={16} />
          </button>
          <span className="w-32 text-center text-sm font-semibold text-slate-900">{formatBulan(pilihBulan)}</span>
          <button type="button" aria-label="Bulan berikutnya" onClick={() => setBulan(geserBulan(pilihBulan, 1))} className="flex h-10 w-9 items-center justify-center text-slate-600 hover:bg-slate-50">
            <ChevronRight size={16} />
          </button>
        </div>
      ) : (
        <div className="w-72">
          <DateNav value={D} onChange={setD} />
        </div>
      )}
    </>
  );
  return { p, kontrol };
}

/** RO (PO salesman) / SS (upload SDR37), disimpan di URL (?sumber=ss) supaya tetap saat halaman dimuat ulang. */
export function useSumber(): [Sumber, (s: Sumber) => void] {
  const [q, setQ] = useSearchParams();
  return [q.get('sumber') === 'ss' ? 'ss' : 'ro', (s) => setQ(s === 'ss' ? { sumber: 'ss' } : {}, { replace: true })];
}

export function PilihSumber({ value, onChange }: { value: Sumber; onChange: (s: Sumber) => void }) {
  return (
    <Segmented
      label="Sumber data"
      value={value}
      onChange={onChange}
      options={[
        { value: 'ro', label: <span title="Real Order: PO salesman">RO</span> },
        { value: 'ss', label: <span title="Secondary Sales: upload SDR37">SS</span> },
      ]}
    />
  );
}
