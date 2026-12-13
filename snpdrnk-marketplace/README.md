# SNPDRNK Marketplace

Katalog IMVU + Roblox dengan dashboard admin. Situs statis + 1 fungsi Vercel.

```
index.html      halaman katalog (admin: /#admin)
products.json   item manual (mis. Roblox) + cadangan data IMVU
bg.webp         gambar background (artwork SNAPDRUNK versi hitam)
api/imvu.js     mengambil produk IMVU otomatis (cache 30 menit)
vercel.json     header keamanan + batas waktu fungsi
```

## Pasang
1. Buat repo GitHub baru, upload semua isi folder ini (index.html harus ada di root repo).
2. Vercel > Add New > Project > import repo itu. Framework: **Other**. Build command dan output directory dikosongkan.
3. Vercel > Settings > Domains > tambah `marketplace.snpdrnkvirtual.online`, lalu buat record CNAME di DNS sesuai yang ditampilkan Vercel.
4. Tes `https://domainmu/api/imvu`. Kalau muncul daftar produk, otomatisasi jalan.

## Update
- **Produk IMVU baru**: otomatis, tidak perlu apa-apa.
- **Item manual / sembunyikan item**: buka `/#admin`, ubah, klik **Export JSON**, lalu ganti `products.json` di GitHub (buka file > ikon pensil > tempel > Commit). Vercel deploy otomatis dalam beberapa detik.

## Pengaturan (di bagian atas file)
- `api/imvu.js`: `KEYWORDS`, `CREATORS` (batasi ke ID kreator), `PAGES` (25 produk per halaman).
- `index.html`: `PASS` (passcode admin) dan link "Back to Home".

Catatan: passcode admin ada di kode halaman, jadi hanya pengaman ringan. Pengamanan sungguhan butuh backend.
