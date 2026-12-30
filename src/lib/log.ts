/**
 * Pencatat error klien: tampil di Console (Inspect) dan dikirim ke server (/api/log → log Cloudflare/Netlify),
 * supaya error di HP salesman bisa dilacak tanpa memegang HP-nya.
 * Aman: tanpa isi data/PIN, dibatasi ukuran, entri sama tidak dikirim ulang dalam 60 detik, maks 20 kiriman/menit.
 */
export type LevelLog = 'error' | 'warn';

export interface EntriLog {
  level: LevelLog;
  scope: string;
  pesan: string;
  stack?: string;
  konteks?: Record<string, unknown>;
  url: string;
  waktu: string;
}

const MAKS_RIWAYAT = 50;
const MAKS_BYTE = 4000;
const JEDA_SAMA_MS = 60_000;
const MAKS_PER_MENIT = 20;
const KUNCI_RAHASIA = /pin|sandi|password|token|cookie|secret/i;

const riwayat: EntriLog[] = [];
const terakhirKirim = new Map<string, number>();
let jendela = { mulai: 0, n: 0 };
let pengirim: ((body: string) => void) | null = null;

/** Ganti cara kirim (tes). `null` = default (sendBeacon / fetch keepalive). */
export function aturPengirim(f: ((body: string) => void) | null) {
  pengirim = f;
}

/** Kosongkan status internal (tes). */
export function resetLog() {
  riwayat.length = 0;
  terakhirKirim.clear();
  jendela = { mulai: 0, n: 0 };
}

/** 50 entri terakhir (juga tersedia di Console sebagai window.__svdiLog). */
export const riwayatLog = (): readonly EntriLog[] => riwayat;

export function pesanDari(e: unknown): { pesan: string; stack?: string } {
  if (e instanceof Error) return { pesan: `${e.name}: ${e.message}`, stack: e.stack };
  if (typeof e === 'string') return { pesan: e };
  try {
    return { pesan: JSON.stringify(e) ?? String(e) };
  } catch {
    return { pesan: String(e) };
  }
}

/** Buang kunci rahasia dan potong nilai panjang. */
export function bersihKonteks(k?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!k) return undefined;
  const out: Record<string, unknown> = {};
  for (const [kunci, v] of Object.entries(k)) {
    if (KUNCI_RAHASIA.test(kunci)) continue;
    out[kunci] = typeof v === 'string' && v.length > 300 ? `${v.slice(0, 300)}…` : v;
  }
  return out;
}

/** JSON entri, dipotong supaya ≤ MAKS_BYTE (stack dipendekkan lebih dulu). */
export function serialEntri(e: EntriLog): string {
  let x: EntriLog = { ...e, pesan: e.pesan.slice(0, 1000) };
  let s = JSON.stringify(x);
  if (s.length > MAKS_BYTE && x.stack) {
    x = { ...x, stack: x.stack.slice(0, Math.max(0, x.stack.length - (s.length - MAKS_BYTE) - 20)) };
    s = JSON.stringify(x);
  }
  if (s.length > MAKS_BYTE) s = JSON.stringify({ ...x, stack: undefined, konteks: { dipotong: true } });
  return s;
}

function kirimDefault(body: string) {
  if (typeof navigator === 'undefined') return;
  try {
    if (navigator.sendBeacon?.('/api/log', new Blob([body], { type: 'application/json' }))) return;
  } catch {
    /* lanjut ke fetch */
  }
  if (typeof fetch === 'function') void fetch('/api/log', { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: true }).catch(() => undefined);
}

/** Kirim ke server bila lolos dedupe & batas per menit. Mengembalikan true bila dikirim. */
export function kirimLog(e: EntriLog, sekarang = Date.now()): boolean {
  const kunci = `${e.level}|${e.scope}|${e.pesan}`;
  const t = terakhirKirim.get(kunci);
  if (t !== undefined && sekarang - t < JEDA_SAMA_MS) return false;
  if (sekarang - jendela.mulai >= 60_000) jendela = { mulai: sekarang, n: 0 };
  if (jendela.n >= MAKS_PER_MENIT) return false;
  jendela.n++;
  terakhirKirim.set(kunci, sekarang);
  try {
    (pengirim ?? kirimDefault)(serialEntri(e));
  } catch {
    /* pencatat tidak boleh membuat error baru */
  }
  return true;
}

function catat(level: LevelLog, scope: string, e: unknown, konteks?: Record<string, unknown>) {
  const { pesan, stack } = pesanDari(e);
  const entri: EntriLog = {
    level,
    scope,
    pesan,
    stack,
    konteks: bersihKonteks(konteks),
    url: typeof location === 'undefined' ? '' : location.pathname + location.search,
    waktu: new Date().toISOString(),
  };
  riwayat.push(entri);
  if (riwayat.length > MAKS_RIWAYAT) riwayat.shift();
  (level === 'error' ? console.error : console.warn)(`[svdi:${scope}] ${pesan}`, ...(konteks ? [entri.konteks] : []), ...(e instanceof Error ? [e] : []));
  kirimLog(entri);
}

export const logError = (scope: string, e: unknown, konteks?: Record<string, unknown>) => catat('error', scope, e, konteks);
export const logWarn = (scope: string, e: unknown, konteks?: Record<string, unknown>) => catat('warn', scope, e, konteks);

/** Pasang penangkap error global + deteksi halaman macet (long task). Dipanggil sekali di main.tsx. */
export function pasangPenangkapGlobal(batasLambatMs = 3000) {
  if (typeof window === 'undefined') return;
  (window as unknown as { __svdiLog: () => readonly EntriLog[] }).__svdiLog = riwayatLog;
  window.addEventListener('error', (ev) => {
    // Error muat resource (gambar/script) tidak punya ev.error.
    logError('global', ev.error ?? ev.message ?? 'Error tidak dikenal', { sumber: ev.filename ? `${ev.filename}:${ev.lineno}:${ev.colno}` : undefined });
  });
  window.addEventListener('unhandledrejection', (ev) => logError('promise', ev.reason ?? 'Promise ditolak tanpa alasan'));
  try {
    const po = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (e.duration >= batasLambatMs) logWarn('lambat', `Halaman macet ${Math.round(e.duration)} ms`, { durasi: Math.round(e.duration) });
    });
    po.observe({ type: 'longtask', buffered: true });
  } catch {
    /* browser tanpa dukungan longtask (Safari) */
  }
}
