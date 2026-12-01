# Deploy ke Cloudflare Workers

Satu Worker melayani aplikasi (folder `dist/`) dan API `/api/*` ([worker/index.ts](../worker/index.ts), handler sama dengan Netlify). **Database tetap Neon yang sama**, jadi data di database tidak dipindahkan.

## Syarat

- **Workers Paid** (US$5/bulan, [harga](https://developers.cloudflare.com/workers/platform/pricing/)). Plan gratis membatasi CPU 10 ms per request ([batas](https://developers.cloudflare.com/workers/platform/limits)); hashing password (scrypt) saat login jauh lebih berat.
- Akses ke repo GitHub, project Neon, dan nilai env yang sekarang dipakai di Netlify.

## 1. Amankan data dulu

Di Neon, buat **dua branch** dari branch utama:

- `cadangan-sebelum-cloudflare`: jangan dipakai apa pun, hanya cadangan.
- `uji-cloudflare`: untuk mencoba Worker.

## 2. Buat Worker (auto deploy dari GitHub)

1. Cloudflare Dashboard → **Workers & Pages** → **Create** → **Import a repository**.
2. Nama Worker: `sales-poc` (harus sama dengan `name` di [wrangler.jsonc](../wrangler.jsonc)).
3. Build command: `npm run build`. Deploy command: `npx wrangler deploy`.

4. **Settings → Build → Branch control**: set **Production branch** ke `cloudflare`. Kode untuk Cloudflare ada di branch itu; `main` (dipakai Netlify) tidak disentuh.

Setelah itu setiap push ke branch `cloudflare` otomatis build dan deploy.

> **Database dipakai bersama.** Selama Netlify masih jalan dari `main`, jangan upload **PJP mingguan** lewat Cloudflare ke database asli: versi di Netlify belum mengenal baris mingguan, sehingga rute di sana kosong. Upload percobaan hanya ke branch Neon `uji-cloudflare`.

## 3. Isi env

Worker → **Settings** → **Variables and Secrets** → Add, pilih tipe **Secret**. Secret tetap tersimpan walau di-deploy ulang.

| Nama | Isi |
|---|---|
| `DATABASE_URL` | Connection string Neon **pooled**. Saat uji: branch `uji-cloudflare` |
| `SUPERADMIN_EMAIL` | Sama persis dengan di Netlify |
| `SUPERADMIN_PASSWORD` | Sama persis dengan di Netlify |

- Isi di **Variables and Secrets** milik Worker, bukan di *Build variables* (itu hanya dipakai saat build).
- **Jangan buat `STORE`.** `STORE=memory` membuat data hanya di memori dan hilang.
- `NETLIFY_DATABASE_URL` tidak perlu.
- Jangan menulis nilai rahasia di `wrangler.jsonc` atau di repo.
- Password Super Admin yang sudah diganti dari dalam aplikasi tidak ditimpa env. Kalau belum pernah diganti, ia mengikuti nilai env, jadi nilainya harus sama.

## 4. Uji (masih dengan database uji)

Di alamat `*.workers.dev`:

- [ ] Buka `/api/data/meta` setelah login: jenis data, versi, dan jumlah sama dengan Netlify.
- [ ] Refresh langsung di `/admin` dan `/sales` (tidak 404).
- [ ] Login admin dan login sales (kode + PIN).
- [ ] Upload satu file, kirim satu PO, lalu cek muncul di dashboard.
- [ ] Tidak ada **Error 1102** di Workers → Logs.

## 5. Pindah ke database asli

**Data di HP terikat ke alamat web.** Kalau alamat berubah (mis. `*.netlify.app` → `*.workers.dev`), data yang tersimpan di HP tidak ikut pindah. Sebelum pindah, setiap sales harus:

1. Online di alamat lama sampai tidak ada aktivitas yang **belum terkirim**.
2. **Submit keranjang PO MT** yang masih berisi. Keranjang hanya ada di HP itu.
3. Login ulang di alamat baru.

Kalau memakai domain sendiri yang alamatnya tetap sama, data di HP tetap ada.

Lalu:

1. Ganti secret `DATABASE_URL` ke database asli.
2. Bandingkan `/api/data/meta` dan jumlah PO serta kunjungan di dashboard antara alamat lama dan baru.
3. Pindahkan semua pengguna sekaligus supaya tidak ada yang memakai versi berbeda.
4. Biarkan Netlify hidup beberapa hari sebagai cadangan, baru matikan. **Jangan hapus project Neon.**

**Jangan** menekan "Reset ke data dummy" atau "Reset aktivitas", dan jangan menjalankan `npm run seed -- --force` ke database asli.

## Kalau harus kembali ke Netlify

`netlify.toml` dan `netlify/functions/` masih ada dan memakai database yang sama. Arahkan pengguna kembali ke alamat lama. Aturan data di HP pada langkah 5 juga berlaku untuk perpindahan balik.

## Lokal

- `npm run dev`: seperti biasa (membaca `.env`).
- `npm run dev:cf`: menjalankan Worker lokal. Wrangler membaca `.dev.vars`; **kalau file itu tidak ada, `.env` yang dibaca** (bisa tersambung ke database asli). Untuk uji aman, buat `.dev.vars` berisi `STORE=memory`, `SUPERADMIN_EMAIL`, dan `SUPERADMIN_PASSWORD` percobaan.
- `npm run deploy`: deploy manual dari laptop.
