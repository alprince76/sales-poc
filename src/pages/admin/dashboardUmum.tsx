/** Bagian bersama Dashboard GT & MT: periode, pilihan RO/SS, pemuatan data SS. */
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button, DateNav, Segmented } from '../../components/ui';
import { bulanDari, formatBulan, formatTanggal, geserBulan, type ISODate } from '../../lib/dates';
import { ambilSs, type ChannelSs } from '../../lib/ss';
import type { SsRow } from '../../lib/types';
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

export interface DataSs {
  /** null = belum termuat (sedang dimuat atau gagal). */
  rows: SsRow[] | null;
  error: string | null;
  muatUlang: () => void;
}

/** Data SS satu bulan, dimuat hanya saat `aktif`. Hasil bulan lain tidak pernah ditampilkan untuk bulan ini. */
export function useSs(channel: ChannelSs, bulan: string, aktif: boolean): DataSs {
  const [ke, setKe] = useState(0);
  const kunci = `${channel}|${bulan}`;
  const [isi, setIsi] = useState<{ kunci: string; rows: SsRow[] | null; error: string | null }>({ kunci: '', rows: null, error: null });
  useEffect(() => {
    if (!aktif) return;
    let batal = false;
    setIsi({ kunci, rows: null, error: null });
    ambilSs(channel, bulan).then(
      (rows) => !batal && setIsi({ kunci, rows, error: null }),
      (e: unknown) => !batal && setIsi({ kunci, rows: null, error: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      batal = true;
    };
  }, [channel, bulan, aktif, kunci, ke]);
  const muatUlang = useCallback(() => setKe((n) => n + 1), []);
  const cocok = isi.kunci === kunci;
  return { rows: cocok ? isi.rows : null, error: cocok ? isi.error : null, muatUlang };
}

/** Status pemuatan SS; dipakai saat `rows` null. */
export function StatusSs({ ss }: { ss: DataSs }) {
  if (!ss.error)
    return (
      <p role="status" className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
        Memuat Secondary Sales…
      </p>
    );
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-red-50 p-4 text-sm text-red-800">
      <span>Secondary Sales belum bisa dimuat: {ss.error}</span>
      <Button size="sm" variant="secondary" onClick={ss.muatUlang}>
        Coba lagi
      </Button>
    </div>
  );
}
