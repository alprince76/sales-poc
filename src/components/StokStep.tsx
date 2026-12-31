import { Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ISODate } from '../lib/dates';
import { historiToko } from '../lib/order';
import { daftarSkuStok, validasiStok } from '../lib/stock';
import type { StokInternal, StokKompetitor } from '../lib/types';
import { newId, useData } from '../state';
import { ActionBar } from './ActionBar';
import { QtyInline, QtyUnit, UnitToggle } from './QtyUnit';
import { SkuPicker } from './SkuPicker';
import { Button, Card, EmptyState, Input, NumberStepper, Segmented, useToast } from './ui';

/** Cek stok satu toko (Produk Tigaraksa & kompetitor). GT: langkah kunjungan; MT: langkah sebelum Input PO. */
export function StokStep({ kodeToko, sales, D, channel, onSelesai }: { kodeToko: string; sales: string; D: ISODate; channel: 'GT' | 'MT'; onSelesai: (status: 'SELESAI' | 'DILEWATI') => void }) {
  const { data, produk: produkGT, produkMT, mslIdx, aktivitas, simpanStok } = useData();
  const produk = channel === 'MT' ? produkMT : produkGT;
  const toast = useToast();
  const existing = aktivitas.stok.find((s) => s.kode_toko === kodeToko && s.kode_salesman === sales && s.tanggal === D);
  const hist = useMemo(() => historiToko(data.histori, kodeToko, D), [data.histori, kodeToko, D]);
  const kandidat = useMemo(() => daftarSkuStok(produk, hist, channel, mslIdx.get(kodeToko)).filter((p) => p.status_aktif !== false), [produk, hist, channel, mslIdx, kodeToko]);
  const byKode = useMemo(() => new Map(produk.map((p) => [p.kode_sku, p])), [produk]);
  const [tab, setTab] = useState<'internal' | 'kompetitor'>('internal');
  // Baris stok: dari cek stok sebelumnya, atau default SKU yang pernah dibeli toko.
  const [stok, setStok] = useState<StokInternal[]>(() =>
    existing?.internal.length ? existing.internal : kandidat.filter((p) => p.pernahDibeli).map((p) => ({ kode_sku: p.kode_sku, display: 0, backroom: 0 })),
  );
  // Kompetitor: dari cek stok hari ini, atau otomatis dari cek stok terakhir toko (nama produk saja, qty 0).
  const [fokusKomp, setFokusKomp] = useState(0);
  const [komp, setKomp] = useState<StokKompetitor[]>(() => {
    if (existing?.kompetitor.length) return existing.kompetitor;
    const sebelum = aktivitas.stok
      .filter((s) => s.kode_toko === kodeToko && s.tanggal < D && s.kompetitor.length)
      .sort((a, b) => b.tanggal.localeCompare(a.tanggal) || b.createdAt.localeCompare(a.createdAt))[0];
    return sebelum ? sebelum.kompetitor.map((k) => ({ nama_produk: k.nama_produk, qty: 0, satuan_input: k.satuan_input ?? 'PCS' })) : [{ nama_produk: '', qty: 0, satuan_input: 'PCS' }];
  });
  const kompOtomatis = !existing?.kompetitor.length && komp.some((k) => k.nama_produk);
  const [err, setErr] = useState<string[]>([]);
  const terpilih = new Set(stok.map((s) => s.kode_sku));

  const tambah = (kode: string) => setStok((x) => (x.some((s) => s.kode_sku === kode) ? x : [{ kode_sku: kode, display: 0, backroom: 0 }, ...x]));
  const set = (kode: string, k: 'display' | 'backroom', v: number) => setStok((x) => x.map((s) => (s.kode_sku === kode ? { ...s, [k]: v } : s)));
  const terisi = stok.filter((s) => s.display || s.backroom).length;
  const jumlahKomp = komp.filter((k) => k.nama_produk.trim()).length;
  const adaKompetitor = channel === 'GT';

  const simpan = () => {
    // MT tidak mencatat stok kompetitor.
    const v = validasiStok(stok, adaKompetitor ? komp : []);
    setErr(v.error);
    if (v.error.length) return;
    simpanStok({ id: existing?.id ?? newId(), kode_toko: kodeToko, kode_salesman: sales, tanggal: D, internal: v.internal, kompetitor: v.kompetitor, createdAt: new Date().toISOString() });
    toast('Stok tersimpan');
    onSelesai('SELESAI');
  };
  const lewati = () => onSelesai('DILEWATI');

  if (!produk.length) {
    return (
      <>
        <EmptyState title="Master SKU belum tersedia">Admin perlu upload data Master SKU.</EmptyState>
        <ActionBar>
          <Button block size="lg" variant="secondary" onClick={lewati}>
            Lewati
          </Button>
        </ActionBar>
      </>
    );
  }

  return (
    <>
      {adaKompetitor && (
        <Segmented
          block
          label="Jenis stok"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'internal', label: `Produk Tigaraksa${terisi ? ` (${terisi})` : ''}` },
            { value: 'kompetitor', label: `Kompetitor${jumlahKomp ? ` (${jumlahKomp})` : ''}` },
          ]}
        />
      )}
      {err.length > 0 && (
        <div role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
          {err[0]}
        </div>
      )}

      {tab === 'internal' || !adaKompetitor ? (
        <>
          <SkuPicker
            produk={kandidat}
            terpilih={terpilih}
            onPilih={(p) => tambah(p.kode_sku)}
            label="Cari SKU untuk cek stok"
            renderExtra={(p) => (
              <QtyInline
                label={`display ${p.nama_sku}`}
                value={stok.find((s) => s.kode_sku === p.kode_sku)?.display ?? 0}
                isi={p.isi_karton}
                satuan={p.satuan}
                onChange={(n) =>
                  setStok((x) =>
                    x.some((s) => s.kode_sku === p.kode_sku)
                      ? x.map((s) => (s.kode_sku === p.kode_sku ? { ...s, display: n } : s))
                      : [{ kode_sku: p.kode_sku, display: n, backroom: 0 }, ...x],
                  )
                }
              />
            )}
          />
          {stok.length === 0 ? (
            <EmptyState title="Belum ada SKU">Cari SKU berdasarkan kode atau nama, lalu isi stok display & backroom.</EmptyState>
          ) : (
            <>
              <p className="px-1 text-xs text-slate-500">{stok.length} SKU · SKU yang pernah dibeli toko otomatis ditambahkan.</p>
              <ul className="space-y-2">
                {stok.map((s) => {
                  const p = byKode.get(s.kode_sku);
                  return (
                    <li key={s.kode_sku}>
                      <Card className="p-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-semibold leading-snug text-slate-900">{p?.nama_sku ?? s.kode_sku}</div>
                            <div className="text-xs text-slate-500">
                              {s.kode_sku}
                              {p && ` · ${p.divisi}`}
                            </div>
                          </div>
                          <button
                            type="button"
                            aria-label={`Hapus ${p?.nama_sku ?? s.kode_sku}`}
                            onClick={() => setStok((x) => x.filter((y) => y.kode_sku !== s.kode_sku))}
                            className="-mr-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                        <div className="mt-2.5 space-y-2">
                          {(['display', 'backroom'] as const).map((k) => (
                            <div key={k} className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                              <span className="text-xs font-medium text-slate-500">{k === 'display' ? 'Display (pajangan)' : 'Backroom (gudang)'}</span>
                              <QtyUnit label={`${k} ${p?.nama_sku ?? s.kode_sku}`} value={s[k]} isi={p?.isi_karton} satuan={p?.satuan} onChange={(v) => set(s.kode_sku, k, v)} />
                            </div>
                          ))}
                        </div>
                      </Card>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </>
      ) : (
        <>
          <p className="px-1 text-sm text-slate-600">
            Catat produk kompetitor yang ada di toko sebagai pembanding pangsa pasar.
            {kompOtomatis && <span className="mt-1 block text-xs text-brand-700">Daftar produk diisi otomatis dari cek stok sebelumnya. Isi qty terbaru.</span>}
          </p>
          {/* Tombol tetap di atas; produk baru masuk paling atas supaya tombol tidak terdorong ke bawah. */}
          <Button
            variant="secondary"
            block
            onClick={() => {
              setKomp((x) => [{ nama_produk: '', qty: 0, satuan_input: 'PCS' }, ...x]);
              setFokusKomp((n) => n + 1);
            }}
          >
            <Plus size={16} /> Tambah produk kompetitor
          </Button>
          {komp.length > 1 && <p className="px-1 text-xs text-slate-500">{komp.length} produk kompetitor · terbaru di atas</p>}
          <ul className="space-y-2">
            {komp.map((k, i) => (
              <li key={komp.length - i}>
                <Card className="p-3">
                  <div className="flex items-end gap-2">
                    <label className="min-w-0 flex-1">
                      <span className="mb-1 block text-xs font-medium text-slate-500">Nama produk</span>
                      <Input autoFocus={i === 0 && fokusKomp > 0 && !k.nama_produk} value={k.nama_produk} placeholder="mis. Haribo Goldbears 100gr" onChange={(e) => setKomp((x) => x.map((y, j) => (j === i ? { ...y, nama_produk: e.target.value } : y)))} />
                    </label>
                    <button type="button" aria-label="Hapus baris" onClick={() => setKomp((x) => x.filter((_, j) => j !== i))} className="mb-1 flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600">
                      <Trash2 size={16} />
                    </button>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-500">Qty</span>
                    <div className="flex items-center gap-1.5">
                      <NumberStepper label={`qty kompetitor ${i + 1}`} value={k.qty} onChange={(v) => setKomp((x) => x.map((y, j) => (j === i ? { ...y, qty: v } : y)))} />
                      <UnitToggle label={`kompetitor ${i + 1}`} value={k.satuan_input ?? 'PCS'} onChange={(u) => setKomp((x) => x.map((y, j) => (j === i ? { ...y, satuan_input: u } : y)))} />
                    </div>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        </>
      )}

      <ActionBar>
        <Button variant="secondary" size="lg" onClick={lewati}>
          Lewati
        </Button>
        <Button block size="lg" onClick={simpan}>
          Simpan & Lanjut
        </Button>
      </ActionBar>
    </>
  );
}
