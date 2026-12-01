import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { todayJakarta } from '../../lib/dates';
import { useData, type Channel } from '../../state';

const KEY = 'svdi-v2-sales-session';

interface Session {
  kode: string;
  setKode: (k: string) => void;
  D: string;
  setD: (d: string) => void;
  nama: string;
  /** SR untuk channel aplikasi ini. */
  salesmen: { kode: string; nama: string; channel: Channel }[];
}

const Ctx = createContext<Session | null>(null);

/** `hari` = hari saat tanggal D dipilih; D hanya dipakai lagi di hari yang sama. */
function read(key: string): { kode: string; D: string; hari: string } {
  const hari = todayJakarta();
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? '{}');
    return { kode: typeof v.kode === 'string' ? v.kode : '', D: v.hari === hari && typeof v.D === 'string' ? v.D : hari, hari };
  } catch {
    return { kode: '', D: hari, hari };
  }
}

/** SR yang dipilih (pengganti login) + tanggal kunjungan aktif. Disimpan per perangkat. */
export function SalesSessionProvider({ children, channel = 'GT', storageKey = KEY }: { children: ReactNode; channel?: Channel; storageKey?: string }) {
  const { salesmen: semua } = useData();
  const salesmen = semua.filter((x) => x.channel === channel);
  const [s, setS] = useState(() => read(storageKey));

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(s));
    } catch {
      /* abaikan */
    }
  }, [s, storageKey]);

  useEffect(() => {
    if (salesmen.length && !salesmen.some((x) => x.kode === s.kode)) setS((p) => ({ ...p, kode: salesmen[0].kode }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [salesmen.map((x) => x.kode).join(), s.kode]);

  // Aplikasi yang dibiarkan terbuka lewat tengah malam ikut pindah ke hari ini saat dibuka lagi.
  useEffect(() => {
    const cek = () => {
      const hari = todayJakarta();
      setS((p) => (p.hari === hari ? p : { ...p, D: hari, hari }));
    };
    window.addEventListener('focus', cek);
    document.addEventListener('visibilitychange', cek);
    return () => {
      window.removeEventListener('focus', cek);
      document.removeEventListener('visibilitychange', cek);
    };
  }, []);

  const nama = salesmen.find((x) => x.kode === s.kode)?.nama ?? s.kode;
  return (
    <Ctx.Provider value={{ kode: s.kode, D: s.D, nama, salesmen, setKode: (kode) => setS((p) => ({ ...p, kode })), setD: (D) => setS((p) => ({ ...p, D })) }}>
      {children}
    </Ctx.Provider>
  );
}

export function useSalesSession(): Session {
  const c = useContext(Ctx);
  if (!c) throw new Error('useSalesSession di luar provider');
  return c;
}
