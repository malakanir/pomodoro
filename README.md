# Pomodoro — Timer Fokus & Istirahat

Timer Pomodoro statis yang berjalan sepenuhnya di browser. Tanpa framework, tanpa build step, tanpa dependensi, tanpa akun.

**Situs live:** https://malakanir.github.io/pomodoro/

**Demo lokal:** buka `index.html` di browser, atau jalankan server statis apa pun di folder ini.

## Fitur

- Siklus **Fokus → Istirahat singkat → Istirahat panjang** (bawaan 25 / 5 / 15 menit, istirahat panjang tiap 4 ronde).
- Jam besar bergaya editorial dengan penggaris waktu di bawahnya yang menyusut mengikuti sisa waktu.
- Penunjuk ronde, kolom sesi sekarang, tombol **Mulai/Jeda**, **Ulangi**, dan **Lewati** (ronde fokus yang dilewati tidak dihitung).
- Pengaturan durasi fokus, istirahat singkat, istirahat panjang, jumlah ronde per siklus, mulai otomatis, dan bunyi bel.
- Statistik **hari ini** (jumlah pomodoro & menit fokus) dan grafik batang **7 hari terakhir**; riwayat tersimpan di `localStorage`.
- Tema terang/gelap dengan preferensi awal mengikuti sistem.
- Pintasan keyboard: `Spasi` mulai/jeda, `R` ulangi fase, `S` lewati fase.
- Bunyi bel lembut (Web Audio) dan layar tetap menyala selama timer berjalan (Wake Lock API bila didukung).
- Aksesibel: peran tab, `aria-live` untuk pengumuman, fokus terlihat, dan menghormati `prefers-reduced-motion`.

## Struktur

```
pomodoro/
├── index.html       halaman + dialog pengaturan
├── styles.css       tampilan & tema (CSS custom properties)
├── timer.js         logika murni (tanpa DOM), dipakai browser & Node
├── app.js           perekat DOM, timer, audio, localStorage
├── favicon.svg
├── fonts/Archivo-OFL.txt  lisensi Archivo (teksnya di-inline ke styles.css)
├── .nojekyll        agar GitHub Pages menyajikan berkas apa adanya
└── tests/
    └── timer.test.js  tes logika murni (node --test)
```

## Pengembangan & pengujian

```bash
# dari folder pomodoro/
node --test tests/
```

Tidak ada `package.json` atau instalasi yang diperlukan. `node --test` memakai test runner bawaan Node (≥ 18).

## Deploy ke GitHub Pages

Semua path bersifat relatif, jadi situs bekerja baik di domain pengguna (`https://<user>.github.io/`) maupun halaman proyek (`https://<user>.github.io/<repo>/`).

Folder ini sudah dilengkapi workflow GitHub Actions [`.github/workflows/pages.yml`](.github/workflows/pages.yml) yang otomatis men-deploy situs statis setiap push ke branch `main`.

1. Buat repositori publik di GitHub dan dorong folder ini ke sana (branch `main`).
2. Buka **Settings → Pages** → **Build and deployment** → pilih **GitHub Actions** sebagai Source.
3. Workflow **Deploy ke GitHub Pages** akan berjalan otomatis dan situs tersedia di `https://<user>.github.io/<repo>/`.

Jika nanti ingin domain kustom, tambahkan CNAME `domain → <user>.github.io` di DNS lalu isi **Custom domain** di pengaturan Pages yang sama.

## Catatan teknis

- Timer memakai stempel waktu absolut (`Date.now()`), jadi hitungan tetap akurat saat tab tidak aktif atau perangkat tidur.
- Data hanya disimpan di perangkat lewat kunci `pomodoro.settings.v1`, `pomodoro.history.v1`, dan `pomodoro.theme`.
- `timer.js` memakai pola UMD sederhana: menjadi `window.PomodoroCore` di browser dan `module.exports` di Node.
