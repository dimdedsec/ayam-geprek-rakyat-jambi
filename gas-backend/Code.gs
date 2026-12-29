/**
 * ============================================================================
 * AYAM GEPREK RAKYAT JAMBI — BACKEND API, DATABASE ENGINE & TELEGRAM BOT
 * Platform : Google Apps Script (V8) + Google Sheets + Telegram Bot API
 * Security : Salted Iterated SHA-256 Password + Telegram 2FA OTP + HMAC-SHA256
 *            Session Token + Brute-Force Lockout + Formula Injection Guard
 * ============================================================================
 */

const APP_VERSION = '1.6.6';
const TIMEZONE = 'Asia/Jakarta';
const HASH_ITERATIONS = 600;
const OTP_TTL_SECONDS = 300;        // 5 menit
const SESSION_TTL_MS = 12 * 3600 * 1000; // 12 jam
const MAX_LOGIN_FAILS = 5;
const LOCKOUT_SECONDS = 900;        // 15 menit

const SHEETS = {
  MENU: 'Menu',
  STOK: 'Stok_Jual',
  LOG_STOK: 'Log_Stok',
  TRANSAKSI: 'Transaksi',
  BELANJA: 'Belanja_Bahan',
  KEUANGAN: 'Keuangan_Modal',
  AUDIT: 'Audit_Keamanan',
  PROFIL: 'Profil_Usaha',
  KATEGORI: 'Kategori_Menu',
  USERS: 'Users',
  SHIFTS: 'Shift_Kasir'
};

/**
 * LANGKAH SETUP AWAL (HANYA DIJALANKAN 1 KALI):
 * 1. Isi nilai di bawah ini, simpan, lalu jalankan fungsi `setupInitialSystem`.
 * 2. Setelah sukses, HAPUS/KOSONGKAN password & token di bawah ini lalu Simpan lagi,
 *    karena semuanya sudah tersimpan aman di ScriptProperties!
 */
const SETUP_CONFIG = {
  SPREADSHEET_ID: '',              // Kosongkan jika script terikat (bound) ke Google Sheet
  TELEGRAM_BOT_TOKEN: '',          // Token dari @BotFather
  TELEGRAM_ALLOWED_CHAT_IDS: '',   // Chat ID Telegram Owner/Admin (pisahkan koma jika >1, misal: "123456789,987654321")
  TELEGRAM_DEV_CHAT_IDS: '',       // Chat ID Telegram KHUSUS Developer (OTP & notif Superadmin hanya dikirim ke sini)
  ADMIN_USERNAME: 'owner',         // Username login Owner (role OWNER)
  ADMIN_PASSWORD: '',              // Password Owner — kosongkan setelah setup!
  DEV_USERNAME: 'developer',       // Username login Superadmin Developer (role DEVELOPER)
  DEV_PASSWORD: '',                // Password Developer (min 6 karakter) — isi lalu jalankan setupDeveloperAccount(), kemudian kosongkan lagi!
  REQUIRE_2FA: true,               // Wajib OTP Telegram saat login
  GITHUB_PAGES_URL: 'https://dimdedsec.github.io/ayam-geprek-rakyat-jambi/',
  WEB_APP_URL: '',                 // Isi setelah Deploy Web App (akhiran /exec), lalu jalankan registerTelegramWebhook()
  GEMINI_API_KEY: '',              // API Key dari https://aistudio.google.com/apikey (kosongkan setelah setup!)
  GEMINI_MODEL: 'gemini-3.5-flash-lite' // Model Gemini terbaru & cepat untuk Agent AI + OCR foto
};

/* ============================================================================
 * 1. INITIALIZATION & SETUP FUNCTIONS (Jalankan manual dari Editor GAS)
 * ============================================================================ */

/**
 * Alias praktis 1-klik: otomatis membuat Google Sheets (jika belum ada),
 * menyimpan konfigurasi aman ke ScriptProperties, membangun 8 tab database,
 * dan langsung mendaftarkan webhook Telegram jika WEB_APP_URL sudah diisi.
 */
function setupAll() {
  setupInitialSystem();
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('WEB_APP_URL') && props.getProperty('TELEGRAM_BOT_TOKEN')) {
    registerTelegramWebhook();
  }
}

function setupInitialSystem() {
  const props = PropertiesService.getScriptProperties();

  // Tentukan atau buat otomatis Google Sheets Database jika belum ada
  let ssId = SETUP_CONFIG.SPREADSHEET_ID.trim() || props.getProperty('SPREADSHEET_ID') || '';
  let createdNewSheetUrl = '';
  if (!ssId) {
    try {
      const active = SpreadsheetApp.getActiveSpreadsheet();
      if (active) ssId = active.getId();
    } catch (err) {}
  }
  if (!ssId) {
    const newSs = SpreadsheetApp.create('DB Ayam Geprek Rakyat Jambi');
    ssId = newSs.getId();
    createdNewSheetUrl = newSs.getUrl();
  }
  props.setProperty('SPREADSHEET_ID', ssId);

  if (SETUP_CONFIG.TELEGRAM_BOT_TOKEN.trim()) {
    props.setProperty('TELEGRAM_BOT_TOKEN', SETUP_CONFIG.TELEGRAM_BOT_TOKEN.trim());
  }
  if (SETUP_CONFIG.TELEGRAM_ALLOWED_CHAT_IDS.trim()) {
    props.setProperty('TELEGRAM_ALLOWED_CHAT_IDS', SETUP_CONFIG.TELEGRAM_ALLOWED_CHAT_IDS.trim());
  }
  if (SETUP_CONFIG.TELEGRAM_DEV_CHAT_IDS && SETUP_CONFIG.TELEGRAM_DEV_CHAT_IDS.trim()) {
    props.setProperty('TELEGRAM_DEV_CHAT_IDS', SETUP_CONFIG.TELEGRAM_DEV_CHAT_IDS.trim());
  }
  if (SETUP_CONFIG.GITHUB_PAGES_URL.trim()) {
    props.setProperty('GITHUB_PAGES_URL', SETUP_CONFIG.GITHUB_PAGES_URL.trim());
  }
  if (SETUP_CONFIG.WEB_APP_URL.trim()) {
    props.setProperty('WEB_APP_URL', SETUP_CONFIG.WEB_APP_URL.trim());
  }
  if (SETUP_CONFIG.GEMINI_API_KEY && SETUP_CONFIG.GEMINI_API_KEY.trim()) {
    props.setProperty('GEMINI_API_KEY', SETUP_CONFIG.GEMINI_API_KEY.trim());
  }
  if (SETUP_CONFIG.GEMINI_MODEL && SETUP_CONFIG.GEMINI_MODEL.trim()) {
    props.setProperty('GEMINI_MODEL', SETUP_CONFIG.GEMINI_MODEL.trim());
  }

  props.setProperty('ADMIN_USERNAME', (SETUP_CONFIG.ADMIN_USERNAME || 'owner').trim().toLowerCase());
  props.setProperty('REQUIRE_2FA', SETUP_CONFIG.REQUIRE_2FA ? 'true' : 'false');

  // Generate HMAC & Webhook secrets jika belum ada
  if (!props.getProperty('HMAC_SECRET')) {
    props.setProperty('HMAC_SECRET', generateRandomHex_(64));
  }
  if (!props.getProperty('TELEGRAM_WEBHOOK_SECRET')) {
    props.setProperty('TELEGRAM_WEBHOOK_SECRET', generateRandomHex_(32));
  }
  if (!props.getProperty('SESSION_VERSION')) {
    props.setProperty('SESSION_VERSION', '1');
  }

  // Hash password jika diisi
  if (SETUP_CONFIG.ADMIN_PASSWORD && SETUP_CONFIG.ADMIN_PASSWORD.trim().length > 0) {
    if (SETUP_CONFIG.ADMIN_PASSWORD.trim().length < 6) {
      throw new Error('ADMIN_PASSWORD minimal 6 karakter.');
    }
    const salt = generateRandomHex_(32);
    const hash = hashPassword_(SETUP_CONFIG.ADMIN_PASSWORD.trim(), salt);
    props.setProperty('ADMIN_PASSWORD_SALT', salt);
    props.setProperty('ADMIN_PASSWORD_HASH', hash);
  } else if (!props.getProperty('ADMIN_PASSWORD_HASH')) {
    throw new Error('ADMIN_PASSWORD harus diisi saat setup pertama kali.');
  }

  // Hash password Developer jika diisi di SETUP_CONFIG
  if (SETUP_CONFIG.DEV_USERNAME && SETUP_CONFIG.DEV_USERNAME.trim()) {
    props.setProperty('DEV_USERNAME', SETUP_CONFIG.DEV_USERNAME.trim().toLowerCase());
  } else if (!props.getProperty('DEV_USERNAME')) {
    props.setProperty('DEV_USERNAME', 'developer');
  }
  if (SETUP_CONFIG.DEV_PASSWORD && SETUP_CONFIG.DEV_PASSWORD.trim().length > 0) {
    if (SETUP_CONFIG.DEV_PASSWORD.trim().length < 6) {
      throw new Error('DEV_PASSWORD minimal 6 karakter.');
    }
    const devSalt = generateRandomHex_(32);
    const devHash = hashPassword_(SETUP_CONFIG.DEV_PASSWORD.trim(), devSalt);
    props.setProperty('DEV_PASSWORD_SALT', devSalt);
    props.setProperty('DEV_PASSWORD_HASH', devHash);
  }

  // Inisialisasi seluruh sheet database
  setupDatabase_();

  // Hapus sheet bawaan kosong 'Sheet1' jika semua sheet database sudah dibuat
  try {
    const ss = getSpreadsheet_();
    const defSheet = ss.getSheetByName('Sheet1');
    if (defSheet && ss.getSheets().length > 1) ss.deleteSheet(defSheet);
    Logger.log('📄 URL Google Sheets Database: ' + ss.getUrl());
  } catch (e) {}

  Logger.log('✅ setupInitialSystem BERHASIL!');
  if (createdNewSheetUrl) {
    Logger.log('🆕 Google Sheets baru otomatis dibuat di Google Drive Anda: ' + createdNewSheetUrl);
  }
  Logger.log('PENTING: Sekarang kosongkan ADMIN_PASSWORD dan TELEGRAM_BOT_TOKEN di SETUP_CONFIG lalu simpan script.');
  Logger.log('Langkah berikutnya: Deploy > New deployment > Web app (Execute as: Me, Who has access: Anyone).');
  Logger.log('Salin Web App URL ke SETUP_CONFIG.WEB_APP_URL, lalu jalankan registerTelegramWebhook().');
}

/**
 * Jalankan fungsi ini 1 kali di Editor GAS setelah mengisi SETUP_CONFIG.DEV_PASSWORD
 * untuk mengaktifkan akun Superadmin "developer" tanpa mengganggu akun "owner".
 * Setelah sukses, kosongkan kembali DEV_PASSWORD di SETUP_CONFIG lalu Simpan!
 */
function setupDeveloperAccount() {
  const props = PropertiesService.getScriptProperties();
  const devUser = (SETUP_CONFIG.DEV_USERNAME || 'developer').trim().toLowerCase();
  const devPass = String(SETUP_CONFIG.DEV_PASSWORD || '').trim();
  const devTgIds = String(SETUP_CONFIG.TELEGRAM_DEV_CHAT_IDS || '').trim();
  const hasExistingHash = !!props.getProperty('DEV_PASSWORD_HASH');

  if (devPass) {
    if (devPass.length < 6) {
      throw new Error('DEV_PASSWORD minimal 6 karakter.');
    }
    const salt = generateRandomHex_(32);
    const hash = hashPassword_(devPass, salt);
    props.setProperty('DEV_PASSWORD_SALT', salt);
    props.setProperty('DEV_PASSWORD_HASH', hash);
  } else if (!hasExistingHash) {
    throw new Error('Isi SETUP_CONFIG.DEV_PASSWORD (minimal 6 karakter) terlebih dahulu sebelum menjalankan setupDeveloperAccount().');
  }

  props.setProperty('DEV_USERNAME', devUser);
  if (devTgIds) {
    props.setProperty('TELEGRAM_DEV_CHAT_IDS', devTgIds);
  }
  Logger.log('✅ Akun Superadmin DEVELOPER berhasil disiapkan! Username: ' + devUser);
  Logger.log('📲 TELEGRAM_DEV_CHAT_IDS aktif: ' + (props.getProperty('TELEGRAM_DEV_CHAT_IDS') || 'BELUM DISET'));
  Logger.log('PENTING: Sekarang kosongkan DEV_PASSWORD di SETUP_CONFIG lalu Simpan & Deploy New Version.');
}

/**
 * RESET TOTAL DATABASE & SELURUH AKUN (Owner + Developer + Karyawan) DARI AWAL.
 * Jalankan fungsi ini 1 kali di Editor GAS setelah mengisi:
 *   - SETUP_CONFIG.ADMIN_PASSWORD (min 6 karakter, untuk akun "owner")
 *   - SETUP_CONFIG.DEV_PASSWORD (min 6 karakter, untuk akun "developer")
 *   - SETUP_CONFIG.TELEGRAM_DEV_CHAT_IDS (User ID Telegram khusus Developer)
 *   - (Opsional) TELEGRAM_ALLOWED_CHAT_IDS / TELEGRAM_BOT_TOKEN jika ingin mengganti yang lama.
 * Setelah selesai: kosongkan password di SETUP_CONFIG, Simpan, lalu Deploy > New Version.
 */
function resetAllSystemAndDatabase() {
  const props = PropertiesService.getScriptProperties();

  const adminUser = (SETUP_CONFIG.ADMIN_USERNAME || 'owner').trim().toLowerCase();
  const adminPass = String(SETUP_CONFIG.ADMIN_PASSWORD || '').trim();
  const devUser = (SETUP_CONFIG.DEV_USERNAME || 'developer').trim().toLowerCase();
  const devPass = String(SETUP_CONFIG.DEV_PASSWORD || '').trim();

  if (!adminPass || adminPass.length < 6) {
    throw new Error('Isi SETUP_CONFIG.ADMIN_PASSWORD (minimal 6 karakter) untuk membuat ulang akun Owner.');
  }
  if (!devPass || devPass.length < 6) {
    throw new Error('Isi SETUP_CONFIG.DEV_PASSWORD (minimal 6 karakter) untuk membuat ulang akun Developer.');
  }
  if (adminUser === devUser) {
    throw new Error('ADMIN_USERNAME dan DEV_USERNAME tidak boleh sama.');
  }

  // Simpan/perbarui kredensial koneksi jika diisi di SETUP_CONFIG (yang sudah ada tetap aman jika dikosongkan)
  let ssId = SETUP_CONFIG.SPREADSHEET_ID.trim() || props.getProperty('SPREADSHEET_ID') || '';
  if (!ssId) {
    try {
      const active = SpreadsheetApp.getActiveSpreadsheet();
      if (active) ssId = active.getId();
    } catch (err) {}
  }
  if (!ssId) {
    const newSs = SpreadsheetApp.create('DB Ayam Geprek Rakyat Jambi');
    ssId = newSs.getId();
  }
  props.setProperty('SPREADSHEET_ID', ssId);

  if (SETUP_CONFIG.TELEGRAM_BOT_TOKEN.trim()) {
    props.setProperty('TELEGRAM_BOT_TOKEN', SETUP_CONFIG.TELEGRAM_BOT_TOKEN.trim());
  }
  if (SETUP_CONFIG.TELEGRAM_ALLOWED_CHAT_IDS.trim()) {
    props.setProperty('TELEGRAM_ALLOWED_CHAT_IDS', SETUP_CONFIG.TELEGRAM_ALLOWED_CHAT_IDS.trim());
  }
  if (SETUP_CONFIG.TELEGRAM_DEV_CHAT_IDS && SETUP_CONFIG.TELEGRAM_DEV_CHAT_IDS.trim()) {
    props.setProperty('TELEGRAM_DEV_CHAT_IDS', SETUP_CONFIG.TELEGRAM_DEV_CHAT_IDS.trim());
  }
  if (SETUP_CONFIG.GITHUB_PAGES_URL.trim()) {
    props.setProperty('GITHUB_PAGES_URL', SETUP_CONFIG.GITHUB_PAGES_URL.trim());
  }
  if (SETUP_CONFIG.WEB_APP_URL.trim()) {
    props.setProperty('WEB_APP_URL', SETUP_CONFIG.WEB_APP_URL.trim());
  }
  if (SETUP_CONFIG.GEMINI_API_KEY && SETUP_CONFIG.GEMINI_API_KEY.trim()) {
    props.setProperty('GEMINI_API_KEY', SETUP_CONFIG.GEMINI_API_KEY.trim());
  }
  if (SETUP_CONFIG.GEMINI_MODEL && SETUP_CONFIG.GEMINI_MODEL.trim()) {
    props.setProperty('GEMINI_MODEL', SETUP_CONFIG.GEMINI_MODEL.trim());
  }

  // Buat ulang akun Owner (role OWNER) & Developer (role DEVELOPER) dari awal
  const adminSalt = generateRandomHex_(32);
  const adminHash = hashPassword_(adminPass, adminSalt);
  props.setProperty('ADMIN_USERNAME', adminUser);
  props.setProperty('ADMIN_PASSWORD_SALT', adminSalt);
  props.setProperty('ADMIN_PASSWORD_HASH', adminHash);

  const devSalt = generateRandomHex_(32);
  const devHash = hashPassword_(devPass, devSalt);
  props.setProperty('DEV_USERNAME', devUser);
  props.setProperty('DEV_PASSWORD_SALT', devSalt);
  props.setProperty('DEV_PASSWORD_HASH', devHash);

  props.setProperty('REQUIRE_2FA', SETUP_CONFIG.REQUIRE_2FA ? 'true' : 'false');

  // Cabut seluruh sesi lama dengan regenerasi HMAC_SECRET & reset SESSION_VERSION
  props.setProperty('HMAC_SECRET', generateRandomHex_(64));
  if (!props.getProperty('TELEGRAM_WEBHOOK_SECRET')) {
    props.setProperty('TELEGRAM_WEBHOOK_SECRET', generateRandomHex_(32));
  }
  props.setProperty('SESSION_VERSION', '1');
  props.deleteProperty('TELEGRAM_USER_LABELS');

  // Hapus seluruh sheet database lama lalu bangun ulang dari nol
  const ss = getSpreadsheet_();
  const tmpName = '_RESET_TMP_' + Date.now();
  const tmpSheet = ss.insertSheet(tmpName);
  const allSheets = ss.getSheets();
  allSheets.forEach(s => {
    if (s.getName() !== tmpName) {
      ss.deleteSheet(s);
    }
  });

  // Bangun ulang semua sheet database bersih (Menu, Kategori, Stok Geprek & Bakar, Users kosong, Shift, Audit, dll.)
  setupDatabase_();
  ensureCategorySheet_();
  ensureAyamBakarStock_();
  ensureUsersSheet_();
  ensureShiftsSheet_();

  try { ss.deleteSheet(tmpSheet); } catch (e) {}

  Logger.log('✅ RESET TOTAL DATABASE & AKUN BERHASIL!');
  Logger.log('📄 Spreadsheet Database: ' + ss.getUrl());
  Logger.log('👤 Akun OWNER: ' + adminUser + ' (role: OWNER)');
  Logger.log('🛠️ Akun DEVELOPER: ' + devUser + ' (role: DEVELOPER / Superadmin)');
  Logger.log('📲 TELEGRAM_ALLOWED_CHAT_IDS (Owner): ' + (props.getProperty('TELEGRAM_ALLOWED_CHAT_IDS') || 'BELUM DISET'));
  Logger.log('🔐 TELEGRAM_DEV_CHAT_IDS (Developer): ' + (props.getProperty('TELEGRAM_DEV_CHAT_IDS') || 'BELUM DISET'));
  Logger.log('PENTING: Kosongkan ADMIN_PASSWORD dan DEV_PASSWORD di SETUP_CONFIG -> Simpan -> Deploy > New Version.');
}

function registerTelegramWebhook() {
  const props = PropertiesService.getScriptProperties();
  if (SETUP_CONFIG.WEB_APP_URL && SETUP_CONFIG.WEB_APP_URL.trim()) {
    props.setProperty('WEB_APP_URL', SETUP_CONFIG.WEB_APP_URL.trim());
  }
  const token = props.getProperty('TELEGRAM_BOT_TOKEN');
  const webAppUrl = props.getProperty('WEB_APP_URL');
  const secret = props.getProperty('TELEGRAM_WEBHOOK_SECRET');

  if (!token) throw new Error('TELEGRAM_BOT_TOKEN belum diset di ScriptProperties.');
  if (!webAppUrl) throw new Error('WEB_APP_URL belum diset. Deploy Web App dulu lalu isi SETUP_CONFIG.WEB_APP_URL.');

  const webhookUrl = webAppUrl + '?source=telegram&secret=' + encodeURIComponent(secret);
  const res = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/setWebhook', {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({
      url: webhookUrl,
      allowed_updates: ['message', 'callback_query']
    }),
    muteHttpExceptions: true
  });

  Logger.log('Telegram setWebhook response: ' + res.getContentText());

  // Set daftar command menu Telegram
  UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/setMyCommands', {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({
      commands: [
        { command: 'stok', description: 'Cek stok ayam geprek & minuman saset' },
        { command: 'tambahayam', description: 'Tambah stok ayam potong (contoh: /tambahayam 30)' },
        { command: 'kurangayam', description: 'Kurangi stok ayam potong' },
        { command: 'tambahstok', description: 'Tambah stok minuman saset (/tambahstok teh 20)' },
        { command: 'cari', description: 'Cari menu, stok, atau bahan belanja' },
        { command: 'belanja', description: 'Lihat list belanja bahan pokok' },
        { command: 'tambahbelanja', description: 'Tambah item belanja bahan pokok' },
        { command: 'beliselesai', description: 'Tandai bahan sudah dibeli & catat modal' },
        { command: 'laporan', description: 'Ringkasan omzet & laba rugi hari ini' },
        { command: 'bulanan', description: 'Ringkasan laba rugi bulan ini' },
        { command: 'web', description: 'Link Web App Kasir' },
        { command: 'kunciweb', description: 'Cabut semua sesi login web (darurat)' }
      ]
    }),
    muteHttpExceptions: true
  });
}

function setupDatabase_() {
  const ss = getSpreadsheet_();

  const definitions = [
    {
      name: SHEETS.MENU,
      headers: ['id_menu', 'nama_menu', 'kategori', 'harga_jual', 'hpp_estimasi', 'link_stok_id', 'potong_ayam_terpakai', 'saset_terpakai', 'aktif', 'foto_url'],
      seed: [
        ['MNU-01', 'Paket Ayam Geprek Original', 'Paket Geprek', 15000, 9000, '', 1, 0, 'YA', ''],
        ['MNU-02', 'Paket Ayam Geprek Jumbo', 'Paket Geprek', 18000, 10800, '', 1, 0, 'YA', ''],
        ['MNU-03', 'Paket Geprek Sambal Ijo', 'Paket Geprek', 17000, 10000, '', 1, 0, 'YA', ''],
        ['MNU-04', 'Paket Geprek Sambal Matah', 'Paket Geprek', 17000, 10200, '', 1, 0, 'YA', ''],
        ['MNU-05', 'Paket Geprek Keju Mozarella', 'Paket Geprek', 21000, 12800, '', 1, 0, 'YA', ''],
        ['MNU-06', 'Ayam Geprek Tanpa Nasi', 'Ayam Satuan', 11000, 7200, '', 1, 0, 'YA', ''],
        ['MNU-07', 'Nasi Putih Hangat', 'Tambahan', 4000, 1800, '', 0, 0, 'YA', ''],
        ['MNU-08', 'Tahu / Tempe Crispy (3 pcs)', 'Tambahan', 4000, 1500, '', 0, 0, 'YA', ''],
        ['MNU-09', 'Telur Dadar / Ceplok Geprek', 'Tambahan', 6000, 3200, '', 0, 0, 'YA', ''],
        ['MNU-10', 'Es Teh Manis Jumbo', 'Minuman Saset', 4000, 1200, 'STK-MIN-01', 0, 1, 'YA', ''],
        ['MNU-11', 'Nutrisari Dingin (Jeruk/Mangga)', 'Minuman Saset', 5000, 2000, 'STK-MIN-02', 0, 1, 'YA', ''],
        ['MNU-12', 'Pop Ice Blend', 'Minuman Saset', 5000, 2100, 'STK-MIN-03', 0, 1, 'YA', ''],
        ['MNU-13', 'Good Day Freeze / Cappucino', 'Minuman Saset', 6000, 2600, 'STK-MIN-04', 0, 1, 'YA', ''],
        ['MNU-14', 'Chocolatos Drink Dingin', 'Minuman Saset', 6000, 2700, 'STK-MIN-05', 0, 1, 'YA', ''],
        ['MNU-15', 'Kopi Hitam Saset', 'Minuman Saset', 5000, 2000, 'STK-MIN-06', 0, 1, 'YA', ''],
        ['MNU-16', 'Air Mineral Botol', 'Minuman Saset', 4000, 2200, 'STK-MIN-07', 0, 1, 'YA', '']
      ]
    },
    {
      name: SHEETS.STOK,
      headers: ['id_stok', 'nama_item', 'tipe', 'satuan', 'stok_awal_hari', 'masuk_hari', 'keluar_hari', 'stok_saat_ini', 'min_alert', 'hpp_satuan', 'updated_at'],
      seed: [
        ['STK-AYAM-01', 'Ayam Goreng Geprek Siap Jual', 'AYAM_POTONG', 'potong', 40, 0, 0, 40, 10, 7200, nowIso_()],
        ['STK-AYAM-BAKAR-01', 'Ayam Bakar Siap Jual', 'AYAM_BAKAR', 'potong', 25, 0, 0, 25, 8, 7800, nowIso_()],
        ['STK-MIN-01', 'Teh Celup / Teh Bubuk', 'MINUMAN_SASET', 'saset', 30, 0, 0, 30, 8, 1200, nowIso_()],
        ['STK-MIN-02', 'Nutrisari Saset', 'MINUMAN_SASET', 'saset', 24, 0, 0, 24, 6, 2000, nowIso_()],
        ['STK-MIN-03', 'Pop Ice Saset', 'MINUMAN_SASET', 'saset', 24, 0, 0, 24, 6, 2100, nowIso_()],
        ['STK-MIN-04', 'Good Day Saset', 'MINUMAN_SASET', 'saset', 20, 0, 0, 20, 5, 2600, nowIso_()],
        ['STK-MIN-05', 'Chocolatos Drink Saset', 'MINUMAN_SASET', 'saset', 20, 0, 0, 20, 5, 2700, nowIso_()],
        ['STK-MIN-06', 'Kopi Hitam Saset', 'MINUMAN_SASET', 'saset', 20, 0, 0, 20, 5, 2000, nowIso_()],
        ['STK-MIN-07', 'Air Mineral Botol', 'MINUMAN_SASET', 'botol', 24, 0, 0, 24, 6, 2200, nowIso_()]
      ]
    },
    {
      name: SHEETS.LOG_STOK,
      headers: ['id_log', 'timestamp', 'id_stok', 'nama_item', 'perubahan', 'stok_sebelum', 'stok_sesudah', 'sumber', 'keterangan', 'operator'],
      seed: []
    },
    {
      name: SHEETS.TRANSAKSI,
      headers: ['id_transaksi', 'tanggal', 'waktu', 'kasir', 'metode_bayar', 'subtotal', 'diskon', 'total_bayar', 'uang_diterima', 'kembalian', 'estimasi_hpp', 'estimasi_laba', 'items_json', 'items_ringkas', 'status', 'catatan'],
      seed: []
    },
    {
      name: SHEETS.BELANJA,
      headers: ['id_belanja', 'tanggal', 'nama_bahan', 'kategori', 'qty', 'satuan', 'estimasi_harga', 'harga_aktual', 'status', 'catatan', 'sumber', 'updated_at'],
      seed: [
        ['BLJ-001', todayStr_(), 'Ayam Potong Segar (Broiler)', 'Ayam Mentah', 5, 'kg', 175000, 0, 'PERLU_BELI', 'Potong 8 per ekor', 'SISTEM', nowIso_()],
        ['BLJ-002', todayStr_(), 'Cabai Rawit Merah', 'Bumbu & Sambal', 1, 'kg', 55000, 0, 'PERLU_BELI', 'Untuk sambal geprek', 'SISTEM', nowIso_()],
        ['BLJ-003', todayStr_(), 'Minyak Goreng 2L', 'Minyak & Tepung', 2, 'pouch', 72000, 0, 'PERLU_BELI', '', 'SISTEM', nowIso_()],
        ['BLJ-004', todayStr_(), 'Tepung Terigu + Bumbu Marinasi', 'Minyak & Tepung', 2, 'kg', 32000, 0, 'PERLU_BELI', '', 'SISTEM', nowIso_()],
        ['BLJ-005', todayStr_(), 'Box Kertas Lunchbox + Kertas Nasi', 'Kemasan & Gas', 1, 'pack', 45000, 0, 'PERLU_BELI', '', 'SISTEM', nowIso_()]
      ]
    },
    {
      name: SHEETS.KEUANGAN,
      headers: ['id_kas', 'tanggal', 'tipe', 'kategori', 'nominal', 'keterangan', 'sumber', 'operator'],
      seed: []
    },
    {
      name: SHEETS.AUDIT,
      headers: ['timestamp', 'event', 'username', 'status', 'detail'],
      seed: []
    },
    {
      name: SHEETS.PROFIL,
      headers: ['key', 'value', 'updated_at'],
      seed: [
        ['nama_usaha', 'Ayam Geprek Rakyat', nowIso_()],
        ['subjudul', 'Jambi', nowIso_()],
        ['alamat', 'Kota Jambi, Provinsi Jambi', nowIso_()],
        ['telepon', '', nowIso_()],
        ['instagram', '', nowIso_()],
        ['jam_buka', '10:00 - 22:00 WIB', nowIso_()],
        ['tagline_login', 'Kendali Penjualan, Stok & Laba Rugi dalam Satu Meja Kasir.', nowIso_()],
        ['footer_struk', 'Terima kasih sudah jajan!\nPedasnya Bikin Nagih — Rakyat Jambi', nowIso_()],
        ['lebar_kertas', '58', nowIso_()],
        ['logo_base64', '', nowIso_()]
      ]
    },
    {
      name: SHEETS.KATEGORI,
      headers: ['id_kategori', 'nama_kategori', 'urutan'],
      seed: [
        ['KAT-01', 'Paket Geprek', 1],
        ['KAT-02', 'Ayam Satuan', 2],
        ['KAT-03', 'Minuman Saset', 3],
        ['KAT-04', 'Tambahan', 4]
      ]
    }
  ];

  definitions.forEach(def => {
    let sh = ss.getSheetByName(def.name);
    if (!sh) {
      sh = ss.insertSheet(def.name);
    }
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, def.headers.length).setValues([def.headers]);
      sh.getRange(1, 1, 1, def.headers.length)
        .setBackground('#7F1D1D')
        .setFontColor('#FFFFFF')
        .setFontWeight('bold');
      sh.setFrozenRows(1);
      if (def.seed.length > 0) {
        sh.getRange(2, 1, def.seed.length, def.headers.length).setValues(def.seed);
      }
    }
  });
}

/* ============================================================================
 * 2. HTTP ENTRYPOINTS (doGet & doPost)
 * ============================================================================ */

function doGet(e) {
  return jsonResponse_({
    ok: true,
    service: 'Ayam Geprek Rakyat Jambi API',
    version: APP_VERSION,
    time: nowIso_()
  });
}

function doPost(e) {
  try {
    const params = (e && e.parameter) ? e.parameter : {};

    // Jalur 1: Webhook Telegram
    if (params.source === 'telegram') {
      const props = PropertiesService.getScriptProperties();
      const expectedSecret = props.getProperty('TELEGRAM_WEBHOOK_SECRET') || '';
      const incomingSecret = params.secret || '';

      if (!expectedSecret || !safeEqual_(incomingSecret, expectedSecret)) {
        logAudit_('TELEGRAM_WEBHOOK', 'unknown', 'REJECTED', 'Invalid webhook secret');
        return HtmlService.createHtmlOutput('OK');
      }

      if (e && e.postData && e.postData.contents) {
        const update = JSON.parse(e.postData.contents);
        handleTelegramUpdate_(update);
      }
      // Return HtmlService OK agar Telegram tidak memicu retry 302 loop di GAS
      return HtmlService.createHtmlOutput('OK');
    }

    // Jalur 2: Web App REST API (Content-Type: text/plain agar bebas CORS preflight)
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse_({ ok: false, error: 'Body request kosong.' });
    }

    const body = JSON.parse(e.postData.contents);
    const result = handleApiRequest_(body);
    return jsonResponse_(result);
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: 'Terjadi kesalahan server: ' + (err.message || String(err))
    });
  }
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/* ============================================================================
 * 3. SECURITY & AUTHENTICATION (Salted Hash + Telegram 2FA OTP + HMAC Token)
 * ============================================================================ */

function handleApiRequest_(body) {
  const action = String(body.action || '').trim();
  const payload = body.payload || {};

  if (action === 'ping') {
    return { ok: true, version: APP_VERSION, time: nowIso_() };
  }

  if (action === 'get_public_profile') {
    const p = getProfileObject_();
    return {
      ok: true,
      app_version: APP_VERSION,
      profile: {
        nama_usaha: p.nama_usaha || 'Ayam Geprek Rakyat',
        subjudul: p.subjudul || 'Jambi',
        tagline_login: p.tagline_login || '',
        logo_base64: p.logo_base64 || ''
      }
    };
  }

  if (action === 'login_step1') {
    return handleLoginStep1_(payload);
  }

  if (action === 'login_step2') {
    return handleLoginStep2_(payload);
  }
  if (action === 'forgot_password_step1') {
    return handleForgotPasswordStep1_(payload);
  }
  if (action === 'forgot_password_step2') {
    return handleForgotPasswordStep2_(payload);
  }

  // Semua aksi di bawah ini WAJIB token sesi valid
  const session = verifySessionToken_(body.token || '');
  if (!session.valid) {
    return { ok: false, code: 'UNAUTHORIZED', error: session.reason || 'Sesi tidak valid atau telah berakhir.' };
  }

  const user = session.username;
  const role = String(session.role || 'DEVELOPER').toUpperCase();
  const displayName = session.name || user;
  const isDeveloper = (role === 'DEVELOPER');
  const isOwner = (role === 'OWNER' || role === 'DEVELOPER');

  // Guard 1: Aksi khusus DEVELOPER (Superadmin Sistem)
  const devOnlyActions = [
    'logout_all', 'get_telegram_settings', 'save_telegram_settings',
    'get_system_config', 'save_system_config', 'register_webhook_api'
  ];
  if (!isDeveloper && devOnlyActions.indexOf(action) !== -1) {
    logAudit_('FORBIDDEN_ACTION', user, 'BLOCKED', role + ' mencoba aksi khusus Developer: ' + action);
    notifyAdmins_('🚨 <b>PERINGATAN KEAMANAN SISTEM</b>\nAkun <code>' + escapeHtml_(user) + '</code> (' + role + ') mencoba mengakses pengaturan Developer: <code>' + escapeHtml_(action) + '</code> pada ' + nowDisplay_());
    return { ok: false, error: 'Akses ditolak: pengaturan sistem ini khusus Developer (Superadmin).' };
  }

  // Guard 2: Aksi khusus OWNER & DEVELOPER (diblokir untuk KASIR/Karyawan)
  const ownerOnlyActions = [
    'get_report', 'void_sale', 'approve_void', 'reject_void',
    'adjust_stock', 'stock_opname', 'add_stock_item', 'reset_daily_stock',
    'save_menu', 'delete_menu', 'remove_menu', 'save_category', 'delete_category',
    'save_profile', 'delete_shopping', 'add_finance', 'ai_chat', 'ai_scan_image',
    'list_users', 'save_user', 'delete_user', 'change_password'
  ];
  if (!isOwner && ownerOnlyActions.indexOf(action) !== -1) {
    logAudit_('FORBIDDEN_ACTION', user, 'BLOCKED', 'Karyawan mencoba aksi terlarang: ' + action);
    notifyAdmins_('🚨 <b>PERINGATAN ANTI-FRAUD</b>\nKaryawan <code>' + escapeHtml_(user) + '</code> mencoba mengakses aksi khusus Owner: <code>' + escapeHtml_(action) + '</code> pada ' + nowDisplay_());
    return { ok: false, error: 'Akses ditolak: fitur ini khusus Owner / Developer.' };
  }

  switch (action) {
    case 'verify_session':
      return { ok: true, user: { username: user, name: displayName, role: role, exp: session.exp } };

    case 'logout_all':
      return handleLogoutAll_(user);

    case 'bootstrap':
      return getBootstrapData_(payload.period || 'today', role, user);

    case 'get_report':
      return { ok: true, report: buildFinancialReport_(payload.period || 'today') };

    case 'create_sale':
      return withLock_(() => createSale_(payload, displayName + (isOwner ? '' : ' (Kasir)'), role, user));

    case 'open_shift':
      return withLock_(() => openKasirShift_(payload, user, displayName));

    case 'close_shift':
      return withLock_(() => closeKasirShift_(payload, user, displayName, role));

    case 'send_receipt_telegram':
      return sendReceiptToTelegramAdmins_(payload.id_transaksi, displayName);

    case 'log_reprint':
      return logReceiptReprint_(payload.id_transaksi, user, displayName, role);

    case 'request_void':
      return withLock_(() => requestVoidSale_(payload, user, displayName));

    case 'approve_void':
      return withLock_(() => approveVoidSale_(payload, user));

    case 'reject_void':
      return withLock_(() => rejectVoidSale_(payload, user));

    case 'void_sale':
      return withLock_(() => voidSale_(payload, user));

    case 'stock_opname':
      return withLock_(() => performStockOpname_(payload, user));

    case 'report_stock_issue':
      return withLock_(() => submitStockReport_(payload, user, displayName));

    case 'get_telegram_settings':
      return { ok: true, settings: getTelegramSettings_() };

    case 'save_telegram_settings':
      return saveTelegramSettings_(payload, user);

    case 'adjust_stock':
      return withLock_(() => adjustStock_(payload, 'WEB', displayName, role));

    case 'add_stock_item':
      return withLock_(() => addStockItem_(payload, user));

    case 'reset_daily_stock':
      return withLock_(() => resetDailyStockCounters_(user));

    case 'save_menu':
      return withLock_(() => saveMenuItem_(payload, user));

    case 'delete_menu':
      return withLock_(() => toggleMenuStatus_(payload, user));

    case 'remove_menu':
      return withLock_(() => removeMenuPermanent_(payload, user));

    case 'save_category':
      return withLock_(() => saveCategory_(payload, user));

    case 'delete_category':
      return withLock_(() => deleteCategory_(payload, user));

    case 'save_profile':
      return withLock_(() => saveProfile_(payload, user));

    case 'list_users':
      return { ok: true, users: getSafeUsersList_(role) };

    case 'save_user':
      return withLock_(() => saveEmployeeUser_(payload, user, role));

    case 'delete_user':
      return withLock_(() => deleteEmployeeUser_(payload, user, role));

    case 'get_system_config':
      return { ok: true, system_config: getSystemConfig_() };

    case 'save_system_config':
      return saveSystemConfig_(payload, user);

    case 'register_webhook_api':
      return registerTelegramWebhookApi_(user);

    case 'ai_chat':
      return handleAiChatApi_(payload, user);

    case 'ai_scan_image':
      return handleAiScanImageApi_(payload, user);

    case 'add_shopping':
      return withLock_(() => addShoppingItem_(payload, isOwner ? 'WEB' : 'KASIR:' + user));

    case 'complete_shopping':
      return withLock_(() => completeShoppingItem_(payload, isOwner ? 'WEB' : 'KASIR:' + user));

    case 'delete_shopping':
      return withLock_(() => deleteShoppingItem_(payload));

    case 'add_finance':
      return withLock_(() => addFinanceEntry_(payload, 'WEB', user));

    case 'change_password':
      return withLock_(() => changePassword_(payload, user));

    default:
      return { ok: false, error: 'Aksi tidak dikenal: ' + action };
  }
}

function handleLoginStep1_(payload) {
  const props = PropertiesService.getScriptProperties();
  const cache = CacheService.getScriptCache();

  const username = String(payload.username || '').trim().toLowerCase();
  const password = String(payload.password || '');
  const deviceInfo = String(payload.device || 'Browser').slice(0, 80);

  // Cek brute-force lockout
  const failKey = 'LOGIN_FAIL_' + username;
  const failCount = Number(cache.get(failKey) || 0);
  if (failCount >= MAX_LOGIN_FAILS) {
    logAudit_('LOGIN_STEP1', username, 'LOCKED', 'Terlalu banyak percobaan gagal (' + deviceInfo + ')');
    return { ok: false, error: 'Akun dikunci sementara 15 menit karena terlalu banyak percobaan gagal.' };
  }

  // Cek akun Owner (ScriptProperties) atau akun Karyawan (Sheet Users)
  const expectedOwner = (props.getProperty('ADMIN_USERNAME') || 'owner').toLowerCase();
  const ownerSalt = props.getProperty('ADMIN_PASSWORD_SALT') || '';
  const ownerHash = props.getProperty('ADMIN_PASSWORD_HASH') || '';

  if (!ownerSalt || !ownerHash) {
    return { ok: false, error: 'Sistem belum diinisialisasi. Jalankan setupAll() di Google Apps Script.' };
  }

  const expectedDev = (props.getProperty('DEV_USERNAME') || 'developer').toLowerCase();
  const devSalt = props.getProperty('DEV_PASSWORD_SALT') || '';
  const devHash = props.getProperty('DEV_PASSWORD_HASH') || '';

  let matchedAccount = null;
  if (safeEqual_(username, expectedDev)) {
    if (!devSalt || !devHash) {
      return { ok: false, error: 'Akun Developer belum diinisialisasi. Isi DEV_PASSWORD di SETUP_CONFIG lalu jalankan resetAllSystemAndDatabase() atau setupDeveloperAccount() di GAS.' };
    }
    if (safeEqual_(hashPassword_(password, devSalt), devHash)) {
      matchedAccount = { username: expectedDev, name: 'Developer', role: 'DEVELOPER', telegram_chat_id: '' };
    }
  } else if (safeEqual_(username, expectedOwner)) {
    if (safeEqual_(hashPassword_(password, ownerSalt), ownerHash)) {
      matchedAccount = { username: expectedOwner, name: 'Owner', role: 'OWNER', telegram_chat_id: '' };
    }
  } else {
    const emp = findEmployeeByUsername_(username);
    if (emp && String(emp.aktif) !== 'TIDAK') {
      if (safeEqual_(hashPassword_(password, emp.password_salt), emp.password_hash)) {
        const rawRole = String(emp.role || 'KASIR').toUpperCase();
        const normalizedRole = (rawRole === 'DEVELOPER' || rawRole === 'OWNER') ? rawRole : 'KASIR';
        matchedAccount = {
          username: emp.username,
          name: emp.nama_lengkap || emp.username,
          role: normalizedRole,
          telegram_chat_id: String(emp.telegram_chat_id || '').trim()
        };
      }
    }
  }

  if (!matchedAccount) {
    const newFails = failCount + 1;
    cache.put(failKey, String(newFails), LOCKOUT_SECONDS);
    logAudit_('LOGIN_STEP1', username, 'FAILED', 'Password/user salah ke-' + newFails + ' (' + deviceInfo + ')');

    if (newFails >= 3) {
      const warnMsg =
        '⚠️ <b>PERINGATAN KEAMANAN LOGIN</b>\n' +
        'Percobaan login gagal ke-' + newFails + ' pada Web Kasir Ayam Geprek Rakyat.\n' +
        'User dicoba: <code>' + escapeHtml_(username) + '</code>\n' +
        'Perangkat: ' + escapeHtml_(deviceInfo) + '\n' +
        'Waktu: ' + nowDisplay_();
      if (safeEqual_(username, expectedDev)) {
        notifyDevelopers_(warnMsg);
      } else {
        notifyAdmins_(warnMsg);
      }
    }
    return { ok: false, error: 'Username atau kata sandi salah (atau akun nonaktif).' };
  }

  // Password benar -> reset counter gagal
  cache.remove(failKey);

  const require2FA = (props.getProperty('REQUIRE_2FA') !== 'false');
  if (!require2FA) {
    const token = issueSessionToken_(matchedAccount.username, matchedAccount.role, matchedAccount.name);
    logAudit_('LOGIN_DIRECT', matchedAccount.username, 'SUCCESS', matchedAccount.role + ' | ' + deviceInfo);
    return { ok: true, require_2fa: false, token: token, user: { username: matchedAccount.username, name: matchedAccount.name, role: matchedAccount.role } };
  }

  // Generate 6-digit OTP & Challenge ID
  const otp = generateSixDigitOtp_();
  const challengeId = generateRandomHex_(24);
  const otpHash = sha256Hex_(otp + ':' + challengeId);

  cache.put('OTP_' + challengeId, JSON.stringify({
    username: matchedAccount.username,
    name: matchedAccount.name,
    role: matchedAccount.role,
    otpHash: otpHash,
    attempts: 0,
    device: deviceInfo
  }), OTP_TTL_SECONDS);

  const otpMsg =
    '🔐 <b>KODE 2FA LOGIN — AYAM GEPREK RAKYAT JAMBI</b>\n\n' +
    'Akun: <b>' + escapeHtml_(matchedAccount.name) + '</b> (<code>' + escapeHtml_(matchedAccount.username) + '</code> &bull; ' + matchedAccount.role + ')\n' +
    'Kode OTP: <code>' + otp + '</code>\n' +
    'Berlaku: <b>5 menit</b> (sekali pakai)\n' +
    'Perangkat: ' + escapeHtml_(deviceInfo) + '\n' +
    'Waktu: ' + nowDisplay_() + '\n\n' +
    '<i>Jika bukan Anda atau bukan shift karyawan ini, abaikan kode dan ketik /kunciweb.</i>';

  // Isolasi OTP: DEVELOPER hanya dikirim ke TELEGRAM_DEV_CHAT_IDS (tidak pernah ke Owner/Admin)
  let sent = false;
  const isDevAccount = (matchedAccount.role === 'DEVELOPER');
  if (isDevAccount) {
    const devIdsRaw = (props.getProperty('TELEGRAM_DEV_CHAT_IDS') || '').trim();
    if (!devIdsRaw && !matchedAccount.telegram_chat_id) {
      return {
        ok: false,
        error: 'TELEGRAM_DEV_CHAT_IDS belum diisi. Isi User ID Telegram Developer di SETUP_CONFIG lalu jalankan setupDeveloperAccount() di GAS.'
      };
    }
    sent = notifyDevelopers_(otpMsg);
    if (matchedAccount.telegram_chat_id) {
      if (sendTelegram_(matchedAccount.telegram_chat_id, otpMsg)) sent = true;
    }
  } else {
    // OTP Owner/Kasir dikirim ke Owner (dan juga ke Telegram karyawan jika didaftarkan)
    sent = notifyAdmins_(otpMsg);
    if (matchedAccount.telegram_chat_id) {
      if (sendTelegram_(matchedAccount.telegram_chat_id, otpMsg)) sent = true;
    }
  }

  if (!sent) {
    const lastErr = PropertiesService.getScriptProperties().getProperty('LAST_TG_ERROR') || '';
    const hint = (lastErr.indexOf('initiate') !== -1 || lastErr.indexOf('chat not found') !== -1)
      ? 'Buka bot Telegram Anda lalu tekan tombol START (/start) terlebih dahulu!'
      : (lastErr || (isDevAccount
          ? 'Pastikan TELEGRAM_BOT_TOKEN dan TELEGRAM_DEV_CHAT_IDS (angka) benar.'
          : 'Pastikan TELEGRAM_BOT_TOKEN dan TELEGRAM_ALLOWED_CHAT_IDS (angka) benar.'));
    return {
      ok: false,
      error: 'Gagal mengirim kode 2FA ke Telegram: ' + hint
    };
  }

  logAudit_('LOGIN_STEP1', matchedAccount.username, 'OTP_SENT', deviceInfo);
  return {
    ok: true,
    require_2fa: true,
    challenge_id: challengeId,
    expires_in: OTP_TTL_SECONDS,
    message: isDevAccount
      ? 'Kode 2FA 6 digit telah dikirim ke Telegram khusus Developer.'
      : 'Kode 2FA 6 digit telah dikirim ke Telegram Anda.'
  };
}

function handleLoginStep2_(payload) {
  const cache = CacheService.getScriptCache();
  const challengeId = String(payload.challenge_id || '').trim();
  const otp = String(payload.otp || '').replace(/\D/g, '');

  if (!challengeId || otp.length !== 6) {
    return { ok: false, error: 'Masukkan 6 digit kode OTP dari Telegram.' };
  }

  const raw = cache.get('OTP_' + challengeId);
  if (!raw) {
    return { ok: false, error: 'Kode OTP sudah kedaluwarsa. Silakan login ulang.' };
  }

  const data = JSON.parse(raw);
  if (data.attempts >= 3) {
    cache.remove('OTP_' + challengeId);
    logAudit_('LOGIN_STEP2', data.username, 'OTP_EXCEEDED', data.device);
    return { ok: false, error: 'Terlalu banyak percobaan OTP salah. Silakan login ulang.' };
  }

  const candidate = sha256Hex_(otp + ':' + challengeId);
  if (!safeEqual_(candidate, data.otpHash)) {
    data.attempts += 1;
    cache.put('OTP_' + challengeId, JSON.stringify(data), OTP_TTL_SECONDS);
    logAudit_('LOGIN_STEP2', data.username, 'OTP_WRONG', 'Attempt ' + data.attempts);
    return { ok: false, error: 'Kode OTP salah. Sisa percobaan: ' + (3 - data.attempts) };
  }

  // OTP Valid -> Hapus challenge (single-use) & terbitkan session token
  cache.remove('OTP_' + challengeId);
  const userRole = data.role || 'OWNER';
  const userName = data.name || data.username;
  const token = issueSessionToken_(data.username, userRole, userName);
  logAudit_('LOGIN_STEP2', data.username, 'SUCCESS', userRole + ' | ' + data.device);

  const loginSuccessMsg =
    '✅ <b>Login Berhasil (' + userRole + ')</b>\n' +
    'Nama: <b>' + escapeHtml_(userName) + '</b> (<code>' + escapeHtml_(data.username) + '</code>)\n' +
    'Perangkat: ' + escapeHtml_(data.device) + '\n' +
    'Waktu: ' + nowDisplay_();
  if (userRole === 'DEVELOPER') {
    notifyDevelopers_(loginSuccessMsg);
  } else {
    notifyAdmins_(loginSuccessMsg);
  }

  return {
    ok: true,
    token: token,
    user: { username: data.username, name: userName, role: userRole }
  };
}

function handleLogoutAll_(username) {
  const props = PropertiesService.getScriptProperties();
  const nextVer = Number(props.getProperty('SESSION_VERSION') || '1') + 1;
  props.setProperty('SESSION_VERSION', String(nextVer));
  logAudit_('LOGOUT_ALL', username, 'SUCCESS', 'Session version -> ' + nextVer);
  return { ok: true, message: 'Semua sesi perangkat telah dicabut.' };
}

function changePassword_(payload, username) {
  const props = PropertiesService.getScriptProperties();
  const oldPass = String(payload.old_password || '');
  const newPass = String(payload.new_password || '');
  const uname = String(username || '').trim().toLowerCase();

  if (newPass.length < 8) {
    return { ok: false, error: 'Kata sandi baru minimal 8 karakter.' };
  }

  const expectedDev = (props.getProperty('DEV_USERNAME') || 'developer').toLowerCase();
  const expectedOwner = (props.getProperty('ADMIN_USERNAME') || 'owner').toLowerCase();

  if (safeEqual_(uname, expectedDev) && props.getProperty('DEV_PASSWORD_HASH')) {
    const salt = props.getProperty('DEV_PASSWORD_SALT') || '';
    const currentHash = props.getProperty('DEV_PASSWORD_HASH') || '';
    if (!safeEqual_(hashPassword_(oldPass, salt), currentHash)) {
      return { ok: false, error: 'Kata sandi lama Developer tidak sesuai.' };
    }
    const newSalt = generateRandomHex_(32);
    const newHash = hashPassword_(newPass, newSalt);
    props.setProperty('DEV_PASSWORD_SALT', newSalt);
    props.setProperty('DEV_PASSWORD_HASH', newHash);
  } else if (safeEqual_(uname, expectedOwner)) {
    const salt = props.getProperty('ADMIN_PASSWORD_SALT') || '';
    const currentHash = props.getProperty('ADMIN_PASSWORD_HASH') || '';
    if (!safeEqual_(hashPassword_(oldPass, salt), currentHash)) {
      return { ok: false, error: 'Kata sandi lama Owner tidak sesuai.' };
    }
    const newSalt = generateRandomHex_(32);
    const newHash = hashPassword_(newPass, newSalt);
    props.setProperty('ADMIN_PASSWORD_SALT', newSalt);
    props.setProperty('ADMIN_PASSWORD_HASH', newHash);
  } else {
    const sh = ensureUsersSheet_();
    const values = sh.getDataRange().getValues();
    let found = false;
    for (let r = 1; r < values.length; r++) {
      if (String(values[r][0]).trim().toLowerCase() === uname) {
        if (!safeEqual_(hashPassword_(oldPass, values[r][3]), values[r][4])) {
          return { ok: false, error: 'Kata sandi lama tidak sesuai.' };
        }
        const newSalt = generateRandomHex_(32);
        const newHash = hashPassword_(newPass, newSalt);
        sh.getRange(r + 1, 4, 1, 2).setValues([[newSalt, newHash]]);
        found = true;
        break;
      }
    }
    if (!found) return { ok: false, error: 'Akun tidak ditemukan.' };
  }

  // Cabut semua sesi lain
  const nextVer = Number(props.getProperty('SESSION_VERSION') || '1') + 1;
  props.setProperty('SESSION_VERSION', String(nextVer));

  logAudit_('CHANGE_PASSWORD', username, 'SUCCESS', 'Password updated');
  notifyAdmins_('🔑 <b>Kata Sandi Web App Diubah</b> oleh <code>' + escapeHtml_(username) + '</code> pada ' + nowDisplay_() + '. Semua sesi lama telah dikeluarkan.');

  return { ok: true, message: 'Kata sandi berhasil diperbarui. Silakan login ulang.' };
}

function issueSessionToken_(username, role, name) {
  const props = PropertiesService.getScriptProperties();
  const secret = props.getProperty('HMAC_SECRET');
  const ver = Number(props.getProperty('SESSION_VERSION') || '1');
  const now = Date.now();
  const payloadObj = {
    u: username,
    r: role || 'OWNER',
    n: name || username,
    v: ver,
    iat: now,
    exp: now + SESSION_TTL_MS,
    jti: generateRandomHex_(12)
  };
  const payloadB64 = Utilities.base64EncodeWebSafe(JSON.stringify(payloadObj));
  const sig = hmacSha256Hex_(payloadB64, secret);
  return payloadB64 + '.' + sig;
}

function verifySessionToken_(token) {
  if (!token || typeof token !== 'string' || token.indexOf('.') === -1) {
    return { valid: false, reason: 'Token kosong.' };
  }
  const parts = token.split('.');
  if (parts.length !== 2) return { valid: false, reason: 'Format token salah.' };

  const props = PropertiesService.getScriptProperties();
  const secret = props.getProperty('HMAC_SECRET');
  if (!secret) return { valid: false, reason: 'Server secret belum siap.' };

  const expectedSig = hmacSha256Hex_(parts[0], secret);
  if (!safeEqual_(parts[1], expectedSig)) {
    return { valid: false, reason: 'Signature token tidak valid.' };
  }

  try {
    const decoded = Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString();
    const obj = JSON.parse(decoded);
    const currentVer = Number(props.getProperty('SESSION_VERSION') || '1');
    if (obj.v !== currentVer) {
      return { valid: false, reason: 'Sesi telah dicabut oleh pemilik (/kunciweb).' };
    }
    if (Date.now() > obj.exp) {
      return { valid: false, reason: 'Sesi telah kedaluwarsa. Silakan login ulang.' };
    }
    return { valid: true, username: obj.u, role: obj.r || 'OWNER', name: obj.n || obj.u, exp: obj.exp };
  } catch (err) {
    return { valid: false, reason: 'Payload token rusak.' };
  }
}

/* ============================================================================
 * 4. BUSINESS LOGIC — BOOTSTRAP, POS KASIR, STOK, BELANJA & LABA RUGI
 * ============================================================================ */

function getBootstrapData_(period, role, username) {
  const upRole = String(role || 'DEVELOPER').toUpperCase();
  const isDeveloper = (upRole === 'DEVELOPER');
  const isOwner = (upRole === 'OWNER' || upRole === 'DEVELOPER');
  ensureMenuFotoColumn_();
  ensureCategorySheet_();
  ensureAyamBakarStock_();
  ensureUsersSheet_();
  ensureShiftsSheet_();

  const menu = getSheetRecords_(SHEETS.MENU);
  const kategori = getSheetRecords_(SHEETS.KATEGORI);
  const profil = getProfileObject_();
  const stok = getSheetRecords_(SHEETS.STOK);
  const belanja = getSheetRecords_(SHEETS.BELANJA);
  const transaksi = getSheetRecords_(SHEETS.TRANSAKSI);
  const keuangan = isOwner ? getSheetRecords_(SHEETS.KEUANGAN) : [];
  const logStok = getSheetRecords_(SHEETS.LOG_STOK).slice(-40).reverse();
  const today = todayStr_();

  const visibleTrx = isOwner
    ? transaksi.slice(-100).reverse()
    : transaksi.filter(t => normalizeDateStr_(t.tanggal) === today).reverse();

  const activeShift = getActiveShiftForUser_(username);
  const allShifts = isOwner ? getSheetRecords_(SHEETS.SHIFTS).slice(-25).reverse() : [];
  const auditLogs = isOwner ? getSheetRecords_(SHEETS.AUDIT).slice(-60).reverse() : [];

  return {
    ok: true,
    app_version: APP_VERSION,
    server_time: nowIso_(),
    today: today,
    role: role || 'OWNER',
    active_shift: activeShift,
    profil: profil,
    kategori: kategori,
    menu: menu,
    stok: stok,
    belanja: belanja.reverse(),
    transaksi: visibleTrx,
    keuangan: isOwner ? keuangan.slice(-60).reverse() : [],
    log_stok: logStok,
    users: isOwner ? getSafeUsersList_(upRole) : [],
    shifts: allShifts,
    audit_logs: auditLogs,
    telegram_settings: isDeveloper ? getTelegramSettings_() : null,
    system_config: isDeveloper ? getSystemConfig_() : null,
    report: isOwner ? buildFinancialReport_(period || 'today', transaksi, belanja, keuangan, stok) : null
  };
}

function createSale_(payload, operator, role, username) {
  const upRole = String(role || 'DEVELOPER').toUpperCase();
  const isOwner = (upRole === 'OWNER' || upRole === 'DEVELOPER');
  if (!isOwner && username) {
    const activeShift = getActiveShiftForUser_(username);
    if (!activeShift) {
      return { ok: false, error: 'Kasir terkunci: Anda wajib Buka Shift terlebih dahulu sebelum melakukan transaksi.' };
    }
  }
  const items = Array.isArray(payload.items) ? payload.items : [];
  if (items.length === 0) {
    return { ok: false, error: 'Keranjang belanja masih kosong.' };
  }

  const metode = String(payload.metode_bayar || 'TUNAI').toUpperCase();
  // Anti-fraud: Kasir tidak diizinkan memberi diskon sepihak
  const diskon = isOwner ? Math.max(0, Number(payload.diskon || 0)) : 0;
  const uangDiterima = Math.max(0, Number(payload.uang_diterima || 0));
  const catatan = String(payload.catatan || '').trim();

  const ss = getSpreadsheet_();
  const menuList = getSheetRecords_(SHEETS.MENU);
  const menuMap = {};
  menuList.forEach(m => { menuMap[m.id_menu] = m; });

  let subtotal = 0;
  let totalHpp = 0;
  let totalAyamUsed = 0;
  const stockDeductions = {}; // id_stok -> qty
  const normalizedItems = [];

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const qty = Math.max(1, parseInt(it.qty, 10) || 1);
    const m = menuMap[it.id_menu];
    if (!m) {
      return { ok: false, error: 'Menu tidak ditemukan: ' + it.id_menu };
    }

    const harga = Number(m.harga_jual) || 0;
    const hpp = Number(m.hpp_estimasi) || 0;
    const lineTotal = harga * qty;

    subtotal += lineTotal;
    totalHpp += hpp * qty;

    const ayamPerItem = Number(m.potong_ayam_terpakai) || 0;
    if (ayamPerItem > 0) {
      totalAyamUsed += ayamPerItem * qty;
      stockDeductions['STK-AYAM-01'] = (stockDeductions['STK-AYAM-01'] || 0) + (ayamPerItem * qty);
    }

    const linkStok = String(m.link_stok_id || '').trim();
    const sasetPerItem = Number(m.saset_terpakai) || 0;
    if (linkStok && sasetPerItem > 0) {
      stockDeductions[linkStok] = (stockDeductions[linkStok] || 0) + (sasetPerItem * qty);
    }

    normalizedItems.push({
      id_menu: m.id_menu,
      nama_menu: m.nama_menu,
      harga: harga,
      qty: qty,
      subtotal: lineTotal,
      level: String(it.level || '').trim(),
      note: String(it.note || '').trim(),
      ayam_used: ayamPerItem * qty,
      link_stok_id: linkStok,
      saset_used: sasetPerItem * qty
    });
  }

  const totalBayar = Math.max(0, subtotal - diskon);
  const bayarAktual = (metode === 'TUNAI') ? Math.max(uangDiterima, totalBayar) : totalBayar;
  const kembalian = (metode === 'TUNAI') ? Math.max(0, bayarAktual - totalBayar) : 0;
  const estimasiLaba = totalBayar - totalHpp;

  const trxId = 'TRX-' + Utilities.formatDate(new Date(), TIMEZONE, 'yyMMdd-HHmmss') + '-' + Math.floor(10 + Math.random() * 89);
  const tanggal = todayStr_();
  const waktu = Utilities.formatDate(new Date(), TIMEZONE, 'HH:mm:ss');
  const ringkas = normalizedItems.map(x => x.qty + 'x ' + x.nama_menu + (x.level ? ' (' + x.level + ')' : '')).join(', ');

  // Simpan transaksi
  const trxSheet = ss.getSheetByName(SHEETS.TRANSAKSI);
  trxSheet.appendRow([
    sanitizeCell_(trxId),
    tanggal,
    waktu,
    sanitizeCell_(operator),
    metode,
    subtotal,
    diskon,
    totalBayar,
    bayarAktual,
    kembalian,
    totalHpp,
    estimasiLaba,
    JSON.stringify(normalizedItems),
    sanitizeCell_(ringkas),
    'LUNAS',
    sanitizeCell_(catatan)
  ]);

  // Kurangi stok otomatis (Ayam Goreng Potong & Minuman Saset)
  const lowStockAlerts = [];
  Object.keys(stockDeductions).forEach(stokId => {
    const qtyUsed = stockDeductions[stokId];
    const res = adjustStockInternal_(stokId, -qtyUsed, 'POS', 'Terjual ' + trxId, operator);
    if (res && res.ok && res.stok_sesudah <= res.min_alert) {
      lowStockAlerts.push(res.nama_item + ': sisa ' + res.stok_sesudah + ' ' + res.satuan);
    }
  });

  // Kirim notifikasi Telegram jika stok menipis
  if (lowStockAlerts.length > 0) {
    notifyAdmins_(
      '⚠️ <b>STOK MENIPIS — AYAM GEPREK RAKYAT</b>\n' +
      lowStockAlerts.map(a => '• ' + escapeHtml_(a)).join('\n') +
      '\n\n<i>Gunakan /tambahayam atau /tambahstok untuk mengisi ulang.</i>'
    );
  }

  return {
    ok: true,
    transaksi: {
      id_transaksi: trxId,
      tanggal: tanggal,
      waktu: waktu,
      kasir: operator,
      metode_bayar: metode,
      subtotal: subtotal,
      diskon: diskon,
      total_bayar: totalBayar,
      uang_diterima: bayarAktual,
      kembalian: kembalian,
      estimasi_hpp: totalHpp,
      estimasi_laba: estimasiLaba,
      items: normalizedItems,
      items_ringkas: ringkas,
      status: 'LUNAS',
      catatan: catatan
    },
    low_stock_alerts: lowStockAlerts
  };
}

function voidSale_(payload, operator) {
  const trxId = String(payload.id_transaksi || '').trim();
  const reason = String(payload.alasan || 'Dibatalkan kasir').trim();
  if (!trxId) return { ok: false, error: 'ID transaksi kosong.' };

  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName(SHEETS.TRANSAKSI);
  const values = sh.getDataRange().getValues();
  const headers = values[0];
  const idxId = headers.indexOf('id_transaksi');
  const idxStatus = headers.indexOf('status');
  const idxItems = headers.indexOf('items_json');
  const idxNote = headers.indexOf('catatan');

  for (let r = 1; r < values.length; r++) {
    if (String(values[r][idxId]) === trxId) {
      if (String(values[r][idxStatus]) === 'VOID') {
        return { ok: false, error: 'Transaksi ini sudah berstatus VOID.' };
      }
      sh.getRange(r + 1, idxStatus + 1).setValue('VOID');
      sh.getRange(r + 1, idxNote + 1).setValue(sanitizeCell_((values[r][idxNote] ? values[r][idxNote] + ' | ' : '') + 'VOID: ' + reason));

      // Kembalikan stok ayam & minuman saset
      try {
        const items = JSON.parse(values[r][idxItems] || '[]');
        items.forEach(it => {
          if (Number(it.ayam_used) > 0) {
            adjustStockInternal_('STK-AYAM-01', Number(it.ayam_used), 'VOID', 'Batal ' + trxId, operator);
          }
          if (it.link_stok_id && Number(it.saset_used) > 0) {
            adjustStockInternal_(it.link_stok_id, Number(it.saset_used), 'VOID', 'Batal ' + trxId, operator);
          }
        });
      } catch (e) {}

      notifyAdmins_('🚫 <b>Transaksi VOID</b>\nID: <code>' + escapeHtml_(trxId) + '</code>\nAlasan: ' + escapeHtml_(reason) + '\nOleh: ' + escapeHtml_(operator));
      return { ok: true, message: 'Transaksi dibatalkan dan stok dikembalikan.' };
    }
  }
  return { ok: false, error: 'Transaksi tidak ditemukan.' };
}

function adjustStock_(payload, source, operator, role) {
  const isOwner = (!role || role === 'OWNER');
  const stokId = String(payload.id_stok || '').trim();
  const delta = Number(payload.perubahan || 0);
  const absolute = (payload.set_nilai !== undefined && payload.set_nilai !== null && payload.set_nilai !== '');
  const keterangan = String(payload.keterangan || '').trim();

  if (!stokId) return { ok: false, error: 'ID stok wajib diisi.' };

  if (absolute) {
    if (!isOwner) {
      logAudit_('ANTI_FRAUD_STOCK', operator, 'BLOCKED', 'Kasir mencoba stok opname manual pada ' + stokId);
      return { ok: false, error: 'Stok opname manual hanya boleh dilakukan oleh Owner.' };
    }
    const targetVal = Math.max(0, Number(payload.set_nilai));
    const current = getSheetRecords_(SHEETS.STOK).find(s => s.id_stok === stokId);
    if (!current) return { ok: false, error: 'Item stok tidak ditemukan.' };
    const diff = targetVal - Number(current.stok_saat_ini || 0);
    return adjustStockInternal_(stokId, diff, source, keterangan || 'Penyesuaian stok opname', operator);
  }

  if (delta === 0) return { ok: false, error: 'Perubahan stok tidak boleh 0.' };
  if (!isOwner && delta < 0) {
    logAudit_('ANTI_FRAUD_STOCK', operator, 'BLOCKED', 'Kasir mencoba mengurangi stok ' + stokId + ' sebanyak ' + delta);
    notifyAdmins_('🚨 <b>PERINGATAN ANTI-FRAUD STOK</b>\nKasir <b>' + escapeHtml_(operator) + '</b> mencoba mengurangi stok <code>' + escapeHtml_(stokId) + '</code> (' + delta + ') dan diblokir sistem.');
    return { ok: false, error: 'Kasir tidak diizinkan mengurangi stok secara manual. Hubungi Owner jika ada barang rusak.' };
  }

  const res = adjustStockInternal_(stokId, delta, source, keterangan || (delta > 0 ? 'Restock' : 'Pengurangan manual'), operator);
  if (res && res.ok && !isOwner) {
    notifyAdmins_('📦 <b>Update Stok oleh Kasir</b>\nKasir: <b>' + escapeHtml_(operator) + '</b>\nItem: ' + escapeHtml_(res.nama_item) + '\nTambah: <code>+' + delta + ' ' + res.satuan + '</code> (Sisa: <b>' + res.stok_sesudah + '</b>)');
  }
  return res;
}

function adjustStockInternal_(stokId, delta, source, keterangan, operator) {
  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName(SHEETS.STOK);
  const values = sh.getDataRange().getValues();
  const headers = values[0];

  const iId = headers.indexOf('id_stok');
  const iNama = headers.indexOf('nama_item');
  const iSatuan = headers.indexOf('satuan');
  const iMasuk = headers.indexOf('masuk_hari');
  const iKeluar = headers.indexOf('keluar_hari');
  const iSaat = headers.indexOf('stok_saat_ini');
  const iMin = headers.indexOf('min_alert');
  const iUpd = headers.indexOf('updated_at');

  for (let r = 1; r < values.length; r++) {
    if (String(values[r][iId]) === stokId) {
      const sebelum = Number(values[r][iSaat]) || 0;
      const sesudah = Math.max(0, sebelum + delta);
      const masuk = Number(values[r][iMasuk]) || 0;
      const keluar = Number(values[r][iKeluar]) || 0;

      if (delta > 0) {
        sh.getRange(r + 1, iMasuk + 1).setValue(masuk + delta);
      } else if (delta < 0) {
        sh.getRange(r + 1, iKeluar + 1).setValue(keluar + Math.abs(delta));
      }
      sh.getRange(r + 1, iSaat + 1).setValue(sesudah);
      sh.getRange(r + 1, iUpd + 1).setValue(nowIso_());

      // Tulis Log_Stok
      const logSh = ss.getSheetByName(SHEETS.LOG_STOK);
      logSh.appendRow([
        'LOG-' + Date.now().toString(36).toUpperCase(),
        nowIso_(),
        stokId,
        values[r][iNama],
        delta,
        sebelum,
        sesudah,
        source,
        sanitizeCell_(keterangan),
        sanitizeCell_(operator)
      ]);

      return {
        ok: true,
        id_stok: stokId,
        nama_item: values[r][iNama],
        satuan: values[r][iSatuan],
        stok_sebelum: sebelum,
        stok_sesudah: sesudah,
        min_alert: Number(values[r][iMin]) || 0
      };
    }
  }
  return { ok: false, error: 'Item stok tidak ditemukan: ' + stokId };
}

function addStockItem_(payload, operator) {
  const nama = String(payload.nama_item || '').trim();
  const tipe = String(payload.tipe || 'MINUMAN_SASET').toUpperCase();
  const satuan = String(payload.satuan || 'saset').trim();
  const stokAwal = Math.max(0, Number(payload.stok_awal || 0));
  const minAlert = Math.max(0, Number(payload.min_alert || 5));
  const hpp = Math.max(0, Number(payload.hpp_satuan || 0));

  if (!nama) return { ok: false, error: 'Nama item stok wajib diisi.' };

  const idStok = 'STK-' + (tipe === 'AYAM_POTONG' ? 'AYM-' : 'MIN-') + Date.now().toString(36).slice(-4).toUpperCase();
  const ss = getSpreadsheet_();
  ss.getSheetByName(SHEETS.STOK).appendRow([
    idStok, sanitizeCell_(nama), tipe, sanitizeCell_(satuan),
    stokAwal, 0, 0, stokAwal, minAlert, hpp, nowIso_()
  ]);

  return { ok: true, id_stok: idStok, message: 'Item stok berhasil ditambahkan.' };
}

function resetDailyStockCounters_(operator) {
  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName(SHEETS.STOK);
  const values = sh.getDataRange().getValues();
  if (values.length <= 1) return { ok: true };

  const headers = values[0];
  const iAwal = headers.indexOf('stok_awal_hari');
  const iMasuk = headers.indexOf('masuk_hari');
  const iKeluar = headers.indexOf('keluar_hari');
  const iSaat = headers.indexOf('stok_saat_ini');
  const iUpd = headers.indexOf('updated_at');

  for (let r = 1; r < values.length; r++) {
    const current = Number(values[r][iSaat]) || 0;
    sh.getRange(r + 1, iAwal + 1).setValue(current);
    sh.getRange(r + 1, iMasuk + 1).setValue(0);
    sh.getRange(r + 1, iKeluar + 1).setValue(0);
    sh.getRange(r + 1, iUpd + 1).setValue(nowIso_());
  }
  logAudit_('RESET_DAILY_STOCK', operator, 'SUCCESS', 'Tutup buku harian stok');
  return { ok: true, message: 'Counter masuk/keluar harian berhasil direset.' };
}

function ensureMenuFotoColumn_() {
  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName(SHEETS.MENU);
  if (!sh || sh.getLastRow() === 0) return;
  const lastCol = sh.getLastColumn();
  if (lastCol < 10) {
    sh.getRange(1, 10).setValue('foto_url')
      .setBackground('#7F1D1D')
      .setFontColor('#FFFFFF')
      .setFontWeight('bold');
  }
}

function sanitizeImageVal_(val) {
  const s = String(val || '').trim();
  if (!s) return '';
  if (s.length > 48000) {
    throw new Error('Ukuran gambar terlalu besar untuk sel Google Sheets (maks ~35KB setelah kompresi). Gunakan gambar lebih kecil.');
  }
  if (s.indexOf('data:image/') === 0 || s.indexOf('https://') === 0 || s.indexOf('http://') === 0) {
    return s;
  }
  return '';
}

function ensureProfileSheet_() {
  const ss = getSpreadsheet_();
  let sh = ss.getSheetByName(SHEETS.PROFIL);
  if (!sh) {
    sh = ss.insertSheet(SHEETS.PROFIL);
  }
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, 3).setValues([['key', 'value', 'updated_at']]);
    sh.getRange(1, 1, 1, 3)
      .setBackground('#7F1D1D')
      .setFontColor('#FFFFFF')
      .setFontWeight('bold');
    sh.setFrozenRows(1);
    const defaults = [
      ['nama_usaha', 'Ayam Geprek Rakyat', nowIso_()],
      ['subjudul', 'Jambi', nowIso_()],
      ['alamat', 'Kota Jambi, Provinsi Jambi', nowIso_()],
      ['telepon', '', nowIso_()],
      ['instagram', '', nowIso_()],
      ['jam_buka', '10:00 - 22:00 WIB', nowIso_()],
      ['tagline_login', 'Kendali Penjualan, Stok & Laba Rugi dalam Satu Meja Kasir.', nowIso_()],
      ['footer_struk', 'Terima kasih sudah jajan!\nPedasnya Bikin Nagih — Rakyat Jambi', nowIso_()],
      ['lebar_kertas', '58', nowIso_()],
      ['logo_base64', '', nowIso_()]
    ];
    sh.getRange(2, 1, defaults.length, 3).setValues(defaults);
  }
  return sh;
}

function getProfileObject_() {
  const sh = ensureProfileSheet_();
  const data = sh.getDataRange().getValues();
  const obj = {
    nama_usaha: 'Ayam Geprek Rakyat',
    subjudul: 'Jambi',
    alamat: 'Kota Jambi, Provinsi Jambi',
    telepon: '',
    instagram: '',
    jam_buka: '10:00 - 22:00 WIB',
    tagline_login: 'Kendali Penjualan, Stok & Laba Rugi dalam Satu Meja Kasir.',
    footer_struk: 'Terima kasih sudah jajan!\nPedasnya Bikin Nagih — Rakyat Jambi',
    lebar_kertas: '58',
    varian_level: 'Original, Lv 1, Lv 2, Lv 3, Lv 4, Lv 5',
    logo_base64: ''
  };
  for (let r = 1; r < data.length; r++) {
    const k = String(data[r][0] || '').trim();
    if (k) obj[k] = String(data[r][1] === null || data[r][1] === undefined ? '' : data[r][1]);
  }
  return obj;
}

function saveProfile_(payload, operator) {
  const sh = ensureProfileSheet_();
  const allowedKeys = [
    'nama_usaha', 'subjudul', 'alamat', 'telepon', 'instagram',
    'jam_buka', 'tagline_login', 'footer_struk', 'lebar_kertas', 'varian_level', 'logo_base64'
  ];

  const data = sh.getDataRange().getValues();
  const rowIndexMap = {};
  for (let r = 1; r < data.length; r++) {
    rowIndexMap[String(data[r][0]).trim()] = r + 1;
  }

  const now = nowIso_();
  allowedKeys.forEach(k => {
    if (payload[k] === undefined) return;
    let val = (k === 'logo_base64')
      ? sanitizeImageVal_(payload[k])
      : sanitizeCell_(String(payload[k] === null ? '' : payload[k]).trim());
    if (rowIndexMap[k]) {
      sh.getRange(rowIndexMap[k], 2, 1, 2).setValues([[val, now]]);
    } else {
      sh.appendRow([k, val, now]);
    }
  });

  logAudit_('SAVE_PROFILE', operator, 'SUCCESS', 'Profil usaha diperbarui');
  return { ok: true, profil: getProfileObject_(), message: 'Profil usaha berhasil disimpan & disinkronkan ke semua perangkat.' };
}

function saveMenuItem_(payload, operator) {
  ensureMenuFotoColumn_();
  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName(SHEETS.MENU);
  const values = sh.getDataRange().getValues();

  const idMenu = String(payload.id_menu || '').trim();
  const nama = String(payload.nama_menu || '').trim();
  const kategori = String(payload.kategori || 'Paket Geprek').trim();
  const harga = Math.max(0, Number(payload.harga_jual || 0));
  const hpp = Math.max(0, Number(payload.hpp_estimasi || 0));
  const linkStok = String(payload.link_stok_id || '').trim();
  const ayamUsed = Math.max(0, Number(payload.potong_ayam_terpakai || 0));
  const sasetUsed = Math.max(0, Number(payload.saset_terpakai || 0));
  const aktif = (payload.aktif === 'TIDAK') ? 'TIDAK' : 'YA';
  const fotoUrl = sanitizeImageVal_(payload.foto_url || '');

  if (!nama || harga <= 0) return { ok: false, error: 'Nama menu dan harga jual wajib diisi.' };

  if (idMenu) {
    for (let r = 1; r < values.length; r++) {
      if (String(values[r][0]) === idMenu) {
        sh.getRange(r + 1, 1, 1, 10).setValues([[
          idMenu, sanitizeCell_(nama), sanitizeCell_(kategori), harga, hpp,
          sanitizeCell_(linkStok), ayamUsed, sasetUsed, aktif, fotoUrl
        ]]);
        return { ok: true, id_menu: idMenu, message: 'Menu diperbarui.' };
      }
    }
  }

  const newId = 'MNU-' + Date.now().toString(36).slice(-4).toUpperCase();
  sh.appendRow([
    newId, sanitizeCell_(nama), sanitizeCell_(kategori), harga, hpp,
    sanitizeCell_(linkStok), ayamUsed, sasetUsed, aktif, fotoUrl
  ]);
  return { ok: true, id_menu: newId, message: 'Menu baru ditambahkan.' };
}

function toggleMenuStatus_(payload, operator) {
  const idMenu = String(payload.id_menu || '').trim();
  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName(SHEETS.MENU);
  const values = sh.getDataRange().getValues();
  for (let r = 1; r < values.length; r++) {
    if (String(values[r][0]) === idMenu) {
      const next = (String(values[r][8]) === 'YA') ? 'TIDAK' : 'YA';
      sh.getRange(r + 1, 9).setValue(next);
      return { ok: true, aktif: next };
    }
  }
  return { ok: false, error: 'Menu tidak ditemukan.' };
}

function removeMenuPermanent_(payload, operator) {
  const idMenu = String(payload.id_menu || '').trim();
  if (!idMenu) return { ok: false, error: 'ID menu kosong.' };
  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName(SHEETS.MENU);
  const values = sh.getDataRange().getValues();
  for (let r = 1; r < values.length; r++) {
    if (String(values[r][0]) === idMenu) {
      const nama = values[r][1];
      sh.deleteRow(r + 1);
      logAudit_('REMOVE_MENU', operator, 'SUCCESS', 'Hapus permanen menu: ' + nama);
      return { ok: true, message: 'Menu "' + nama + '" dihapus permanen.' };
    }
  }
  return { ok: false, error: 'Menu tidak ditemukan.' };
}

function ensureCategorySheet_() {
  const ss = getSpreadsheet_();
  let sh = ss.getSheetByName(SHEETS.KATEGORI);
  if (!sh) {
    sh = ss.insertSheet(SHEETS.KATEGORI);
  }
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, 3).setValues([['id_kategori', 'nama_kategori', 'urutan']]);
    sh.getRange(1, 1, 1, 3)
      .setBackground('#7F1D1D')
      .setFontColor('#FFFFFF')
      .setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.getRange(2, 1, 4, 3).setValues([
      ['KAT-01', 'Paket Geprek', 1],
      ['KAT-02', 'Ayam Satuan', 2],
      ['KAT-03', 'Minuman Saset', 3],
      ['KAT-04', 'Tambahan', 4]
    ]);
  }
  return sh;
}

function saveCategory_(payload, operator) {
  const sh = ensureCategorySheet_();
  const idKat = String(payload.id_kategori || '').trim();
  const nama = String(payload.nama_kategori || '').trim();
  if (!nama) return { ok: false, error: 'Nama kategori wajib diisi.' };

  const values = sh.getDataRange().getValues();
  if (idKat) {
    for (let r = 1; r < values.length; r++) {
      if (String(values[r][0]) === idKat) {
        const oldName = String(values[r][1] || '').trim();
        sh.getRange(r + 1, 2).setValue(sanitizeCell_(nama));
        // Ikut perbarui nama kategori pada sheet Menu yang memakai kategori lama
        if (oldName && oldName !== nama) {
          const menuSh = getSpreadsheet_().getSheetByName(SHEETS.MENU);
          if (menuSh && menuSh.getLastRow() > 1) {
            const mVals = menuSh.getDataRange().getValues();
            for (let mr = 1; mr < mVals.length; mr++) {
              if (String(mVals[mr][2]).trim() === oldName) {
                menuSh.getRange(mr + 1, 3).setValue(sanitizeCell_(nama));
              }
            }
          }
        }
        return { ok: true, id_kategori: idKat, message: 'Kategori diperbarui.' };
      }
    }
  }

  // Cek duplikat nama
  for (let r = 1; r < values.length; r++) {
    if (String(values[r][1]).trim().toLowerCase() === nama.toLowerCase()) {
      return { ok: false, error: 'Kategori "' + nama + '" sudah ada.' };
    }
  }

  const newId = 'KAT-' + Date.now().toString(36).slice(-4).toUpperCase();
  sh.appendRow([newId, sanitizeCell_(nama), values.length]);
  return { ok: true, id_kategori: newId, message: 'Kategori baru ditambahkan.' };
}

function deleteCategory_(payload, operator) {
  const idKat = String(payload.id_kategori || '').trim();
  if (!idKat) return { ok: false, error: 'ID kategori kosong.' };
  const sh = ensureCategorySheet_();
  const values = sh.getDataRange().getValues();
  for (let r = 1; r < values.length; r++) {
    if (String(values[r][0]) === idKat) {
      sh.deleteRow(r + 1);
      return { ok: true, message: 'Kategori dihapus.' };
    }
  }
  return { ok: false, error: 'Kategori tidak ditemukan.' };
}

/* --- LIST BELANJA BAHAN POKOK --- */

function addShoppingItem_(payload, source) {
  const nama = String(payload.nama_bahan || '').trim();
  if (!nama) return { ok: false, error: 'Nama bahan wajib diisi.' };

  const kategori = String(payload.kategori || 'Bahan Pokok').trim();
  const qty = Math.max(0.1, Number(payload.qty || 1));
  const satuan = String(payload.satuan || 'kg').trim();
  const estimasi = Math.max(0, Number(payload.estimasi_harga || 0));
  const aktual = Math.max(0, Number(payload.harga_aktual || 0));
  const status = (payload.status === 'SUDAH_BELI') ? 'SUDAH_BELI' : 'PERLU_BELI';
  const catatan = String(payload.catatan || '').trim();
  const tanggal = String(payload.tanggal || todayStr_());

  const idBelanja = 'BLJ-' + Date.now().toString(36).slice(-5).toUpperCase();
  const ss = getSpreadsheet_();
  ss.getSheetByName(SHEETS.BELANJA).appendRow([
    idBelanja, tanggal, sanitizeCell_(nama), sanitizeCell_(kategori),
    qty, sanitizeCell_(satuan), estimasi, (status === 'SUDAH_BELI' ? (aktual || estimasi) : 0),
    status, sanitizeCell_(catatan), source, nowIso_()
  ]);

  return { ok: true, id_belanja: idBelanja, message: 'Item belanja ditambahkan.' };
}

function completeShoppingItem_(payload, source) {
  const idBelanja = String(payload.id_belanja || '').trim();
  const hargaAktual = Math.max(0, Number(payload.harga_aktual || 0));
  const catatan = String(payload.catatan || '').trim();

  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName(SHEETS.BELANJA);
  const values = sh.getDataRange().getValues();

  for (let r = 1; r < values.length; r++) {
    if (String(values[r][0]) === idBelanja) {
      const finalPrice = hargaAktual > 0 ? hargaAktual : Number(values[r][6] || 0);
      sh.getRange(r + 1, 2).setValue(todayStr_());
      sh.getRange(r + 1, 8).setValue(finalPrice);
      sh.getRange(r + 1, 9).setValue('SUDAH_BELI');
      if (catatan) sh.getRange(r + 1, 10).setValue(sanitizeCell_(catatan));
      sh.getRange(r + 1, 12).setValue(nowIso_());
      return { ok: true, nama_bahan: values[r][2], harga_aktual: finalPrice };
    }
  }
  return { ok: false, error: 'Item belanja tidak ditemukan.' };
}

function deleteShoppingItem_(payload) {
  const idBelanja = String(payload.id_belanja || '').trim();
  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName(SHEETS.BELANJA);
  const values = sh.getDataRange().getValues();
  for (let r = 1; r < values.length; r++) {
    if (String(values[r][0]) === idBelanja) {
      sh.deleteRow(r + 1);
      return { ok: true };
    }
  }
  return { ok: false, error: 'Item belanja tidak ditemukan.' };
}

/* --- MODAL & PENGELUARAN OPERASIONAL --- */

function addFinanceEntry_(payload, source, operator) {
  const tipe = String(payload.tipe || 'PENGELUARAN_OPS').toUpperCase();
  const kategori = String(payload.kategori || 'Operasional').trim();
  const nominal = Math.max(0, Number(payload.nominal || 0));
  const keterangan = String(payload.keterangan || '').trim();
  const tanggal = String(payload.tanggal || todayStr_());

  if (nominal <= 0) return { ok: false, error: 'Nominal harus lebih dari 0.' };

  const idKas = 'KAS-' + Date.now().toString(36).slice(-5).toUpperCase();
  const ss = getSpreadsheet_();
  ss.getSheetByName(SHEETS.KEUANGAN).appendRow([
    idKas, tanggal, tipe, sanitizeCell_(kategori), nominal,
    sanitizeCell_(keterangan), source, sanitizeCell_(operator)
  ]);

  return { ok: true, id_kas: idKas, message: 'Catatan keuangan tersimpan.' };
}

/* --- PERHITUNGAN MODAL & LABA RUGI --- */

function buildFinancialReport_(period, cachedTrx, cachedBelanja, cachedKeuangan, cachedStok) {
  const trxList = cachedTrx || getSheetRecords_(SHEETS.TRANSAKSI);
  const belanjaList = cachedBelanja || getSheetRecords_(SHEETS.BELANJA);
  const keuList = cachedKeuangan || getSheetRecords_(SHEETS.KEUANGAN);
  const stokList = cachedStok || getSheetRecords_(SHEETS.STOK);

  const today = todayStr_();
  const monthPrefix = today.slice(0, 7); // YYYY-MM
  const sevenDaysAgo = shiftDateStr_(today, -6);

  const inPeriod = (dateVal) => {
    const d = normalizeDateStr_(dateVal);
    if (!d) return false;
    if (period === 'today') return d === today;
    if (period === '7d') return d >= sevenDaysAgo && d <= today;
    if (period === 'month') return d.indexOf(monthPrefix) === 0;
    return true; // 'all'
  };

  let omzet = 0;
  let estimasiHppTerjual = 0;
  let jumlahTransaksi = 0;
  let totalAyamTerjual = 0;
  let terjualGeprek = 0;
  let terjualBakar = 0;
  let totalMinumanTerjual = 0;
  let pendingVoidCount = 0;
  const metodeBreakdown = { TUNAI: 0, QRIS: 0, TRANSFER: 0 };

  trxList.forEach(t => {
    if (String(t.status) === 'PENDING_VOID') pendingVoidCount += 1;
    if (String(t.status) !== 'LUNAS') return;
    if (!inPeriod(t.tanggal)) return;

    const total = Number(t.total_bayar) || 0;
    omzet += total;
    estimasiHppTerjual += Number(t.estimasi_hpp) || 0;
    jumlahTransaksi += 1;

    const m = String(t.metode_bayar || 'TUNAI').toUpperCase();
    metodeBreakdown[m] = (metodeBreakdown[m] || 0) + total;

    try {
      const items = JSON.parse(t.items_json || '[]');
      items.forEach(it => {
        const gep = Number(it.ayam_used) || 0;
        terjualGeprek += gep;
        totalAyamTerjual += gep;
        if (String(it.link_stok_id || '') === 'STK-AYAM-BAKAR-01') {
          const bkr = Number(it.saset_used) || Number(it.qty) || 0;
          terjualBakar += bkr;
          totalAyamTerjual += bkr;
        } else {
          totalMinumanTerjual += Number(it.saset_used) || 0;
        }
      });
    } catch (e) {}
  });

  let belanjaBahanAktual = 0;
  let belanjaPerluBeliEstimasi = 0;
  let belanjaPerluBeliCount = 0;

  belanjaList.forEach(b => {
    if (String(b.status) === 'PERLU_BELI') {
      belanjaPerluBeliCount += 1;
      belanjaPerluBeliEstimasi += Number(b.estimasi_harga) || 0;
    } else if (String(b.status) === 'SUDAH_BELI' && inPeriod(b.tanggal)) {
      belanjaBahanAktual += Number(b.harga_aktual) || 0;
    }
  });

  let modalAwal = 0;
  let pengeluaranOps = 0;
  let pemasukanLain = 0;
  let prive = 0;

  keuList.forEach(k => {
    if (!inPeriod(k.tanggal)) return;
    const nom = Number(k.nominal) || 0;
    const tp = String(k.tipe || '');
    if (tp === 'MODAL_AWAL') modalAwal += nom;
    else if (tp === 'PENGELUARAN_OPS') pengeluaranOps += nom;
    else if (tp === 'PEMASUKAN_LAIN') pemasukanLain += nom;
    else if (tp === 'PENARIKAN_PRIVE') prive += nom;
  });

  // Laba Kotor (berdasarkan HPP per menu) & Laba Bersih Arus Kas Aktual (Omzet + Pemasukan Lain - Belanja Bahan - Operasional)
  const totalPengeluaranUsaha = belanjaBahanAktual + pengeluaranOps;
  const labaBersihKas = (omzet + pemasukanLain) - totalPengeluaranUsaha;
  const labaKotorEstimasi = omzet - estimasiHppTerjual;
  const marginPersen = omzet > 0 ? Math.round((labaBersihKas / omzet) * 1000) / 10 : 0;

  // Tren 7 hari terakhir untuk grafik SVG
  const trend7d = [];
  for (let offset = -6; offset <= 0; offset++) {
    const dStr = shiftDateStr_(today, offset);
    let dayOmzet = 0;
    let dayKeluar = 0;
    trxList.forEach(t => {
      if (String(t.status) === 'LUNAS' && normalizeDateStr_(t.tanggal) === dStr) {
        dayOmzet += Number(t.total_bayar) || 0;
      }
    });
    belanjaList.forEach(b => {
      if (String(b.status) === 'SUDAH_BELI' && normalizeDateStr_(b.tanggal) === dStr) {
        dayKeluar += Number(b.harga_aktual) || 0;
      }
    });
    keuList.forEach(k => {
      if (String(k.tipe) === 'PENGELUARAN_OPS' && normalizeDateStr_(k.tanggal) === dStr) {
        dayKeluar += Number(k.nominal) || 0;
      }
    });
    trend7d.push({
      tanggal: dStr,
      label: dStr.slice(8, 10) + '/' + dStr.slice(5, 7),
      omzet: dayOmzet,
      pengeluaran: dayKeluar
    });
  }

  const ayamStok = stokList.find(s => s.id_stok === 'STK-AYAM-01');
  const lowStocks = stokList.filter(s => Number(s.stok_saat_ini) <= Number(s.min_alert));

  return {
    period: period,
    omzet: omzet,
    pemasukan_lain: pemasukanLain,
    modal_awal: modalAwal,
    belanja_bahan_aktual: belanjaBahanAktual,
    pengeluaran_ops: pengeluaranOps,
    total_pengeluaran_usaha: totalPengeluaranUsaha,
    prive: prive,
    estimasi_hpp_terjual: estimasiHppTerjual,
    laba_kotor_estimasi: labaKotorEstimasi,
    laba_bersih_kas: labaBersihKas,
    margin_persen: marginPersen,
    jumlah_transaksi: jumlahTransaksi,
    total_ayam_terjual: totalAyamTerjual,
    terjual_geprek: terjualGeprek,
    terjual_bakar: terjualBakar,
    pending_void_count: pendingVoidCount,
    total_minuman_terjual: totalMinumanTerjual,
    sisa_ayam_potong: ayamStok ? Number(ayamStok.stok_saat_ini) : 0,
    low_stock_count: lowStocks.length,
    belanja_perlu_beli_count: belanjaPerluBeliCount,
    belanja_perlu_beli_estimasi: belanjaPerluBeliEstimasi,
    metode_breakdown: metodeBreakdown,
    trend_7d: trend7d
  };
}

/* ============================================================================
 * 5. TELEGRAM BOT SHORTCUT ENGINE
 * ============================================================================ */

function handleTelegramUpdate_(update) {
  const msg = update.message;
  if (!msg) return;

  const chatId = String(msg.chat.id);
  const fromName = (msg.from && (msg.from.first_name || msg.from.username)) || 'User';

  if (!isAuthorizedChatId_(chatId)) {
    logAudit_('TELEGRAM_CMD', chatId, 'DENIED', 'Unauthorized user: ' + fromName);
    return;
  }

  // Jalur Foto / Gambar Struk atau Laporan Manual Tulis Tangan (OCR Vision Gemini)
  const hasPhoto = Array.isArray(msg.photo) && msg.photo.length > 0;
  const hasImgDoc = msg.document && String(msg.document.mime_type || '').indexOf('image/') === 0;
  if (hasPhoto || hasImgDoc) {
    const fileId = hasPhoto ? msg.photo[msg.photo.length - 1].file_id : msg.document.file_id;
    const caption = String(msg.caption || '').trim();
    handleTelegramPhoto_(fileId, caption, chatId, fromName);
    return;
  }

  if (!msg.text) return;

  const text = msg.text.trim();

  // Jika bukan perintah /command -> arahkan ke Gemini AI Agent pintar
  if (text.charAt(0) !== '/') {
    handleTelegramAiAgent_(text, chatId, fromName);
    return;
  }

  const parts = text.split(/\s+/);
  const cmd = parts[0].toLowerCase().split('@')[0];
  const args = text.slice(parts[0].length).trim();

  try {
    switch (cmd) {
      case '/start':
      case '/help':
      case '/menu':
        sendTelegram_(chatId,
          '🍗 <b>BOT AYAM GEPREK RAKYAT JAMBI</b>\n' +
          'Shortcut operasional & keamanan 2FA:\n\n' +
          '<b>📦 STOK PRODUK</b>\n' +
          '• <code>/stok</code> — Cek sisa ayam & minuman saset\n' +
          '• <code>/tambahayam 30 [catatan]</code> — Tambah ayam siap jual\n' +
          '• <code>/kurangayam 2 [catatan]</code> — Kurangi stok ayam\n' +
          '• <code>/tambahstok nutrisari 24</code> — Restock minuman saset\n\n' +
          '<b>🛒 BELANJA & PENCARIAN</b>\n' +
          '• <code>/cari &lt;kata&gt;</code> — Cari menu, stok, atau belanja\n' +
          '• <code>/belanja</code> — Lihat list belanja bahan pokok\n' +
          '• <code>/tambahbelanja Nama | Qty | Satuan | Estimasi</code>\n' +
          '• <code>/beliselesai Nama HargaAktual</code> — Tandai sudah dibeli\n\n' +
          '<b>📊 LAPORAN & KEAMANAN</b>\n' +
          '• <code>/laporan</code> — Omzet & Laba Rugi hari ini\n' +
          '• <code>/bulanan</code> — Rekap Laba Rugi bulan ini\n' +
          '• <code>/web</code> — Link Aplikasi Kasir\n' +
          '• <code>/kunciweb</code> — Cabut semua sesi login web (darurat)\n\n' +
          '<b>🤖 AGENT AI GEMINI &amp; SCAN FOTO</b>\n' +
          '• Kirim <b>chat bebas</b> (misal: <i>"tadi goreng ayam 25 potong"</i> atau <i>"berapa laba hari ini?"</i>)\n' +
          '• Kirim <b>foto struk belanja / laporan tulis tangan</b> untuk dibaca OCR AI &amp; dicatat otomatis ke Google Sheets!'
        );
        break;

      case '/stok': {
        const list = getSheetRecords_(SHEETS.STOK);
        const ayam = list.filter(s => s.tipe === 'AYAM_POTONG' || s.tipe === 'AYAM_BAKAR');
        const min = list.filter(s => s.tipe !== 'AYAM_POTONG' && s.tipe !== 'AYAM_BAKAR');

        let out = '🍗 <b>STOK AYAM GEPREK RAKYAT</b>\n';
        ayam.forEach(a => {
          const warn = Number(a.stok_saat_ini) <= Number(a.min_alert) ? ' ⚠️' : '';
          out += '• <b>' + escapeHtml_(a.nama_item) + '</b>: <code>' + a.stok_saat_ini + ' ' + a.satuan + '</code>' + warn + ' (keluar hari ini: ' + a.keluar_hari + ')\n';
        });
        out += '\n🥤 <b>STOK MINUMAN SASET</b>\n';
        min.forEach(m => {
          const warn = Number(m.stok_saat_ini) <= Number(m.min_alert) ? ' ⚠️' : '';
          out += '• ' + escapeHtml_(m.nama_item) + ': <code>' + m.stok_saat_ini + ' ' + m.satuan + '</code>' + warn + '\n';
        });
        sendTelegram_(chatId, out);
        break;
      }

      case '/tambahayambakar':
      case '/kurangayambakar': {
        ensureAyamBakarStock_();
        const sub = args.split(/\s+/);
        const qty = parseInt(sub[0], 10);
        const note = sub.slice(1).join(' ') || (cmd === '/tambahayambakar' ? 'Bakaran baru via Telegram' : 'Pengurangan via Telegram');
        if (!qty || qty <= 0) {
          sendTelegram_(chatId, 'Format: <code>' + cmd + ' 20 bakaran sore</code>');
          break;
        }
        const delta = cmd === '/tambahayambakar' ? qty : -qty;
        const res = withLock_(() => adjustStockInternal_('STK-AYAM-BAKAR-01', delta, 'TELEGRAM', note, fromName));
        if (res.ok) {
          sendTelegram_(chatId,
            '🔥 <b>Stok Ayam Bakar Diperbarui</b>\n' +
            'Perubahan: <code>' + (delta > 0 ? '+' : '') + delta + ' potong</code>\n' +
            'Sisa sekarang: <b>' + res.stok_sesudah + ' potong</b>\n' +
            'Catatan: ' + escapeHtml_(note)
          );
        } else {
          sendTelegram_(chatId, '❌ ' + escapeHtml_(res.error));
        }
        break;
      }

      case '/tambahayam':
      case '/kurangayam': {
        const sub = args.split(/\s+/);
        const qty = parseInt(sub[0], 10);
        const note = sub.slice(1).join(' ') || (cmd === '/tambahayam' ? 'Gorengan baru via Telegram' : 'Pengurangan via Telegram');
        if (!qty || qty <= 0) {
          sendTelegram_(chatId, 'Format: <code>' + cmd + ' 25 gorengan pagi</code>');
          break;
        }
        const delta = cmd === '/tambahayam' ? qty : -qty;
        const res = withLock_(() => adjustStockInternal_('STK-AYAM-01', delta, 'TELEGRAM', note, fromName));
        if (res.ok) {
          sendTelegram_(chatId,
            '✅ <b>Stok Ayam Diperbarui</b>\n' +
            'Perubahan: <code>' + (delta > 0 ? '+' : '') + delta + ' potong</code>\n' +
            'Sisa sekarang: <b>' + res.stok_sesudah + ' potong</b>\n' +
            'Catatan: ' + escapeHtml_(note)
          );
        } else {
          sendTelegram_(chatId, '❌ ' + escapeHtml_(res.error));
        }
        break;
      }

      case '/tambahstok': {
        const tokens = args.split(/\s+/);
        if (tokens.length < 2) {
          sendTelegram_(chatId, 'Format: <code>/tambahstok &lt;kata kunci item&gt; &lt;jumlah&gt;</code>\nContoh: <code>/tambahstok nutrisari 24</code>');
          break;
        }
        const qty = parseInt(tokens[tokens.length - 1], 10);
        const keyword = tokens.slice(0, -1).join(' ').toLowerCase();
        if (!qty || qty === 0) {
          sendTelegram_(chatId, 'Jumlah harus berupa angka (contoh: <code>/tambahstok teh 20</code>).');
          break;
        }
        const list = getSheetRecords_(SHEETS.STOK);
        const match = list.find(s => String(s.nama_item).toLowerCase().indexOf(keyword) !== -1 || String(s.id_stok).toLowerCase() === keyword);
        if (!match) {
          sendTelegram_(chatId, '❌ Item stok tidak ditemukan untuk kata kunci: <code>' + escapeHtml_(keyword) + '</code>');
          break;
        }
        const res = withLock_(() => adjustStockInternal_(match.id_stok, qty, 'TELEGRAM', 'Restock via Telegram', fromName));
        sendTelegram_(chatId,
          '✅ <b>Stok Diperbarui</b>\n' +
          'Item: <b>' + escapeHtml_(res.nama_item) + '</b>\n' +
          'Perubahan: <code>' + (qty > 0 ? '+' : '') + qty + ' ' + res.satuan + '</code>\n' +
          'Sisa sekarang: <b>' + res.stok_sesudah + ' ' + res.satuan + '</b>'
        );
        break;
      }

      case '/cari': {
        if (!args) {
          sendTelegram_(chatId, 'Format: <code>/cari &lt;kata kunci&gt;</code> (contoh: <code>/cari geprek</code> atau <code>/cari cabe</code>)');
          break;
        }
        const q = args.toLowerCase();
        const menus = getSheetRecords_(SHEETS.MENU).filter(m => String(m.nama_menu).toLowerCase().indexOf(q) !== -1);
        const stoks = getSheetRecords_(SHEETS.STOK).filter(s => String(s.nama_item).toLowerCase().indexOf(q) !== -1);
        const bljs = getSheetRecords_(SHEETS.BELANJA).filter(b => String(b.nama_bahan).toLowerCase().indexOf(q) !== -1).slice(-5);

        let out = '🔍 <b>Hasil Pencarian:</b> <code>' + escapeHtml_(args) + '</code>\n';
        if (menus.length) {
          out += '\n<b>Menu:</b>\n' + menus.map(m => '• ' + escapeHtml_(m.nama_menu) + ' — ' + rp_(m.harga_jual)).join('\n') + '\n';
        }
        if (stoks.length) {
          out += '\n<b>Stok:</b>\n' + stoks.map(s => '• ' + escapeHtml_(s.nama_item) + ': <code>' + s.stok_saat_ini + ' ' + s.satuan + '</code>').join('\n') + '\n';
        }
        if (bljs.length) {
          out += '\n<b>Belanja Bahan:</b>\n' + bljs.map(b => '• [' + b.status + '] ' + escapeHtml_(b.nama_bahan) + ' (' + b.qty + ' ' + b.satuan + ')').join('\n') + '\n';
        }
        if (!menus.length && !stoks.length && !bljs.length) {
          out += '\nTidak ada data yang cocok.';
        }
        sendTelegram_(chatId, out);
        break;
      }

      case '/belanja': {
        const list = getSheetRecords_(SHEETS.BELANJA).filter(b => b.status === 'PERLU_BELI');
        if (list.length === 0) {
          sendTelegram_(chatId, '✅ Daftar belanja bahan pokok kosong (semua sudah terbeli).');
          break;
        }
        let totalEst = 0;
        let out = '🛒 <b>LIST BELANJA BAHAN POKOK (PERLU DIBELI)</b>\n\n';
        list.forEach((b, i) => {
          totalEst += Number(b.estimasi_harga) || 0;
          out += (i + 1) + '. <b>' + escapeHtml_(b.nama_bahan) + '</b> (' + b.qty + ' ' + b.satuan + ') — Est. ' + rp_(b.estimasi_harga) + '\n';
        });
        out += '\nTotal Estimasi: <b>' + rp_(totalEst) + '</b>\n<i>Tandai selesai: <code>/beliselesai NamaBahan HargaAktual</code></i>';
        sendTelegram_(chatId, out);
        break;
      }

      case '/tambahbelanja': {
        const seg = args.split('|').map(s => s.trim());
        if (seg.length < 1 || !seg[0]) {
          sendTelegram_(chatId, 'Format:\n<code>/tambahbelanja Ayam Mentah | 10 | kg | 350000</code>');
          break;
        }
        const res = withLock_(() => addShoppingItem_({
          nama_bahan: seg[0],
          qty: Number(seg[1] || 1),
          satuan: seg[2] || 'pcs',
          estimasi_harga: Number(String(seg[3] || '0').replace(/\D/g, '')),
          kategori: 'Bahan Pokok'
        }, 'TELEGRAM'));
        sendTelegram_(chatId, res.ok ? '✅ <b>' + escapeHtml_(seg[0]) + '</b> ditambahkan ke list belanja.' : '❌ ' + res.error);
        break;
      }

      case '/beliselesai': {
        const tokens = args.split(/\s+/);
        if (tokens.length < 2) {
          sendTelegram_(chatId, 'Format: <code>/beliselesai &lt;nama bahan&gt; &lt;harga aktual&gt;</code>\nContoh: <code>/beliselesai Ayam 345000</code>');
          break;
        }
        const harga = Number(String(tokens[tokens.length - 1]).replace(/\D/g, ''));
        const key = tokens.slice(0, -1).join(' ').toLowerCase();
        const match = getSheetRecords_(SHEETS.BELANJA).find(b => b.status === 'PERLU_BELI' && String(b.nama_bahan).toLowerCase().indexOf(key) !== -1);
        if (!match) {
          sendTelegram_(chatId, '❌ Tidak ditemukan di list PERLU_BELI: <code>' + escapeHtml_(key) + '</code>');
          break;
        }
        const res = withLock_(() => completeShoppingItem_({ id_belanja: match.id_belanja, harga_aktual: harga }, 'TELEGRAM'));
        sendTelegram_(chatId, '✅ <b>' + escapeHtml_(res.nama_bahan) + '</b> ditandai SUDAH DIBELI sebesar <b>' + rp_(res.harga_aktual) + '</b> (otomatis masuk pengeluaran modal).');
        break;
      }

      case '/laporan':
      case '/omzet': {
        const r = buildFinancialReport_('today');
        sendTelegram_(chatId,
          '📊 <b>LAPORAN HARI INI (' + todayStr_() + ')</b>\n\n' +
          '• Transaksi: <b>' + r.jumlah_transaksi + ' struk</b>\n' +
          '• Ayam Terjual: <b>' + r.total_ayam_terjual + ' potong</b> (Sisa: ' + r.sisa_ayam_potong + ')\n' +
          '• Minuman Terjual: <b>' + r.total_minuman_terjual + ' saset/btl</b>\n\n' +
          '💰 Omzet Penjualan: <b>' + rp_(r.omzet) + '</b>\n' +
          '🛒 Belanja Bahan: <b>' + rp_(r.belanja_bahan_aktual) + '</b>\n' +
          '⚙️ Biaya Operasional: <b>' + rp_(r.pengeluaran_ops) + '</b>\n' +
          '📈 Laba Bersih Kas: <b>' + rp_(r.laba_bersih_kas) + '</b> (' + r.margin_persen + '%)\n\n' +
          '<i>Tunai: ' + rp_(r.metode_breakdown.TUNAI) + ' | QRIS: ' + rp_(r.metode_breakdown.QRIS) + ' | Transfer: ' + rp_(r.metode_breakdown.TRANSFER) + '</i>'
        );
        break;
      }

      case '/bulanan': {
        const r = buildFinancialReport_('month');
        sendTelegram_(chatId,
          '📅 <b>REKAP BULAN INI (' + todayStr_().slice(0, 7) + ')</b>\n\n' +
          '• Total Transaksi: <b>' + r.jumlah_transaksi + ' struk</b>\n' +
          '• Ayam Terjual: <b>' + r.total_ayam_terjual + ' potong</b>\n' +
          '💰 Total Omzet: <b>' + rp_(r.omzet) + '</b>\n' +
          '🛒 Total Belanja Bahan: <b>' + rp_(r.belanja_bahan_aktual) + '</b>\n' +
          '⚙️ Total Operasional: <b>' + rp_(r.pengeluaran_ops) + '</b>\n' +
          '📈 Laba Bersih Kas: <b>' + rp_(r.laba_bersih_kas) + '</b> (' + r.margin_persen + '%)'
        );
        break;
      }

      case '/web': {
        const url = PropertiesService.getScriptProperties().getProperty('GITHUB_PAGES_URL') || 'https://dimdedsec.github.io/ayam-geprek-rakyat-jambi/';
        sendTelegram_(chatId, '🌐 <b>Aplikasi Kasir Ayam Geprek Rakyat Jambi:</b>\n' + url);
        break;
      }

      case '/kunciweb': {
        handleLogoutAll_('TELEGRAM:' + fromName);
        sendTelegram_(chatId, '🔒 <b>SEMUA SESI WEB APP TELAH DICABUT.</b>\nSemua perangkat harus login ulang dengan kata sandi + OTP 2FA Telegram.');
        break;
      }

      default:
        sendTelegram_(chatId, 'Perintah tidak dikenali. Ketik <code>/menu</code> untuk melihat daftar shortcut.');
    }
  } catch (err) {
    sendTelegram_(chatId, '❌ Error: ' + escapeHtml_(err.message || String(err)));
  }
}

/* ============================================================================
 * 6. UTILITY & CRYPTO HELPERS
 * ============================================================================ */

function getSpreadsheet_() {
  const ssId = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (ssId) return SpreadsheetApp.openById(ssId);
  return SpreadsheetApp.getActiveSpreadsheet();
}

function getSheetRecords_(sheetName) {
  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName(sheetName);
  if (!sh || sh.getLastRow() <= 1) return [];
  const data = sh.getDataRange().getValues();
  const headers = data[0];
  const out = [];
  for (let r = 1; r < data.length; r++) {
    const obj = {};
    let hasValue = false;
    for (let c = 0; c < headers.length; c++) {
      let v = data[r][c];
      if (v instanceof Date) {
        v = (headers[c] === 'tanggal')
          ? Utilities.formatDate(v, TIMEZONE, 'yyyy-MM-dd')
          : Utilities.formatDate(v, TIMEZONE, "yyyy-MM-dd'T'HH:mm:ssXXX");
      }
      if (v !== '' && v !== null && v !== undefined) hasValue = true;
      obj[headers[c]] = v;
    }
    if (hasValue) out.push(obj);
  }
  return out;
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function sanitizeCell_(val) {
  const str = String(val === null || val === undefined ? '' : val);
  if (/^[=+\-@\t\r]/.test(str)) {
    return "'" + str;
  }
  return str;
}

function hashPassword_(password, salt) {
  let digest = password + ':' + salt;
  for (let i = 0; i < HASH_ITERATIONS; i++) {
    digest = sha256Hex_(digest + ':' + salt);
  }
  return digest;
}

function sha256Hex_(input) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, input, Utilities.Charset.UTF_8);
  return bytesToHex_(bytes);
}

function hmacSha256Hex_(input, secret) {
  const bytes = Utilities.computeHmacSha256Signature(input, secret, Utilities.Charset.UTF_8);
  return bytesToHex_(bytes);
}

function bytesToHex_(bytes) {
  return bytes.map(b => ('0' + ((b < 0 ? b + 256 : b).toString(16))).slice(-2)).join('');
}

function generateRandomHex_(len) {
  const seed = Utilities.getUuid() + ':' + Date.now() + ':' + Math.random();
  let hex = sha256Hex_(seed);
  while (hex.length < len) {
    hex += sha256Hex_(hex + Utilities.getUuid());
  }
  return hex.slice(0, len);
}

function generateSixDigitOtp_() {
  const hex = generateRandomHex_(8);
  const num = parseInt(hex, 16) % 900000 + 100000;
  return String(num);
}

function safeEqual_(a, b) {
  const s1 = String(a || '');
  const s2 = String(b || '');
  let diff = s1.length ^ s2.length;
  const maxLen = Math.max(s1.length, s2.length);
  for (let i = 0; i < maxLen; i++) {
    diff |= (s1.charCodeAt(i) || 0) ^ (s2.charCodeAt(i) || 0);
  }
  return diff === 0;
}

function isAuthorizedChatId_(chatId) {
  const raw = PropertiesService.getScriptProperties().getProperty('TELEGRAM_ALLOWED_CHAT_IDS') || '';
  const allowed = raw.split(',').map(s => s.trim()).filter(Boolean);
  return allowed.indexOf(String(chatId)) !== -1;
}

function notifyAdmins_(htmlMessage) {
  const props = PropertiesService.getScriptProperties();
  const raw = props.getProperty('TELEGRAM_ALLOWED_CHAT_IDS') || '';
  const ids = raw.split(',').map(s => s.trim()).filter(Boolean);
  if (ids.length === 0) return false;
  let anySent = false;
  ids.forEach(id => {
    if (sendTelegram_(id, htmlMessage)) anySent = true;
  });
  return anySent;
}

function notifyDevelopers_(htmlMessage) {
  const props = PropertiesService.getScriptProperties();
  const raw = props.getProperty('TELEGRAM_DEV_CHAT_IDS') || '';
  const ids = raw.split(',').map(s => s.trim()).filter(Boolean);
  if (ids.length === 0) return false;
  let anySent = false;
  ids.forEach(id => {
    if (sendTelegram_(id, htmlMessage)) anySent = true;
  });
  return anySent;
}

function testTelegram2FA() {
  const props = PropertiesService.getScriptProperties();
  const token = props.getProperty('TELEGRAM_BOT_TOKEN') || '';
  const ids = props.getProperty('TELEGRAM_ALLOWED_CHAT_IDS') || '';
  Logger.log('TELEGRAM_BOT_TOKEN terisi: ' + (token ? 'YA (' + token.slice(0, 8) + '...)' : 'TIDAK'));
  Logger.log('TELEGRAM_ALLOWED_CHAT_IDS: ' + (ids || 'KOSONG'));
  const ok = notifyAdmins_('✅ <b>Tes Koneksi Telegram 2FA Berhasil!</b>\nBot Ayam Geprek Rakyat Jambi siap mengirim OTP.');
  Logger.log('Hasil kirim: ' + (ok ? 'BERHASIL' : 'GAGAL — ' + (props.getProperty('LAST_TG_ERROR') || 'Cek token & klik START di bot')));
}

function sendTelegram_(chatId, htmlText) {
  const props = PropertiesService.getScriptProperties();
  const token = props.getProperty('TELEGRAM_BOT_TOKEN');
  if (!token) {
    props.setProperty('LAST_TG_ERROR', 'TELEGRAM_BOT_TOKEN kosong di ScriptProperties');
    return false;
  }
  try {
    const res = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/sendMessage', {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({
        chat_id: chatId,
        text: htmlText,
        parse_mode: 'HTML',
        disable_web_page_preview: true
      }),
      muteHttpExceptions: true
    });
    const code = res.getResponseCode();
    if (code === 200) {
      props.deleteProperty('LAST_TG_ERROR');
      return true;
    }
    let desc = res.getContentText();
    try {
      const j = JSON.parse(desc);
      if (j && j.description) desc = j.description;
    } catch (e) {}
    props.setProperty('LAST_TG_ERROR', 'HTTP ' + code + ': ' + desc);
    Logger.log('Telegram sendMessage error: ' + desc);
    return false;
  } catch (e) {
    props.setProperty('LAST_TG_ERROR', String(e.message || e));
    return false;
  }
}

function logAudit_(event, username, status, detail) {
  try {
    const ss = getSpreadsheet_();
    const sh = ss.getSheetByName(SHEETS.AUDIT);
    if (sh) {
      sh.appendRow([nowIso_(), event, sanitizeCell_(username), status, sanitizeCell_(detail)]);
    }
  } catch (e) {}
}

function nowIso_() {
  return Utilities.formatDate(new Date(), TIMEZONE, "yyyy-MM-dd'T'HH:mm:ssXXX");
}

function nowDisplay_() {
  return Utilities.formatDate(new Date(), TIMEZONE, 'dd/MM/yyyy HH:mm:ss') + ' WIB';
}

function todayStr_() {
  return Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd');
}

function shiftDateStr_(baseDateStr, deltaDays) {
  const parts = baseDateStr.split('-');
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]) + deltaDays);
  return Utilities.formatDate(d, TIMEZONE, 'yyyy-MM-dd');
}

function normalizeDateStr_(val) {
  if (!val) return '';
  const s = String(val);
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return '';
}

function rp_(num) {
  const n = Math.round(Number(num) || 0);
  const sign = n < 0 ? '-' : '';
  return sign + 'Rp ' + Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function escapeHtml_(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}


/* ============================================================================
 * 7. GEMINI AI AGENT & MULTIMODAL OCR VISION ENGINE (v1.2)
 * ============================================================================ */

function getGeminiConfig_() {
  const props = PropertiesService.getScriptProperties();
  const apiKey = props.getProperty('GEMINI_API_KEY') || '';
  const model = props.getProperty('GEMINI_MODEL') || 'gemini-3.5-flash-lite';
  return { apiKey, model };
}

function callGemini_(parts, systemInstruction, expectJson) {
  const cfg = getGeminiConfig_();
  if (!cfg.apiKey) {
    throw new Error('GEMINI_API_KEY belum diisi di SETUP_CONFIG / ScriptProperties.');
  }

  const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(cfg.model) + ':generateContent';
  const payload = {
    contents: [{ role: 'user', parts: parts }],
    generationConfig: {
      temperature: expectJson ? 0.15 : 0.4,
      maxOutputTokens: 1200
    }
  };
  if (systemInstruction) {
    payload.systemInstruction = { parts: [{ text: systemInstruction }] };
  }
  if (expectJson) {
    payload.generationConfig.responseMimeType = 'application/json';
  }

  const res = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-goog-api-key': cfg.apiKey },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });

  const code = res.getResponseCode();
  const raw = res.getContentText();
  if (code !== 200) {
    throw new Error('Gemini API Error (' + code + '): ' + raw.slice(0, 220));
  }

  const json = JSON.parse(raw);
  const text = json && json.candidates && json.candidates[0] &&
    json.candidates[0].content && json.candidates[0].content.parts &&
    json.candidates[0].content.parts[0] && json.candidates[0].content.parts[0].text;
  if (!text) {
    throw new Error('Gemini tidak mengembalikan teks respons.');
  }
  return text.trim();
}

function parseJsonSafe_(rawText) {
  const cleaned = String(rawText || '')
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  return JSON.parse(cleaned);
}

function buildBusinessContextSnapshot_() {
  const stok = getSheetRecords_(SHEETS.STOK);
  const belanjaPending = getSheetRecords_(SHEETS.BELANJA).filter(b => b.status === 'PERLU_BELI');
  const repToday = buildFinancialReport_('today');
  const repMonth = buildFinancialReport_('month');
  const menu = getSheetRecords_(SHEETS.MENU).map(m => m.nama_menu + ' (' + rp_(m.harga_jual) + ')');

  return [
    'Tanggal hari ini: ' + todayStr_() + ' (' + nowDisplay_() + ')',
    'Stok saat ini: ' + stok.map(s => '[' + s.id_stok + '] ' + s.nama_item + ': ' + s.stok_saat_ini + ' ' + s.satuan).join('; '),
    'List belanja PERLU_BELI (' + belanjaPending.length + '): ' + belanjaPending.map(b => b.nama_bahan + ' ' + b.qty + ' ' + b.satuan).join('; '),
    'Laporan hari ini: omzet=' + rp_(repToday.omzet) + ', transaksi=' + repToday.jumlah_transaksi +
      ', ayam_terjual=' + repToday.total_ayam_terjual + ' ptg, belanja_bahan=' + rp_(repToday.belanja_bahan_aktual) +
      ', ops=' + rp_(repToday.pengeluaran_ops) + ', laba_bersih_kas=' + rp_(repToday.laba_bersih_kas) +
      ' (' + repToday.margin_persen + '%)',
    'Laporan bulan ini: omzet=' + rp_(repMonth.omzet) + ', belanja_bahan=' + rp_(repMonth.belanja_bahan_aktual) +
      ', ops=' + rp_(repMonth.pengeluaran_ops) + ', laba_bersih_kas=' + rp_(repMonth.laba_bersih_kas),
    'Daftar menu aktif: ' + menu.join(', ')
  ].join('\n');
}

function runAiAgent_(userText, sourceLabel, operator) {
  const ctx = buildBusinessContextSnapshot_();
  const sys = [
    'Kamu adalah Asisten AI Operasional pintar untuk UMKM Ayam Geprek Rakyat Jambi.',
    'Jawab singkat, ramah, dan langsung ke inti dalam Bahasa Indonesia.',
    'Kembalikan HANYA objek JSON valid dengan skema:',
    '{',
    '  "reply": "jawaban singkat ke pengguna",',
    '  "actions": [',
    '    { "type": "adjust_stock", "id_stok": "STK-AYAM-01", "perubahan": 25, "keterangan": "goreng baru" },',
    '    { "type": "add_shopping", "nama_bahan": "...", "kategori": "Bahan Pokok", "qty": 1, "satuan": "kg", "estimasi_harga": 50000, "status": "PERLU_BELI" },',
    '    { "type": "complete_shopping", "keyword": "ayam", "harga_aktual": 175000 },',
    '    { "type": "add_finance", "tipe": "PENGELUARAN_OPS", "kategori": "Operasional", "nominal": 44000, "keterangan": "Gas 2 tabung" }',
    '  ]',
    '}',
    'Jika pengguna hanya bertanya atau mengobrol tanpa meminta pencatatan/perubahan data, kosongkan array "actions": [].',
    'Untuk tipe add_finance gunakan salah satu: PENGELUARAN_OPS, MODAL_AWAL, PEMASUKAN_LAIN, PENARIKAN_PRIVE.',
    'Gunakan id_stok yang persis ada di snapshot untuk adjust_stock.'
  ].join('\n');

  const prompt = 'DATA LIVE USAHA:\n' + ctx + '\n\nPESAN PENGGUNA:\n' + userText;
  const raw = callGemini_([{ text: prompt }], sys, true);
  const parsed = parseJsonSafe_(raw);
  const actions = Array.isArray(parsed.actions) ? parsed.actions : [];
  const executed = [];

  withLock_(() => {
    actions.forEach(a => {
      if (!a || !a.type) return;
      if (a.type === 'adjust_stock' && a.id_stok && Number(a.perubahan)) {
        const res = adjustStockInternal_(String(a.id_stok), Number(a.perubahan), sourceLabel, String(a.keterangan || 'Via AI Agent'), operator);
        if (res && res.ok) {
          executed.push('Stok ' + res.nama_item + ': ' + (Number(a.perubahan) > 0 ? '+' : '') + a.perubahan + ' -> sisa ' + res.stok_sesudah + ' ' + res.satuan);
        }
      } else if (a.type === 'add_shopping' && a.nama_bahan) {
        const res = addShoppingItem_({
          nama_bahan: a.nama_bahan,
          kategori: a.kategori || 'Bahan Pokok',
          qty: Number(a.qty) || 1,
          satuan: a.satuan || 'pcs',
          estimasi_harga: Number(a.estimasi_harga) || 0,
          harga_aktual: a.status === 'SUDAH_BELI' ? (Number(a.harga_aktual || a.estimasi_harga) || 0) : 0,
          status: a.status === 'SUDAH_BELI' ? 'SUDAH_BELI' : 'PERLU_BELI',
          catatan: a.catatan || 'Via AI Agent'
        }, sourceLabel);
        if (res && res.ok) executed.push('Belanja: ' + a.nama_bahan + ' (' + (a.qty || 1) + ' ' + (a.satuan || 'pcs') + ')');
      } else if (a.type === 'complete_shopping' && a.keyword) {
        const key = String(a.keyword).toLowerCase();
        const match = getSheetRecords_(SHEETS.BELANJA).find(b => b.status === 'PERLU_BELI' && String(b.nama_bahan).toLowerCase().indexOf(key) !== -1);
        if (match) {
          const res = completeShoppingItem_({ id_belanja: match.id_belanja, harga_aktual: Number(a.harga_aktual) || 0 }, sourceLabel);
          if (res && res.ok) executed.push('Selesai belanja: ' + res.nama_bahan + ' ' + rp_(res.harga_aktual));
        }
      } else if (a.type === 'add_finance' && Number(a.nominal) > 0) {
        const res = addFinanceEntry_({
          tipe: a.tipe || 'PENGELUARAN_OPS',
          kategori: a.kategori || 'Operasional',
          nominal: Number(a.nominal),
          keterangan: a.keterangan || 'Via AI Agent'
        }, sourceLabel, operator);
        if (res && res.ok) executed.push('Kas (' + (a.tipe || 'PENGELUARAN_OPS') + '): ' + rp_(a.nominal) + ' — ' + (a.keterangan || ''));
      }
    });
  });

  return {
    reply: String(parsed.reply || 'Siap, permintaan diproses.'),
    executed: executed
  };
}

function scanAndIngestImage_(base64Data, mimeType, caption, sourceLabel, operator) {
  const safeMime = (mimeType && mimeType.indexOf('image/') === 0) ? mimeType : 'image/jpeg';
  const stok = getSheetRecords_(SHEETS.STOK).map(s => '[' + s.id_stok + '] ' + s.nama_item + ' (' + s.satuan + ')').join('; ');

  const sys = [
    'Kamu adalah mesin OCR & akuntan AI untuk UMKM Ayam Geprek Rakyat Jambi.',
    'Analisis foto yang dikirim: bisa berupa struk belanja pasar/minimarket/bahan pokok, nota tulis tangan, buku kas/laporan penjualan manual, atau catatan stok.',
    'Kembalikan HANYA JSON valid dengan skema:',
    '{',
    '  "doc_type": "BELANJA_STRUK" | "LAPORAN_MANUAL" | "RESTOCK_STOK" | "TIDAK_DIKENALI",',
    '  "tanggal": "YYYY-MM-DD (atau kosong jika tidak terbaca)",',
    '  "toko_atau_judul": "nama toko / judul laporan",',
    '  "ringkasan": "ringkasan 1-2 kalimat hasil baca OCR",',
    '  "items_belanja": [',
    '    { "nama_bahan": "...", "kategori": "Ayam Mentah|Bumbu & Sambal|Minyak & Tepung|Beras|Minuman Saset|Kemasan & Gas|Bahan Pokok", "qty": 1, "satuan": "kg", "harga": 50000 }',
    '  ],',
    '  "omzet_entries": [ { "nominal": 0, "keterangan": "..." } ],',
    '  "biaya_entries": [ { "nominal": 0, "kategori": "Operasional", "keterangan": "..." } ],',
    '  "stok_adjustments": [ { "id_stok": "STK-AYAM-01", "perubahan": 0, "keterangan": "..." } ]',
    '}',
    'Stok valid: ' + stok,
    'Pastikan semua nominal angka murni tanpa titik/Rp (contoh: 35000).'
  ].join('\n');

  const userPrompt = 'Baca foto ini secara teliti dan ekstrak seluruh angka/item ke format JSON.' + (caption ? '\nCatatan pengguna: ' + caption : '');
  const parts = [
    { text: userPrompt },
    { inline_data: { mime_type: safeMime, data: base64Data } }
  ];

  const raw = callGemini_(parts, sys, true);
  const data = parseJsonSafe_(raw);
  const tgl = normalizeDateStr_(data.tanggal) || todayStr_();
  const saved = [];

  withLock_(() => {
    // 1. Masukkan item belanja (status SUDAH_BELI agar otomatis masuk Laba Rugi)
    (data.items_belanja || []).forEach(it => {
      const harga = Math.max(0, Number(it.harga) || 0);
      if (!it.nama_bahan || harga <= 0) return;
      const res = addShoppingItem_({
        tanggal: tgl,
        nama_bahan: String(it.nama_bahan),
        kategori: String(it.kategori || 'Bahan Pokok'),
        qty: Math.max(0.1, Number(it.qty) || 1),
        satuan: String(it.satuan || 'pcs'),
        estimasi_harga: harga,
        harga_aktual: harga,
        status: 'SUDAH_BELI',
        catatan: 'OCR AI: ' + String(data.toko_atau_judul || caption || 'Foto Struk')
      }, sourceLabel);
      if (res && res.ok) saved.push('Belanja: ' + it.nama_bahan + ' — ' + rp_(harga));
    });

    // 2. Masukkan omzet dari laporan manual tulis tangan
    (data.omzet_entries || []).forEach(om => {
      const nom = Math.max(0, Number(om.nominal) || 0);
      if (nom <= 0) return;
      const res = addFinanceEntry_({
        tanggal: tgl,
        tipe: 'PEMASUKAN_LAIN',
        kategori: 'Laporan Manual',
        nominal: nom,
        keterangan: 'OCR AI: ' + String(om.keterangan || data.toko_atau_judul || 'Pemasukan manual')
      }, sourceLabel, operator);
      if (res && res.ok) saved.push('Pemasukan Manual: ' + rp_(nom) + ' (' + (om.keterangan || 'Omzet') + ')');
    });

    // 3. Masukkan biaya operasional dari laporan manual
    (data.biaya_entries || []).forEach(bi => {
      const nom = Math.max(0, Number(bi.nominal) || 0);
      if (nom <= 0) return;
      const res = addFinanceEntry_({
        tanggal: tgl,
        tipe: 'PENGELUARAN_OPS',
        kategori: String(bi.kategori || 'Operasional'),
        nominal: nom,
        keterangan: 'OCR AI: ' + String(bi.keterangan || data.toko_atau_judul || 'Biaya manual')
      }, sourceLabel, operator);
      if (res && res.ok) saved.push('Biaya Ops: ' + rp_(nom) + ' (' + (bi.keterangan || 'Biaya') + ')');
    });

    // 4. Penyesuaian stok jika foto adalah laporan restock
    (data.stok_adjustments || []).forEach(st => {
      const delta = Number(st.perubahan) || 0;
      if (!st.id_stok || delta === 0) return;
      const res = adjustStockInternal_(String(st.id_stok), delta, sourceLabel, 'OCR AI: ' + String(st.keterangan || 'Catatan stok'), operator);
      if (res && res.ok) saved.push('Stok ' + res.nama_item + ': ' + (delta > 0 ? '+' : '') + delta + ' -> ' + res.stok_sesudah);
    });
  });

  return {
    doc_type: data.doc_type || 'TIDAK_DIKENALI',
    toko_atau_judul: data.toko_atau_judul || '',
    tanggal: tgl,
    ringkasan: data.ringkasan || '',
    saved: saved
  };
}

function handleTelegramAiAgent_(text, chatId, fromName) {
  try {
    const out = runAiAgent_(text, 'TELEGRAM_AI', fromName);
    let reply = '🤖 ' + escapeHtml_(out.reply);
    if (out.executed && out.executed.length > 0) {
      reply += '\n\n<b>Tindakan Tercatat ke Sheets:</b>\n' + out.executed.map(x => '✅ ' + escapeHtml_(x)).join('\n');
    }
    sendTelegram_(chatId, reply);
  } catch (err) {
    sendTelegram_(chatId, '⚠️ <b>AI Agent belum siap:</b> ' + escapeHtml_(err.message || String(err)));
  }
}

function handleTelegramPhoto_(fileId, caption, chatId, fromName) {
  const token = PropertiesService.getScriptProperties().getProperty('TELEGRAM_BOT_TOKEN');
  if (!token) return;
  try {
    sendTelegram_(chatId, '🔍 <i>Membaca foto dengan Gemini AI OCR... mohon tunggu sebentar.</i>');

    const metaRes = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/getFile?file_id=' + encodeURIComponent(fileId), { muteHttpExceptions: true });
    const metaJson = JSON.parse(metaRes.getContentText());
    if (!metaJson.ok || !metaJson.result || !metaJson.result.file_path) {
      throw new Error('Gagal mengunduh metadata foto dari Telegram.');
    }

    const fileUrl = 'https://api.telegram.org/file/bot' + token + '/' + metaJson.result.file_path;
    const imgBlob = UrlFetchApp.fetch(fileUrl, { muteHttpExceptions: true }).getBlob();
    // Force image/jpeg untuk upload galeri agar selalu diterima Gemini API
    const base64Data = Utilities.base64Encode(imgBlob.getBytes());
    const result = scanAndIngestImage_(base64Data, 'image/jpeg', caption, 'TELEGRAM_OCR', fromName);

    let msg = '📸 <b>HASIL SCAN FOTO (' + escapeHtml_(result.doc_type) + ')</b>\n';
    if (result.toko_atau_judul) msg += 'Sumber: <b>' + escapeHtml_(result.toko_atau_judul) + '</b> (' + result.tanggal + ')\n';
    if (result.ringkasan) msg += escapeHtml_(result.ringkasan) + '\n';

    if (result.saved && result.saved.length > 0) {
      msg += '\n<b>Otomatis Dicatat ke Google Sheets:</b>\n' + result.saved.map(s => '✅ ' + escapeHtml_(s)).join('\n');
    } else {
      msg += '\n<i>Tidak ada nominal/item pasti yang disimpan otomatis. Coba kirim foto yang lebih terang dan jelas.</i>';
    }
    sendTelegram_(chatId, msg);
  } catch (err) {
    sendTelegram_(chatId, '❌ <b>Gagal scan foto:</b> ' + escapeHtml_(err.message || String(err)));
  }
}

function handleAiChatApi_(payload, user) {
  const message = String(payload.message || '').trim();
  if (!message) return { ok: false, error: 'Pesan tidak boleh kosong.' };
  const out = runAiAgent_(message, 'WEB_AI', user);
  return { ok: true, reply: out.reply, executed: out.executed };
}

function handleAiScanImageApi_(payload, user) {
  const dataUrl = String(payload.image_data_url || '').trim();
  if (!dataUrl || dataUrl.indexOf('base64,') === -1) {
    return { ok: false, error: 'Data foto tidak valid.' };
  }
  const splitIdx = dataUrl.indexOf('base64,');
  const header = dataUrl.slice(0, splitIdx);
  const b64 = dataUrl.slice(splitIdx + 7);
  const mimeMatch = header.match(/data:([^;]+);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const caption = String(payload.caption || '').trim();

  const result = scanAndIngestImage_(b64, mime, caption, 'WEB_OCR', user);
  return { ok: true, result: result };
}


/* ============================================================================
 * 8. AYAM BAKAR STOCK, MULTI-USER (OWNER/KASIR) & TELEGRAM RECEIPT BROADCAST (v1.4)
 * ============================================================================ */

function ensureAyamBakarStock_() {
  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName(SHEETS.STOK);
  if (!sh || sh.getLastRow() === 0) return;
  const values = sh.getDataRange().getValues();
  for (let r = 1; r < values.length; r++) {
    if (String(values[r][0]) === 'STK-AYAM-BAKAR-01') return;
  }
  sh.appendRow(['STK-AYAM-BAKAR-01', 'Ayam Bakar Siap Jual', 'AYAM_BAKAR', 'potong', 25, 0, 0, 25, 8, 7800, nowIso_()]);
}

function ensureUsersSheet_() {
  const ss = getSpreadsheet_();
  let sh = ss.getSheetByName(SHEETS.USERS);
  if (!sh) {
    sh = ss.insertSheet(SHEETS.USERS);
  }
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, 8).setValues([['username', 'nama_lengkap', 'role', 'password_salt', 'password_hash', 'telegram_chat_id', 'aktif', 'created_at']]);
    sh.getRange(1, 1, 1, 8)
      .setBackground('#7F1D1D')
      .setFontColor('#FFFFFF')
      .setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function findEmployeeByUsername_(username) {
  ensureUsersSheet_();
  const list = getSheetRecords_(SHEETS.USERS);
  const target = String(username || '').trim().toLowerCase();
  return list.find(u => String(u.username || '').trim().toLowerCase() === target) || null;
}

function getSafeUsersList_(viewerRole) {
  ensureUsersSheet_();
  const props = PropertiesService.getScriptProperties();
  const upViewer = String(viewerRole || 'OWNER').toUpperCase();
  const isViewerDev = (upViewer === 'DEVELOPER');
  const primaryDev = (props.getProperty('DEV_USERNAME') || 'developer').toLowerCase();
  const primaryOwner = (props.getProperty('ADMIN_USERNAME') || 'owner').toLowerCase();

  const list = [];
  if (isViewerDev && props.getProperty('DEV_PASSWORD_HASH')) {
    list.push({
      username: primaryDev,
      nama_lengkap: 'Developer (Superadmin Utama)',
      role: 'DEVELOPER',
      telegram_chat_id: props.getProperty('TELEGRAM_DEV_CHAT_IDS') || 'Belum diset',
      aktif: 'YA',
      created_at: 'Akun Sistem',
      is_system: true
    });
  }
  if (props.getProperty('ADMIN_PASSWORD_HASH')) {
    list.push({
      username: primaryOwner,
      nama_lengkap: 'Owner (Pemilik Usaha)',
      role: 'OWNER',
      telegram_chat_id: props.getProperty('TELEGRAM_ALLOWED_CHAT_IDS') || 'OTP ke Owner',
      aktif: 'YA',
      created_at: 'Akun Sistem',
      is_system: true
    });
  }

  const sheetUsers = getSheetRecords_(SHEETS.USERS)
    .filter(u => {
      const uname = String(u.username || '').trim().toLowerCase();
      return uname && uname !== primaryDev && uname !== primaryOwner;
    })
    .map(u => ({
      username: u.username,
      nama_lengkap: u.nama_lengkap,
      role: String(u.role || 'KASIR').toUpperCase(),
      telegram_chat_id: u.telegram_chat_id || '',
      aktif: u.aktif || 'YA',
      created_at: u.created_at || '',
      is_system: false
    }));

  return list.concat(sheetUsers);
}

function saveEmployeeUser_(payload, actorUser, actorRole) {
  const sh = ensureUsersSheet_();
  const username = String(payload.username || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
  const nama = String(payload.nama_lengkap || '').trim();
  const password = String(payload.password || '');
  const rawRole = String(payload.role || 'KASIR').toUpperCase();
  const role = (rawRole === 'DEVELOPER' || rawRole === 'OWNER') ? rawRole : 'KASIR';
  const isActorDev = (String(actorRole || '').toUpperCase() === 'DEVELOPER');
  const tgId = String(payload.telegram_chat_id || '').replace(/[^0-9]/g, '');
  const aktif = (payload.aktif === 'TIDAK') ? 'TIDAK' : 'YA';

  if (!username || username.length < 3) return { ok: false, error: 'Username minimal 3 karakter (huruf/angka).' };
  if (!nama) return { ok: false, error: 'Nama lengkap user wajib diisi.' };
  if (role === 'DEVELOPER' && !isActorDev) {
    return { ok: false, error: 'Hanya Developer (Superadmin) yang dapat membuat atau menetapkan role Developer.' };
  }

  const primaryOwner = (PropertiesService.getScriptProperties().getProperty('ADMIN_USERNAME') || 'owner').toLowerCase();
  const primaryDev = (PropertiesService.getScriptProperties().getProperty('DEV_USERNAME') || 'developer').toLowerCase();
  if (username === primaryOwner || username === primaryDev) {
    return { ok: false, error: 'Username "' + username + '" adalah akun sistem utama (Owner/Developer).' };
  }

  const values = sh.getDataRange().getValues();
  for (let r = 1; r < values.length; r++) {
    if (String(values[r][0]).trim().toLowerCase() === username) {
      if (String(values[r][2] || '').toUpperCase() === 'DEVELOPER' && !isActorDev) {
        return { ok: false, error: 'Akun Developer tidak dapat diubah oleh Owner.' };
      }
      let salt = values[r][3];
      let hash = values[r][4];
      if (password) {
        if (password.length < 6) return { ok: false, error: 'Kata sandi baru minimal 6 karakter.' };
        salt = generateRandomHex_(32);
        hash = hashPassword_(password, salt);
      }
      sh.getRange(r + 1, 1, 1, 8).setValues([[
        username, sanitizeCell_(nama), role, salt, hash, tgId, aktif, values[r][7] || nowIso_()
      ]]);
      logAudit_('SAVE_USER', actorUser, 'SUCCESS', 'Update user: ' + username + ' (' + role + ')');
      return { ok: true, message: 'Data user "' + nama + '" diperbarui.' };
    }
  }

  if (password.length < 6) return { ok: false, error: 'Kata sandi untuk user baru minimal 6 karakter.' };
  const salt = generateRandomHex_(32);
  const hash = hashPassword_(password, salt);
  sh.appendRow([username, sanitizeCell_(nama), role, salt, hash, tgId, aktif, nowIso_()]);
  logAudit_('CREATE_USER', actorUser, 'SUCCESS', 'Tambah user baru: ' + username + ' (' + role + ')');
  notifyAdmins_('👤 <b>User Karyawan Baru Ditambahkan</b>\nNama: <b>' + escapeHtml_(nama) + '</b>\nUsername: <code>' + escapeHtml_(username) + '</code>\nRole: <b>' + role + '</b>');
  return { ok: true, message: 'Akun karyawan "' + nama + '" berhasil dibuat.' };
}

function deleteEmployeeUser_(payload, actorUser, actorRole) {
  const username = String(payload.username || '').trim().toLowerCase();
  if (!username) return { ok: false, error: 'Username kosong.' };
  const isActorDev = (String(actorRole || '').toUpperCase() === 'DEVELOPER');
  const sh = ensureUsersSheet_();
  const values = sh.getDataRange().getValues();
  for (let r = 1; r < values.length; r++) {
    if (String(values[r][0]).trim().toLowerCase() === username) {
      if (String(values[r][2] || '').toUpperCase() === 'DEVELOPER' && !isActorDev) {
        return { ok: false, error: 'Akun Developer tidak dapat dihapus oleh Owner.' };
      }
      sh.deleteRow(r + 1);
      handleLogoutAll_(actorUser);
      logAudit_('DELETE_USER', actorUser, 'SUCCESS', 'Hapus user: ' + username);
      return { ok: true, message: 'Akun "' + username + '" dihapus.' };
    }
  }
  return { ok: false, error: 'User tidak ditemukan.' };
}

function sendReceiptToTelegramAdmins_(trxId, senderName) {
  const id = String(trxId || '').trim();
  if (!id) return { ok: false, error: 'ID transaksi kosong.' };

  const trx = getSheetRecords_(SHEETS.TRANSAKSI).find(t => String(t.id_transaksi) === id);
  if (!trx) return { ok: false, error: 'Transaksi tidak ditemukan.' };

  const profil = getProfileObject_();
  let items = [];
  try { items = JSON.parse(trx.items_json || '[]'); } catch (e) {}

  let lines = [
    '🧾 <b>STRUK TRANSAKSI — ' + escapeHtml_(profil.nama_usaha || 'AYAM GEPREK RAKYAT') + '</b>',
    'No: <code>' + escapeHtml_(trx.id_transaksi) + '</code>',
    'Waktu: ' + escapeHtml_(trx.tanggal) + ' ' + escapeHtml_(trx.waktu),
    'Kasir: <b>' + escapeHtml_(trx.kasir) + '</b> | Bayar: <b>' + escapeHtml_(trx.metode_bayar) + '</b>',
    '────────────────────'
  ];
  items.forEach(it => {
    lines.push('• ' + escapeHtml_(it.nama_menu) + (it.level ? ' [' + escapeHtml_(it.level) + ']' : '') + ' — ' + it.qty + 'x ' + rp_(it.harga) + ' = <b>' + rp_(it.subtotal || it.qty * it.harga) + '</b>');
  });
  lines.push('────────────────────');
  if (Number(trx.diskon) > 0) lines.push('Diskon: -' + rp_(trx.diskon));
  lines.push('💰 <b>TOTAL: ' + rp_(trx.total_bayar) + '</b>');
  if (String(trx.metode_bayar) === 'TUNAI') {
    lines.push('Tunai: ' + rp_(trx.uang_diterima) + ' | Kembali: ' + rp_(trx.kembalian));
  }
  lines.push('<i>Dikirim oleh: ' + escapeHtml_(senderName) + '</i>');

  const ok = notifyAdmins_(lines.join('\n'));
  if (!ok) return { ok: false, error: 'Gagal mengirim struk ke Telegram. Cek TELEGRAM_ALLOWED_CHAT_IDS.' };
  return { ok: true, message: 'Struk berhasil dikirim ke semua Telegram Admin yang terdaftar.' };
}

/* ============================================================================
 * 9. SHIFT LOCK, BLIND CLOSING, VOID APPROVAL, OPNAME & TELEGRAM CONFIG (v1.5)
 * ============================================================================ */

function ensureShiftsSheet_() {
  const ss = getSpreadsheet_();
  let sh = ss.getSheetByName(SHEETS.SHIFTS);
  if (!sh) sh = ss.insertSheet(SHEETS.SHIFTS);
  if (sh.getLastRow() === 0) {
    const hdr = [
      'id_shift', 'username', 'nama_kasir', 'waktu_buka', 'waktu_tutup', 'status',
      'modal_awal', 'stok_awal_geprek', 'stok_awal_bakar',
      'sistem_tunai', 'sistem_qris', 'sistem_transfer',
      'sistem_sisa_geprek', 'sistem_sisa_bakar',
      'fisik_tunai', 'fisik_sisa_geprek', 'fisik_sisa_bakar',
      'selisih_kas', 'selisih_geprek', 'selisih_bakar', 'catatan'
    ];
    sh.getRange(1, 1, 1, hdr.length).setValues([hdr]);
    sh.getRange(1, 1, 1, hdr.length).setBackground('#7F1D1D').setFontColor('#FFFFFF').setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function getActiveShiftForUser_(username) {
  if (!username) return null;
  ensureShiftsSheet_();
  const target = String(username).trim().toLowerCase();
  const list = getSheetRecords_(SHEETS.SHIFTS);
  for (let i = list.length - 1; i >= 0; i--) {
    const s = list[i];
    if (String(s.username || '').trim().toLowerCase() === target && String(s.status) === 'AKTIF') {
      return s;
    }
  }
  return null;
}

function openKasirShift_(payload, username, displayName) {
  const existing = getActiveShiftForUser_(username);
  if (existing) return { ok: true, shift: existing, message: 'Shift sudah aktif.' };

  const sh = ensureShiftsSheet_();
  const modalAwal = Math.max(0, Number(payload.modal_awal) || 0);
  const stok = getSheetRecords_(SHEETS.STOK);
  const stGep = stok.find(x => x.id_stok === 'STK-AYAM-01');
  const stBkr = stok.find(x => x.id_stok === 'STK-AYAM-BAKAR-01');
  const awalGep = stGep ? Number(stGep.stok_saat_ini) : 0;
  const awalBkr = stBkr ? Number(stBkr.stok_saat_ini) : 0;

  const idShift = 'SHF-' + Utilities.formatDate(new Date(), TIMEZONE, 'yyyyMMdd-HHmmss');
  const now = nowIso_();
  sh.appendRow([
    idShift, username, sanitizeCell_(displayName), now, '', 'AKTIF',
    modalAwal, awalGep, awalBkr,
    0, 0, 0, awalGep, awalBkr,
    0, 0, 0, 0, 0, 0, ''
  ]);

  logAudit_('SHIFT_OPEN', username, 'SUCCESS', 'Buka shift ' + idShift + ' | Modal laci: ' + rp_(modalAwal) + ' | Geprek: ' + awalGep + ', Bakar: ' + awalBkr);
  notifyAdmins_(
    '🟢 <b>SHIFT KASIR DIBUKA</b>\n' +
    'Kasir: <b>' + escapeHtml_(displayName) + '</b> (<code>' + escapeHtml_(username) + '</code>)\n' +
    'Modal Laci: <b>' + rp_(modalAwal) + '</b>\n' +
    'Stok Awal: Geprek <b>' + awalGep + ' ptg</b> | Bakar <b>' + awalBkr + ' ptg</b>\n' +
    'Waktu: ' + nowDisplay_()
  );

  return { ok: true, shift: getActiveShiftForUser_(username), message: 'Shift berhasil dibuka! Kasir siap digunakan.' };
}

function closeKasirShift_(payload, username, displayName, role) {
  const sh = ensureShiftsSheet_();
  const values = sh.getDataRange().getValues();
  const headers = values[0];
  const target = String(username || '').trim().toLowerCase();

  let rowIdx = -1;
  for (let r = values.length - 1; r >= 1; r--) {
    if (String(values[r][1]).trim().toLowerCase() === target && String(values[r][5]) === 'AKTIF') {
      rowIdx = r;
      break;
    }
  }
  if (rowIdx === -1) return { ok: false, error: 'Tidak ada shift aktif untuk ditutup.' };

  const idShift = String(values[rowIdx][0]);
  const waktuBuka = String(values[rowIdx][3]);
  const modalAwal = Number(values[rowIdx][6]) || 0;

  const fisikTunai = Math.max(0, Number(payload.fisik_tunai) || 0);
  const fisikGeprek = Math.max(0, Number(payload.fisik_sisa_geprek) || 0);
  const fisikBakar = Math.max(0, Number(payload.fisik_sisa_bakar) || 0);
  const catatan = String(payload.catatan || '').trim();

  // Hitung total penjualan sistem sejak waktuBuka (berdasarkan tanggal & kasir)
  const trxList = getSheetRecords_(SHEETS.TRANSAKSI);
  let sisTunai = 0, sisQris = 0, sisTf = 0;
  const openDate = waktuBuka.slice(0, 10);
  const openTime = waktuBuka.slice(11, 19) || '00:00:00';
  trxList.forEach(t => {
    if (String(t.status) !== 'LUNAS') return;
    const tDate = normalizeDateStr_(t.tanggal);
    const tTime = String(t.waktu || '00:00:00');
    if (tDate < openDate || (tDate === openDate && tTime < openTime)) return;
    const kasirStr = String(t.kasir || '').toLowerCase();
    if (!kasirStr.includes(target) && !kasirStr.includes(String(displayName || '').toLowerCase())) return;
    const tot = Number(t.total_bayar) || 0;
    const m = String(t.metode_bayar || 'TUNAI').toUpperCase();
    if (m === 'TUNAI') sisTunai += tot;
    else if (m === 'QRIS') sisQris += tot;
    else sisTf += tot;
  });

  const expectedCash = modalAwal + sisTunai;
  const stok = getSheetRecords_(SHEETS.STOK);
  const stGep = stok.find(x => x.id_stok === 'STK-AYAM-01');
  const stBkr = stok.find(x => x.id_stok === 'STK-AYAM-BAKAR-01');
  const sisGep = stGep ? Number(stGep.stok_saat_ini) : 0;
  const sisBkr = stBkr ? Number(stBkr.stok_saat_ini) : 0;

  const selisihKas = fisikTunai - expectedCash;
  const selisihGeprek = fisikGeprek - sisGep;
  const selisihBakar = fisikBakar - sisBkr;
  const hasFraud = (selisihKas !== 0 || selisihGeprek !== 0 || selisihBakar !== 0);

  const now = nowIso_();
  sh.getRange(rowIdx + 1, 5, 1, 17).setValues([[
    now, 'SELESAI',
    modalAwal, values[rowIdx][7], values[rowIdx][8],
    sisTunai, sisQris, sisTf,
    sisGep, sisBkr,
    fisikTunai, fisikGeprek, fisikBakar,
    selisihKas, selisihGeprek, selisihBakar,
    sanitizeCell_(catatan)
  ]]);

  const summaryText = 'Tutup shift ' + idShift + ' | Selisih Kas: ' + rp_(selisihKas) + ' | Selisih Geprek: ' + selisihGeprek + ' | Selisih Bakar: ' + selisihBakar;
  logAudit_(hasFraud ? 'FRAUD_ALERT' : 'SHIFT_CLOSE', username, hasFraud ? 'SELISIH' : 'OK', summaryText + (catatan ? ' | ' + catatan : ''));

  const tgCfg = getTelegramSettings_();
  if (tgCfg.alert_shift || (hasFraud && tgCfg.alert_fraud)) {
    notifyAdmins_(
      (hasFraud ? '🚨 <b>LAPORAN TUTUP SHIFT — TERDETEKSI SELISIH!</b>\n' : '🔒 <b>LAPORAN TUTUP SHIFT (BLIND CLOSING)</b>\n') +
      'Shift: <code>' + idShift + '</code> | Kasir: <b>' + escapeHtml_(displayName) + '</b>\n' +
      'Modal Awal: ' + rp_(modalAwal) + '\n' +
      'Penjualan Tunai Sistem: ' + rp_(sisTunai) + ' (QRIS: ' + rp_(sisQris) + ', TF: ' + rp_(sisTf) + ')\n' +
      'Ekspektasi Laci: <b>' + rp_(expectedCash) + '</b> vs Fisik: <b>' + rp_(fisikTunai) + '</b>\n' +
      'Selisih Kas: <b>' + (selisihKas >= 0 ? '+' : '') + rp_(selisihKas) + '</b>\n' +
      'Ayam Geprek: Sistem ' + sisGep + ' vs Fisik ' + fisikGeprek + ' (<b>' + (selisihGeprek >= 0 ? '+' : '') + selisihGeprek + '</b>)\n' +
      'Ayam Bakar: Sistem ' + sisBkr + ' vs Fisik ' + fisikBakar + ' (<b>' + (selisihBakar >= 0 ? '+' : '') + selisihBakar + '</b>)' +
      (catatan ? '\nCatatan: ' + escapeHtml_(catatan) : '')
    );
  }

  return { ok: true, message: 'Shift berhasil ditutup! Laporan Blind Closing sudah dikirim ke Owner.' };
}

function requestVoidSale_(payload, username, displayName) {
  const trxId = String(payload.id_transaksi || '').trim();
  const reason = String(payload.alasan || '').trim();
  if (!trxId) return { ok: false, error: 'ID transaksi kosong.' };
  if (!reason || reason.length < 3) return { ok: false, error: 'Alasan pengajuan void wajib diisi (min. 3 karakter).' };

  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName(SHEETS.TRANSAKSI);
  const values = sh.getDataRange().getValues();
  const headers = values[0];
  const idxId = headers.indexOf('id_transaksi');
  const idxStatus = headers.indexOf('status');
  const idxNote = headers.indexOf('catatan');
  const idxTotal = headers.indexOf('total_bayar');

  for (let r = 1; r < values.length; r++) {
    if (String(values[r][idxId]) === trxId) {
      if (String(values[r][idxStatus]) !== 'LUNAS') {
        return { ok: false, error: 'Hanya transaksi berstatus LUNAS yang bisa diajukan void.' };
      }
      sh.getRange(r + 1, idxStatus + 1).setValue('PENDING_VOID');
      const prevNote = values[r][idxNote] ? values[r][idxNote] + ' | ' : '';
      sh.getRange(r + 1, idxNote + 1).setValue(sanitizeCell_(prevNote + '[REQ VOID ' + username + ']: ' + reason));

      logAudit_('VOID_REQUEST', username, 'PENDING', trxId + ' (' + rp_(values[r][idxTotal]) + ') — ' + reason);
      notifyAdmins_(
        '⚠️ <b>PERMINTAAN VOID TRANSAKSI</b>\n' +
        'No. Struk: <code>' + escapeHtml_(trxId) + '</code>\n' +
        'Nominal: <b>' + rp_(values[r][idxTotal]) + '</b>\n' +
        'Diajukan oleh: <b>' + escapeHtml_(displayName) + '</b>\n' +
        'Alasan: ' + escapeHtml_(reason) + '\n' +
        '<i>Buka tab Void &amp; Audit Log di Dashboard Owner untuk menyetujui atau menolak.</i>'
      );
      return { ok: true, message: 'Permintaan void dikirim ke Owner untuk persetujuan.' };
    }
  }
  return { ok: false, error: 'Transaksi tidak ditemukan.' };
}

function approveVoidSale_(payload, ownerUser) {
  const res = voidSale_({ id_transaksi: payload.id_transaksi, alasan: payload.alasan || 'Disetujui Owner' }, ownerUser);
  if (res.ok) {
    logAudit_('VOID_APPROVE', ownerUser, 'SUCCESS', 'Menyetujui void ' + payload.id_transaksi);
  }
  return res;
}

function rejectVoidSale_(payload, ownerUser) {
  const trxId = String(payload.id_transaksi || '').trim();
  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName(SHEETS.TRANSAKSI);
  const values = sh.getDataRange().getValues();
  const headers = values[0];
  const idxId = headers.indexOf('id_transaksi');
  const idxStatus = headers.indexOf('status');
  const idxNote = headers.indexOf('catatan');

  for (let r = 1; r < values.length; r++) {
    if (String(values[r][idxId]) === trxId) {
      if (String(values[r][idxStatus]) !== 'PENDING_VOID') {
        return { ok: false, error: 'Transaksi tidak sedang menunggu persetujuan void.' };
      }
      sh.getRange(r + 1, idxStatus + 1).setValue('LUNAS');
      sh.getRange(r + 1, idxNote + 1).setValue(sanitizeCell_((values[r][idxNote] ? values[r][idxNote] + ' | ' : '') + '[VOID DITOLAK Owner]'));
      logAudit_('VOID_REJECT', ownerUser, 'REJECTED', 'Menolak permintaan void ' + trxId);
      return { ok: true, message: 'Permintaan void ditolak. Transaksi tetap LUNAS.' };
    }
  }
  return { ok: false, error: 'Transaksi tidak ditemukan.' };
}

function performStockOpname_(payload, ownerUser) {
  const fisikGep = Math.max(0, Number(payload.fisik_geprek));
  const fisikBkr = Math.max(0, Number(payload.fisik_bakar));
  const catatan = String(payload.catatan || 'Stock Opname Fisik').trim();
  if (isNaN(fisikGep) || isNaN(fisikBkr)) return { ok: false, error: 'Jumlah fisik ayam harus berupa angka.' };

  const stok = getSheetRecords_(SHEETS.STOK);
  const stGep = stok.find(x => x.id_stok === 'STK-AYAM-01');
  const stBkr = stok.find(x => x.id_stok === 'STK-AYAM-BAKAR-01');
  const oldGep = stGep ? Number(stGep.stok_saat_ini) : 0;
  const oldBkr = stBkr ? Number(stBkr.stok_saat_ini) : 0;

  const selGep = fisikGep - oldGep;
  const selBkr = fisikBkr - oldBkr;

  adjustStock_({ id_stok: 'STK-AYAM-01', set_nilai: fisikGep, keterangan: 'Opname: ' + catatan }, 'OPNAME', ownerUser, 'OWNER');
  adjustStock_({ id_stok: 'STK-AYAM-BAKAR-01', set_nilai: fisikBkr, keterangan: 'Opname: ' + catatan }, 'OPNAME', ownerUser, 'OWNER');

  const hasDiff = (selGep !== 0 || selBkr !== 0);
  logAudit_(
    hasDiff ? 'FRAUD_ALERT' : 'STOCK_OPNAME',
    ownerUser,
    hasDiff ? 'SELISIH' : 'COCOK',
    'Opname Geprek: ' + oldGep + '->' + fisikGep + ' (' + (selGep >= 0 ? '+' : '') + selGep + '), Bakar: ' + oldBkr + '->' + fisikBkr + ' (' + (selBkr >= 0 ? '+' : '') + selBkr + ') | ' + catatan
  );

  const tgCfg = getTelegramSettings_();
  if (hasDiff && tgCfg.alert_fraud) {
    notifyAdmins_(
      '📋 <b>HASIL STOCK OPNAME — SELISIH TERDETEKSI</b>\n' +
      'Ayam Geprek: Sistem ' + oldGep + ' vs Fisik ' + fisikGep + ' (<b>' + (selGep >= 0 ? '+' : '') + selGep + ' ptg</b>)\n' +
      'Ayam Bakar: Sistem ' + oldBkr + ' vs Fisik ' + fisikBkr + ' (<b>' + (selBkr >= 0 ? '+' : '') + selBkr + ' ptg</b>)\n' +
      'Catatan: ' + escapeHtml_(catatan)
    );
  }

  return {
    ok: true,
    selisih_geprek: selGep,
    selisih_bakar: selBkr,
    message: hasDiff
      ? 'Stock Opname tersimpan! Selisih Geprek: ' + (selGep >= 0 ? '+' : '') + selGep + ', Bakar: ' + (selBkr >= 0 ? '+' : '') + selBkr + '.'
      : 'Stock Opname tersimpan! Jumlah fisik 100% cocok dengan sistem.'
  };
}

function submitStockReport_(payload, username, displayName) {
  const jenisAyam = String(payload.jenis_ayam || 'Ayam Geprek').trim();
  const jenisLaporan = String(payload.jenis_laporan || 'Masak Baru (Minta Tambah)').trim();
  const jumlah = Math.max(0, Number(payload.jumlah) || 0);
  const keterangan = String(payload.keterangan || '').trim();

  const detail = jenisLaporan + ' — ' + jenisAyam + ' (' + jumlah + ' ptg)' + (keterangan ? ': ' + keterangan : '');
  logAudit_('STOCK_REPORT', username, 'INFO', detail);
  notifyAdmins_(
    '📦 <b>LAPORAN STOK DARI KASIR</b>\n' +
    'Kasir: <b>' + escapeHtml_(displayName) + '</b>\n' +
    'Item: <b>' + escapeHtml_(jenisAyam) + '</b>\n' +
    'Laporan: <b>' + escapeHtml_(jenisLaporan) + '</b> (' + jumlah + ' potong)\n' +
    (keterangan ? 'Catatan: ' + escapeHtml_(keterangan) + '\n' : '') +
    '<i>Silakan verifikasi &amp; update stok lewat Dashboard Owner atau Bot Telegram (/tambahayam atau /tambahayambakar).</i>'
  );
  return { ok: true, message: 'Laporan stok berhasil dikirim ke Telegram Owner & dicatat di Audit Log.' };
}

function logReceiptReprint_(trxId, username, displayName, role) {
  const id = String(trxId || '').trim();
  if (!id || id === 'TEST-PRINT-001') return { ok: true };
  logAudit_('REPRINT_RECEIPT', username, role === 'OWNER' ? 'OWNER' : 'KASIR', 'Cetak ulang struk ' + id);
  if (role !== 'OWNER') {
    notifyAdmins_('🖨️ <b>Info Cetak Ulang Struk</b>\nKasir <b>' + escapeHtml_(displayName) + '</b> mencetak ulang struk <code>' + escapeHtml_(id) + '</code> pada ' + nowDisplay_());
  }
  return { ok: true };
}

function getTelegramSettings_() {
  const props = PropertiesService.getScriptProperties();
  const rawIds = String(props.getProperty('TELEGRAM_ALLOWED_CHAT_IDS') || '');
  const ids = rawIds.split(',').map(s => s.trim()).filter(Boolean);
  let labels = {};
  try { labels = JSON.parse(props.getProperty('TELEGRAM_ALLOWED_LABELS') || '{}'); } catch (e) {}

  return {
    has_bot_token: !!props.getProperty('TELEGRAM_BOT_TOKEN'),
    alert_fraud: props.getProperty('TG_ALERT_FRAUD') !== 'false',
    alert_shift: props.getProperty('TG_ALERT_SHIFT') !== 'false',
    allowed_users: ids.map(id => ({ id: id, label: labels[id] || 'Admin Telegram' }))
  };
}

function saveTelegramSettings_(payload, ownerUser) {
  const props = PropertiesService.getScriptProperties();
  const list = Array.isArray(payload.allowed_users) ? payload.allowed_users : [];
  const cleanIds = [];
  const labels = {};

  list.forEach(item => {
    const id = String(item.id || '').replace(/[^0-9-]/g, '').trim();
    if (!id) return;
    if (cleanIds.indexOf(id) === -1) cleanIds.push(id);
    labels[id] = String(item.label || 'Admin Telegram').trim().slice(0, 40);
  });

  if (cleanIds.length === 0) {
    return { ok: false, error: 'Minimal harus ada 1 Allowed User ID Telegram agar 2FA tetap berjalan.' };
  }

  props.setProperty('TELEGRAM_ALLOWED_CHAT_IDS', cleanIds.join(','));
  props.setProperty('TELEGRAM_ALLOWED_LABELS', JSON.stringify(labels));
  props.setProperty('TG_ALERT_FRAUD', payload.alert_fraud === false ? 'false' : 'true');
  props.setProperty('TG_ALERT_SHIFT', payload.alert_shift === false ? 'false' : 'true');

  logAudit_('TG_SETTINGS', ownerUser, 'SUCCESS', 'Update Allowed IDs (' + cleanIds.length + ' user) & alert toggles');
  return { ok: true, settings: getTelegramSettings_(), message: 'Pengaturan Telegram & Allowed User IDs berhasil disimpan!' };
}

/* ============================================================================
 * 10. DEVELOPER SUPERADMIN SYSTEM CONFIG & WEBHOOK API (v1.6)
 * ============================================================================ */

function getSystemConfig_() {
  const props = PropertiesService.getScriptProperties();
  let ssUrl = '';
  try { ssUrl = getSpreadsheet_().getUrl(); } catch (e) {}
  return {
    app_version: APP_VERSION,
    has_bot_token: !!props.getProperty('TELEGRAM_BOT_TOKEN'),
    has_gemini_key: !!props.getProperty('GEMINI_API_KEY'),
    gemini_model: props.getProperty('GEMINI_MODEL') || 'gemini-3.5-flash-lite',
    require_2fa: props.getProperty('REQUIRE_2FA') !== 'false',
    web_app_url: props.getProperty('WEB_APP_URL') || '',
    github_pages_url: props.getProperty('GITHUB_PAGES_URL') || '',
    spreadsheet_url: ssUrl,
    dev_telegram_chat_ids: props.getProperty('TELEGRAM_DEV_CHAT_IDS') || '',
    session_version: props.getProperty('SESSION_VERSION') || '1'
  };
}

function saveSystemConfig_(payload, devUser) {
  const props = PropertiesService.getScriptProperties();
  const updated = [];

  if (payload.gemini_model && String(payload.gemini_model).trim()) {
    props.setProperty('GEMINI_MODEL', String(payload.gemini_model).trim());
    updated.push('GEMINI_MODEL');
  }
  if (typeof payload.require_2fa === 'boolean') {
    props.setProperty('REQUIRE_2FA', payload.require_2fa ? 'true' : 'false');
    updated.push('REQUIRE_2FA');
  }
  if (payload.web_app_url && String(payload.web_app_url).trim()) {
    props.setProperty('WEB_APP_URL', String(payload.web_app_url).trim());
    updated.push('WEB_APP_URL');
  }
  if (payload.github_pages_url && String(payload.github_pages_url).trim()) {
    props.setProperty('GITHUB_PAGES_URL', String(payload.github_pages_url).trim());
    updated.push('GITHUB_PAGES_URL');
  }
  if (payload.new_bot_token && String(payload.new_bot_token).trim()) {
    props.setProperty('TELEGRAM_BOT_TOKEN', String(payload.new_bot_token).trim());
    updated.push('TELEGRAM_BOT_TOKEN');
  }
  if (payload.new_gemini_key && String(payload.new_gemini_key).trim()) {
    props.setProperty('GEMINI_API_KEY', String(payload.new_gemini_key).trim());
    updated.push('GEMINI_API_KEY');
  }
  if (payload.dev_telegram_chat_ids !== undefined) {
    const cleanedDevIds = String(payload.dev_telegram_chat_ids || '')
      .split(',')
      .map(s => s.replace(/[^0-9-]/g, '').trim())
      .filter(Boolean)
      .join(',');
    props.setProperty('TELEGRAM_DEV_CHAT_IDS', cleanedDevIds);
    updated.push('TELEGRAM_DEV_CHAT_IDS');
  }

  logAudit_('DEV_SYS_CONFIG', devUser, 'SUCCESS', 'Update konfigurasi sistem: ' + (updated.join(', ') || 'tidak ada perubahan'));
  return {
    ok: true,
    system_config: getSystemConfig_(),
    message: 'Konfigurasi sistem Developer berhasil disimpan (' + (updated.join(', ') || 'tersimpan') + ').'
  };
}

function registerTelegramWebhookApi_(devUser) {
  try {
    registerTelegramWebhook();
    logAudit_('DEV_WEBHOOK', devUser, 'SUCCESS', 'Registrasi ulang webhook Telegram dari Dashboard Developer');
    return { ok: true, message: 'Webhook Bot Telegram berhasil didaftarkan ulang!' };
  } catch (err) {
    return { ok: false, error: 'Gagal mendaftarkan webhook: ' + err.message };
  }
}

function handleForgotPasswordStep1_(payload) {
  const props = PropertiesService.getScriptProperties();
  const cache = CacheService.getScriptCache();
  const username = String(payload.username || '').trim().toLowerCase();
  const deviceInfo = String(payload.device || 'Web Browser').slice(0, 80);

  if (!username) {
    return { ok: false, error: 'Masukkan username akun yang ingin direset kata sandinya.' };
  }

  const rateKey = 'FPW_RATE_' + username;
  const reqCount = Number(cache.get(rateKey) || '0');
  if (reqCount >= 5) {
    return { ok: false, error: 'Terlalu banyak permintaan reset. Coba lagi dalam 15 menit.' };
  }
  cache.put(rateKey, String(reqCount + 1), LOCKOUT_SECONDS);

  const expectedDev = (props.getProperty('DEV_USERNAME') || 'developer').toLowerCase();
  const expectedOwner = (props.getProperty('ADMIN_USERNAME') || 'owner').toLowerCase();

  let target = null;
  if (safeEqual_(username, expectedDev) && props.getProperty('DEV_PASSWORD_HASH')) {
    target = { username: expectedDev, name: 'Developer', role: 'DEVELOPER', kind: 'DEV', telegram_chat_id: '' };
  } else if (safeEqual_(username, expectedOwner) && props.getProperty('ADMIN_PASSWORD_HASH')) {
    target = { username: expectedOwner, name: 'Owner', role: 'OWNER', kind: 'OWNER', telegram_chat_id: '' };
  } else {
    const emp = findEmployeeByUsername_(username);
    if (emp && String(emp.aktif) !== 'TIDAK') {
      const r = String(emp.role || 'KASIR').toUpperCase();
      target = {
        username: emp.username,
        name: emp.nama_lengkap || emp.username,
        role: (r === 'DEVELOPER' || r === 'OWNER') ? r : 'KASIR',
        kind: 'SHEET_USER',
        telegram_chat_id: String(emp.telegram_chat_id || '').trim()
      };
    }
  }

  if (!target) {
    logAudit_('FORGOT_PW_STEP1', username, 'NOT_FOUND', deviceInfo);
    return { ok: false, error: 'Username tidak ditemukan atau akun sedang nonaktif.' };
  }

  const otp = generateSixDigitOtp_();
  const challengeId = generateRandomHex_(24);
  const otpHash = sha256Hex_(otp + ':' + challengeId);

  cache.put('FPW_' + challengeId, JSON.stringify({
    username: target.username,
    name: target.name,
    role: target.role,
    kind: target.kind,
    otpHash: otpHash,
    attempts: 0,
    device: deviceInfo
  }), OTP_TTL_SECONDS);

  const msg =
    '🔑 <b>RESET KATA SANDI — AYAM GEPREK RAKYAT JAMBI</b>\n\n' +
    'Akun: <b>' + escapeHtml_(target.name) + '</b> (<code>' + escapeHtml_(target.username) + '</code> &bull; ' + target.role + ')\n' +
    'Kode OTP Reset: <code>' + otp + '</code>\n' +
    'Berlaku: <b>5 menit</b> (sekali pakai)\n' +
    'Perangkat: ' + escapeHtml_(deviceInfo) + '\n' +
    'Waktu: ' + nowDisplay_() + '\n\n' +
    '<i>Jika Anda tidak meminta reset kata sandi, abaikan kode ini.</i>';

  let sent = false;
  const isDevTarget = (target.role === 'DEVELOPER');
  if (isDevTarget) {
    const devIdsRaw = (props.getProperty('TELEGRAM_DEV_CHAT_IDS') || '').trim();
    if (!devIdsRaw && !target.telegram_chat_id) {
      return {
        ok: false,
        error: 'TELEGRAM_DEV_CHAT_IDS belum diisi. Isi User ID Telegram Developer di SETUP_CONFIG lalu jalankan setupDeveloperAccount() di GAS.'
      };
    }
    sent = notifyDevelopers_(msg);
    if (target.telegram_chat_id) {
      if (sendTelegram_(target.telegram_chat_id, msg)) sent = true;
    }
  } else {
    sent = notifyAdmins_(msg);
    if (target.telegram_chat_id) {
      if (sendTelegram_(target.telegram_chat_id, msg)) sent = true;
    }
  }

  if (!sent) {
    return {
      ok: false,
      error: isDevTarget
        ? 'Gagal mengirim OTP reset ke Telegram Developer. Pastikan TELEGRAM_DEV_CHAT_IDS benar & bot sudah di-/start.'
        : 'Gagal mengirim OTP reset ke Telegram. Pastikan Bot Telegram aktif.'
    };
  }

  logAudit_('FORGOT_PW_STEP1', target.username, 'OTP_SENT', target.role + ' | ' + deviceInfo);
  return {
    ok: true,
    challenge_id: challengeId,
    message: isDevTarget
      ? 'Kode OTP reset 6 digit telah dikirim ke Telegram khusus Developer.'
      : 'Kode OTP reset 6 digit telah dikirim ke Telegram Admin/Owner.'
  };
}

function handleForgotPasswordStep2_(payload) {
  const props = PropertiesService.getScriptProperties();
  const cache = CacheService.getScriptCache();
  const challengeId = String(payload.challenge_id || '').trim();
  const otp = String(payload.otp || '').replace(/\D/g, '');
  const newPass = String(payload.new_password || '');
  const confirmPass = String(payload.confirm_password || '');

  if (!challengeId || otp.length !== 6) {
    return { ok: false, error: 'Masukkan 6 digit kode OTP reset dari Telegram.' };
  }
  if (newPass.length < 6) {
    return { ok: false, error: 'Kata sandi baru minimal 6 karakter.' };
  }
  if (newPass !== confirmPass) {
    return { ok: false, error: 'Konfirmasi kata sandi (Retype Password) tidak cocok.' };
  }

  const raw = cache.get('FPW_' + challengeId);
  if (!raw) {
    return { ok: false, error: 'Kode OTP reset sudah kedaluwarsa. Ulangi permintaan lupa kata sandi.' };
  }

  const data = JSON.parse(raw);
  if (data.attempts >= 3) {
    cache.remove('FPW_' + challengeId);
    return { ok: false, error: 'Terlalu banyak percobaan OTP salah. Ulangi dari awal.' };
  }

  const candidate = sha256Hex_(otp + ':' + challengeId);
  if (!safeEqual_(candidate, data.otpHash)) {
    data.attempts += 1;
    cache.put('FPW_' + challengeId, JSON.stringify(data), OTP_TTL_SECONDS);
    return { ok: false, error: 'Kode OTP salah. Sisa percobaan: ' + (3 - data.attempts) };
  }

  cache.remove('FPW_' + challengeId);
  const newSalt = generateRandomHex_(32);
  const newHash = hashPassword_(newPass, newSalt);

  if (data.kind === 'DEV') {
    props.setProperty('DEV_PASSWORD_SALT', newSalt);
    props.setProperty('DEV_PASSWORD_HASH', newHash);
  } else if (data.kind === 'OWNER') {
    props.setProperty('ADMIN_PASSWORD_SALT', newSalt);
    props.setProperty('ADMIN_PASSWORD_HASH', newHash);
  } else {
    const sh = ensureUsersSheet_();
    const values = sh.getDataRange().getValues();
    let updated = false;
    for (let r = 1; r < values.length; r++) {
      if (String(values[r][0]).trim().toLowerCase() === String(data.username).toLowerCase()) {
        sh.getRange(r + 1, 4, 1, 2).setValues([[newSalt, newHash]]);
        updated = true;
        break;
      }
    }
    if (!updated) return { ok: false, error: 'Akun tidak ditemukan di database.' };
  }

  // Cabut sesi lama untuk keamanan
  const nextVer = Number(props.getProperty('SESSION_VERSION') || '1') + 1;
  props.setProperty('SESSION_VERSION', String(nextVer));

  logAudit_('RESET_PASSWORD', data.username, 'SUCCESS', data.role + ' | ' + data.device);
  const resetDoneMsg =
    '✅ <b>Kata Sandi Berhasil Direset</b>\n' +
    'Akun: <b>' + escapeHtml_(data.name) + '</b> (<code>' + escapeHtml_(data.username) + '</code> &bull; ' + data.role + ')\n' +
    'Waktu: ' + nowDisplay_();
  if (data.role === 'DEVELOPER') {
    notifyDevelopers_(resetDoneMsg);
  } else {
    notifyAdmins_(resetDoneMsg);
  }

  return { ok: true, message: 'Kata sandi berhasil diperbarui! Silakan login dengan kata sandi baru Anda.' };
}
