/**
 * Thermal Bluetooth Printer Engine — Ayam Geprek Rakyat Jambi
 * Mendukung 3 metode cetak agar kompatibel dengan semua printer thermal 58mm/80mm:
 * 1. Web Bluetooth API (BLE ESC/POS langsung dari Chrome Android/Desktop)
 * 2. RawBT Android Intent (ESC/POS via Classic Bluetooth SPP)
 * 3. Browser Print 58mm/80mm (iOS / Desktop USB / Save PDF)
 */
window.ThermalPrinter = (function () {
  const KNOWN_SERVICES = [
    '000018f0-0000-1000-8000-00805f9b34fb',
    'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
    '49535343-fe7d-4ae5-8fa9-9fafd205e455',
    '0000ff00-0000-1000-8000-00805f9b34fb',
    '0000ffe0-0000-1000-8000-00805f9b34fb',
    '0000ae30-0000-1000-8000-00805f9b34fb'
  ];

  let bleDevice = null;
  let bleCharacteristic = null;

  function isBleSupported() {
    return !!(navigator.bluetooth && navigator.bluetooth.requestDevice);
  }

  function isConnected() {
    return !!(bleDevice && bleDevice.gatt && bleDevice.gatt.connected && bleCharacteristic);
  }

  function getDeviceName() {
    return (bleDevice && bleDevice.name) || '';
  }

  async function connect() {
    if (!isBleSupported()) {
      throw new Error('Browser ini tidak mendukung Web Bluetooth. Gunakan Chrome di Android/Desktop atau cetak via RawBT.');
    }

    bleDevice = await navigator.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: KNOWN_SERVICES
    });

    bleDevice.addEventListener('gattserverdisconnected', () => {
      bleCharacteristic = null;
      window.dispatchEvent(new CustomEvent('printer:status', { detail: { connected: false, name: '' } }));
    });

    const server = await bleDevice.gatt.connect();
    let writableChar = null;

    for (const uuid of KNOWN_SERVICES) {
      try {
        const service = await server.getPrimaryService(uuid);
        const chars = await service.getCharacteristics();
        for (const ch of chars) {
          if (ch.properties.write || ch.properties.writeWithoutResponse) {
            writableChar = ch;
            break;
          }
        }
        if (writableChar) break;
      } catch (e) {
        // Service tidak ada pada printer ini, lanjut cek berikutnya
      }
    }

    if (!writableChar) {
      throw new Error('Printer tersambung tetapi karakteristik cetak BLE tidak ditemukan. Gunakan tombol "Cetak via RawBT" untuk printer Bluetooth Classic.');
    }

    bleCharacteristic = writableChar;
    window.dispatchEvent(new CustomEvent('printer:status', { detail: { connected: true, name: bleDevice.name || 'Thermal Printer' } }));
    return bleDevice.name || 'Thermal Printer';
  }

  function disconnect() {
    if (bleDevice && bleDevice.gatt && bleDevice.gatt.connected) {
      bleDevice.gatt.disconnect();
    }
    bleCharacteristic = null;
    window.dispatchEvent(new CustomEvent('printer:status', { detail: { connected: false, name: '' } }));
  }

  function formatRp(num) {
    const n = Math.round(Number(num) || 0);
    return 'Rp' + Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  function padLine(left, right, width) {
    const l = String(left || '');
    const r = String(right || '');
    const space = Math.max(1, width - l.length - r.length);
    if (l.length + r.length + 1 > width) {
      return l.slice(0, Math.max(4, width - r.length - 1)) + ' ' + r;
    }
    return l + ' '.repeat(space) + r;
  }

  function buildEscPosBytes(trx, outlet) {
    const width = (outlet && outlet.printerWidth === 80) ? 48 : 32;
    const sep = '-'.repeat(width);
    const dsep = '='.repeat(width);
    const enc = new TextEncoder();
    const chunks = [];

    const pushBytes = (arr) => chunks.push(new Uint8Array(arr));
    const pushText = (txt) => chunks.push(enc.encode(txt + '\n'));

    // ESC @ (Init printer)
    pushBytes([0x1B, 0x40]);
    // Center align + Bold + Double Height
    pushBytes([0x1B, 0x61, 0x01]);
    pushBytes([0x1B, 0x45, 0x01]);
    pushBytes([0x1D, 0x21, 0x01]);
    pushText((outlet.name || 'AYAM GEPREK RAKYAT').toUpperCase());

    // Normal size
    pushBytes([0x1D, 0x21, 0x00]);
    if (outlet.subtitle) pushText(outlet.subtitle.toUpperCase());
    pushBytes([0x1B, 0x45, 0x00]);
    if (outlet.address) pushText(outlet.address);
    if (outlet.phone) pushText('Telp/WA: ' + outlet.phone);
    pushText(dsep);

    // Left align metadata
    pushBytes([0x1B, 0x61, 0x00]);
    pushText(padLine('No:', trx.id_transaksi || '-', width));
    pushText(padLine('Tgl:', (trx.tanggal || '') + ' ' + (trx.waktu || ''), width));
    pushText(padLine('Kasir:', trx.kasir || 'owner', width));
    pushText(padLine('Bayar:', trx.metode_bayar || 'TUNAI', width));
    pushText(sep);

    // Items
    const items = Array.isArray(trx.items) ? trx.items : [];
    items.forEach(it => {
      pushText(it.nama_menu + (it.level ? ' [' + it.level + ']' : ''));
      const leftQty = '  ' + it.qty + ' x ' + formatRp(it.harga);
      const rightSub = formatRp(it.subtotal || (it.qty * it.harga));
      pushText(padLine(leftQty, rightSub, width));
      if (it.note) pushText('  * ' + it.note);
    });

    pushText(sep);
    pushText(padLine('Subtotal', formatRp(trx.subtotal), width));
    if (Number(trx.diskon) > 0) {
      pushText(padLine('Diskon', '-' + formatRp(trx.diskon), width));
    }
    pushBytes([0x1B, 0x45, 0x01]);
    pushText(padLine('TOTAL', formatRp(trx.total_bayar), width));
    pushBytes([0x1B, 0x45, 0x00]);

    if (trx.metode_bayar === 'TUNAI') {
      pushText(padLine('Tunai', formatRp(trx.uang_diterima), width));
      pushText(padLine('Kembali', formatRp(trx.kembalian), width));
    }

    pushText(dsep);
    pushBytes([0x1B, 0x61, 0x01]);
    const footerLines = String(outlet.footer || 'Terima kasih!').split('\n');
    footerLines.forEach(line => pushText(line));
    pushText('\n\n\n');

    // Partial cut (jika didukung printer)
    pushBytes([0x1D, 0x56, 0x41, 0x10]);

    const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
    const merged = new Uint8Array(totalLen);
    let offset = 0;
    chunks.forEach(c => {
      merged.set(c, offset);
      offset += c.length;
    });
    return merged;
  }

  async function printBle(trx, outlet) {
    if (!isConnected()) {
      await connect();
    }
    const data = buildEscPosBytes(trx, outlet);
    const CHUNK_SIZE = 96;
    for (let i = 0; i < data.length; i += CHUNK_SIZE) {
      const slice = data.slice(i, i + CHUNK_SIZE);
      if (bleCharacteristic.properties.writeWithoutResponse) {
        await bleCharacteristic.writeValueWithoutResponse(slice);
      } else {
        await bleCharacteristic.writeValue(slice);
      }
      await new Promise(r => setTimeout(r, 25));
    }
    return true;
  }

  function printRawBT(trx, outlet) {
    const bytes = buildEscPosBytes(trx, outlet);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    const b64 = btoa(binary);
    window.location.href = 'rawbt:base64,' + b64;
  }

  function buildReceiptTextPreview(trx, outlet) {
    const width = (outlet && outlet.printerWidth === 80) ? 44 : 32;
    const sep = '-'.repeat(width);
    const dsep = '='.repeat(width);
    const center = (s) => {
      const str = String(s || '');
      const pad = Math.max(0, Math.floor((width - str.length) / 2));
      return ' '.repeat(pad) + str;
    };

    const lines = [
      center((outlet.name || 'AYAM GEPREK RAKYAT').toUpperCase()),
      outlet.subtitle ? center(outlet.subtitle.toUpperCase()) : null,
      outlet.address ? center(outlet.address) : null,
      outlet.phone ? center('Telp/WA: ' + outlet.phone) : null,
      dsep,
      padLine('No:', trx.id_transaksi || '-', width),
      padLine('Tgl:', (trx.tanggal || '') + ' ' + (trx.waktu || ''), width),
      padLine('Kasir:', trx.kasir || 'owner', width),
      padLine('Bayar:', trx.metode_bayar || 'TUNAI', width),
      sep
    ].filter(Boolean);

    (trx.items || []).forEach(it => {
      lines.push(it.nama_menu + (it.level ? ' [' + it.level + ']' : ''));
      lines.push(padLine('  ' + it.qty + ' x ' + formatRp(it.harga), formatRp(it.subtotal || it.qty * it.harga), width));
      if (it.note) lines.push('  * ' + it.note);
    });

    lines.push(sep);
    lines.push(padLine('Subtotal', formatRp(trx.subtotal), width));
    if (Number(trx.diskon) > 0) lines.push(padLine('Diskon', '-' + formatRp(trx.diskon), width));
    lines.push(padLine('TOTAL', formatRp(trx.total_bayar), width));
    if (trx.metode_bayar === 'TUNAI') {
      lines.push(padLine('Tunai', formatRp(trx.uang_diterima), width));
      lines.push(padLine('Kembali', formatRp(trx.kembalian), width));
    }
    lines.push(dsep);
    String(outlet.footer || 'Terima kasih!').split('\n').forEach(l => lines.push(center(l)));
    return lines.join('\n');
  }

  function printBrowser(trx, outlet) {
    const pre = document.getElementById('print-thermal-zone');
    if (pre) {
      pre.textContent = buildReceiptTextPreview(trx, outlet);
      window.print();
    }
  }

  return {
    isBleSupported,
    isConnected,
    getDeviceName,
    connect,
    disconnect,
    printBle,
    printRawBT,
    printBrowser,
    buildReceiptTextPreview
  };
})();
