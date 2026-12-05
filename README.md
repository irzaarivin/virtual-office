# Virtual Office

Kantor virtual isometrik tempat setiap karyawan adalah **satu sesi Codex** di terminal host. Terdiri dari **dua aplikasi yang terpisah**:

| | Folder | Peran | Dilayani oleh |
|---|---|---|---|
| **Backend** ("kantor") | `backend/` | API: akun, sesi Codex, status realtime. Tanpa halaman web. | `node backend/src/server.js` (port 3000) |
| **Frontend** | `frontend/` | Aplikasi web statis: pilih kantor, login, kantor isometrik. | `node frontend/server.js` (port 8080), atau hosting statis apa pun |

Satu frontend bisa tersambung ke **banyak kantor**; setiap kantor = satu server backend (URL + kunci kantor).

```
 Frontend (statis, :8080)                              Backend = satu kantor (:3000)
 ┌───────────────────────────┐   X-Office-Key           ┌──────────────────────────────┐   codex exec --json
 │ 1. Pilih kantor           │   Authorization: Bearer  │ kunci kantor → login → sesi  │──> (terminal host,
 │ 2. Login di depan satpam  │ ───── REST + SSE ──────> │ Hub (state) ← CodexRunner    │    folder per karyawan)
 │ 3. Kantor + gelembung     │ <──── CORS (daftar ───── │ Office (karyawan, sesi)      │
 └───────────────────────────┘       origin)            └──────────────────────────────┘
   daftar kantor di localStorage (URL + kunci)             data/ : office.json, users.json, employees.json
```

## Mencoba cepat (satu perintah, dua proses)

```bash
npm run demo        # backend dengan Codex tiruan + frontend; kata sandi akun "demo" dan taut sambung dicetak di konsol
```
Buka taut `http://localhost:8080/#connect=…` yang tercetak. Ini membuka dialog **Tambah Kantor** yang sudah terisi (kunci langsung dihapus dari address bar). Simpan, klik **Masuk**, login sebagai `demo`.

## Menjalankan terpisah (sungguhan)

```bash
# Server kantor (mesin yang punya Codex)
cd backend
npm run user -- add admin     # buat akun (kata sandi diminta tersembunyi, min. 8 karakter)
npm start                     # mencetak Nama kantor, KUNCI KANTOR, dan taut sambung

# Aplikasi web (mesin mana pun, bisa banyak pengguna)
cd frontend && npm start      # http://localhost:8080
```
Di frontend: **Tambah Kantor** → isi nama, URL backend (`http://host:3000`), dan kunci kantor (atau pakai taut sambung). Kunci bisa dilihat lagi dengan `npm run office -- show`, diganti dengan `npm run office -- rotate` (frontend lama harus memperbarui kuncinya).

## Alur masuk

1. **Pilih kantor: sebuah distrik kecil yang bisa dimainkan.** Setiap kantor tersimpan adalah **gedung** di sepanjang jalan, dengan nama di papan dan di bendera atap. Anda berjalan dengan karakter ke depan pintunya; pintu kaca bergeser terbuka saat Anda dekat, lalu tekan **E** (atau tombol **Masuk**) dan karakter melangkah masuk ke pintu. Lahan kosong di ujung jalan adalah tempat **membangun kantor baru** (isi URL dan kunci; gedungnya didirikan di depan mata Anda dengan derek dan perancah).
   - **Status terbaca dari gedungnya:** lampu beacon di atap (hijau = buka, merah = tutup, kuning = kunci tidak cocok / belum diizinkan / terkunci), jendela menyala atau gelap, papan *TUTUP*, gembok di pintu, kerucut lalu lintas, dan pemindai cahaya saat sedang diperiksa.
   - **Hidup:** siang dan malam yang beralih mulus (lampu jalan dan jendela menyala di malam hari, tombol ☀️/🌙), mobil lewat, pejalan kaki, burung, awan, bintang dan bulan, bendera berkibar.
   - **Kendali:** ← ↑ → ↓ atau W A S D untuk berjalan, **E**/Enter/Spasi untuk masuk, klik atau ketuk jalan/gedung untuk berjalan ke sana (tahan untuk mengarahkan). Tombol 🧍 mengganti penampilan karakter. Di bawah layar ada **daftar kantor**: satu ketukan membawa Anda berjalan ke gedung itu (juga jalur aksesibel untuk pembaca layar dan papan ketik). Di depan sebuah pintu muncul kartu aksi: **Masuk · Periksa · Ubah · Hapus**.
   - Tanpa kantor, jalan hanya berisi lahan kosong yang berpendar. Tombol Kembali setelah masuk memulihkan layar seperti semula.
2. **Satpam**: di depan gedung kantor yang dipilih (papan nama gedung = nama kantor), satpam meminta ID dan kata sandi. Salah → menggeleng; 5× salah → terkunci 5 menit; kunci kantor salah atau server mati → satpam menjelaskannya.
3. **Kantor**: kosong sampai Anda **＋ Tambah Karyawan** (folder kerja boleh dari mana saja di host, kecuali folder berbahaya; tombol **Jelajahi…**).

## Balasan Codex

Setelah Codex selesai, **balasan terakhir muncul sebagai gelembung chat di atas karakternya**, seolah karakternya yang memberi tahu Anda. Gelembung tampil selama karyawan menunggu perintah berikutnya (atau saat error, berwarna merah) dan hilang begitu perintah baru dikirim.
- Klik gelembung untuk membesarkan/mengecilkan; **⤢** membuka panel karyawan; **✕** menutupnya.
- Teks diformat (Markdown): judul, **tebal**, *miring*, ~~coret~~, `kode`, blok kode (tombol Salin), daftar bertingkat dan daftar tugas, kutipan, tabel, tautan. Panel menampilkan riwayat dengan format yang sama dan bisa diperbesar.
- Aman: renderer membangun elemen DOM dari parser sendiri, tanpa `innerHTML`. HTML mentah dalam balasan tampil sebagai teks, tautan hanya `http(s)`/`mailto`, gambar tidak dimuat.

## Model keamanan

- **Kunci kantor** (`vok_…`): wajib di setiap panggilan API (`X-Office-Key`), dibandingkan dengan waktu konstan, tebakan salah dibatasi (10×/IP lalu terkunci 5 menit). Hanya `/api/health` yang publik.
- **Login**: ID + kata sandi (scrypt bergaram) → token sesi **Bearer** (bukan cookie, karena frontend beda origin). Sesi di server disimpan sebagai hash, idle 8 jam / maks 24 jam; logout menutup stream. 5 gagal per IP/ID → kunci 5 menit; pesan salah-ID dan salah-sandi sama.
- **CORS**: hanya origin di `ALLOWED_ORIGINS` (default `http://localhost:8080`); origin lain ditolak 403 walau punya kunci.
- **Di browser**: daftar kantor (termasuk kunci) di `localStorage`; token sesi di `sessionStorage` (hilang saat tab ditutup). Siapa pun yang bisa membuka profil browser itu bisa membaca kuncinya; token tidak pernah ditaruh di URL.
- **Eksekusi**: folder kerja tidak boleh `/`, folder sistem, `~/.ssh` dkk, folder aplikasi backend, atau folder yang memuatnya (`RESTRICT_WORKSPACES=1` membatasi ke `WORKSPACE_ROOTS`). Tanpa shell; izin UI hanya `read-only`/`workspace-write`. Sandbox Codex tetap batas utamanya.
- **Produksi**: letakkan backend di belakang **HTTPS** (halaman HTTPS tidak boleh memanggil server HTTP), set `PUBLIC_URL`, `ALLOWED_HOSTS`, `ALLOWED_ORIGINS=https://alamat-frontend`. Semua akun setara dan berbagi satu kantor.

## Konfigurasi

Backend (`backend/.env.example`): `PORT`, `HOST`, `PUBLIC_URL`, `OFFICE_NAME`, `OFFICE_KEY`, `ALLOWED_ORIGINS`, `ALLOWED_HOSTS`, `FRONTEND_URL`, `CODEX_BIN`, `WORKSPACE_ROOTS`, `RESTRICT_WORKSPACES`, `DATA_FILE`, `USERS_FILE`, `MAX_EMPLOYEES` (maks 6 meja), `ALLOW_FULL_ACCESS`.
Frontend: `PORT` (8080), `HOST`. Isi `frontend/public/` bisa ditaruh di hosting statis mana pun (nginx, S3, Pages); frontend tidak butuh konfigurasi backend, semuanya dipilih di UI.

## API backend (semua butuh `X-Office-Key`)

Publik: `GET /api/health`. Dengan kunci saja: `GET /api/auth/status` · `POST /api/auth/login {username,password}` → `{token}` · `POST /api/auth/logout`.
Dengan kunci + `Authorization: Bearer`: `GET /api/office` · `GET /api/workspaces` · `GET /api/fs?path=` · `GET /api/employees[/:id]` · `GET /api/events` (SSE: `snapshot`, lalu `added/updated/removed/status/transcript`) · `POST /api/employees {name, role?, cwd, sandbox?, model?}` · `POST /api/employees/:id/{prompt|stop|new-session|leave|recall}` · `DELETE /api/employees/:id`.
Karyawan membawa `lastReply: {t, text}`, balasan terakhir Codex yang menjadi gelembung.

## Logika karyawan

| Aksi | Hasil |
|---|---|
| Tambah Karyawan | Masuk lewat pintu, duduk, *siap · menunggu perintah* |
| Kirim perintah | Berpikir → bekerja (caption realtime) → *selesai*; perintah berikutnya melanjutkan sesi Codex yang sama (`exec resume`) |
| Selesai / error | Menunggu di meja, gelembung balasan tampil, tidak ada timer yang mengubah status |
| Hentikan / Sesi baru | Batalkan pekerjaan / lupakan konteks |
| Liburkan / Panggil kembali / Berhentikan | Tutup Codex dan keluar kantor / kembali dan lanjut sesi / hapus |

## Struktur

`backend/src`: `app.js` (HTTP, kunci, CORS, SSE) · `auth.js` · `office-config.js` · `office.js` · `codex-runner.js` · `hub.js` · `workspaces.js` · `employee-store.js`; `backend/scripts`: `user.js`, `office.js`; `backend/tools/fake-codex.mjs`.
`frontend/public`: `index.html` (distrik kantor yang bisa dimainkan; logikanya di `js/city/`: `world.js` tata letak, tabrakan, gerak; `game.js` permainan; `render.js` gambar)  · `login.html` (satpam) · `office.html` (kantor); `js/`: `offices.js`, `api.js`, `sse.js`, `client.js`, `markdown.js`, `bubbles.js`, `ui.js`, `behavior.js`, `render/*`, dst.; `frontend/server.js` (server statis).

## Pengujian

`npm test` (root) menjalankan backend (30 tes: kunci, login, CORS, sesi, siklus karyawan, folder kerja, kondisi balapan saat proses Codex masih keluar) lalu frontend (52 tes: distrik kantor yang bisa dimainkan (tata letak, tabrakan dan meluncur di sekeliling rintangan, gerak, pintu, urutan masuk, pembangunan, siang/malam, tombol Kembali, 0 sampai 12 gedung), penyimpanan kantor, klien API, SSE, Markdown termasuk uji XSS dan input patologis, perilaku karakter, render, server statis, dan **ujung ke ujung**: modul frontend yang sama dengan browser melawan backend sungguhan).

## Batasan

- Satu perintah = satu proses `codex exec`; konteks lewat `resume`. Menempel ke TUI Codex yang sudah terbuka butuh PTY (belum ada).
- Tampilan di browser (pemandangan pintu masuk, kantor, gelembung) belum pernah dilihat langsung oleh pembuatnya; logikanya diuji, proporsinya belum.
- Kantor punya 6 meja.
