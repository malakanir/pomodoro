# Pomodoro — Timer Fokus & Istirahat

Timer Pomodoro statis yang berjalan sepenuhnya di browser. Tanpa framework, tanpa build step, tanpa dependensi, tanpa akun.

**Situs live:** https://pomodoro.malakanir.my.id/

**Demo lokal:** buka `index.html` di browser, atau jalankan server statis apa pun di folder ini.

## Fitur

- Siklus **Fokus → Istirahat singkat → Istirahat panjang** (bawaan 25 / 5 / 15 menit, istirahat panjang tiap 4 ronde).
- Jam besar bergaya editorial (Fraunces) dengan penggaris waktu di bawahnya yang menyusut mengikuti sisa waktu; aksen tomat di atas kertas gading, dengan tema gelap yang setara.
- Tampilan satu kolom tanpa kartu: hanya jam, penunjuk ronde, dan kontrol utama.
- Penunjuk ronde, kolom sesi sekarang, tombol **Mulai/Jeda**, **Ulangi**, dan **Lewati** (ronde fokus yang dilewati tidak dihitung).
- Pengaturan durasi fokus, istirahat singkat, istirahat panjang, jumlah ronde per siklus, mulai otomatis, dan bunyi bel.
- Tema terang/gelap dengan preferensi awal mengikuti sistem.
- Pintasan keyboard: `Spasi` mulai/jeda, `R` ulangi fase, `S` lewati fase.
- Bunyi bel lembut (Web Audio) dan layar tetap menyala selama timer berjalan (Wake Lock API bila didukung).
- Aksesibel: peran tab, `aria-live` untuk pengumuman, fokus terlihat, dan menghormati `prefers-reduced-motion`.

## Catatan desain

Arah visual: **Studio tenang**, alat meja kerja analog-modern untuk satu orang yang sedang fokus.
Dial: **ENERGY 1 / RHYTHM 1 / MOTION 1** (satu komposisi tenang dengan gerak seperlunya).

- **Warna** kertas gading `#f3ecdf`, tinta hangat `#221b14`, satu aksen tomat `#c4452b`; aksen hanya muncul di jam, tombol utama, dan penanda sesi aktif. Tema gelap memakai logika yang sama di atas `#17130f`.
- **Tipografi** Fraunces (serif editorial) untuk jam dan judul agar terasa seperti alat cetak; Instrument Sans untuk kontrol dan teks kecil. Keduanya di-host sendiri di `fonts/` agar tidak ada permintaan ke pihak ketiga.
- **Tata letak** satu kolom terpusat (maks. 640 px) tanpa kartu: jam besar adalah satu-satunya titik fokus, penggaris waktu di bawahnya lebih mudah dibaca sekilas daripada cincin progres. Statistik harian sengaja tidak ditampilkan agar layar hanya berisi timer, kontrol, dan penjelasan singkat.
- **Gerak** hanya transisi hover/fokus dan perubahan status fungsional (misalnya penggaris yang menyusut selama hitungan berjalan); semuanya menghormati `prefers-reduced-motion`.
- **Ikon** SVG inline bergaris 1,8 px yang konsisten dengan bobot teks; tidak memakai set ikon pihak ketiga.
- **Kontras** pasangan teks utama dan kontrol sudah diukur dengan rumus luminansi relatif dan memenuhi ambang WCAG AA.

## Struktur

```
pomodoro/
├── index.html       halaman + dialog pengaturan
├── styles.css       tampilan & tema (CSS custom properties)
├── timer.js         logika murni (tanpa DOM), dipakai browser & Node
├── app.js           perekat DOM, timer, audio, localStorage
├── favicon.svg
├── fonts/                 Fraunces + Instrument Sans (woff2, self-hosted) beserta lisensi OFL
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

Situs live berjalan di GitHub Pages dengan domain kustom Cloudflare: **https://pomodoro.malakanir.my.id/**.

Semua path bersifat relatif, jadi situs bekerja baik di domain pengguna (`https://<user>.github.io/`), halaman proyek (`https://<user>.github.io/<repo>/`), maupun domain kustom.

Folder ini sudah dilengkapi workflow GitHub Actions [`.github/workflows/pages.yml`](.github/workflows/pages.yml) yang otomatis men-deploy situs statis setiap push ke branch `main`. Artefak deploy berisi `index.html`, `styles.css`, `app.js`, `timer.js`, `favicon.svg`, `.nojekyll`, folder `fonts/`, dan `CNAME` bila ada.

1. Buat repositori publik di GitHub dan dorong folder ini ke sana (branch `main`).
2. Buka **Settings → Pages** → **Build and deployment** → pilih **GitHub Actions** sebagai Source.
3. Workflow **Deploy ke GitHub Pages** akan berjalan otomatis dan situs tersedia di `https://<user>.github.io/<repo>/`.
4. Untuk domain kustom: isi file `CNAME` di root repo dengan hostname (saat ini `pomodoro.malakanir.my.id`), tambahkan record DNS `CNAME pomodoro → malakanir.github.io` (di Cloudflare: mode **DNS only**, bukan proxied), lalu masukkan domain yang sama di **Settings → Pages → Custom domain** dan aktifkan **Enforce HTTPS**.

## Catatan teknis

- Timer memakai stempel waktu absolut (`Date.now()`), jadi hitungan tetap akurat saat tab tidak aktif atau perangkat tidur.
- Data hanya disimpan di perangkat lewat kunci `pomodoro.settings.v1` dan `pomodoro.theme`. Data `pomodoro.history.v1` dari versi sebelumnya (jika ada) dibiarkan apa adanya dan tidak lagi dibaca, ditulis, atau ditampilkan.
- `timer.js` memakai pola UMD sederhana: menjadi `window.PomodoroCore` di browser dan `module.exports` di Node.
