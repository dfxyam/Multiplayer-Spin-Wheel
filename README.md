# Multiplayer Spin Wheel (3-Role Real-Time Random Picker)

Aplikasi web **roda undian interaktif real-time** tanpa perlu daftar akun atau proses *build* yang rumit. Cukup buka satu file `index.html`, semua langsung jalan!

## Pembagian 3 Peran

Cukup **1 tautan bergabung** (`?room=KODE`) untuk semua peserta. Setelah peserta masuk dan mengetik namanya, **Host** langsung memilih siapa yang menjadi **Pemutar** roda dari daftar peserta yang sedang online—sisanya otomatis menjadi **Penonton**:

| Peran | Cara Masuk | Hak Akses |
| :--- | :--- | :--- |
| **Host (Si A)** | `?room=KODE&host=TOKEN_HOST` | Mengubah judul undian, mengedit daftar nama, menghapus pemenang, menyalin **Link Room**, dan memilih 1 peserta sebagai **Pemutar**. *Tidak memiliki tombol Putar.* |
| **Pemutar (Si B)** | Ditunjuk langsung oleh Host | Melihat daftar nama (*read-only*) dan menekan tombol **Putar Roda Sekarang**. |
| **Penonton (Viewer)** | `?room=KODE` (selain pemutar terpilih) | Jumlah penonton bebas (*unlimited*). Melihat daftar nama dan menonton putaran secara *live* tanpa tombol kontrol. |

---

## Struktur Proyek

```text
SpinWheel/
├── index.html          # Struktur HTML utama (memuat CDN + file terpisah di bawah)
├── styles.css          # CSS kustom (efek sunburst, animasi jarum, scrollbar, modal)
├── tailwind.config.js  # Konfigurasi tema & font Tailwind CSS CDN
├── app.js              # Seluruh logika JavaScript, Supabase, Audio, Canvas & Alpine.js
├── supabase_setup.sql  # Skrip SQL untuk tabel rooms, Realtime, dan RLS di Supabase
├── README.md           # Panduan penggunaan ini
├── PRD.md              # Dokumen spesifikasi produk
└── DESIGN.md           # Panduan visual & UI/UX
```

---

## 1. Cara Menjalankan Mode Simulasi Lokal (Tanpa Database)

Secara default, variabel `SUPABASE_URL` dan `SUPABASE_ANON_KEY` di dalam `app.js` masih kosong. Saat kosong, aplikasi otomatis masuk ke **Mode Simulasi Lokal** menggunakan `localStorage` dan `BroadcastChannel` API.

1. Buka folder proyek ini dengan **VS Code** (gunakan ekstensi *Live Server*) **atau** jalankan server lokal sederhana lewat terminal:
   ```bash
   # Jika memiliki Python
   python -m http.server 8000
   ```
   Lalu buka `http://localhost:8000` di browser. *(Anda juga bisa langsung membuka `index.html`, namun menggunakan `http://localhost` lebih disarankan agar sinkronisasi antar-tab paling stabil di semua browser.)*
2. Klik **Buat Room Sekarang**.
3. Klik tombol **Tab Peserta Baru** di bagian bawah layar (bisa dibuka beberapa tab sekaligus), masukkan nama peserta yang berbeda di setiap tab, lalu kembali ke tab **Host** dan klik **Jadikan Pemutar** pada salah satu peserta!

---

## 2. Cara Mengaktifkan Mode Online (Supabase)

Jika sudah siap dipakai lintas perangkat (HP & laptop berbeda di internet):

1. Buat akun gratis di [supabase.com](https://supabase.com), lalu klik **New Project**.
2. Di sidebar dashboard Supabase, buka menu **SQL Editor** → klik **New query**.
3. Buka file `supabase_setup.sql` di proyek ini, salin **seluruh isinya**, tempel ke SQL Editor, lalu klik **Run**.
4. Buka menu **Project Settings** → **API** (atau **Data API** / **API Keys**).
5. Salin **Project URL** dan **anon / public key**.
6. Buka file `app.js`, cari bagian paling atas:
   ```javascript
   const SUPABASE_URL = '';
   const SUPABASE_ANON_KEY = '';
   ```
   Lalu isi dengan kredensial Anda:
   ```javascript
   const SUPABASE_URL = 'https://xxxxxx.supabase.co';
   const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIs...';
   ```
7. Simpan file dan muat ulang browser. Indikator di pojok kanan atas otomatis berubah menjadi **Live Supabase** (dan bar *Role Switcher* simulasi lokal akan disembunyikan otomatis).

---

## 3. Cara Deploy ke Vercel (Gratis & Cepat)

Karena proyek ini tidak membutuhkan proses *build* (statis murni):

1. Buat repositori baru di **GitHub**, lalu unggah file `index.html`, `styles.css`, `tailwind.config.js`, `app.js`, `supabase_setup.sql`, dan `README.md`.
2. Buka [vercel.com](https://vercel.com) dan masuk menggunakan akun GitHub Anda.
3. Klik **Add New...** → **Project**, lalu pilih repositori yang baru dibuat.
4. Pada bagian **Framework Preset**, biarkan **Other** (kosongkan *Build Command* dan *Output Directory*).
5. Klik **Deploy**.
6. Setelah selesai (~10 detik), Anda akan mendapat tautan publik seperti `https://nama-proyek.vercel.app` yang siap dibagikan!

*(Anda juga bisa langsung men-deploy folder proyek ini melalui fitur drag-and-drop di **Netlify Drop**.)*

---

## Catatan Keamanan & Keadilan Pengacakan

- Setiap pemenang dipilih menggunakan **Web Crypto API** (`window.crypto.getRandomValues()`) dengan metode *rejection sampling* sehingga bebas bias.
- Sudut berhenti (`target_angle`) dihitung minimal 6 putaran penuh dan disinkronkan bersama `spin_id` serta `winner` agar seluruh layar berhenti pada posisi yang sama persis.
- Validasi peran Host menggunakan token rahasia pada parameter URL (`host_token`). Pemutar ditentukan secara dinamis oleh Host menggunakan `active_spinner_id` dan kehadiran real-time (*presence*). Untuk acara publik berskala sangat besar yang memerlukan proteksi ekstra di level database, Anda dapat menambahkan fungsi **Supabase RPC (`SECURITY DEFINER`)** untuk memverifikasi peran sebelum perintah `UPDATE` diterima.
