/** Pemuatan data Secondary Sales satu bulan; dipakai Dashboard GT/MT dan Aktivitas sales. */
import { useCallback, useEffect, useState } from 'react';
import { ambilSs, type ChannelSs } from '../lib/ss';
import type { SsRow } from '../lib/types';
import { Button } from './ui';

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
