# Ayam Geprek Rakyat Jambi — Sistem Kasir POS & Manajemen UMKM

Aplikasi kasir, manajemen stok ayam potong & minuman saset, daftar belanja bahan pokok, serta perhitungan modal & laba rugi untuk UMKM **Ayam Geprek Rakyat Jambi**.

- **Frontend**: Website Statis (HTML/CSS/JS) di-host di GitHub Pages (`https://dimdedsec.github.io/ayam-geprek-rakyat-jambi/`)
- **Backend API**: Google Apps Script (`gas-backend/Code.gs`)
- **Database**: Google Sheets (7 sheet otomatis dibuat)
- **Keamanan**: Kata sandi salted iterated SHA-256 + **2FA OTP via Bot Telegram** + HMAC-SHA256 Session Token + `/kunciweb` kill-switch + proteksi brute-force & formula injection
- **Printer Nota**: Printer Thermal Bluetooth 58mm/80mm (Web Bluetooth BLE, RawBT Android, dan Print 58mm Browser)

---

## 1. Setup Backend (Google Sheets + Google Apps Script + Telegram Bot)

1. Buat **Bot Telegram** baru di `@BotFather` (`/newbot`), simpan **Bot Token**.
2. Dapatkan **Chat ID** Telegram Anda melalui `@userinfobot`.
3. Buat **Google Sheets** baru di Google Drive (misal: `DB Ayam Geprek Rakyat Jambi`).
4. Buka menu **Extensions > Apps Script**.
5. Salin seluruh isi `gas-backend/Code.gs` ke editor Apps Script, lalu simpan (`Ctrl+S`).
6. Isi `SETUP_CONFIG` di bagian atas `Code.gs`:
   - `TELEGRAM_BOT_TOKEN`: Token dari `@BotFather`
   - `TELEGRAM_ALLOWED_CHAT_IDS`: Chat ID Telegram Anda (pisahkan koma jika ada kasir lain)
   - `ADMIN_USERNAME`: misal `owner`
   - `ADMIN_PASSWORD`: buat kata sandi kuat (minimal 8 karakter)
   - `GITHUB_PAGES_URL`: `https://dimdedsec.github.io/ayam-geprek-rakyat-jambi/`
7. Pilih fungsi **`setupInitialSystem`** lalu klik **Run** (izinkan akses saat diminta). Semua 7 sheet database akan terbuat otomatis beserta menu & stok awal.
8. **WAJIB KEAMANAN**: Setelah `setupInitialSystem` sukses, **kosongkan kembali** `ADMIN_PASSWORD` dan `TELEGRAM_BOT_TOKEN` di `SETUP_CONFIG`, lalu klik **Save** (semua rahasia sudah aman tersimpan di `ScriptProperties`).
9. Klik **Deploy > New deployment > Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone**
   - Salin **Web App URL** (berakhiran `/exec`).
10. Tempel URL tersebut ke `SETUP_CONFIG.WEB_APP_URL`, simpan, lalu jalankan fungsi **`registerTelegramWebhook`**.

---

## 2. Deploy Awal ke GitHub Pages lewat Termux

1. Buat repositori baru di GitHub akun `dimdedsec` bernama **`ayam-geprek-rakyat-jambi`** (Public agar GitHub Pages gratis aktif).
2. Di Termux Android:
   ```bash
   termux-setup-storage
   pkg install -y git unzip
   unzip ~/storage/downloads/ayam-geprek-rakyat-jambi.zip -d ~/
   cd ~/ayam-geprek-rakyat-jambi
   bash scripts/termux-deploy.sh --init
   source ~/.bashrc
   ```
   *(Opsional: masukkan Web App URL GAS ke `assets/js/config.js` pada `DEFAULT_API_URL`, atau langsung tempel dari tombol **Atur URL Server** di layar Login).*
3. Buka GitHub repo `dimdedsec/ayam-geprek-rakyat-jambi` > **Settings > Pages** > Source: **Deploy from a branch** (`main` / `/ (root)`).
4. Aplikasi siap diakses di: `https://dimdedsec.github.io/ayam-geprek-rakyat-jambi/`

---

## 3. Maintenance 1-Syntax di Termux (Untuk Update Kedepannya)

Setiap kali Anda menerima file `.zip` pembaruan source code di folder Download HP, Anda cukup menjalankan **1 perintah saja** di Termux:

```bash
geprek-update
```

Atau dengan pesan commit khusus:
```bash
geprek-update "tambah fitur diskon member"
```

Skrip akan otomatis mengekstrak ZIP terbaru, mempertahankan `DEFAULT_API_URL` Anda, melakukan `git commit & push` ke GitHub Pages, serta menyalin `Code.gs` ke clipboard jika `termux-api` terpasang.

---

## 4. Daftar Shortcut Bot Telegram

| Perintah | Fungsi |
|---|---|
| `/stok` | Cek sisa ayam goreng geprek & semua minuman saset |
| `/tambahayam 30 gorengan pagi` | Tambah stok ayam goreng siap jual (+30 potong) |
| `/kurangayam 2 rusak` | Kurangi stok ayam goreng |
| `/tambahstok nutrisari 24` | Restock minuman saset |
| `/cari geprek` | Cari menu, harga, stok, atau item belanja |
| `/belanja` | Lihat list belanja bahan pokok yang perlu dibeli |
| `/tambahbelanja Ayam Mentah \| 10 \| kg \| 350000` | Tambah item ke list belanja bahan pokok |
| `/beliselesai Ayam 345000` | Tandai sudah dibeli & otomatis masuk pengeluaran modal |
| `/laporan` | Rekap Omzet, Belanja, Laba Bersih & Sisa Ayam hari ini |
| `/bulanan` | Rekap Laba Rugi bulan ini |
| `/kunciweb` | Cabut semua sesi login web di semua perangkat (darurat) |
| `/web` | Kirim link Web App Kasir |

---

## 5. Cara Cetak Nota Printer Thermal Bluetooth

- **Printer BLE (Chrome Android/Desktop)**: Aktifkan Bluetooth HP, masuk ke tab **Menu & Pengaturan** (atau tombol Printer di sidebar), klik **Cari Printer**, pilih printer thermal Anda (58mm/80mm). Setelah tersambung, tombol **Cetak Bluetooth (BLE)** mencetak struk langsung.
- **Printer Bluetooth Classic SPP (Android)**: Pasang aplikasi gratis **RawBT** dari Play Store, pasangkan printer di RawBT sekali saja, lalu gunakan tombol **Cetak via RawBT** di layar struk.
- **iPhone / USB Desktop / PDF**: Gunakan tombol **Print 58mm / Simpan PDF**.
