/** Upload Secondary Sales (SDR37) dari dashboard SS: pilih file → pratinjau → simpan ke server. */
import { Download, FileSpreadsheet, FileUp, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { useIzin } from '../auth';
import { formatBulan, todayJakarta } from '../lib/dates';
import { formatRupiah } from '../lib/format';
import { bacaWorkbook } from '../lib/parse';
import { cekJenisFile, pesanBacaFile } from '../lib/pesan';
import { simpanSs, type ChannelSs } from '../lib/ss';
import { bacaFileSs, templateSs, type HasilSs } from '../lib/uploadSs';
import { useData } from '../state';
import { Button, Sheet, useToast } from './ui';

export function TombolUploadSs({ channel, onSelesai }: { channel: ChannelSs; onSelesai: (bulan: string[]) => void }) {
  const boleh = useIzin('data.upload').tambah;
  const [buka, setBuka] = useState(false);
  if (!boleh) return null;
  return (
    <>
      <Button onClick={() => setBuka(true)}>
        <FileUp size={16} /> Upload SS
      </Button>
      <UploadSsSheet open={buka} onClose={() => setBuka(false)} channel={channel} onSelesai={onSelesai} />
    </>
  );
}

function UploadSsSheet({ open, onClose, channel, onSelesai }: { open: boolean; onClose: () => void; channel: ChannelSs; onSelesai: (bulan: string[]) => void }) {
  const { raw, produk, produkMT } = useData();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState('');
  const [hasil, setHasil] = useState<HasilSs | null>(null);
  const [gagal, setGagal] = useState<string | null>(null);
  const [ganti, setGanti] = useState(false);
  const [jalan, setJalan] = useState(false);
  const daftarProduk = channel === 'MT' ? produkMT : produk;

  const reset = () => {
    setFile('');
    setHasil(null);
    setGagal(null);
    setGanti(false);
    if (input.current) input.current.value = '';
  };
  const tutup = () => {
    if (jalan) return;
    reset();
    onClose();
  };

  const baca = async (f: File) => {
    reset();
    const salah = cekJenisFile(f.name);
    if (salah) return setGagal(`${salah.judul}. ${salah.saran}`);
    try {
      const wb = bacaWorkbook(new Uint8Array(await f.arrayBuffer()));
      const nama = wb.SheetNames.find((n) => n.toLowerCase() === 'ss') ?? wb.SheetNames.find((n) => n.toLowerCase() !== 'petunjuk') ?? wb.SheetNames[0];
      const h = bacaFileSs(wb.Sheets[nama], { channel, produk: daftarProduk, master: raw.master });
      setFile(f.name);
      if (h.kolomHilang.length) return setGagal(`Kolom ${h.kolomHilang.join(', ')} tidak ditemukan. Pakai tombol "Template" supaya formatnya pasti cocok.`);
      if (!h.totalBaris) return setGagal('Tidak ada baris data di file. Pastikan data ada di bawah baris judul kolom.');
      setHasil(h);
    } catch (e) {
      const p = pesanBacaFile(e);
      setGagal(`${p.judul}. ${p.saran}`);
    }
  };

  const unduhTemplate = () => {
    const toko = raw.master.filter((m) => (m.channel === 'MT' ? 'MT' : 'GT') === channel).slice(0, 2);
    const sku = daftarProduk.slice(0, 2);
    const contoh = toko.flatMap((t) => sku.map((p, i) => ({ tanggal: todayJakarta(), kode_toko: t.kode_toko, nama_toko: t.nama_toko, kode_sku: p.kode_sku, qty: (i + 1) * 3, nilai: (i + 1) * 3 * p.harga })));
    XLSX.writeFile(templateSs(channel, contoh), `Template_SS_${channel}.xlsx`);
  };
  const unduhError = () => {
    if (!hasil) return;
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(hasil.error.map((e) => ({ 'Baris di file': e.baris, Masalah: e.alasan }))), 'Perlu_Diperbaiki');
    XLSX.writeFile(wb, `SS_${channel}_perlu_diperbaiki.xlsx`);
  };

  const simpan = async () => {
    if (!hasil?.rows.length || jalan) return;
    setJalan(true);
    setGagal(null);
    try {
      const r = await simpanSs(channel, hasil.rows, ganti);
      toast(`Secondary Sales ${channel} tersimpan: ${r.jumlah.toLocaleString('id-ID')} baris`);
      reset();
      onClose();
      onSelesai(r.bulan);
    } catch (e) {
      setGagal(`Gagal menyimpan: ${e instanceof Error ? e.message : String(e)}. Data lama tidak berubah; coba lagi.`);
    } finally {
      setJalan(false);
    }
  };

  const periode = hasil?.bulan.map(formatBulan).join(', ');
  return (
    <Sheet
      open={open}
      onClose={tutup}
      title={`Upload Secondary Sales ${channel} (SDR37)`}
      footer={
        hasil ? (
          <Button block size="lg" onClick={() => void simpan()} disabled={!hasil.rows.length || jalan}>
            {jalan ? 'Menyimpan…' : `Simpan ${hasil.rows.length.toLocaleString('id-ID')} baris · ${formatRupiah(hasil.total)}`}
          </Button>
        ) : undefined
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-slate-600">
          Kolom: tanggal, kode_toko / nama_toko, kode_sku, qty, satuan, nilai. Bila nilai kosong, dihitung dari qty × harga SKU di aplikasi. Upload ulang menimpa baris dengan tanggal, toko, dan SKU yang sama.
        </p>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={unduhTemplate}>
            <Download size={16} /> Template
          </Button>
          <Button onClick={() => input.current?.click()} disabled={jalan}>
            <Upload size={16} /> Pilih file
          </Button>
          <input
            ref={input}
            type="file"
            accept=".xlsx,.xlsm,.xls,.csv,.ods"
            className="sr-only"
            aria-label="File Secondary Sales"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void baca(f);
            }}
          />
        </div>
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
              <span className="shrink-0 text-xs text-slate-500">{hasil.totalBaris.toLocaleString('id-ID')} baris</span>
            </div>
            <dl className="space-y-1 text-sm">
              {(
                [
                  ['Periode', periode || '–'],
                  ['Toko', new Set(hasil.rows.map((r) => r.kode_toko)).size.toLocaleString('id-ID')],
                  ['Total nilai', formatRupiah(hasil.total)],
                  ...(hasil.digabung ? [['Baris kembar dijumlahkan', hasil.digabung.toLocaleString('id-ID')]] : []),
                ] as [string, string][]
              ).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3">
                  <dt className="text-slate-500">{k}</dt>
                  <dd className="text-right font-medium tabular text-slate-900">{v}</dd>
                </div>
              ))}
            </dl>
            {hasil.dariHarga > 0 && (
              <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">
                {hasil.dariHarga.toLocaleString('id-ID')} baris tanpa nilai di file, dihitung dari harga SKU di aplikasi. Hasilnya bisa berbeda dari SDR37.
              </p>
            )}
            {hasil.error.length > 0 && (
              <div className="rounded-xl bg-red-50/70 p-3 text-xs text-slate-700">
                <p className="font-medium text-red-800">{hasil.error.length.toLocaleString('id-ID')} baris tidak ikut (perlu diperbaiki)</p>
                <ul className="mt-1 max-h-32 space-y-0.5 overflow-auto">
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
            {hasil.rows.length > 0 && (
              <label className="flex cursor-pointer items-start gap-2 text-sm text-slate-700">
                <input type="checkbox" className="mt-0.5 h-4 w-4 accent-red-600" checked={ganti} onChange={(e) => setGanti(e.target.checked)} />
                <span>
                  Ganti semua data SS {channel} bulan {periode}. Data bulan itu yang tidak ada di file ini akan dihapus.
                </span>
              </label>
            )}
          </>
        )}
      </div>
    </Sheet>
  );
}
