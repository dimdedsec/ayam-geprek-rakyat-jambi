/**
 * Konfigurasi Publik Non-Rahasia — Ayam Geprek Rakyat Jambi
 * CATATAN KEAMANAN: JANGAN PERNAH menaruh Token Bot Telegram, Password,
 * Spreadsheet ID, atau Secret Key di file ini karena GitHub Pages bersifat publik.
 * Semua kredensial rahasia disimpan eksklusif di Google Apps Script Properties.
 */
window.GEPREK_CONFIG = {
  APP_NAME: "Ayam Geprek Rakyat",
  OUTLET_SUBTITLE: "Jambi",
  OUTLET_ADDRESS: "Kota Jambi, Provinsi Jambi",
  OUTLET_PHONE: "0895-4150-67770",
  RECEIPT_FOOTER: "Terima kasih sudah jajan!\nPedasnya Bikin Nagih — Rakyat Jambi",

  // URL Backend Google Apps Script (otomatis terhubung saat login di perangkat baru)
  DEFAULT_API_URL: "https://script.google.com/macros/s/AKfycbzu5478TJDJWuNFhEbMH1tchc7tNxOaMrkKJcEeKu7e_YbAtaJDiDgxavXr66pEAdwe/exec",

  // Lebar kertas printer thermal default: 58 (32 karakter/baris) atau 80 (48 karakter/baris)
  DEFAULT_PRINTER_WIDTH: 58,

  // Versi aplikasi
  APP_VERSION: "1.5.0"
};
