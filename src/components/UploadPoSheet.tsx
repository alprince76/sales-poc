/**
 * Upload PO dari Excel di aplikasi sales.
 * GT dan MT tanpa toko terbuka (banyak toko): satu file berisi PO banyak toko → pratinjau per toko (bisa dicentang) → Submit (1 PO per toko).
 * MT dari halaman toko: satu file untuk toko yang sedang dibuka → isi keranjang PO toko itu.
 */
import { AlertTriangle, Download, FileSpreadsheet, FileUp, Upload } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useIzin } from '../auth';
import * as XLSX from 'xlsx';
import { normKode } from '../lib/billing';
import { formatTanggal, todayJakarta } from '../lib/dates';
import { formatRupiah } from '../lib/format';
import { bacaWorkbook } from '../lib/parse';
import { cekJenisFile, pesanBacaFile } from '../lib/pesan';
import { detailToko } from '../lib/billing';
import { fakturOverdueTertahan } from '../lib/collection';
import { bersihInfo, kunciSales, LABEL_PAYMENT, paymentDefault } from '../lib/infoPo';
import { bacaFilePo, kunciGrup, pilihAwal, ringkasErrorPo, templatePo, tokoSalesman, type ChannelPo, type HasilPo } from '../lib/uploadPo';
import { logError } from '../lib/log';
import { useSalesSession } from '../pages/sales/session';
import { newId, useData } from '../state';
import { Badge, Button, cn, Input, Sheet, useToast } from './ui';

/** Pratinjau hanya me-render sebagian toko (file besar bisa ribuan toko). */
const BATAS_TAMPIL = 100;
/** Di atas jumlah ini Submit minta konfirmasi kedua. */
const BATAS_YAKIN = 200;
const satuFrame = () => new Promise<void>((r) => setTimeout(r, 0));

export function UploadPoSheet({ open, onClose, channel, kodeToko }: { open: boolean; onClose: () => void; channel: ChannelPo; kodeToko?: string }) {
  const { kode: sales, D } = useSalesSession();
  const { data, produk, produkMT, aktivitas, submitBanyakPO, setQtyKeranjang, setInfoKeranjang, branchSales, masterIdx } = useData();
  const branch = branchSales.get(kunciSales(sales));
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<string | null>(null);
  const [hasil, setHasil] = useState<HasilPo | null>(null);
  const [gagal, setGagal] = useState<string | null>(null);
  const [jalan, setJalan] = useState(false);
  const [pilih, setPilih] = useState<Set<string>>(new Set());
  /** Sedang membaca file (file besar bisa beberapa detik). */
  const [membaca, setMembaca] = useState<string | null>(null);
  /** Konfirmasi kedua untuk PO sangat banyak. */
  const [yakin, setYakin] = useState(false);
  const [cari, setCari] = useState('');
  // Banyak toko: GT, atau MT tanpa toko yang sedang dibuka. MT dari halaman toko tetap mengisi keranjang.
  const banyak = channel === 'GT' || !kodeToko;
  const daftarProduk = channel === 'MT' ? produkMT : produk;
  const aktif = useMemo(() => daftarProduk.filter((p) => p.status_aktif !== false), [daftarProduk]);
  const tokoBoleh = useMemo(() => tokoSalesman(data.master, data.pjp, sales), [data.master, data.pjp, sales]);
  const outstanding = useMemo(() => {
    const m = new Map<string, number>();
    for (const f of data.rovi) m.set(normKode(f.kode_toko), (m.get(normKode(f.kode_toko)) ?? 0) + f.sisa_tagihan);
    return m;
  }, [data.rovi]);

  const reset = () => {
    setFile(null);
    setHasil(null);
    setPilih(new Set());
    setGagal(null);
    setYakin(false);
    setCari('');
    if (input.current) input.current.value = '';
  };
  const tutup = () => {
    reset();
    onClose();
  };

  const baca = async (f: File) => {
    reset();
    const salah = cekJenisFile(f.name);
    if (salah) return setGagal(`${salah.judul}. ${salah.saran}`);
    setMembaca(f.name);
    // Beri browser satu frame untuk menampilkan status sebelum proses berat.
    await satuFrame();
    try {
      const wb = bacaWorkbook(new Uint8Array(await f.arrayBuffer()));
      const nama = wb.SheetNames.find((n) => n.toLowerCase() === 'po') ?? wb.SheetNames.find((n) => n.toLowerCase() !== 'petunjuk') ?? wb.SheetNames[0];
      const h = bacaFilePo(wb.Sheets[nama], {
        channel,
        kodeSalesman: sales,
        D,
        produk: daftarProduk,
        master: data.master,
        tokoBoleh,
        outstanding: (k) => outstanding.get(normKode(k)) ?? 0,
        tertahan: (k, t) =>
          fakturOverdueTertahan(
            detailToko(data, k, t).overdue,
            aktivitas.penagihan.filter((p) => normKode(p.kode_toko) === k && p.tanggal === t && p.kode_salesman === sales),
          ),
        sudahPo: (k, t, no) =>
          aktivitas.po.some((p) => normKode(p.kode_toko) === k && (no ? p.po_no_sales === no : p.tanggal === t)),
        tokoTetap: kodeToko,
        branch,
      });
      setFile(f.name);
      if (h.kolomHilang.length) return setGagal(`Kolom ${h.kolomHilang.join(', ')} tidak ditemukan. Pakai tombol "Unduh template" supaya formatnya pasti cocok.`);
      if (!h.totalBaris) return setGagal('Tidak ada baris PO di file. Pastikan data ada di bawah baris judul kolom.');
      setHasil(h);
      setPilih(pilihAwal(h.grup));
    } catch (e) {
      logError('upload-po', e, { file: f.name, ukuran: f.size, channel });
      const p = pesanBacaFile(e);
      setGagal(`${p.judul}. ${p.saran}`);
    } finally {
      setMembaca(null);
    }
  };

  const unduhTemplate = () => {
    // Contoh memakai nama toko asli salesman (kode toko beda tiap akun).
    const namaToko = new Map(data.master.map((m) => [normKode(m.kode_toko), m.nama_toko]));
    const daftarToko = [...tokoBoleh]
      .map((k) => ({ kode_toko: k, nama_toko: namaToko.get(k) ?? '' }))
      .filter((t) => t.nama_toko)
      .sort((a, b) => a.nama_toko.localeCompare(b.nama_toko));
    const contohToko = daftarToko.slice(0, 2);
    const contohSku = aktif.slice(0, 2);
    const contoh = banyak
      ? contohToko.flatMap((t) => contohSku.map((p, i) => ({ ...t, kode_sku: p.kode_sku, qty: (i + 1) * 3 })))
      : contohSku.map((p, i) => ({ kode_sku: p.kode_sku, qty: (i + 1) * 3 }));
    const opsi = { kodeSalesman: sales, branch, payment: (k: string) => paymentDefault(channel, masterIdx.get(normKode(k))?.tipe_bayar) };
    XLSX.writeFile(templatePo(channel, contoh, D, banyak, daftarToko, opsi), `Template_PO_${channel}${banyak ? '_banyak_toko' : `_${kodeToko}`}.xlsx`);
  };

  const unduhError = () => {
    if (!hasil?.error.length) return;
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(hasil.error.map((e) => ({ 'Baris di file': e.baris, Masalah: e.alasan }))), 'Perlu_Diperbaiki');
    XLSX.writeFile(wb, `PO_perlu_diperbaiki.xlsx`);
  };

  // Banyak toko: hanya yang tercentang. MT per toko: satu grup.
  const siap = hasil?.grup.filter((g) => !g.ditolak && g.items.length && (!banyak || pilih.has(kunciGrup(g)))) ?? [];
  const dilewatiToko = (hasil?.grup.length ?? 0) - siap.length;
  const totalSiap = siap.reduce((t, g) => t + g.total, 0);
  // "Pilih semua" = semua toko yang bisa disubmit, termasuk yang sudah punya PO (diberi peringatan dobel).
  const bisaDipilih = hasil?.grup.filter((g) => !g.ditolak && g.items.length) ?? [];
  const semuaDipilih = bisaDipilih.length > 0 && siap.length === bisaDipilih.length;
  const dobel = banyak ? siap.filter((g) => g.sudahPo).length : 0;

  const simpan = async () => {
    if (!hasil || !siap.length || jalan) return;
    if (banyak && siap.length > BATAS_YAKIN && !yakin) return setYakin(true);
    setJalan(true);
    await satuFrame();
    try {
      if (!banyak && kodeToko) {
        for (const i of siap[0].items) setQtyKeranjang(kodeToko, i.kode_sku, i.qty);
        setInfoKeranjang(kodeToko, bersihInfo(siap[0].info));
        toast(`${siap[0].items.length} SKU masuk keranjang${hasil.error.length ? ` · ${hasil.error.length} baris dilewati` : ''}`);
      } else {
        // Satu kali simpan untuk semua PO (bukan per toko) supaya tidak membekukan halaman.
        const waktu = new Date().toISOString();
        submitBanyakPO(
          siap.map((g) => ({
            id: newId(),
            kode_toko: g.kode_toko,
            kode_salesman: sales,
            tanggal: g.tanggal,
            items: g.items,
            total: g.total,
            status: 'TERKIRIM' as const,
            ...bersihInfo(g.info),
            ...(g.tidakRelease ? { berpotensi_tidak_release: true } : {}),
            createdAt: waktu,
          })),
          { tandaiPO: channel === 'GT' },
        );
        toast(`${siap.length} PO tersimpan · ${formatRupiah(totalSiap)}${dilewatiToko > 0 ? ` · ${dilewatiToko} toko dilewati` : ''}`);
      }
      tutup();
    } catch (e) {
      logError('upload-po-simpan', e, { jumlah: siap.length, channel });
      toast('Gagal menyimpan PO. Coba lagi atau hubungi admin.', 'error');
    } finally {
      setJalan(false);
    }
  };

  const ringkas = useMemo(() => (hasil ? ringkasErrorPo(hasil.error) : []), [hasil]);
  const banyakDiLuar = hasil && hasil.totalBaris > 0 && (ringkas.find((r) => r.alasan.startsWith('Toko bukan toko Anda'))?.jumlah ?? 0) / hasil.totalBaris > 0.5;
  const q = cari.trim().toUpperCase();
  const grupTampil = (hasil?.grup ?? []).filter((g) => !q || g.kode_toko.includes(q) || g.nama_toko.toUpperCase().includes(q) || (g.info.po_no_sales ?? '').toUpperCase().includes(q));

  return (
    <Sheet
      open={open}
      onClose={tutup}
      title={banyak ? 'Upload PO banyak toko (Excel)' : 'Upload PO toko ini (Excel)'}
      footer={
        hasil ? (
          <>
            {dobel > 0 && (
              <p className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                {dobel} toko yang dicentang sudah punya PO di tanggal yang sama. Kalau disubmit, PO jadi dobel.
              </p>
            )}
            {yakin && !jalan && (
              <p role="alert" className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Akan membuat {siap.length.toLocaleString('id-ID')} PO sekaligus senilai {formatRupiah(totalSiap)}. Pastikan file dan tokonya benar, lalu tekan lagi.
              </p>
            )}
            <Button block size="lg" onClick={() => void simpan()} disabled={!siap.length || jalan}>
              {jalan
                ? 'Menyimpan…'
                : !banyak
                  ? `Masukkan ${siap[0]?.items.length ?? 0} SKU ke keranjang`
                  : yakin
                    ? `Ya, buat ${siap.length.toLocaleString('id-ID')} PO`
                    : `Submit ${siap.length} PO · ${formatRupiah(totalSiap)}`}
            </Button>
          </>
        ) : undefined
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-slate-600">
          {banyak
            ? 'Satu file berisi PO banyak toko, format CUST_CODE, SALESMAN, BRANCH, PO_NO, PO_DATE, EXP_DATE, REQ_DELV DATE, PAYMENT, SKU, QTY, UOM. Dibuat 1 PO per toko + PO_NO atas nama Anda; harga mengikuti harga SKU. Toko yang sudah punya PO di tanggal yang sama tidak tercentang otomatis.'
            : 'Satu file berisi SKU dan qty untuk toko ini (format SALESMAN, BRANCH, PO_NO, PO_DATE, EXP_DATE, REQ_DELV DATE, PAYMENT, SKU, QTY, UOM). Item dan info PO masuk keranjang, lalu lanjut Cek SKU Listed dan Submit seperti biasa.'}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={unduhTemplate}>
            <Download size={16} /> Template
          </Button>
          <Button onClick={() => input.current?.click()}>
            <Upload size={16} /> Pilih file
          </Button>
          <input
            ref={input}
            type="file"
            accept=".xlsx,.xlsm,.xls,.csv,.ods"
            className="sr-only"
            aria-label="File PO"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void baca(f);
            }}
          />
        </div>

        {membaca && (
          <p role="status" className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-600">
            Membaca {membaca}… File besar bisa beberapa detik.
          </p>
        )}

        {gagal && (
          <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
            {gagal}
          </p>
        )}

        {hasil && (
          <>
            <div className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm">
              <FileSpreadsheet size={16} className="shrink-0 text-slate-500" />
              <span className="min-w-0 flex-1 truncate font-medium text-slate-800">{file}</span>
              <span className="shrink-0 text-xs text-slate-500">
                {hasil.totalBaris} baris{hasil.dilewati ? ` · ${hasil.dilewati} judul/total dilewati` : ''}
              </span>
            </div>

            {hasil.error.length > 0 && (
              <div className="rounded-xl bg-red-50/70 p-3 text-xs text-slate-700">
                <p className="font-medium text-red-800">{hasil.error.length.toLocaleString('id-ID')} baris tidak ikut (perlu diperbaiki)</p>
                <ul className="mt-1 space-y-0.5" aria-label="Ringkasan error">
                  {ringkas.slice(0, 6).map((r) => (
                    <li key={r.alasan} className="font-medium text-slate-800">
                      {r.alasan}: {r.jumlah.toLocaleString('id-ID')} baris
                      {r.kode.length > 0 && (
                        <span className="font-normal text-slate-600">
                          {' '}
                          di {r.kode.length.toLocaleString('id-ID')} {r.jenis === 'sku' ? 'SKU' : 'toko'} ({r.kode.slice(0, 5).join(', ')}
                          {r.kode.length > 5 ? ', …' : ''})
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
                {banyakDiLuar && (
                  <p className="mt-1.5 rounded-lg bg-amber-50 px-2 py-1.5 text-amber-900">
                    Sebagian besar toko di file bukan toko Anda. File berisi toko salesman lain? Pastikan login dengan akun salesman pemilik toko, atau cek Store/PJP.
                  </p>
                )}
                <ul className="mt-1.5 max-h-32 space-y-0.5 overflow-auto border-t border-red-100 pt-1.5">
                  {hasil.error.slice(0, 50).map((e) => (
                    <li key={e.baris}>
                      Baris {e.baris}: {e.alasan}
                    </li>
                  ))}
                </ul>
                <button type="button" onClick={unduhError} className="mt-1.5 inline-flex items-center gap-1 font-semibold text-red-800 underline underline-offset-2">
                  <Download size={12} /> Unduh daftar
                </button>
              </div>
            )}

            {banyak && bisaDipilih.length > 0 && (
              <label className="flex cursor-pointer items-center gap-2 px-3 py-1 text-sm font-semibold text-slate-800">
                <input
                  type="checkbox"
                  className="h-5 w-5 shrink-0 accent-brand-600"
                  checked={semuaDipilih}
                  ref={(el) => {
                    if (el) el.indeterminate = !semuaDipilih && siap.length > 0;
                  }}
                  onChange={() => setPilih(new Set(semuaDipilih ? [] : bisaDipilih.map(kunciGrup)))}
                />
                Pilih semua ({bisaDipilih.length} toko)
              </label>
            )}

            {hasil.grup.length > BATAS_TAMPIL && (
              <Input value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari kode / nama toko / PO_NO" aria-label="Cari toko di pratinjau" />
            )}
            <ul className="space-y-2">
              {grupTampil.slice(0, BATAS_TAMPIL).map((g) => (
                <li key={kunciGrup(g)} className={cn('rounded-xl border p-3', g.ditolak ? 'border-red-200 bg-red-50/40' : 'border-slate-200')}>
                  <div className="flex items-start justify-between gap-2">
                    {banyak && (
                      <input
                        type="checkbox"
                        aria-label={`Ikut disubmit: ${g.nama_toko}`}
                        className="mt-1 h-5 w-5 shrink-0 accent-brand-600"
                        disabled={!!g.ditolak || !g.items.length}
                        checked={pilih.has(kunciGrup(g)) && !g.ditolak}
                        onChange={() =>
                          setPilih((prev) => {
                            const n = new Set(prev);
                            if (n.has(kunciGrup(g))) n.delete(kunciGrup(g));
                            else n.add(kunciGrup(g));
                            return n;
                          })
                        }
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold text-slate-900">{g.nama_toko}</div>
                      <div className="text-xs text-slate-500">
                        {g.kode_toko} · {formatTanggal(g.tanggal)} · {g.items.length} SKU
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500" data-info-po>
                        {[
                          g.info.po_no_sales ? `PO_NO ${g.info.po_no_sales}` : 'PO_NO –',
                          `Branch ${g.info.branch || '–'}`,
                          g.info.exp_date ? `EXP ${formatTanggal(g.info.exp_date)}` : null,
                          g.info.req_delv_date ? `Req. kirim ${formatTanggal(g.info.req_delv_date)}` : null,
                          `${LABEL_PAYMENT[g.info.payment]} (${g.info.payment})`,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    </div>
                    <span className={cn('shrink-0 text-sm font-semibold tabular', g.ditolak ? 'text-slate-400 line-through' : 'text-slate-900')}>{formatRupiah(g.total)}</span>
                  </div>
                  <div className="mt-1 text-xs text-slate-600">
                    {g.items
                      .slice(0, 5)
                      .map((i) => `${i.nama_sku} × ${i.qty}`)
                      .join(', ')}
                    {g.items.length > 5 && ` +${g.items.length - 5} SKU`}
                  </div>
                  {g.ditolak && (
                    <p className="mt-1.5 flex items-start gap-1 text-xs font-medium text-red-700">
                      <AlertTriangle size={13} className="mt-px shrink-0" /> Tidak ikut disubmit: {g.ditolak}
                    </p>
                  )}
                  {g.peringatan.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {g.peringatan.map((p) => (
                        <Badge key={p} tone="orange" dot={false}>
                          {p}
                        </Badge>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {grupTampil.length > BATAS_TAMPIL && (
              <p className="text-center text-xs text-slate-500" data-sisa-toko>
                …dan {(grupTampil.length - BATAS_TAMPIL).toLocaleString('id-ID')} toko lain (ikut {banyak ? 'dipilih sesuai centang' : 'diproses'}). Pakai kolom cari untuk melihat toko tertentu.
              </p>
            )}
          </>
        )}
      </div>
    </Sheet>
  );
}



/** Tombol + sheet upload PO banyak toko untuk halaman Aktivitas salesman (GT dan MT). Hanya untuk akun yang boleh membuat PO. */
export function UploadPoBanyakToko({ channel }: { channel: ChannelPo }) {
  const bolehPO = useIzin(channel === 'GT' ? 'app.gt' : 'app.mt').tambah;
  const [buka, setBuka] = useState(false);
  if (!bolehPO) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setBuka(true)}
        className={cn(
          'flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold shadow-card hover:bg-slate-50',
          channel === 'MT' ? 'text-violet-700' : 'text-brand-700',
        )}
      >
        <FileUp size={16} /> Upload PO banyak toko (Excel)
      </button>
      <UploadPoSheet open={buka} onClose={() => setBuka(false)} channel={channel} />
    </>
  );
}

/**
 * Aktivitas sales: PO yang dibuat pada hari D (mis. lewat upload) tapi tercatat di tanggal PO lain (PO_DATE file),
 * supaya tidak terlihat "hilang" dari ringkasan harian.
 */
export function InfoPoTanggalLain({ kode, D }: { kode: string; D: string }) {
  const { aktivitas } = useData();
  const lain = useMemo(
    () => aktivitas.po.filter((p) => p.kode_salesman === kode && p.tanggal !== D && p.createdAt && todayJakarta(new Date(p.createdAt)) === D),
    [aktivitas.po, kode, D],
  );
  if (!lain.length) return null;
  const tgl = lain.map((p) => p.tanggal).sort();
  const rentang = tgl[0] === tgl[tgl.length - 1] ? formatTanggal(tgl[0]) : `${formatTanggal(tgl[0])} – ${formatTanggal(tgl[tgl.length - 1])}`;
  return (
    <p role="status" className="rounded-xl bg-sky-50 px-3 py-2 text-xs text-sky-900" data-po-tanggal-lain>
      {lain.length.toLocaleString('id-ID')} PO ({formatRupiah(lain.reduce((s, p) => s + p.total, 0))}) yang dibuat hari ini tercatat di tanggal PO-nya ({rentang}), sesuai PO_DATE di file upload. Buka tanggal itu untuk melihatnya.
    </p>
  );
}
