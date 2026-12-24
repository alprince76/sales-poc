/** Kode principal MT (dari daftar user). Nama dicocokkan tanpa beda huruf besar/kecil & spasi ganda. */
const DAFTAR: [string, string][] = [
  ['11', 'CP Sari Husada (SH)'],
  ['12', 'CP Nutricia (NIS)'],
  ['13', 'CP Wyeth Ind (Wyeth)'],
  ['1E', 'CP KOPI KENANGAN'],
  ['1J', 'CP Mars Indonesia'],
  ['1P', 'CP Yupi'],
  ['1R', 'CP Galenium. PL'],
  ['1Z', 'CP Colgate PI'],
  ['28', 'CP MADU URAY'],
  ['2H', 'CP YOONA'],
  ['2I', 'CP HEONZ'],
  ['2K', 'CP SFI'],
  ['2L', 'CP QUEEN FOOD'],
  ['2M', 'CP MAHORAHORA'],
  ['2O', 'CP SIUMANG'],
  ['2Q', 'CP GMD SNACK'],
  ['2R', 'CP NOOLIE'],
  ['2S', 'CP MILKIS'],
  ['2T', 'CP PURINA'],
  ['2U', 'CP Sour Sally'],
  ['2V', 'CP MAMIKO'],
  ['2W', 'CP KELLOGG'],
  ['2X', 'CP PRINGLES'],
  ['2Y', 'CP FUMAKILLA'],
  ['2Z', 'CP HAAGEN DAZS'],
  ['3A', 'CP Benfood'],
  ['67', 'CP Quaker Indonesia'],
  ['74', 'CP BEBELAC (NIS)'],
  ['75', 'CP BELIBIS'],
  ['76', 'CP EAST JAVA & CO'],
  ['82', 'CP YOKE'],
  ['83', 'CP HUKI'],
  ['87', 'CP EMINA'],
  ['89', 'CP MB'],
  ['91', 'CP TILAPIA'],
];

const kunci = (nama: string) => nama.trim().toUpperCase().replace(/\s+/g, ' ');
export const KODE_PRINCIPAL: ReadonlyMap<string, string> = new Map(DAFTAR.map(([k, n]) => [kunci(n), k]));

export function kodePrincipal(nama: string | null | undefined): string | null {
  return KODE_PRINCIPAL.get(kunci(String(nama ?? ''))) ?? null;
}

/** Urut berdasarkan kode (teks biasa: 11, 12, 1E, …, 2Z, 3A, 67); tanpa kode di bawah, urut nama. */
export function bandingPrincipal(a: string, b: string): number {
  const ka = kodePrincipal(a);
  const kb = kodePrincipal(b);
  if (ka && kb) return ka < kb ? -1 : ka > kb ? 1 : a.localeCompare(b);
  if (ka || kb) return ka ? -1 : 1;
  return a.localeCompare(b);
}
