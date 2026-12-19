# SIMOBAT — Sistem Informasi Manajemen Stok Obat (UKS)

Website HTML + CSS + JavaScript murni (tanpa build). Bisa dijalankan lokal atau di-hosting gratis lewat **GitHub Pages**.

## Isi folder
| File | Fungsi |
|---|---|
| `index.html`, `style.css`, `script.js` | Aplikasi utama (mahasiswa + panel petugas) |
| `qr.js`, `qr-decode.js` | Pembuat dan **pembaca** QR Code offline (tanpa internet/CDN) |
| `scan.html` | Halaman pemindai untuk HP (kamera HP → dashboard komputer) |
| `config.js` | Pengaturan: alamat database online & hash kode akses |

## Dua mode penyimpanan
- **Mode lokal** (`databaseURL` kosong): data hanya di browser perangkat itu. Cocok untuk uji coba.
- **Mode online** (`databaseURL` diisi): data obat, foto obat, transaksi, dan laporan disimpan di **Firebase Realtime Database**. Perubahan petugas langsung terlihat di semua perangkat, dan **tidak hilang** saat kode di GitHub di-push ulang (GitHub hanya menyimpan kode, database ada di Firebase).

## Langkah: GitHub + data online
1. **Firebase:** buka console.firebase.google.com → *Add project* → menu *Build → Realtime Database → Create database* (pilih lokasi `asia-southeast1`, mulai dengan *test mode*).
2. Tab **Rules**, isi lalu *Publish*:
   ```json
   { "rules": { "simobat": { ".read": true, ".write": true },
                "simobat_img": { ".read": true, ".write": true },
                "simobat_scan": { ".read": true, ".write": true } } }
   ```
3. Salin **URL database** (mis. `https://nama-proyek-default-rtdb.asia-southeast1.firebasedatabase.app`) ke `databaseURL` di `config.js`.
4. **Ganti kode akses petugas:** buka SIMOBAT → F12 → Console → ketik `hashCode("kode-baru-anda")` → tempel hasilnya ke `adminCodeHash` di `config.js`. (Kode bawaan `UKS-2026` hanya untuk uji.)
5. Upload semua file ke repository GitHub → *Settings → Pages* → Source: branch `main`, folder `/ (root)`. Alamat `https://username.github.io/nama-repo/` siap dipakai.
6. Pertama kali dibuka, data awal otomatis dibuat di Firebase. Setelah itu semua perubahan disimpan di sana.

## Kamera HP sebagai pemindai
Di komputer: **Dashboard → Pakai Kamera HP** → pindai QR sambungan dengan HP → tekan *Mulai Kamera* → arahkan ke QR mahasiswa. Hasil muncul otomatis di dashboard komputer, petugas tinggal menekan **Serahkan Obat**.
Tampilan kamera HP **ditayangkan langsung** (± 2 gambar/detik) ke kotak pemindai di dashboard komputer, jadi petugas bisa melihat apa yang dilihat kamera HP.
Syarat: mode online aktif, aplikasi dibuka lewat **HTTPS** (GitHub Pages), HP dan komputer punya internet. Alternatif: buka SIMOBAT langsung di HP petugas dan masuk dengan kode akses.
Pembaca QR sudah ada di dalam aplikasi (`qr-decode.js`), sehingga kamera berfungsi di Chrome, Edge, Safari, dan Firefox tanpa internet tambahan. Isi QR sengaja singkat (kode pesanan saja) agar mudah terbaca kamera.

## Alur penggunaan
- **Mahasiswa:** isi identitas → katalog (stok tampil) → pilih obat → jumlah → *Pesan & Buat Kode QR* → tunjukkan ke petugas. **Pesanan Saya** menampilkan ulang QR. **Saran Obat** mengirim usulan.
- **Petugas:** ikon perisai → kode akses → Dashboard → pindai QR → cek data → **Serahkan Obat**.
- Stok ditahan saat memesan dan baru berkurang saat diserahkan. Batch yang paling cepat kedaluwarsa dipakai lebih dulu (FEFO).

## Menu panel petugas
Dashboard (statistik, pemindai, antrean, tabel urut abjad/status) · Data Obat (tambah obat, unggah/ganti gambar) · Obat Masuk & Batch (satu data, urut terlama) · Obat Keluar (per hari: transaksi/kedaluwarsa/manual) · Laporan Persediaan (urut abjad, CSV, cetak, **Cadangkan/Pulihkan JSON**) · Riwayat Transaksi (per hari) · Saran Obat.

## Catatan keamanan & batasan
- Aturan Firebase di atas terbuka (siapa pun yang tahu URL bisa menulis) dan kode akses diperiksa di sisi browser. Ini cukup untuk demo/tugas, **belum untuk data sensitif**. Untuk produksi, tambahkan Firebase Authentication dan aturan yang membatasi penulisan ke akun petugas.
- Jika dua petugas mengubah record yang sama bersamaan, perubahan terakhir yang berlaku.
- Gunakan **Cadangkan Data** secara berkala sebagai arsip.
- Pemindai kamera memakai `BarcodeDetector` (Chrome/Edge); browser lain memuat `jsQR` dari CDN (butuh internet).
- Informasi obat bersifat edukatif; validasi isi katalog bersama tenaga kesehatan.
