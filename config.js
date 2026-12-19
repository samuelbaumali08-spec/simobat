/* ==========================================================
   SIMOBAT — Konfigurasi (aman ikut di-commit ke GitHub)
   ========================================================== */
window.SIMOBAT_CONFIG = {
  /* URL Firebase Realtime Database, tanpa garis miring di akhir.
     Kosongkan = MODE LOKAL (data hanya di browser perangkat itu).
     Isi       = MODE ONLINE (data & foto obat tersinkron di semua perangkat).
     Contoh: "https://simobat-uks-default-rtdb.asia-southeast1.firebasedatabase.app" */
  databaseURL: "https://simobat-18cf3-default-rtdb.asia-southeast1.firebasedatabase.app",

  /* Hash SHA-256 kode akses petugas. Bawaan = hash dari "UKS-2026".
     GANTI sebelum dipakai: buka SIMOBAT, tekan F12 > Console, ketik
        hashCode("kode-rahasia-baru")
     lalu tempel hasilnya di bawah ini. */
  adminCodeHash: "90e3008da9af3bf2fd5ecdc9cab02a550095ec5a81ecb87bae234e670c5167db",
};
