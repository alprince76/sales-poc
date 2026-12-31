/** Ringkasan & warning setelah upload (US-A1, US-A2). Pure. */
import { normKode } from './billing';
import { kunciGroup, normDivisi } from './target';
import { todayJakarta } from './dates';
import { barisMingguan, mingguKe } from './pjp';
import { kunciBaris } from './jenisData';
import type { TipeData } from './parse';
import type { DataSet, Kunjungan, MasterToko } from './types';

export interface RingkasanUpload {
  baris: { label: string; nilai: string }[];
  warning: string[];
}

function kodeTidakAda(kode: Iterable<string>, ada: Set<string>): string[] {
  const out = new Set<string>();
  for (const k of kode) if (!ada.has(normKode(k))) out.add(normKode(k));
  return [...out].sort();
}

function contoh(list: string[]): string {
  return list.slice(0, 5).join(', ') + (list.length > 5 ? `, … (+${list.length - 5})` : '');
}

/** `data` = dataset SETELAH tipe ini diganti dengan baris baru. */
export function ringkasUpload(
  tipe: TipeData,
  data: DataSet,
  fmt: { rupiah: (n: number) => string; tanggal: (d: string) => string },
): RingkasanUpload {
  const masterKode = new Set(data.master.map((m) => normKode(m.kode_toko)));
  const roviKode = new Set(data.rovi.map((f) => normKode(f.kode_toko)));
  const warning: string[] = [];

  if (tipe === 'rovi') {
    const total = data.rovi.reduce((s, f) => s + f.sisa_tagihan, 0);
    if (data.master.length) {
      const hilang = kodeTidakAda(roviKode, masterKode);
      if (hilang.length) warning.push(`${hilang.length} toko di ROVI tidak ditemukan di Master Toko: ${contoh(hilang)}`);
    }
    return {
      baris: [
        { label: 'Faktur', nilai: data.rovi.length.toLocaleString('id-ID') },
        { label: 'Toko', nilai: roviKode.size.toLocaleString('id-ID') },
        { label: 'Total outstanding', nilai: fmt.rupiah(total) },
      ],
      warning,
    };
  }

  if (tipe === 'pjp') {
    const sales = new Set(data.pjp.map((p) => normKode(p.kode_salesman)));
    const tgl = data.pjp.map((p) => p.tanggal_kunjungan).filter(Boolean).sort();
    const mingguan = data.pjp.filter(barisMingguan).length;
    const hariIni = todayJakarta();
    if (mingguan && tgl.length)
      warning.push(`PJP berisi ${mingguan} baris mingguan dan ${tgl.length} baris bertanggal; keduanya digabung di rute. Untuk beralih penuh ke mingguan, upload dengan "Ganti semua".`);
    const pjpKode = data.pjp.map((p) => p.kode_toko);
    const tidakDiRovi = kodeTidakAda(pjpKode, roviKode);
    if (tidakDiRovi.length)
      warning.push(
        `${tidakDiRovi.length} toko tidak ditemukan di data ROVI (akan tampil "Tidak ada tagihan"): ${contoh(tidakDiRovi)}`,
      );
    if (data.master.length) {
      const tidakDiMaster = kodeTidakAda(pjpKode, masterKode);
      if (tidakDiMaster.length)
        warning.push(`${tidakDiMaster.length} toko di PJP tidak ditemukan di Master Toko: ${contoh(tidakDiMaster)}`);
    }
    return {
      baris: [
        { label: 'Salesman', nilai: String(sales.size) },
        {
          label: 'Rentang tanggal',
          nilai: tgl.length ? `${fmt.tanggal(tgl[0])} – ${fmt.tanggal(tgl[tgl.length - 1])}` : '–',
        },
        { label: 'Kunjungan', nilai: data.pjp.length.toLocaleString('id-ID') },
        ...(mingguan ? [{ label: 'Hari ini', nilai: `${fmt.tanggal(hariIni)} = Minggu ${mingguKe(hariIni)}` }] : []),
      ],
      warning,
    };
  }

  if (tipe === 'produk') {
    const divisi = new Set(data.produk.map((p) => p.divisi));
    const ruleKode = new Set(data.rules.map((r) => normKode(r.kode_sku)));
    const tanpaRule = data.produk.filter((p) => !ruleKode.has(normKode(p.kode_sku))).map((p) => p.kode_sku);
    if (data.rules.length && tanpaRule.length)
      warning.push(`${tanpaRule.length} SKU belum punya Order Rules (MOQ dianggap 1): ${contoh(tanpaRule)}`);
    return {
      baris: [
        { label: 'SKU', nilai: data.produk.length.toLocaleString('id-ID') },
        { label: 'Divisi', nilai: [...divisi].join(', ') || '–' },
      ],
      warning,
    };
  }

  if (tipe === 'rules') {
    const produkKode = new Set(data.produk.map((p) => normKode(p.kode_sku)));
    const asing = data.rules.filter((r) => !produkKode.has(normKode(r.kode_sku))).map((r) => r.kode_sku);
    if (data.produk.length && asing.length) warning.push(`${asing.length} SKU di Order Rules tidak ada di Master SKU: ${contoh(asing)}`);
    return { baris: [{ label: 'Aturan SKU', nilai: data.rules.length.toLocaleString('id-ID') }], warning };
  }

  if (tipe === 'histori') {
    const tgl = data.histori.map((h) => h.tanggal_po).sort();
    const toko = new Set(data.histori.map((h) => normKode(h.kode_toko)));
    if (data.master.length) {
      const hilang = kodeTidakAda(toko, masterKode);
      if (hilang.length) warning.push(`${hilang.length} toko di Histori tidak ditemukan di Master Toko: ${contoh(hilang)}`);
    }
    return {
      baris: [
        { label: 'Baris histori', nilai: data.histori.length.toLocaleString('id-ID') },
        { label: 'Toko', nilai: toko.size.toLocaleString('id-ID') },
        { label: 'Rentang', nilai: tgl.length ? `${fmt.tanggal(tgl[0])} – ${fmt.tanggal(tgl[tgl.length - 1])}` : '–' },
      ],
      warning,
    };
  }

  if (tipe === 'price' || tipe === 'priceexcl') {
    const rows = data[tipe];
    const nama = tipe === 'price' ? 'Price List' : 'Price List excl. PPN';
    const produkKode = new Set(data.produk.map((p) => normKode(p.kode_sku)));
    const asing = [...new Set(rows.filter((r) => !produkKode.has(normKode(r.kode_sku))).map((r) => r.kode_sku))];
    if (data.produk.length && asing.length) warning.push(`${asing.length} SKU di ${nama} tidak ada di Master SKU: ${contoh(asing)}`);
    const ch = (c?: string) => rows.filter((r) => (r.channel ?? '') === c).length.toLocaleString('id-ID');
    return {
      baris: [
        { label: 'Harga GT', nilai: ch('GT') },
        { label: 'Harga MT', nilai: ch('MT') },
        { label: 'Semua channel', nilai: ch('') },
      ],
      warning,
    };
  }

  if (tipe === 'branch') {
    const sales = new Set(data.master.map((m) => normKode(m.kode_salesman)));
    const asing = [...new Set(data.branch.filter((b) => !sales.has(normKode(b.kode_salesman))).map((b) => b.kode_salesman))];
    if (data.master.length && asing.length) warning.push(`${asing.length} salesman di Data Branch tidak ada di Store: ${contoh(asing)}`);
    return {
      baris: [
        { label: 'Branch', nilai: new Set(data.branch.map((b) => b.kode_branch)).size.toLocaleString('id-ID') },
        { label: 'Salesman', nilai: data.branch.length.toLocaleString('id-ID') },
      ],
      warning,
    };
  }

  if (tipe === 'isikarton') {
    const produkKode = new Set(data.produk.map((p) => normKode(p.kode_sku)));
    const asing = kodeTidakAda(data.isikarton.map((x) => x.kode_sku), produkKode);
    if (data.produk.length && asing.length) warning.push(`${asing.length} SKU di Data Isi Karton tidak ada di Master SKU: ${contoh(asing)}`);
    return { baris: [{ label: 'SKU', nilai: data.isikarton.length.toLocaleString('id-ID') }], warning };
  }

  if (tipe === 'sr') {
    const principal = new Set(data.produk.map((p) => normDivisi(p.divisi)));
    const asing = [...new Set(data.sr.filter((x) => !principal.has(normDivisi(x.principal))).map((x) => x.principal))];
    if (data.produk.length && asing.length) warning.push(`${asing.length} principal di Data SR tidak ada di Master SKU (cek ejaan): ${contoh(asing)}`);
    const sales = new Set(data.sr.map((x) => normKode(x.kode_salesman || x.salesman || '')));
    return {
      baris: [
        { label: 'SR', nilai: new Set(data.sr.map((x) => x.nama_sr)).size.toLocaleString('id-ID') },
        { label: 'Salesman', nilai: sales.size.toLocaleString('id-ID') },
        { label: 'Principal', nilai: new Set(data.sr.map((x) => normDivisi(x.principal))).size.toLocaleString('id-ID') },
      ],
      warning,
    };
  }

  if (tipe === 'statuspo') {
    const tolak = data.statuspo.filter((x) => x.order_rejection || x.pod_rejection).length;
    const tgl = data.statuspo.map((x) => x.tanggal).sort();
    return {
      baris: [
        { label: 'Baris', nilai: data.statuspo.length.toLocaleString('id-ID') },
        { label: 'Toko', nilai: new Set(data.statuspo.map((x) => x.kode_toko)).size.toLocaleString('id-ID') },
        { label: 'Baris ditolak', nilai: tolak.toLocaleString('id-ID') },
        { label: 'Tanggal', nilai: tgl.length ? `${tgl[0]} s/d ${tgl[tgl.length - 1]}` : '–' },
      ],
      warning,
    };
  }

  if (tipe === 'msl') {
    const toko = new Set(data.msl.map((m) => normKode(m.kode_toko)));
    return {
      baris: [
        { label: 'Baris SKU Listed', nilai: data.msl.length.toLocaleString('id-ID') },
        { label: 'Toko', nilai: toko.size.toLocaleString('id-ID') },
        { label: 'Listed', nilai: data.msl.filter((m) => m.status_listed).length.toLocaleString('id-ID') },
      ],
      warning,
    };
  }

  if (tipe === 'avgorder') {
    const toko = new Set(data.avgorder.map((a) => normKode(a.kode_toko)));
    if (data.master.length) {
      const hilang = kodeTidakAda(toko, masterKode);
      if (hilang.length) warning.push(`${hilang.length} toko di Avg Order tidak ditemukan di Master Toko: ${contoh(hilang)}`);
    }
    const produkKode = new Set(data.produk.map((p) => normKode(p.kode_sku)));
    const asing = [...new Set(data.avgorder.filter((a) => !produkKode.has(normKode(a.kode_sku))).map((a) => a.kode_sku))];
    if (data.produk.length && asing.length) warning.push(`${asing.length} SKU di Avg Order tidak ada di Master SKU: ${contoh(asing)}`);
    return {
      baris: [
        { label: 'Baris Avg Order', nilai: data.avgorder.length.toLocaleString('id-ID') },
        { label: 'Toko', nilai: toko.size.toLocaleString('id-ID') },
      ],
      warning,
    };
  }

  if (tipe === 'target') {
    const tokoMT = data.master.filter((m) => m.channel === 'MT');
    const groupToko = new Set(tokoMT.map((m) => kunciGroup(m.cust_group)).filter(Boolean));
    const groups = [...new Map(data.target.map((t) => [kunciGroup(t.customer_group), t.customer_group])).entries()];
    if (tokoMT.length) {
      const asingGroup = groups.filter(([k]) => !groupToko.has(k)).map(([, nama]) => nama);
      if (asingGroup.length) warning.push(`${asingGroup.length} customer group tidak ada di Data Store MT: ${contoh(asingGroup)}`);
      const tanpaGroup = tokoMT.filter((m) => !kunciGroup(m.cust_group)).length;
      if (tanpaGroup) warning.push(`${tanpaGroup} toko MT belum punya customer group, jadi tidak melihat target`);
    }
    const produkKode = new Set(data.produk.map((p) => normKode(p.kode_sku)));
    const asing = [...new Set(data.target.filter((t) => !produkKode.has(normKode(t.kode_sku))).map((t) => t.kode_sku))];
    if (data.produk.length && asing.length) warning.push(`${asing.length} SKU di Target Sales tidak ada di Master SKU: ${contoh(asing)}`);
    return {
      baris: [
        { label: 'Baris target', nilai: data.target.length.toLocaleString('id-ID') },
        { label: 'Customer group', nilai: groups.length.toLocaleString('id-ID') },
        { label: 'Periode', nilai: [...new Set(data.target.map((t) => t.periode))].sort().join(', ') || '–' },
      ],
      warning,
    };
  }

  if (tipe === 'targetgt') {
    const salesGT = new Set(data.master.filter((m) => chOf(m) === 'GT').map((m) => normKode(m.kode_salesman)));
    const principal = new Set(data.produk.map((p) => normDivisi(p.divisi)));
    const asingSales = kodeTidakAda(data.targetgt.map((t) => t.kode_salesman), salesGT);
    if (data.master.length && asingSales.length) warning.push(`${asingSales.length} salesman tidak ada di Data Store GT: ${contoh(asingSales)}`);
    const asing = [...new Set(data.targetgt.filter((t) => !principal.has(normDivisi(t.divisi))).map((t) => t.divisi))];
    if (data.produk.length && asing.length) warning.push(`${asing.length} principal tidak ada di Master SKU, jadi pencapaiannya selalu 0: ${contoh(asing)}`);
    return {
      baris: [
        { label: 'Baris target', nilai: data.targetgt.length.toLocaleString('id-ID') },
        { label: 'Salesman', nilai: new Set(data.targetgt.map((t) => normKode(t.kode_salesman))).size.toLocaleString('id-ID') },
        { label: 'Periode', nilai: [...new Set(data.targetgt.map((t) => t.periode))].sort().join(', ') || '–' },
      ],
      warning,
    };
  }

  if (tipe === 'targettoko') {
    const toko = new Set(data.targettoko.map((t) => normKode(t.kode_toko)));
    const tokoMT = new Set(data.master.filter((m) => chOf(m) === 'MT').map((m) => normKode(m.kode_toko)));
    const asingToko = kodeTidakAda(toko, tokoMT);
    if (data.master.length && asingToko.length) warning.push(`${asingToko.length} toko tidak ada di Data Store MT: ${contoh(asingToko)}`);
    const asing = kodeTidakAda(data.targettoko.map((t) => t.kode_sku), new Set(data.produk.map((p) => normKode(p.kode_sku))));
    if (data.produk.length && asing.length) warning.push(`${asing.length} SKU di Target Toko tidak ada di Master SKU: ${contoh(asing)}`);
    return {
      baris: [
        { label: 'Baris target', nilai: data.targettoko.length.toLocaleString('id-ID') },
        { label: 'Toko', nilai: toko.size.toLocaleString('id-ID') },
        { label: 'Periode', nilai: [...new Set(data.targettoko.map((t) => t.periode))].sort().join(', ') || '–' },
      ],
      warning,
    };
  }

  const sales = new Set(data.master.map((m) => normKode(m.kode_salesman)));
  return {
    baris: [
      { label: 'Salesman', nilai: String(sales.size) },
      { label: 'Toko', nilai: masterKode.size.toLocaleString('id-ID') },
      // Toko MT boleh dipegang beberapa salesman: jumlah relasi bisa lebih banyak dari jumlah toko.
      ...(data.master.length !== masterKode.size ? [{ label: 'Relasi toko-salesman', nilai: data.master.length.toLocaleString('id-ID') }] : []),
    ],
    warning,
  };
}

// ── Upload per channel (Store GT/MT, PJP GT/MT). Server tetap menyimpan per jenis data. ──
export type ChannelUpload = 'GT' | 'MT';
const chOf = (m: { channel?: string }): ChannelUpload => (String(m.channel ?? '').trim().toUpperCase() === 'MT' ? 'MT' : 'GT');

/**
 * Ganti hanya toko channel `channel`; toko channel lain dipertahankan. Semua baris baru dipaksa ke `channel`.
 * `dobel` = baris di file dengan kunci yang sama (MT: toko + salesman) yang digabung jadi satu; yang terakhir dipakai.
 */
export function gabungMaster(lama: MasterToko[], baru: MasterToko[], channel: ChannelUpload): { rows: MasterToko[]; dipaksa: number; dobel: number } {
  let dipaksa = 0;
  const unik = new Map<string, MasterToko>();
  for (const m of baru) {
    if (m.channel !== undefined && chOf(m) !== channel) dipaksa++;
    const r = { ...m, channel };
    unik.set(kunciBaris('master', r as unknown as Record<string, unknown>) ?? String(unik.size), r);
  }
  return { rows: [...lama.filter((m) => chOf(m) !== channel), ...unik.values()], dipaksa, dobel: baru.length - unik.size };
}

/**
 * Ganti hanya kunjungan segmen `channel` (ditentukan dari channel toko di Master; toko tak dikenal = GT).
 * `diLuar` = baris baru yang tokonya di Master ber-channel lain / tidak ada.
 */
export function gabungPjp(lama: Kunjungan[], baru: Kunjungan[], channel: ChannelUpload, master: MasterToko[]): { rows: Kunjungan[]; diLuar: number } {
  const ch = new Map(master.map((m) => [normKode(m.kode_toko), chOf(m)]));
  const segmen = (k: Kunjungan) => ch.get(normKode(k.kode_toko)) ?? 'GT';
  const diLuar = baru.filter((k) => ch.get(normKode(k.kode_toko)) !== channel).length;
  return { rows: [...lama.filter((k) => segmen(k) !== channel), ...baru], diLuar };
}

/** Jumlah baris per segmen channel (untuk kartu upload). */
export function hitungSegmen(data: DataSet, tipe: 'master' | 'pjp', channel: ChannelUpload): number {
  if (tipe === 'master') return data.master.filter((m) => chOf(m) === channel).length;
  const ch = new Map(data.master.map((m) => [normKode(m.kode_toko), chOf(m)]));
  return data.pjp.filter((k) => (ch.get(normKode(k.kode_toko)) ?? 'GT') === channel).length;
}

// ── Upload "tambah & perbarui" (upsert): data lama tetap, kunci sama diganti isi file, kunci baru ditambah. ──
export interface HasilUpsert<T> {
  rows: T[];
  baru: number;
  diperbarui: number;
  /** Baris di file yang isinya sama persis dengan data lama. */
  sama: number;
  /** Baris lama yang tidak disentuh file. */
  tetap: number;
  /** Store: toko yang sebelumnya terdaftar di channel lain lalu dipindah ke channel kartu ini. */
  pindahChannel: number;
  /** Baris di file dengan kunci yang sama dengan baris sebelumnya di file itu (digabung jadi satu, yang terakhir dipakai). */
  gandaDalamFile: number;
  /** Store: baris ganda (kunci sama) di data lama yang dibersihkan. */
  duplikatLama: number;
}

/** Kunci upsert per tipe (null = tidak bisa digabung → baris selalu ditambah). Histori: toko + SKU + tanggal PO. */
export function kunciUpsert(tipe: TipeData, r: Record<string, unknown>): string | null {
  if (tipe === 'histori') return `${normKode(String(r.kode_toko ?? ''))}|${normKode(String(r.kode_sku ?? ''))}|${String(r.tanggal_po ?? '')}`;
  return kunciBaris(tipe, r);
}

const samaJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Gabungkan baris file ke data lama. Store GT/MT: baris file dipaksa ke channel kartu.
 * Urutan data lama dipertahankan; baris baru di belakang.
 */
export function gabungUpsert<T>(tipe: TipeData, lama0: readonly T[], file: readonly T[], channel?: ChannelUpload): HasilUpsert<T> {
  const masuk = (tipe === 'master' && channel ? file.map((m) => ({ ...(m as object), channel }) as T) : [...file]);
  const tokoDari = (r: T) => normKode(String((r as { kode_toko?: string }).kode_toko ?? ''));
  // Store: baris lama dengan kunci yang sama (sisa upload lama yang ganda) digabung jadi satu supaya tidak ada yang tertinggal.
  let lama = lama0;
  let duplikatLama = 0;
  if (tipe === 'master') {
    const lihat = new Set<string>();
    lama = lama0.filter((r) => {
      const k = kunciUpsert(tipe, r as Record<string, unknown>);
      if (k === null) return true;
      if (lihat.has(k)) {
        duplikatLama++;
        return false;
      }
      lihat.add(k);
      return true;
    });
  }
  const posLama = new Map<string, number>();
  const posLain = new Map<string, number>(); // Store: baris lama di channel lain (untuk toko yang dipindah channel)
  lama.forEach((r, i) => {
    const k = kunciUpsert(tipe, r as Record<string, unknown>);
    if (k !== null && !posLama.has(k)) posLama.set(k, i);
    if (tipe === 'master' && channel && chOf(r as { channel?: string }) !== channel && !posLain.has(tokoDari(r))) posLain.set(tokoDari(r), i);
  });
  const rows = [...lama];
  const disentuh = new Set<number>();
  const lihatFile = new Set<string>();
  let baru = 0;
  let diperbarui = 0;
  let sama = 0;
  let pindahChannel = 0;
  let gandaDalamFile = 0;
  for (const r of masuk) {
    const k = kunciUpsert(tipe, r as Record<string, unknown>);
    if (k !== null) {
      if (lihatFile.has(k)) gandaDalamFile++;
      lihatFile.add(k);
    }
    let i = k === null ? undefined : posLama.get(k);
    if (i === undefined && k !== null && tipe === 'master' && channel) {
      // Toko yang sebelumnya terdaftar di channel lain: baris lamanya digantikan (dipindah ke channel kartu ini).
      const p = posLain.get(tokoDari(r));
      if (p !== undefined) {
        i = p;
        posLain.delete(tokoDari(r));
        posLama.set(k, p);
        pindahChannel++;
      }
    }
    if (i === undefined) {
      rows.push(r);
      if (k !== null) posLama.set(k, rows.length - 1);
      baru++;
      continue;
    }
    if (samaJson(rows[i], r)) sama++;
    else {
      rows[i] = r;
      if (i < lama.length && !disentuh.has(i)) diperbarui++;
    }
    disentuh.add(i);
  }
  const tetap = lama.length - [...disentuh].filter((i) => i < lama.length).length;
  return { rows, baru, diperbarui, sama, tetap, pindahChannel, gandaDalamFile, duplikatLama };
}
