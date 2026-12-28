/**
 * Main SPA Application — Ayam Geprek Rakyat Jambi
 * Fitur: Auth + 2FA Telegram, Kasir POS + Thermal Bluetooth, Stok Ayam & Saset,
 * List Belanja Bahan Pokok, Modal & Laba Rugi, Riwayat Struk & Pengaturan.
 */
(function () {
  const state = {
    activeTab: 'pos',
    period: 'today',
    challengeId: '',
    rememberSession: true,
    loading: false,
    kategori: [],
    menu: [],
    stok: [],
    belanja: [],
    transaksi: [],
    keuangan: [],
    logStok: [],
    profil: null,
    report: null,
    // POS state
    posCategory: 'Semua',
    posSearch: '',
    cart: [],
    payMethod: 'TUNAI',
    discount: 0,
    cashReceived: 0,
    orderNote: '',
    mobileCartOpen: false,
    // Shopping filter
    shopTab: 'PERLU_BELI',
    // History filter
    trxSearch: '',
    aiMessages: [
      { role: 'bot', text: 'Halo! Saya Asisten AI Ayam Geprek Rakyat Jambi (Gemini 3.5 Flash-Lite). Ketik perintah santai seperti "tadi goreng ayam 25 potong", "catat beli gas 2 tabung 44 ribu", atau tekan tombol Foto untuk scan struk belanja & laporan tulis tangan.', executed: [] }
    ],
    aiBusy: false
  };

  const SPICE_LEVELS = ['Original', 'Lv 1', 'Lv 2', 'Lv 3', 'Lv 4', 'Lv 5', 'Sambal Ijo', 'Matah'];
  const DEFAULT_FLAME_SVG = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2c1.5 3.5 5 5.5 5 10a5 5 0 1 1-10 0c0-2.1 1-4.1 2.2-5.7C9.7 8 11 8.8 12 8.8c0-2.6-.4-4.7 0-6.8Z"/></svg>';

  function compressImageToDataUrl(file, maxW = 240, maxH = 240, quality = 0.72, maxChars = 46000) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith('image/')) {
        return reject(new Error('Pilih file gambar (JPG, PNG, atau WebP).'));
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('File gambar tidak valid.'));
        img.onload = () => {
          let w = img.width;
          let h = img.height;
          const ratio = Math.min(maxW / w, maxH / h, 1);
          w = Math.max(1, Math.round(w * ratio));
          h = Math.max(1, Math.round(h * ratio));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          let out = canvas.toDataURL('image/jpeg', quality);
          if (out.length > maxChars - 2000) {
            out = canvas.toDataURL('image/jpeg', Math.min(quality, 0.55));
          }
          if (out.length > maxChars) {
            return reject(new Error('Gambar masih terlalu besar setelah dikompres. Coba gambar yang lebih sederhana.'));
          }
          resolve(out);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function applyBrandIdentity(p) {
    if (!p) return;
    const name = p.nama_usaha || p.name || 'Ayam Geprek Rakyat';
    const sub = p.subjudul || p.subtitle || 'Jambi';
    const tagline = p.tagline_login || '';
    const logo = p.logo_base64 || p.logo || '';

    document.title = name + (sub ? ' ' + sub : '') + ' — Kasir & UMKM';

    const setEl = (id, text) => { const el = document.getElementById(id); if (el && text) el.textContent = text; };
    setEl('auth-brand-title', name);
    setEl('auth-brand-sub', sub + ' • POS & Keuangan');
    setEl('sidebar-brand-title', name.length > 16 ? name.slice(0, 16) : name);
    setEl('sidebar-brand-sub', sub);
    if (tagline) setEl('auth-hero-tagline', tagline);

    ['auth-brand-emblem', 'sidebar-brand-emblem'].forEach(id => {
      const box = document.getElementById(id);
      if (!box) return;
      if (logo && (logo.startsWith('data:image/') || logo.startsWith('https://') || logo.startsWith('http://'))) {
        box.innerHTML = `<img src="${esc(logo)}" alt="Logo ${esc(name)}" />`;
      } else {
        box.innerHTML = DEFAULT_FLAME_SVG;
      }
    });
  }

  function syncProfileToLocal(profil) {
    if (!profil) return;
    state.profil = profil;
    window.GeprekAPI.saveOutletMeta({
      name: profil.nama_usaha || 'Ayam Geprek Rakyat',
      subtitle: profil.subjudul || 'Jambi',
      address: profil.alamat || '',
      phone: profil.telepon || '',
      instagram: profil.instagram || '',
      hours: profil.jam_buka || '',
      tagline: profil.tagline_login || '',
      footer: profil.footer_struk || 'Terima kasih!',
      printerWidth: Number(profil.lebar_kertas) || 58,
      logo: profil.logo_base64 || ''
    });
    applyBrandIdentity(profil);
  }

  /* ========================================================================
   * HELPERS
   * ======================================================================== */

  function esc(str) {
    return String(str === null || str === undefined ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function rp(num) {
    const n = Math.round(Number(num) || 0);
    const sign = n < 0 ? '-' : '';
    return sign + 'Rp ' + Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  function formatDigits(val) {
    const digits = String(val === null || val === undefined ? '' : val).replace(/\D/g, '');
    if (!digits) return '';
    return digits.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  function parseMoney(val) {
    const digits = String(val === null || val === undefined ? '' : val).replace(/\D/g, '');
    return digits ? Number(digits) : 0;
  }

  function bindMoneyInputs(root) {
    if (!root) return;
    root.querySelectorAll('.money-input').forEach(inp => {
      if (inp.dataset.moneyBound) return;
      inp.dataset.moneyBound = '1';
      inp.addEventListener('input', () => {
        const formatted = formatDigits(inp.value);
        inp.value = formatted;
      });
    });
  }

  function setSyncing(active) {
    const bar = document.getElementById('sync-bar');
    if (bar) bar.classList.toggle('active', !!active);
  }

  function getAllCategoryNames() {
    const fromSheet = (state.kategori || []).map(k => String(k.nama_kategori || '').trim()).filter(Boolean);
    const fromMenu = (state.menu || []).map(m => String(m.kategori || '').trim()).filter(Boolean);
    const merged = [...new Set([...fromSheet, ...fromMenu])];
    return merged.length ? merged : ['Paket Geprek', 'Ayam Satuan', 'Minuman Saset', 'Tambahan'];
  }

  function toast(message, type = 'info') {
    const stack = document.getElementById('toast-stack');
    const el = document.createElement('div');
    el.className = 'toast ' + type;
    el.textContent = message;
    stack.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, 3400);
  }

  function openModal(title, bodyHtml, footerHtml = '') {
    const root = document.getElementById('modal-root');
    root.innerHTML = `
      <div class="modal-backdrop" id="active-modal-backdrop">
        <div class="modal-box" role="dialog" aria-modal="true">
          <div class="modal-head">
            <h3>${esc(title)}</h3>
            <button type="button" class="btn btn-ghost btn-sm" id="modal-close-x" aria-label="Tutup">&times;</button>
          </div>
          <div class="modal-body">${bodyHtml}</div>
          ${footerHtml ? `<div class="modal-foot">${footerHtml}</div>` : ''}
        </div>
      </div>
    `;
    document.getElementById('modal-close-x').onclick = closeModal;
    document.getElementById('active-modal-backdrop').onclick = (e) => {
      if (e.target.id === 'active-modal-backdrop') closeModal();
    };
    bindMoneyInputs(root);
  }

  function closeModal() {
    document.getElementById('modal-root').innerHTML = '';
  }

  function getDeviceLabel() {
    const ua = navigator.userAgent || '';
    if (/Android/i.test(ua)) return 'Android Browser';
    if (/iPhone|iPad/i.test(ua)) return 'iOS Safari';
    if (/Windows/i.test(ua)) return 'Windows Desktop';
    if (/Mac/i.test(ua)) return 'Mac Desktop';
    return 'Web Browser';
  }

  function getStockById(id) {
    return state.stok.find(s => s.id_stok === id);
  }

  /* ========================================================================
   * INITIALIZATION & AUTHENTICATION FLOW
   * ======================================================================== */

  function applyBootstrapPayload(data) {
    if (!data) return;
    state.kategori = data.kategori || [];
    state.menu = data.menu || [];
    state.stok = data.stok || [];
    state.belanja = data.belanja || [];
    state.transaksi = data.transaksi || [];
    state.keuangan = data.keuangan || [];
    state.logStok = data.log_stok || [];
    state.report = data.report || null;
    if (data.profil) syncProfileToLocal(data.profil);
    updateNavBadges();
  }

  async function init() {
    bindGlobalEvents();
    checkServerUrlNotice();

    const cachedMeta = window.GeprekAPI.getOutletMeta();
    if (cachedMeta) applyBrandIdentity(cachedMeta);

    const token = window.GeprekAPI.getToken();
    const apiUrl = window.GeprekAPI.getApiUrl();

    if (token && apiUrl) {
      // Langsung tampilkan workspace tanpa flash layar login!
      showAppView();
      const cached = window.GeprekAPI.getCachedBootstrap();
      if (cached) {
        applyBootstrapPayload(cached);
        renderCurrentTab();
      }
      // Sinkron halus di latar belakang (otomatis logout jika token tidak valid)
      loadBootstrap(false, true);
      return;
    }

    showAuthView();
    if (apiUrl) {
      window.GeprekAPI.call('get_public_profile', {}, { public: true })
        .then(r => { if (r && r.profile) applyBrandIdentity(r.profile); })
        .catch(() => {});
    }
  }

  function checkServerUrlNotice() {
    const hasUrl = !!window.GeprekAPI.getApiUrl();
    const warn = document.getElementById('api-url-warning');
    if (warn) warn.classList.toggle('hidden', hasUrl);
  }

  function showAuthView() {
    document.getElementById('auth-view').classList.remove('hidden');
    document.getElementById('app-view').classList.add('hidden');
    document.getElementById('login-step1-form').classList.remove('hidden');
    document.getElementById('login-step2-form').classList.add('hidden');
    checkServerUrlNotice();
  }

  function showAppView() {
    document.getElementById('auth-view').classList.add('hidden');
    document.getElementById('app-view').classList.remove('hidden');
    updatePrinterPill();
  }

  function bindGlobalEvents() {
    // Login Step 1
    document.getElementById('login-step1-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('btn-login-step1');
      const username = document.getElementById('login-username').value.trim();
      const password = document.getElementById('login-password').value;
      state.rememberSession = document.getElementById('login-remember').checked;

      btn.disabled = true;
      btn.textContent = 'Memverifikasi...';
      try {
        const res = await window.GeprekAPI.call('login_step1', {
          username,
          password,
          device: getDeviceLabel()
        }, { public: true });

        if (res.require_2fa) {
          state.challengeId = res.challenge_id;
          document.getElementById('login-step1-form').classList.add('hidden');
          document.getElementById('login-step2-form').classList.remove('hidden');
          document.getElementById('login-otp').value = '';
          document.getElementById('login-otp').focus();
          toast('Kode 2FA 6 digit dikirim ke Telegram Anda.', 'success');
        } else if (res.token) {
          window.GeprekAPI.setSession(res.token, res.user, state.rememberSession);
          showAppView();
          loadBootstrap(false, true);
        }
      } catch (err) {
        toast(err.message, 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Lanjut & Kirim OTP Telegram';
      }
    });

    // Login Step 2 (OTP)
    document.getElementById('login-step2-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('btn-login-step2');
      const otp = document.getElementById('login-otp').value.trim();
      btn.disabled = true;
      btn.textContent = 'Memeriksa OTP...';
      try {
        const res = await window.GeprekAPI.call('login_step2', {
          challenge_id: state.challengeId,
          otp
        }, { public: true });

        window.GeprekAPI.setSession(res.token, res.user, state.rememberSession);
        document.getElementById('login-password').value = '';
        showAppView();
        toast('Login berhasil. Selamat bekerja!', 'success');
        loadBootstrap(false, true);
      } catch (err) {
        toast(err.message, 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Verifikasi & Masuk';
      }
    });

    document.getElementById('btn-back-login').onclick = () => {
      document.getElementById('login-step2-form').classList.add('hidden');
      document.getElementById('login-step1-form').classList.remove('hidden');
    };

    const btnEye = document.getElementById('btn-toggle-login-pw');
    const pwInp = document.getElementById('login-password');
    if (btnEye && pwInp) {
      btnEye.onclick = () => {
        const show = pwInp.type === 'password';
        pwInp.type = show ? 'text' : 'password';
        btnEye.innerHTML = show
          ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>'
          : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
      };
    }

    document.getElementById('btn-open-server-modal').onclick = openServerConfigModal;
    document.getElementById('btn-open-server-modal-inline').onclick = openServerConfigModal;

    // Navigation (Sidebar + Mobile Bottom Nav)
    document.querySelectorAll('#sidebar-nav [data-tab], #mobile-nav [data-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        switchTab(btn.dataset.tab);
      });
    });

    document.getElementById('btn-refresh').onclick = () => loadBootstrap(true);

    document.getElementById('btn-logout').onclick = () => {
      window.GeprekAPI.clearSession();
      window.GeprekAPI.clearCachedBootstrap();
      showAuthView();
      toast('Anda telah keluar dari sesi.');
    };

    document.getElementById('btn-sidebar-printer').onclick = async () => {
      try {
        if (window.ThermalPrinter.isConnected()) {
          window.ThermalPrinter.disconnect();
          toast('Printer Bluetooth diputus.');
        } else {
          const name = await window.ThermalPrinter.connect();
          toast('Tersambung ke printer: ' + name, 'success');
        }
      } catch (err) {
        toast(err.message, 'error');
      }
    };

    document.getElementById('mobile-cart-fab').onclick = () => {
      state.mobileCartOpen = !state.mobileCartOpen;
      const panel = document.querySelector('.cart-panel');
      if (panel) panel.classList.toggle('mobile-open', state.mobileCartOpen);
    };

    window.addEventListener('printer:status', updatePrinterPill);
    window.addEventListener('geprek:unauthorized', (e) => {
      showAuthView();
      toast(e.detail || 'Sesi berakhir. Silakan login ulang.', 'error');
    });
  }

  function updatePrinterPill() {
    const dot = document.getElementById('printer-dot');
    const lbl = document.getElementById('printer-label');
    if (!dot || !lbl) return;
    if (window.ThermalPrinter.isConnected()) {
      dot.classList.add('online');
      lbl.textContent = 'Printer: ' + window.ThermalPrinter.getDeviceName();
    } else {
      dot.classList.remove('online');
      lbl.textContent = 'Printer: Sambungkan BLE';
    }
  }

  function openServerConfigModal() {
    const current = window.GeprekAPI.getApiUrl();
    openModal(
      'Pengaturan Server Google Apps Script',
      `
        <div class="field">
          <label>URL Web App Google Apps Script (/exec)</label>
          <input id="modal-api-url" class="input mono" type="url" value="${esc(current)}" placeholder="https://script.google.com/macros/s/.../exec" />
          <p style="font-size:12px; color:var(--ink-500); margin:6px 0 0;">
            URL ini disimpan lokal di browser perangkat Anda. Tidak ada kata sandi atau token Telegram yang disimpan di sini.
          </p>
        </div>
      `,
      `
        <button type="button" class="btn btn-outline" id="btn-test-ping">Tes Koneksi</button>
        <button type="button" class="btn btn-primary" id="btn-save-api-url">Simpan URL</button>
      `
    );

    document.getElementById('btn-save-api-url').onclick = () => {
      const val = document.getElementById('modal-api-url').value.trim();
      window.GeprekAPI.setApiUrl(val);
      checkServerUrlNotice();
      closeModal();
      toast('URL Server disimpan.', 'success');
    };

    document.getElementById('btn-test-ping').onclick = async () => {
      const val = document.getElementById('modal-api-url').value.trim();
      window.GeprekAPI.setApiUrl(val);
      try {
        const res = await window.GeprekAPI.call('ping', {}, { public: true });
        toast('Terhubung! Versi API: ' + res.version, 'success');
      } catch (err) {
        toast('Gagal terhubung: ' + err.message, 'error');
      }
    };
  }

  /* ========================================================================
   * DATA LOADING
   * ======================================================================== */

  async function loadBootstrap(showNotif = false, silent = false) {
    state.loading = true;
    setSyncing(true);

    try {
      const data = await window.GeprekAPI.call('bootstrap', { period: state.period });
      window.GeprekAPI.saveCachedBootstrap(data);
      applyBootstrapPayload(data);
      renderCurrentTab();
      if (showNotif) toast('Data tersinkron dengan Google Sheets.', 'success');
    } catch (err) {
      if (!silent) toast(err.message, 'error');
    } finally {
      state.loading = false;
      setSyncing(false);
    }
  }

  function updateNavBadges() {
    const lowCount = state.stok.filter(s => Number(s.stok_saat_ini) <= Number(s.min_alert)).length;
    const bStok = document.getElementById('badge-low-stock');
    if (bStok) {
      bStok.textContent = lowCount;
      bStok.classList.toggle('hidden', lowCount === 0);
    }

    const shopCount = state.belanja.filter(b => b.status === 'PERLU_BELI').length;
    const bShop = document.getElementById('badge-belanja');
    if (bShop) {
      bShop.textContent = shopCount;
      bShop.classList.toggle('hidden', shopCount === 0);
    }
  }

  function switchTab(tab) {
    state.activeTab = tab;
    state.mobileCartOpen = false;
    document.querySelectorAll('#sidebar-nav [data-tab], #mobile-nav [data-tab]').forEach(el => {
      el.classList.toggle('active', el.dataset.tab === tab);
    });

    const titles = {
      pos: ['Kasir Penjualan', 'Pilih menu, atur level pedas & cetak struk thermal Bluetooth'],
      stok: ['Stok Ayam & Minuman Saset', 'Pantau sisa ayam goreng geprek siap jual dan stok minuman'],
      belanja: ['List Belanja Bahan Pokok', 'Daftar belanja pasar harian yang otomatis masuk perhitungan modal'],
      laporan: ['Modal & Laba Rugi', 'Rekap omzet, pengeluaran bahan pokok, operasional, dan profit bersih'],
      riwayat: ['Riwayat Transaksi & Struk', 'Cari transaksi, cetak ulang nota, atau batalkan (void) pesanan'],
      ai: ['Asisten AI & Scan Struk OCR', 'Didukung Gemini 3.5 Flash-Lite — chat operasional & baca foto struk otomatis'],
      pengaturan: ['Menu, Printer & Keamanan', 'Kelola daftar menu, koneksi Bluetooth, dan kata sandi']
    };

    const meta = titles[tab] || ['Ayam Geprek Rakyat', 'Jambi'];
    document.getElementById('page-title').textContent = meta[0];
    document.getElementById('page-subtitle').textContent = meta[1];

    renderCurrentTab();
  }

  function decrementFromCartByMenuId(menuId) {
    for (let i = state.cart.length - 1; i >= 0; i--) {
      if (state.cart[i].id_menu === menuId) {
        state.cart[i].qty -= 1;
        if (state.cart[i].qty <= 0) state.cart.splice(i, 1);
        break;
      }
    }
    renderCurrentTab();
  }

  function renderCurrentTab() {
    const container = document.getElementById('tab-content');
    const fab = document.getElementById('mobile-cart-fab');
    if (fab) fab.classList.toggle('hidden', state.activeTab !== 'pos');

    switch (state.activeTab) {
      case 'pos': renderPosTab(container); break;
      case 'stok': renderStokTab(container); break;
      case 'belanja': renderBelanjaTab(container); break;
      case 'laporan': renderLaporanTab(container); break;
      case 'riwayat': renderRiwayatTab(container); break;
      case 'ai': renderAiTab(container); break;
      case 'pengaturan': renderPengaturanTab(container); break;
    }
  }

  /* ========================================================================
   * TAB 1: KASIR (POS)
   * ======================================================================== */

  function renderPosTab(container) {
    const activeMenu = state.menu.filter(m => String(m.aktif) !== 'TIDAK');
    const categories = ['Semua', ...new Set(activeMenu.map(m => m.kategori).filter(Boolean))];
    const q = state.posSearch.toLowerCase();

    const filtered = activeMenu.filter(m => {
      const catOk = state.posCategory === 'Semua' || m.kategori === state.posCategory;
      const searchOk = !q || String(m.nama_menu).toLowerCase().includes(q);
      return catOk && searchOk;
    });

    const ayamStok = getStockById('STK-AYAM-01');
    const sisaAyam = ayamStok ? Number(ayamStok.stok_saat_ini) : 0;

    const menuCardsHtml = filtered.map(m => {
      let stockText = 'Siap';
      let isOut = false;
      if (Number(m.potong_ayam_terpakai) > 0) {
        stockText = sisaAyam + ' ptg';
        if (sisaAyam < Number(m.potong_ayam_terpakai)) isOut = true;
      } else if (m.link_stok_id) {
        const st = getStockById(m.link_stok_id);
        const rem = st ? Number(st.stok_saat_ini) : 0;
        stockText = rem + ' ' + (st ? st.satuan : '');
        if (rem <= 0) isOut = true;
      }

      const qtyInCart = state.cart.filter(c => c.id_menu === m.id_menu).reduce((a, c) => a + c.qty, 0);
      return `
        <div role="button" tabindex="${isOut ? '-1' : '0'}" class="menu-card ${isOut ? 'out-of-stock' : ''} ${qtyInCart > 0 ? 'in-cart' : ''}" data-add-menu="${esc(m.id_menu)}" ${isOut ? 'aria-disabled="true"' : ''}>
          ${qtyInCart > 0 ? `
            <div class="menu-card-qty-bar">
              <span>${qtyInCart}x</span>
              <button type="button" class="menu-card-minus" data-card-minus="${esc(m.id_menu)}" title="Kurangi / hapus dari pesanan">&minus;</button>
            </div>
          ` : ''}
          <div>
            ${m.foto_url ? `<img class="menu-card-thumb" src="${esc(m.foto_url)}" alt="${esc(m.nama_menu)}" loading="lazy" />` : ''}
            <div class="menu-card-cat">${esc(m.kategori)}</div>
            <div class="menu-card-name">${esc(m.nama_menu)}</div>
          </div>
          <div class="menu-card-foot">
            <span class="menu-price">${rp(m.harga_jual)}</span>
            <span class="badge ${isOut ? 'badge-crimson' : 'badge-neutral'} mono" style="font-size:10.5px;">${esc(stockText)}</span>
          </div>
        </div>
      `;
    }).join('');

    const subtotal = state.cart.reduce((s, it) => s + (it.harga * it.qty), 0);
    const total = Math.max(0, subtotal - (Number(state.discount) || 0));
    const change = state.payMethod === 'TUNAI' ? Math.max(0, (Number(state.cashReceived) || 0) - total) : 0;
    const totalQty = state.cart.reduce((s, it) => s + it.qty, 0);

    const fabLabel = document.getElementById('mobile-cart-fab-label');
    if (fabLabel) fabLabel.textContent = `Keranjang (${totalQty}) • ${rp(total)}`;

    const cartRowsHtml = state.cart.length === 0
      ? `<div style="text-align:center; padding:34px 12px; color:var(--ink-400);">Belum ada pesanan.<br/>Ketuk menu di sebelah kiri untuk menambahkan.</div>`
      : state.cart.map((it, idx) => `
          <div class="cart-row">
            <div class="cart-row-top">
              <span>${esc(it.nama_menu)}</span>
              <span class="mono" style="color:var(--crimson-700);">${rp(it.harga * it.qty)}</span>
            </div>
            <div class="cart-row-controls">
              <div class="qty-stepper">
                <button type="button" data-qty-dec="${idx}">-</button>
                <span>${it.qty}</span>
                <button type="button" data-qty-inc="${idx}">+</button>
              </div>
              ${it.allowLevel ? `
                <select class="level-select" data-level-idx="${idx}">
                  ${SPICE_LEVELS.map(lv => `<option value="${lv}" ${it.level === lv ? 'selected' : ''}>${lv}</option>`).join('')}
                </select>
              ` : `<span style="font-size:11.5px; color:var(--ink-400);">${rp(it.harga)}/item</span>`}
            </div>
          </div>
        `).join('');

    container.innerHTML = `
      <div class="pos-layout">
        <div>
          <div class="pos-stock-banner">
            <div>
              <div style="font-size:11.5px; text-transform:uppercase; letter-spacing:0.08em; color:rgba(250,248,245,0.65);">Stok Ayam Goreng Geprek Siap Jual</div>
              <div style="display:flex; align-items:baseline; gap:8px; margin-top:2px;">
                <strong>${sisaAyam} potong</strong>
                <span style="font-size:12px; color:rgba(250,248,245,0.65);">terjual hari ini: ${ayamStok ? ayamStok.keluar_hari : 0}</span>
              </div>
            </div>
            <button type="button" class="btn btn-sm" style="background:rgba(255,255,255,0.12); color:#FFF; border:1px solid rgba(255,255,255,0.2);" id="btn-quick-add-ayam-pos">
              + Tambah Ayam
            </button>
          </div>

          <div class="pos-toolbar">
            <div class="cat-pills">
              ${categories.map(c => `<button type="button" class="cat-pill ${state.posCategory === c ? 'active' : ''}" data-pos-cat="${esc(c)}">${esc(c)}</button>`).join('')}
            </div>
            <input id="pos-search-input" class="input" style="max-width:230px;" type="search" placeholder="Cari menu..." value="${esc(state.posSearch)}" />
          </div>

          <div class="menu-grid">
            ${menuCardsHtml || '<div style="grid-column:1/-1; padding:30px; text-align:center; color:var(--ink-400);">Menu tidak ditemukan.</div>'}
          </div>
        </div>

        <aside class="cart-panel ${state.mobileCartOpen ? 'mobile-open' : ''}" id="cart-panel-el">
          <div class="cart-drag-zone" id="cart-drag-zone">
            <div class="cart-drag-handle"></div>
            <div class="cart-head">
              <div style="display:flex; align-items:center; gap:10px;">
                <button type="button" id="btn-close-mobile-cart" class="cart-back-btn" aria-label="Kembali ke menu kasir" title="Kembali ke Kasir">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
                </button>
                <h3>Pesanan (${totalQty})</h3>
              </div>
              <div style="display:flex; gap:6px;">
                ${state.cart.length ? `<button type="button" id="btn-clear-cart" class="btn btn-sm" style="background:rgba(255,255,255,0.12); color:#FFF;">Kosongkan</button>` : ''}
              </div>
            </div>
          </div>

          <div class="cart-items">${cartRowsHtml}</div>

          <div class="cart-summary">
            <div class="summary-line">
              <span>Subtotal</span>
              <span class="mono">${rp(subtotal)}</span>
            </div>
            <div class="summary-line" style="align-items:center;">
              <span>Diskon (Rp)</span>
              <input id="pos-discount" class="input mono money-input" type="text" inputmode="numeric" value="${state.discount ? formatDigits(state.discount) : ''}" placeholder="0" style="width:115px; padding:4px 8px; text-align:right;" />
            </div>
            <div class="summary-total">
              <span>Total</span>
              <span class="mono">${rp(total)}</span>
            </div>

            <div class="pay-methods">
              ${['TUNAI', 'QRIS', 'TRANSFER'].map(m => `
                <button type="button" class="pay-btn ${state.payMethod === m ? 'active' : ''}" data-pay-method="${m}">${m}</button>
              `).join('')}
            </div>

            ${state.payMethod === 'TUNAI' ? `
              <div class="field" style="margin-bottom:10px;">
                <label style="display:flex; justify-content:space-between;">
                  <span>Uang Diterima</span>
                  <span class="mono" style="color:var(--emerald-700);">Kembali: ${rp(change)}</span>
                </label>
                <input id="pos-cash" class="input mono money-input" type="text" inputmode="numeric" value="${state.cashReceived ? formatDigits(state.cashReceived) : ''}" placeholder="${formatDigits(total)}" />
                <div class="cash-chips">
                  <button type="button" class="cash-chip" data-cash-val="${total}">Pas</button>
                  <button type="button" class="cash-chip" data-cash-val="20000">20rb</button>
                  <button type="button" class="cash-chip" data-cash-val="50000">50rb</button>
                  <button type="button" class="cash-chip" data-cash-val="100000">100rb</button>
                </div>
              </div>
            ` : ''}

            <button id="btn-checkout" type="button" class="btn btn-primary btn-block" style="padding:12px;" ${state.cart.length === 0 ? 'disabled' : ''}>
              Bayar &amp; Cetak Struk
            </button>
          </div>
        </aside>
      </div>
    `;

    // Bind POS events
    container.querySelectorAll('[data-pos-cat]').forEach(b => {
      b.onclick = () => { state.posCategory = b.dataset.posCat; renderPosTab(container); };
    });

    const searchInput = document.getElementById('pos-search-input');
    if (searchInput) {
      searchInput.oninput = (e) => {
        state.posSearch = e.target.value;
        renderPosTab(container);
        const again = document.getElementById('pos-search-input');
        if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); }
      };
    }

    container.querySelectorAll('[data-add-menu]').forEach(btn => {
      btn.onclick = () => {
        if (btn.classList.contains('out-of-stock')) return;
        addToCart(btn.dataset.addMenu);
      };
    });

    container.querySelectorAll('[data-card-minus]').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        decrementFromCartByMenuId(btn.dataset.cardMinus);
      };
    });

    const closeCartBtn = document.getElementById('btn-close-mobile-cart');
    if (closeCartBtn) {
      closeCartBtn.onclick = () => {
        state.mobileCartOpen = false;
        const panel = document.getElementById('cart-panel-el');
        if (panel) panel.classList.remove('mobile-open');
      };
    }

    // Gesture swipe ke bawah pada header keranjang mobile untuk kembali ke menu kasir
    const dragZone = document.getElementById('cart-drag-zone');
    const cartPanel = document.getElementById('cart-panel-el');
    if (dragZone && cartPanel) {
      let startY = 0;
      let deltaY = 0;
      dragZone.addEventListener('touchstart', (e) => {
        if (!e.touches || !e.touches[0]) return;
        startY = e.touches[0].clientY;
        deltaY = 0;
        cartPanel.style.transition = 'none';
      }, { passive: true });
      dragZone.addEventListener('touchmove', (e) => {
        if (!e.touches || !e.touches[0]) return;
        deltaY = Math.max(0, e.touches[0].clientY - startY);
        if (deltaY > 0) {
          cartPanel.style.transform = `translateY(${deltaY}px)`;
        }
      }, { passive: true });
      dragZone.addEventListener('touchend', () => {
        cartPanel.style.transition = '';
        cartPanel.style.transform = '';
        if (deltaY > 55) {
          state.mobileCartOpen = false;
          cartPanel.classList.remove('mobile-open');
        }
        startY = 0;
        deltaY = 0;
      });
    }

    container.querySelectorAll('[data-qty-inc]').forEach(btn => {
      btn.onclick = () => {
        const idx = Number(btn.dataset.qtyInc);
        state.cart[idx].qty += 1;
        renderPosTab(container);
      };
    });

    container.querySelectorAll('[data-qty-dec]').forEach(btn => {
      btn.onclick = () => {
        const idx = Number(btn.dataset.qtyDec);
        state.cart[idx].qty -= 1;
        if (state.cart[idx].qty <= 0) state.cart.splice(idx, 1);
        renderPosTab(container);
      };
    });

    container.querySelectorAll('[data-level-idx]').forEach(sel => {
      sel.onchange = () => { state.cart[Number(sel.dataset.levelIdx)].level = sel.value; };
    });

    const clearBtn = document.getElementById('btn-clear-cart');
    if (clearBtn) clearBtn.onclick = () => { state.cart = []; state.discount = 0; state.cashReceived = 0; renderPosTab(container); };

    bindMoneyInputs(container);

    const discInput = document.getElementById('pos-discount');
    if (discInput) discInput.onchange = (e) => { state.discount = parseMoney(e.target.value); renderPosTab(container); };

    container.querySelectorAll('[data-pay-method]').forEach(btn => {
      btn.onclick = () => { state.payMethod = btn.dataset.payMethod; renderPosTab(container); };
    });

    const cashInput = document.getElementById('pos-cash');
    if (cashInput) cashInput.oninput = (e) => {
      state.cashReceived = parseMoney(e.target.value);
      const lbl = cashInput.previousElementSibling.querySelector('.mono');
      if (lbl) lbl.textContent = 'Kembali: ' + rp(Math.max(0, state.cashReceived - total));
    };

    container.querySelectorAll('[data-cash-val]').forEach(btn => {
      btn.onclick = () => { state.cashReceived = Number(btn.dataset.cashVal); renderPosTab(container); };
    });

    const quickAyamBtn = document.getElementById('btn-quick-add-ayam-pos');
    if (quickAyamBtn) quickAyamBtn.onclick = () => openAdjustStockModal(ayamStok || { id_stok: 'STK-AYAM-01', nama_item: 'Ayam Goreng Geprek Siap Jual', satuan: 'potong', stok_saat_ini: sisaAyam });

    const checkoutBtn = document.getElementById('btn-checkout');
    if (checkoutBtn) checkoutBtn.onclick = submitCheckout;
  }

  function addToCart(menuId) {
    const m = state.menu.find(x => x.id_menu === menuId);
    if (!m) return;
    const allowLevel = Number(m.potong_ayam_terpakai) > 0 || String(m.kategori).toLowerCase().includes('geprek');
    const existing = state.cart.find(c => c.id_menu === menuId && (!allowLevel || c.level === 'Lv 2'));
    if (existing) {
      existing.qty += 1;
    } else {
      state.cart.push({
        id_menu: m.id_menu,
        nama_menu: m.nama_menu,
        harga: Number(m.harga_jual) || 0,
        qty: 1,
        allowLevel,
        level: allowLevel ? 'Lv 2' : '',
        note: ''
      });
    }
    renderCurrentTab();
  }

  async function submitCheckout() {
    if (state.cart.length === 0) return;
    const subtotal = state.cart.reduce((s, it) => s + (it.harga * it.qty), 0);
    const total = Math.max(0, subtotal - (Number(state.discount) || 0));
    const uang = state.payMethod === 'TUNAI' ? (Number(state.cashReceived) || total) : total;

    if (state.payMethod === 'TUNAI' && uang < total) {
      toast('Uang tunai kurang dari total tagihan.', 'error');
      return;
    }

    const btn = document.getElementById('btn-checkout');
    btn.disabled = true;
    btn.textContent = 'Menyimpan transaksi...';

    try {
      const res = await window.GeprekAPI.call('create_sale', {
        items: state.cart.map(c => ({ id_menu: c.id_menu, qty: c.qty, level: c.level, note: c.note })),
        metode_bayar: state.payMethod,
        diskon: state.discount,
        uang_diterima: uang,
        catatan: state.orderNote
      });

      state.cart = [];
      state.discount = 0;
      state.cashReceived = 0;
      state.mobileCartOpen = false;

      toast('Transaksi berhasil disimpan!', 'success');
      if (res.low_stock_alerts && res.low_stock_alerts.length) {
        toast('Stok menipis: ' + res.low_stock_alerts.join(', '), 'error');
      }

      openReceiptModal(res.transaksi);
      loadBootstrap(false, true);
    } catch (err) {
      toast(err.message, 'error');
      btn.disabled = false;
      btn.textContent = 'Bayar & Cetak Struk';
    }
  }

  function openReceiptModal(trx) {
    const outlet = window.GeprekAPI.getOutletMeta();
    const parsedTrx = Object.assign({}, trx);
    if (!parsedTrx.items && parsedTrx.items_json) {
      try { parsedTrx.items = JSON.parse(parsedTrx.items_json); } catch (e) { parsedTrx.items = []; }
    }
    const previewText = window.ThermalPrinter.buildReceiptTextPreview(parsedTrx, outlet);

    openModal(
      'Struk Transaksi ' + (parsedTrx.id_transaksi || ''),
      `
        <div class="receipt-paper">${outlet.logo ? `<img class="receipt-logo" src="${esc(outlet.logo)}" alt="Logo" />` : ""}${esc(previewText)}</div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:14px;">
          <button type="button" id="btn-print-ble" class="btn btn-primary">Cetak Bluetooth (BLE)</button>
          <button type="button" id="btn-print-rawbt" class="btn btn-dark">Cetak via RawBT</button>
        </div>
        <button type="button" id="btn-print-browser" class="btn btn-outline btn-block" style="margin-top:8px;">
          Print 58mm / Simpan PDF
        </button>
      `,
      `<button type="button" class="btn btn-outline" id="btn-receipt-done">Selesai</button>`
    );

    document.getElementById('btn-receipt-done').onclick = closeModal;
    document.getElementById('btn-print-ble').onclick = async () => {
      try {
        await window.ThermalPrinter.printBle(parsedTrx, outlet);
        toast('Struk berhasil dicetak via Bluetooth!', 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
    };
    document.getElementById('btn-print-rawbt').onclick = () => {
      window.ThermalPrinter.printRawBT(parsedTrx, outlet);
    };
    document.getElementById('btn-print-browser').onclick = () => {
      window.ThermalPrinter.printBrowser(parsedTrx, outlet);
    };
  }

  /* ========================================================================
   * TAB 2: STOK AYAM GORENG GEPREK & MINUMAN SASET
   * ======================================================================== */

  function renderStokTab(container) {
    const ayam = state.stok.find(s => s.id_stok === 'STK-AYAM-01') || state.stok.find(s => s.tipe === 'AYAM_POTONG');
    const others = state.stok.filter(s => !ayam || s.id_stok !== ayam.id_stok);

    container.innerHTML = `
      ${ayam ? `
        <div class="hero-ayam-card">
          <div>
            <div style="font-size:12px; text-transform:uppercase; letter-spacing:0.1em; color:rgba(255,255,255,0.7);">
              Stok Utama &bull; Ayam Goreng Geprek Siap Jual
            </div>
            <div style="display:flex; align-items:baseline; gap:12px; margin:8px 0;">
              <div class="hero-ayam-count">${ayam.stok_saat_ini}</div>
              <div style="font-size:16px; color:rgba(255,255,255,0.8);">potong siap jual</div>
            </div>
            <div style="font-size:13px; color:rgba(255,255,255,0.72);">
              Awal hari: <b class="mono">${ayam.stok_awal_hari}</b> &bull;
              Masuk: <b class="mono">+${ayam.masuk_hari}</b> &bull;
              Terjual/Keluar: <b class="mono">-${ayam.keluar_hari}</b> &bull;
              Alert min: <b class="mono">${ayam.min_alert}</b>
            </div>
          </div>
          <div>
            <div style="font-size:11.5px; color:rgba(255,255,255,0.7); margin-bottom:8px;">Tambah Cepat (Batch Goreng Baru):</div>
            <div class="quick-adjust-group">
              <button type="button" class="btn-quick-stock" data-quick-ayam="5">+5</button>
              <button type="button" class="btn-quick-stock" data-quick-ayam="10">+10</button>
              <button type="button" class="btn-quick-stock" data-quick-ayam="20">+20</button>
              <button type="button" class="btn-quick-stock" data-quick-ayam="-1">-1</button>
              <button type="button" class="btn-quick-stock" id="btn-opname-ayam" style="background:rgba(255,255,255,0.2);">Atur Manual</button>
            </div>
          </div>
        </div>
      ` : ''}

      <div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px; margin-bottom:14px;">
        <h2 class="serif" style="margin:0; font-size:20px;">Stok Minuman Saset &amp; Produk Lain</h2>
        <div style="display:flex; gap:8px;">
          <button type="button" id="btn-reset-daily-stock" class="btn btn-outline btn-sm">Reset Counter Harian</button>
          <button type="button" id="btn-add-stock-item" class="btn btn-primary btn-sm">+ Tambah Item Stok</button>
        </div>
      </div>

      <div class="stock-grid" style="margin-bottom:24px;">
        ${others.map(s => {
          const isLow = Number(s.stok_saat_ini) <= Number(s.min_alert);
          return `
            <div class="stock-card ${isLow ? 'low' : ''}">
              <div style="display:flex; justify-content:space-between; align-items:start; gap:8px;">
                <div>
                  <div style="font-weight:700; font-size:14.5px;">${esc(s.nama_item)}</div>
                  <div style="font-size:12px; color:var(--ink-500);">HPP: ${rp(s.hpp_satuan)}/${esc(s.satuan)}</div>
                </div>
                <span class="badge ${isLow ? 'badge-crimson' : 'badge-green'}">${isLow ? 'Menipis' : 'Aman'}</span>
              </div>
              <div style="display:flex; align-items:baseline; justify-content:space-between;">
                <div class="serif" style="font-size:30px; font-weight:700; color:${isLow ? 'var(--crimson-700)' : 'var(--ink-900)'};">
                  ${s.stok_saat_ini} <span style="font-family:var(--font-sans); font-size:13px; font-weight:500; color:var(--ink-500);">${esc(s.satuan)}</span>
                </div>
                <div class="mono" style="font-size:12px; color:var(--ink-500);">Keluar: ${s.keluar_hari}</div>
              </div>
              <div style="display:flex; gap:6px;">
                <button type="button" class="btn btn-outline btn-sm" style="flex:1;" data-quick-stok="${esc(s.id_stok)}" data-delta="10">+10</button>
                <button type="button" class="btn btn-outline btn-sm" style="flex:1;" data-quick-stok="${esc(s.id_stok)}" data-delta="24">+24</button>
                <button type="button" class="btn btn-primary btn-sm" style="flex:1.2;" data-edit-stok="${esc(s.id_stok)}">Sesuaikan</button>
              </div>
            </div>
          `;
        }).join('')}
      </div>

      <div class="card">
        <div class="card-header">
          <h3>Riwayat Pergerakan Stok Terakhir (Web, POS &amp; Telegram)</h3>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr><th>Waktu</th><th>Item</th><th class="text-right">Perubahan</th><th class="text-right">Sisa</th><th>Sumber</th><th>Keterangan</th></tr>
            </thead>
            <tbody>
              ${state.logStok.slice(0, 15).map(l => `
                <tr>
                  <td class="mono" style="font-size:12px;">${esc(String(l.timestamp).replace('T', ' ').slice(0, 16))}</td>
                  <td><b>${esc(l.nama_item)}</b></td>
                  <td class="text-right mono" style="font-weight:700; color:${Number(l.perubahan) >= 0 ? 'var(--emerald-700)' : 'var(--crimson-700)'};">
                    ${Number(l.perubahan) > 0 ? '+' : ''}${l.perubahan}
                  </td>
                  <td class="text-right mono">${l.stok_sesudah}</td>
                  <td><span class="badge badge-neutral">${esc(l.sumber)}</span></td>
                  <td style="color:var(--ink-500);">${esc(l.keterangan)}</td>
                </tr>
              `).join('') || '<tr><td colspan="6" style="text-align:center; color:var(--ink-400);">Belum ada log stok.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-quick-ayam]').forEach(btn => {
      btn.onclick = () => quickAdjustStock('STK-AYAM-01', Number(btn.dataset.quickAyam), 'Batch cepat dari Web');
    });

    const opnameBtn = document.getElementById('btn-opname-ayam');
    if (opnameBtn && ayam) opnameBtn.onclick = () => openAdjustStockModal(ayam);

    container.querySelectorAll('[data-quick-stok]').forEach(btn => {
      btn.onclick = () => quickAdjustStock(btn.dataset.quickStok, Number(btn.dataset.delta), 'Restock cepat');
    });

    container.querySelectorAll('[data-edit-stok]').forEach(btn => {
      btn.onclick = () => {
        const s = getStockById(btn.dataset.editStok);
        if (s) openAdjustStockModal(s);
      };
    });

    document.getElementById('btn-add-stock-item').onclick = openNewStockItemModal;
    document.getElementById('btn-reset-daily-stock').onclick = async () => {
      if (!confirm('Reset counter masuk/keluar hari ini untuk buka shift baru? Sisa stok saat ini tetap dipertahankan.')) return;
      try {
        await window.GeprekAPI.call('reset_daily_stock');
        toast('Counter harian direset.', 'success');
        loadBootstrap(false, true);
      } catch (err) { toast(err.message, 'error'); }
    };
  }

  async function quickAdjustStock(idStok, delta, note) {
    try {
      const res = await window.GeprekAPI.call('adjust_stock', { id_stok: idStok, perubahan: delta, keterangan: note });
      const local = state.stok.find(x => x.id_stok === idStok);
      if (local) local.stok_saat_ini = res.stok_sesudah;
      renderCurrentTab();
      toast(`${res.nama_item}: sisa ${res.stok_sesudah} ${res.satuan}`, 'success');
      loadBootstrap(false, true);
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  function openAdjustStockModal(s) {
    openModal(
      'Sesuaikan Stok: ' + s.nama_item,
      `
        <div style="margin-bottom:14px; font-size:13px; color:var(--ink-500);">
          Stok saat ini: <strong class="mono" style="color:var(--ink-900);">${s.stok_saat_ini} ${esc(s.satuan)}</strong>
        </div>
        <div class="field">
          <label>Mode Penyesuaian</label>
          <select id="adj-mode" class="select">
            <option value="add">Tambah Stok (+)</option>
            <option value="sub">Kurangi Stok (-)</option>
            <option value="set">Stok Opname (Atur Sisa Aktual)</option>
          </select>
        </div>
        <div class="field">
          <label>Jumlah (${esc(s.satuan)})</label>
          <input id="adj-qty" class="input mono" type="number" min="0" value="10" />
        </div>
        <div class="field">
          <label>Catatan</label>
          <input id="adj-note" class="input" type="text" placeholder="Contoh: Gorengan kloter 2 / beli 1 renceng" />
        </div>
      `,
      `<button type="button" class="btn btn-primary" id="btn-save-adj">Simpan Stok</button>`
    );

    document.getElementById('btn-save-adj').onclick = async () => {
      const mode = document.getElementById('adj-mode').value;
      const qty = Number(document.getElementById('adj-qty').value) || 0;
      const note = document.getElementById('adj-note').value.trim();
      const payload = { id_stok: s.id_stok, keterangan: note };
      if (mode === 'set') payload.set_nilai = qty;
      else payload.perubahan = (mode === 'sub' ? -Math.abs(qty) : Math.abs(qty));

      try {
        await window.GeprekAPI.call('adjust_stock', payload);
        closeModal();
        toast('Stok berhasil diperbarui.', 'success');
        loadBootstrap(false, true);
      } catch (err) { toast(err.message, 'error'); }
    };
  }

  function openNewStockItemModal() {
    openModal(
      'Tambah Item Stok Baru',
      `
        <div class="field"><label>Nama Item</label><input id="ns-nama" class="input" placeholder="Contoh: Milo Saset / Teh Pucuk" /></div>
        <div class="form-grid-2">
          <div class="field">
            <label>Tipe</label>
            <select id="ns-tipe" class="select">
              <option value="MINUMAN_SASET">Minuman Saset / Botol</option>
              <option value="LAINNYA">Lainnya</option>
            </select>
          </div>
          <div class="field"><label>Satuan</label><input id="ns-satuan" class="input" value="saset" /></div>
        </div>
        <div class="form-grid-2">
          <div class="field"><label>Stok Awal</label><input id="ns-awal" class="input mono" type="number" value="20" /></div>
          <div class="field"><label>Alert Minimum</label><input id="ns-min" class="input mono" type="number" value="5" /></div>
        </div>
        <div class="field"><label>Estimasi HPP per Satuan (Rp)</label><input id="ns-hpp" class="input mono money-input" type="text" inputmode="numeric" value="2.000" /></div>
      `,
      `<button type="button" class="btn btn-primary" id="btn-save-ns">Tambah Item</button>`
    );

    document.getElementById('btn-save-ns').onclick = async () => {
      try {
        await window.GeprekAPI.call('add_stock_item', {
          nama_item: document.getElementById('ns-nama').value.trim(),
          tipe: document.getElementById('ns-tipe').value,
          satuan: document.getElementById('ns-satuan').value.trim(),
          stok_awal: Number(document.getElementById('ns-awal').value) || 0,
          min_alert: Number(document.getElementById('ns-min').value) || 5,
          hpp_satuan: parseMoney(document.getElementById('ns-hpp').value)
        });
        closeModal();
        toast('Item stok baru ditambahkan.', 'success');
        loadBootstrap(false, true);
      } catch (err) { toast(err.message, 'error'); }
    };
  }

  /* ========================================================================
   * TAB 3: LIST BELANJA BAHAN POKOK
   * ======================================================================== */

  function renderBelanjaTab(container) {
    const needBuy = state.belanja.filter(b => b.status === 'PERLU_BELI');
    const bought = state.belanja.filter(b => b.status === 'SUDAH_BELI');
    const estTotal = needBuy.reduce((s, b) => s + (Number(b.estimasi_harga) || 0), 0);

    const activeList = state.shopTab === 'PERLU_BELI' ? needBuy : bought;

    container.innerHTML = `
      <div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px; margin-bottom:16px;">
        <div class="cat-pills">
          <button type="button" class="cat-pill ${state.shopTab === 'PERLU_BELI' ? 'active' : ''}" data-shop-tab="PERLU_BELI">
            Perlu Dibeli (${needBuy.length})
          </button>
          <button type="button" class="cat-pill ${state.shopTab === 'SUDAH_BELI' ? 'active' : ''}" data-shop-tab="SUDAH_BELI">
            Sudah Dibeli / Masuk Modal (${bought.length})
          </button>
        </div>
        <div style="display:flex; align-items:center; gap:12px;">
          ${state.shopTab === 'PERLU_BELI' ? `<span style="font-size:13px; color:var(--ink-500);">Est. Belanja: <b class="mono" style="color:var(--crimson-700);">${rp(estTotal)}</b></span>` : ''}
          <button type="button" id="btn-add-shop" class="btn btn-primary btn-sm">+ Tambah Bahan Pokok</button>
        </div>
      </div>

      <div class="card">
        ${activeList.length === 0
          ? `<div style="padding:36px; text-align:center; color:var(--ink-400);">Tidak ada daftar bahan pada tab ini.</div>`
          : activeList.map(b => `
              <div class="shop-item">
                <div>
                  <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                    <strong style="font-size:14.5px;">${esc(b.nama_bahan)}</strong>
                    <span class="badge badge-neutral">${esc(b.kategori)}</span>
                    <span class="mono" style="font-size:12.5px; color:var(--ink-500);">${b.qty} ${esc(b.satuan)}</span>
                  </div>
                  <div style="font-size:12.5px; color:var(--ink-500); margin-top:3px;">
                    ${b.status === 'PERLU_BELI'
                      ? `Estimasi: <b class="mono">${rp(b.estimasi_harga)}</b>`
                      : `Tanggal: ${esc(b.tanggal)} &bull; Realisasi: <b class="mono" style="color:var(--crimson-700);">${rp(b.harga_aktual)}</b>`}
                    ${b.catatan ? ` &bull; ${esc(b.catatan)}` : ''}
                  </div>
                </div>
                <div style="display:flex; gap:6px; flex-shrink:0;">
                  ${b.status === 'PERLU_BELI' ? `<button type="button" class="btn btn-success btn-sm" data-complete-shop="${esc(b.id_belanja)}">Tandai Dibeli</button>` : ''}
                  <button type="button" class="btn btn-danger-soft btn-sm" data-del-shop="${esc(b.id_belanja)}">Hapus</button>
                </div>
              </div>
            `).join('')}
      </div>
    `;

    container.querySelectorAll('[data-shop-tab]').forEach(btn => {
      btn.onclick = () => { state.shopTab = btn.dataset.shopTab; renderBelanjaTab(container); };
    });

    document.getElementById('btn-add-shop').onclick = openAddShoppingModal;

    container.querySelectorAll('[data-complete-shop]').forEach(btn => {
      btn.onclick = () => {
        const item = state.belanja.find(x => x.id_belanja === btn.dataset.completeShop);
        if (item) openCompleteShoppingModal(item);
      };
    });

    container.querySelectorAll('[data-del-shop]').forEach(btn => {
      btn.onclick = async () => {
        if (!confirm('Hapus item belanja ini?')) return;
        try {
          await window.GeprekAPI.call('delete_shopping', { id_belanja: btn.dataset.delShop });
          toast('Item belanja dihapus.');
          loadBootstrap(false, true);
        } catch (err) { toast(err.message, 'error'); }
      };
    });
  }

  function openAddShoppingModal() {
    openModal(
      'Tambah Bahan Pokok ke List Belanja',
      `
        <div class="field"><label>Nama Bahan Pokok</label><input id="sh-nama" class="input" placeholder="Contoh: Ayam Broiler Segar / Cabe Rawit" /></div>
        <div class="form-grid-2">
          <div class="field">
            <label>Kategori</label>
            <select id="sh-kat" class="select">
              <option>Ayam Mentah</option>
              <option>Bumbu &amp; Sambal</option>
              <option>Minyak &amp; Tepung</option>
              <option>Beras</option>
              <option>Minuman Saset</option>
              <option>Kemasan &amp; Gas</option>
              <option>Operasional</option>
            </select>
          </div>
          <div class="field">
            <label>Status</label>
            <select id="sh-status" class="select">
              <option value="PERLU_BELI">Perlu Dibeli (Checklist)</option>
              <option value="SUDAH_BELI">Langsung Catat Sudah Dibeli</option>
            </select>
          </div>
        </div>
        <div class="form-grid-2">
          <div class="field"><label>Jumlah</label><input id="sh-qty" class="input mono" type="number" step="0.5" value="1" /></div>
          <div class="field"><label>Satuan</label><input id="sh-sat" class="input" value="kg" placeholder="kg / ikat / renceng / pack" /></div>
        </div>
        <div class="field"><label>Estimasi / Harga Beli (Rp)</label><input id="sh-harga" class="input mono money-input" type="text" inputmode="numeric" value="" placeholder="0" /></div>
        <div class="field"><label>Catatan</label><input id="sh-note" class="input" placeholder="Opsional (misal: Pasar Angso Duo)" /></div>
      `,
      `<button type="button" class="btn btn-primary" id="btn-save-sh">Simpan</button>`
    );

    document.getElementById('btn-save-sh').onclick = async () => {
      const harga = parseMoney(document.getElementById('sh-harga').value);
      const status = document.getElementById('sh-status').value;
      try {
        await window.GeprekAPI.call('add_shopping', {
          nama_bahan: document.getElementById('sh-nama').value.trim(),
          kategori: document.getElementById('sh-kat').value,
          qty: Number(document.getElementById('sh-qty').value) || 1,
          satuan: document.getElementById('sh-sat').value.trim(),
          estimasi_harga: harga,
          harga_aktual: status === 'SUDAH_BELI' ? harga : 0,
          status,
          catatan: document.getElementById('sh-note').value.trim()
        });
        closeModal();
        toast('Bahan pokok disimpan.', 'success');
        loadBootstrap(false, true);
      } catch (err) { toast(err.message, 'error'); }
    };
  }

  function openCompleteShoppingModal(item) {
    openModal(
      'Konfirmasi Belanja Selesai',
      `
        <p style="margin-top:0; color:var(--ink-700);">
          Tandai <b>${esc(item.nama_bahan)}</b> (${item.qty} ${esc(item.satuan)}) sudah dibeli.
          Nominal aktual akan otomatis dihitung sebagai <b>Pengeluaran Modal Bahan Pokok</b> di laporan Laba Rugi.
        </p>
        <div class="field">
          <label>Harga Aktual Dibayar (Rp)</label>
          <input id="cs-harga" class="input mono money-input" type="text" inputmode="numeric" value="${formatDigits(item.estimasi_harga || 0)}" />
        </div>
        <div class="field">
          <label>Catatan (Opsional)</label>
          <input id="cs-note" class="input" value="${esc(item.catatan || '')}" />
        </div>
      `,
      `<button type="button" class="btn btn-success" id="btn-confirm-cs">Simpan &amp; Masukkan ke Modal</button>`
    );

    document.getElementById('btn-confirm-cs').onclick = async () => {
      try {
        await window.GeprekAPI.call('complete_shopping', {
          id_belanja: item.id_belanja,
          harga_aktual: parseMoney(document.getElementById('cs-harga').value),
          catatan: document.getElementById('cs-note').value.trim()
        });
        closeModal();
        toast('Belanja bahan pokok tercatat ke pengeluaran modal!', 'success');
        loadBootstrap(false, true);
      } catch (err) { toast(err.message, 'error'); }
    };
  }

  /* ========================================================================
   * TAB 4: MODAL & LABA RUGI
   * ======================================================================== */

  function renderLaporanTab(container) {
    const r = state.report || {
      omzet: 0, belanja_bahan_aktual: 0, pengeluaran_ops: 0, total_pengeluaran_usaha: 0,
      laba_bersih_kas: 0, laba_kotor_estimasi: 0, estimasi_hpp_terjual: 0, margin_persen: 0,
      jumlah_transaksi: 0, total_ayam_terjual: 0, total_minuman_terjual: 0, modal_awal: 0,
      metode_breakdown: { TUNAI: 0, QRIS: 0, TRANSFER: 0 }, trend_7d: []
    };

    const periods = [
      { id: 'today', label: 'Hari Ini' },
      { id: '7d', label: '7 Hari Terakhir' },
      { id: 'month', label: 'Bulan Ini' },
      { id: 'all', label: 'Semua Waktu' }
    ];

    container.innerHTML = `
      <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:12px; margin-bottom:18px;">
        <div class="cat-pills">
          ${periods.map(p => `<button type="button" class="cat-pill ${state.period === p.id ? 'active' : ''}" data-rep-period="${p.id}">${p.label}</button>`).join('')}
        </div>
        <button type="button" id="btn-add-finance" class="btn btn-primary btn-sm">+ Catat Modal / Biaya Operasional</button>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Omzet Penjualan</div>
          <div class="kpi-value">${rp(r.omzet)}</div>
          <div class="kpi-meta">${r.jumlah_transaksi} struk &bull; ${r.total_ayam_terjual} ptg ayam</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total Belanja &amp; Ops</div>
          <div class="kpi-value negative">${rp(r.total_pengeluaran_usaha)}</div>
          <div class="kpi-meta">Bahan: ${rp(r.belanja_bahan_aktual)} &bull; Ops: ${rp(r.pengeluaran_ops)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Laba Bersih (Arus Kas)</div>
          <div class="kpi-value ${r.laba_bersih_kas >= 0 ? 'positive' : 'negative'}">${rp(r.laba_bersih_kas)}</div>
          <div class="kpi-meta">Margin bersih: <b class="mono">${r.margin_persen}%</b></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Est. Laba Kotor (Per HPP)</div>
          <div class="kpi-value positive">${rp(r.laba_kotor_estimasi)}</div>
          <div class="kpi-meta">Est. HPP terjual: ${rp(r.estimasi_hpp_terjual)}</div>
        </div>
      </div>

      <div style="display:grid; grid-template-columns:1.5fr 1fr; gap:18px; margin-bottom:20px;" class="report-split">
        <div class="card card-pad">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px;">
            <h3 style="margin:0; font-size:15px;">Tren 7 Hari Terakhir (Omzet vs Pengeluaran)</h3>
            <div style="display:flex; gap:12px; font-size:12px;">
              <span style="display:inline-flex; align-items:center; gap:5px;"><span style="width:10px; height:10px; border-radius:2px; background:var(--crimson-700);"></span>Omzet</span>
              <span style="display:inline-flex; align-items:center; gap:5px;"><span style="width:10px; height:10px; border-radius:2px; background:#D6CFC7;"></span>Pengeluaran</span>
            </div>
          </div>
          <div class="chart-box">${renderTrendSvg(r.trend_7d || [])}</div>
        </div>

        <div class="card card-pad">
          <h3 style="margin:0 0 14px; font-size:15px;">Rincian Metode Pembayaran</h3>
          <div style="display:flex; flex-direction:column; gap:12px;">
            ${['TUNAI', 'QRIS', 'TRANSFER'].map(m => {
              const val = (r.metode_breakdown && r.metode_breakdown[m]) || 0;
              const pct = r.omzet > 0 ? Math.round((val / r.omzet) * 100) : 0;
              return `
                <div>
                  <div style="display:flex; justify-content:space-between; font-size:13px; margin-bottom:4px;">
                    <strong>${m}</strong>
                    <span class="mono">${rp(val)} (${pct}%)</span>
                  </div>
                  <div style="height:8px; background:var(--surface-alt); border-radius:99px; overflow:hidden; border:1px solid var(--border);">
                    <div style="height:100%; width:${pct}%; background:var(--crimson-700);"></div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
          <div style="margin-top:18px; padding-top:14px; border-top:1px solid var(--border); font-size:12.5px; color:var(--ink-500);">
            Modal Awal Tercatat: <b class="mono" style="color:var(--ink-900);">${rp(r.modal_awal)}</b><br/>
            Minuman Terjual: <b class="mono" style="color:var(--ink-900);">${r.total_minuman_terjual} saset/botol</b>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3>Catatan Modal &amp; Biaya Operasional</h3>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Tanggal</th><th>Tipe</th><th>Kategori</th><th>Keterangan</th><th class="text-right">Nominal</th></tr></thead>
            <tbody>
              ${state.keuangan.slice(0, 20).map(k => `
                <tr>
                  <td class="mono">${esc(k.tanggal)}</td>
                  <td><span class="badge ${k.tipe === 'PENGELUARAN_OPS' ? 'badge-crimson' : 'badge-green'}">${esc(k.tipe)}</span></td>
                  <td>${esc(k.kategori)}</td>
                  <td style="color:var(--ink-500);">${esc(k.keterangan)}</td>
                  <td class="text-right mono" style="font-weight:700;">${rp(k.nominal)}</td>
                </tr>
              `).join('') || '<tr><td colspan="5" style="text-align:center; color:var(--ink-400);">Belum ada catatan modal atau biaya operasional.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-rep-period]').forEach(btn => {
      btn.onclick = async () => {
        state.period = btn.dataset.repPeriod;
        try {
          const res = await window.GeprekAPI.call('get_report', { period: state.period });
          state.report = res.report;
          renderLaporanTab(container);
        } catch (err) { toast(err.message, 'error'); }
      };
    });

    document.getElementById('btn-add-finance').onclick = openAddFinanceModal;
  }

  function renderTrendSvg(days) {
    if (!days.length) return '<div style="padding:40px; text-align:center; color:var(--ink-400);">Belum ada data tren.</div>';
    const maxVal = Math.max(10000, ...days.map(d => Math.max(d.omzet, d.pengeluaran)));
    const W = 560, H = 200, padB = 28, padT = 16;
    const usableH = H - padB - padT;
    const groupW = W / days.length;

    const bars = days.map((d, i) => {
      const cx = i * groupW + groupW / 2;
      const h1 = Math.round((d.omzet / maxVal) * usableH);
      const h2 = Math.round((d.pengeluaran / maxVal) * usableH);
      return `
        <g>
          <rect x="${cx - 18}" y="${H - padB - h1}" width="16" height="${Math.max(2, h1)}" rx="3" fill="#991B1B">
            <title>${d.tanggal} Omzet: ${rp(d.omzet)}</title>
          </rect>
          <rect x="${cx + 2}" y="${H - padB - h2}" width="16" height="${Math.max(2, h2)}" rx="3" fill="#D5CBBF">
            <title>${d.tanggal} Pengeluaran: ${rp(d.pengeluaran)}</title>
          </rect>
          <text x="${cx}" y="${H - 8}" text-anchor="middle" font-size="11" fill="#736661" font-family="JetBrains Mono, monospace">${esc(d.label)}</text>
        </g>
      `;
    }).join('');

    return `<svg viewBox="0 0 ${W} ${H}" style="width:100%; height:200px; display:block;">${bars}</svg>`;
  }

  function openAddFinanceModal() {
    openModal(
      'Catat Modal / Biaya Operasional',
      `
        <div class="field">
          <label>Jenis Transaksi</label>
          <select id="fin-tipe" class="select">
            <option value="PENGELUARAN_OPS">Biaya Operasional (Gas, Listrik, Sewa, Gaji)</option>
            <option value="MODAL_AWAL">Setor Modal Awal / Tambahan Modal</option>
            <option value="PEMASUKAN_LAIN">Pemasukan Lain-lain</option>
            <option value="PENARIKAN_PRIVE">Penarikan Laba Pemilik (Prive)</option>
          </select>
        </div>
        <div class="form-grid-2">
          <div class="field"><label>Kategori</label><input id="fin-kat" class="input" value="Operasional Lapak" /></div>
          <div class="field"><label>Nominal (Rp)</label><input id="fin-nom" class="input mono money-input" type="text" inputmode="numeric" value="" placeholder="0" /></div>
        </div>
        <div class="field"><label>Keterangan</label><input id="fin-ket" class="input" placeholder="Contoh: Isi ulang Gas 3kg 2 tabung" /></div>
      `,
      `<button type="button" class="btn btn-primary" id="btn-save-fin">Simpan Catatan</button>`
    );

    document.getElementById('btn-save-fin').onclick = async () => {
      try {
        await window.GeprekAPI.call('add_finance', {
          tipe: document.getElementById('fin-tipe').value,
          kategori: document.getElementById('fin-kat').value.trim(),
          nominal: parseMoney(document.getElementById('fin-nom').value),
          keterangan: document.getElementById('fin-ket').value.trim()
        });
        closeModal();
        toast('Catatan keuangan tersimpan.', 'success');
        loadBootstrap(false, true);
      } catch (err) { toast(err.message, 'error'); }
    };
  }

  /* ========================================================================
   * TAB 5: RIWAYAT TRANSAKSI & REPRINT / VOID
   * ======================================================================== */

  function renderRiwayatTab(container) {
    const q = state.trxSearch.toLowerCase();
    const list = state.transaksi.filter(t =>
      !q ||
      String(t.id_transaksi).toLowerCase().includes(q) ||
      String(t.items_ringkas).toLowerCase().includes(q) ||
      String(t.metode_bayar).toLowerCase().includes(q)
    );

    container.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; margin-bottom:14px;">
        <input id="trx-search" class="input" style="max-width:300px;" type="search" placeholder="Cari nomor struk atau menu..." value="${esc(state.trxSearch)}" />
        <span style="font-size:12.5px; color:var(--ink-500);">Menampilkan ${list.length} transaksi terakhir</span>
      </div>
      <div class="card">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr><th>No. Struk</th><th>Waktu</th><th>Pesanan</th><th>Bayar</th><th class="text-right">Total</th><th>Status</th><th class="text-right">Aksi</th></tr>
            </thead>
            <tbody>
              ${list.map(t => `
                <tr>
                  <td class="mono" style="font-size:12px; font-weight:600;">${esc(t.id_transaksi)}</td>
                  <td class="mono" style="font-size:12px; color:var(--ink-500);">${esc(t.tanggal)} ${esc(t.waktu)}</td>
                  <td style="max-width:280px;">${esc(t.items_ringkas)}</td>
                  <td><span class="badge badge-neutral">${esc(t.metode_bayar)}</span></td>
                  <td class="text-right mono" style="font-weight:700;">${rp(t.total_bayar)}</td>
                  <td><span class="badge ${t.status === 'LUNAS' ? 'badge-green' : 'badge-crimson'}">${esc(t.status)}</span></td>
                  <td class="text-right" style="white-space:nowrap;">
                    <button type="button" class="btn btn-outline btn-sm" data-reprint="${esc(t.id_transaksi)}">Struk</button>
                    ${t.status === 'LUNAS' ? `<button type="button" class="btn btn-danger-soft btn-sm" data-void="${esc(t.id_transaksi)}">Void</button>` : ''}
                  </td>
                </tr>
              `).join('') || '<tr><td colspan="7" style="text-align:center; color:var(--ink-400);">Belum ada riwayat transaksi.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;

    const sInput = document.getElementById('trx-search');
    if (sInput) {
      sInput.oninput = (e) => {
        state.trxSearch = e.target.value;
        renderRiwayatTab(container);
        const again = document.getElementById('trx-search');
        if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); }
      };
    }

    container.querySelectorAll('[data-reprint]').forEach(btn => {
      btn.onclick = () => {
        const trx = state.transaksi.find(x => x.id_transaksi === btn.dataset.reprint);
        if (trx) openReceiptModal(trx);
      };
    });

    container.querySelectorAll('[data-void]').forEach(btn => {
      btn.onclick = async () => {
        const reason = prompt('Alasan pembatalan (VOID) transaksi ' + btn.dataset.void + '? Stok ayam & minuman akan otomatis dikembalikan.');
        if (reason === null) return;
        try {
          await window.GeprekAPI.call('void_sale', { id_transaksi: btn.dataset.void, alasan: reason || 'Batal pesanan' });
          toast('Transaksi dibatalkan & stok dikembalikan.', 'success');
          loadBootstrap(false, true);
        } catch (err) { toast(err.message, 'error'); }
      };
    });
  }

  /* ========================================================================
   * TAB 6: PENGATURAN (MENU, PRINTER THERMAL, OUTLET, KEAMANAN)
   * ======================================================================== */

  function renderPengaturanTab(container) {
    const outlet = window.GeprekAPI.getOutletMeta();
    const isConnected = window.ThermalPrinter.isConnected();

    container.innerHTML = `
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:18px; margin-bottom:20px;" class="settings-grid">
        <!-- Profil Usaha (Tersinkron Google Sheets) & Printer Thermal -->
        <div class="card card-pad">
          <h3 style="margin:0 0 12px; font-size:16px;">Profil Usaha, Foto Logo &amp; Printer Struk</h3>
          <div style="display:flex; align-items:center; justify-content:space-between; padding:12px; background:var(--surface-alt); border:1px solid var(--border); border-radius:10px; margin-bottom:14px;">
            <div>
              <div style="font-weight:700; font-size:13.5px;">${isConnected ? 'Tersambung: ' + esc(window.ThermalPrinter.getDeviceName()) : 'Belum Tersambung (Web BLE)'}</div>
              <div style="font-size:12px; color:var(--ink-500);">Mendukung printer 58mm &amp; 80mm (ESC/POS + RawBT)</div>
            </div>
            <button type="button" id="btn-set-ble" class="btn ${isConnected ? 'btn-danger-soft' : 'btn-primary'} btn-sm">
              ${isConnected ? 'Putus' : 'Cari Printer'}
            </button>
          </div>

          <div class="logo-uploader">
            <div class="logo-preview-box" id="prof-logo-preview">
              ${outlet.logo ? `<img src="${esc(outlet.logo)}" alt="Logo Usaha" />` : DEFAULT_FLAME_SVG}
            </div>
            <div style="flex:1; min-width:0;">
              <div style="font-weight:700; font-size:13px; margin-bottom:4px;">Foto / Logo Usaha</div>
              <div style="font-size:11.5px; color:var(--ink-500); margin-bottom:8px;">Tampil di Login, Sidebar, dan Struk. Otomatis dikompres &amp; sinkron ke semua perangkat.</div>
              <div style="display:flex; flex-wrap:wrap; gap:6px;">
                <label class="btn btn-outline btn-sm" style="cursor:pointer;">
                  Pilih Foto
                  <input id="prof-logo-file" type="file" accept="image/*" style="display:none;" />
                </label>
                <button type="button" id="btn-remove-logo" class="btn btn-ghost btn-sm" style="color:var(--crimson-700);">Hapus Logo</button>
              </div>
              <input id="prof-logo-data" type="hidden" value="${esc(outlet.logo || '')}" />
            </div>
          </div>

          <div class="field"><label>Nama Usaha</label><input id="out-name" class="input" value="${esc(outlet.name)}" /></div>
          <div class="form-grid-2">
            <div class="field"><label>Subjudul / Cabang</label><input id="out-sub" class="input" value="${esc(outlet.subtitle)}" /></div>
            <div class="field">
              <label>Lebar Kertas</label>
              <select id="out-width" class="select">
                <option value="58" ${outlet.printerWidth === 58 ? 'selected' : ''}>58mm (32 karakter)</option>
                <option value="80" ${outlet.printerWidth === 80 ? 'selected' : ''}>80mm (48 karakter)</option>
              </select>
            </div>
          </div>
          <div class="field"><label>Alamat Lengkap Outlet</label><input id="out-addr" class="input" value="${esc(outlet.address)}" /></div>
          <div class="form-grid-2">
            <div class="field"><label>Nomor WA / Telepon</label><input id="out-phone" class="input" value="${esc(outlet.phone)}" /></div>
            <div class="field"><label>Jam Buka</label><input id="out-hours" class="input" value="${esc(outlet.hours || (state.profil && state.profil.jam_buka) || '')}" placeholder="10:00 - 22:00 WIB" /></div>
          </div>
          <div class="field"><label>Instagram / Media Sosial</label><input id="out-ig" class="input" value="${esc(outlet.instagram || (state.profil && state.profil.instagram) || '')}" placeholder="@ayamgeprekrakyatjambi" /></div>
          <div class="field"><label>Tagline Layar Login</label><input id="out-tagline" class="input" value="${esc(outlet.tagline || (state.profil && state.profil.tagline_login) || '')}" /></div>
          <div class="field"><label>Catatan Kaki Struk</label><textarea id="out-footer" class="textarea" rows="2">${esc(outlet.footer)}</textarea></div>
          <div style="display:flex; flex-wrap:wrap; gap:8px;">
            <button type="button" id="btn-save-outlet" class="btn btn-primary">Simpan Profil ke Sheets</button>
            <button type="button" id="btn-test-print" class="btn btn-outline">Tes Cetak Struk</button>
          </div>
        </div>

        <!-- Keamanan & Server -->
        <div class="card card-pad">
          <h3 style="margin:0 0 12px; font-size:16px;">Keamanan Akun &amp; Koneksi Server</h3>
          <div class="field">
            <label>URL Google Apps Script API</label>
            <div style="display:flex; gap:8px;">
              <input class="input mono" value="${esc(window.GeprekAPI.getApiUrl())}" readonly />
              <button type="button" id="btn-edit-server-set" class="btn btn-outline btn-sm">Ubah</button>
            </div>
          </div>

          <div style="padding-top:12px; margin-top:12px; border-top:1px solid var(--border);">
            <div style="font-weight:700; margin-bottom:10px;">Ganti Kata Sandi Login</div>
            <div class="field"><label>Kata Sandi Lama</label><input id="pw-old" class="input" type="password" /></div>
            <div class="field"><label>Kata Sandi Baru (min. 8 karakter)</label><input id="pw-new" class="input" type="password" /></div>
            <button type="button" id="btn-change-pw" class="btn btn-dark">Perbarui Kata Sandi</button>
          </div>

          <div style="padding-top:14px; margin-top:16px; border-top:1px solid var(--border);">
            <div style="font-weight:700; color:var(--crimson-700); margin-bottom:6px;">Darurat Keamanan Perangkat</div>
            <p style="font-size:12.5px; color:var(--ink-500); margin:0 0 10px;">
              Cabut seluruh sesi login aktif di semua HP/Laptop sekaligus (sama dengan perintah <code>/kunciweb</code> di Bot Telegram).
            </p>
            <button type="button" id="btn-revoke-all" class="btn btn-danger-soft">Keluarkan Semua Perangkat</button>
          </div>
        </div>
      </div>

      <!-- Kelola Kategori Menu -->
      <div class="card" style="margin-bottom:20px;">
        <div class="card-header">
          <h3>Kategori Menu (${state.kategori.length})</h3>
          <button type="button" id="btn-add-cat" class="btn btn-outline btn-sm">+ Tambah Kategori</button>
        </div>
        <div class="card-pad">
          <div class="cat-manager-list">
            ${(state.kategori || []).map(k => `
              <div class="cat-chip-item">
                <span>${esc(k.nama_kategori)}</span>
                <button type="button" data-edit-cat="${esc(k.id_kategori)}" title="Edit nama kategori">Edit</button>
                <button type="button" data-del-cat="${esc(k.id_kategori)}" title="Hapus kategori" style="color:var(--crimson-700);">&times;</button>
              </div>
            `).join('') || '<span style="color:var(--ink-400); font-size:13px;">Belum ada kategori tersimpan.</span>'}
          </div>
        </div>
      </div>

      <!-- Kelola Daftar Menu -->
      <div class="card">
        <div class="card-header">
          <h3>Daftar Menu Kasir (${state.menu.length})</h3>
          <button type="button" id="btn-add-menu-item" class="btn btn-primary btn-sm">+ Tambah Menu</button>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr><th>Menu</th><th>Kategori</th><th class="text-right">Harga Jual</th><th class="text-right">Est. HPP</th><th>Potong Stok</th><th>Status</th><th class="text-right">Aksi</th></tr>
            </thead>
            <tbody>
              ${state.menu.map(m => `
                <tr>
                  <td><div style="display:flex; align-items:center; gap:10px;">${m.foto_url ? `<img class="menu-table-thumb" src="${esc(m.foto_url)}" alt="" />` : ''}<b>${esc(m.nama_menu)}</b></div></td>
                  <td>${esc(m.kategori)}</td>
                  <td class="text-right mono">${rp(m.harga_jual)}</td>
                  <td class="text-right mono" style="color:var(--ink-500);">${rp(m.hpp_estimasi)}</td>
                  <td style="font-size:12px;">
                    ${Number(m.potong_ayam_terpakai) > 0 ? `<span class="badge badge-crimson">Ayam -${m.potong_ayam_terpakai}</span>` : ''}
                    ${m.link_stok_id ? `<span class="badge badge-neutral">${esc(m.link_stok_id)} -${m.saset_terpakai}</span>` : ''}
                    ${!Number(m.potong_ayam_terpakai) && !m.link_stok_id ? '<span style="color:var(--ink-400);">-</span>' : ''}
                  </td>
                  <td><span class="badge ${m.aktif !== 'TIDAK' ? 'badge-green' : 'badge-neutral'}">${m.aktif !== 'TIDAK' ? 'Aktif' : 'Nonaktif'}</span></td>
                  <td class="text-right" style="white-space:nowrap;">
                    <button type="button" class="btn btn-outline btn-sm" data-edit-menu="${esc(m.id_menu)}">Edit</button>
                    <button type="button" class="btn btn-ghost btn-sm" data-toggle-menu="${esc(m.id_menu)}">${m.aktif !== 'TIDAK' ? 'Off' : 'On'}</button>
                    <button type="button" class="btn btn-danger-soft btn-sm" data-remove-menu="${esc(m.id_menu)}">Hapus</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('btn-set-ble').onclick = async () => {
      try {
        if (window.ThermalPrinter.isConnected()) {
          window.ThermalPrinter.disconnect();
        } else {
          const name = await window.ThermalPrinter.connect();
          toast('Printer tersambung: ' + name, 'success');
        }
        renderPengaturanTab(container);
      } catch (err) { toast(err.message, 'error'); }
    };

    document.getElementById('prof-logo-file').onchange = async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const dataUrl = await compressImageToDataUrl(file, 220, 220, 0.75);
        document.getElementById('prof-logo-data').value = dataUrl;
        document.getElementById('prof-logo-preview').innerHTML = `<img src="${esc(dataUrl)}" alt="Preview Logo" />`;
        toast('Foto logo siap disimpan. Klik "Simpan Profil ke Sheets".', 'info');
      } catch (err) { toast(err.message, 'error'); }
    };

    document.getElementById('btn-remove-logo').onclick = () => {
      document.getElementById('prof-logo-data').value = '';
      document.getElementById('prof-logo-preview').innerHTML = DEFAULT_FLAME_SVG;
      toast('Logo dihapus dari pratinjau. Klik "Simpan Profil ke Sheets".');
    };

    document.getElementById('btn-save-outlet').onclick = async () => {
      const btn = document.getElementById('btn-save-outlet');
      btn.disabled = true;
      btn.textContent = 'Menyimpan...';
      try {
        const res = await window.GeprekAPI.call('save_profile', {
          nama_usaha: document.getElementById('out-name').value.trim(),
          subjudul: document.getElementById('out-sub').value.trim(),
          alamat: document.getElementById('out-addr').value.trim(),
          telepon: document.getElementById('out-phone').value.trim(),
          jam_buka: document.getElementById('out-hours').value.trim(),
          instagram: document.getElementById('out-ig').value.trim(),
          tagline_login: document.getElementById('out-tagline').value.trim(),
          footer_struk: document.getElementById('out-footer').value.trim(),
          lebar_kertas: String(Number(document.getElementById('out-width').value) || 58),
          logo_base64: document.getElementById('prof-logo-data').value
        });
        if (res.profil) {
          syncProfileToLocal(res.profil);
          // Perbarui juga cache bootstrap agar tidak kembali ke logo lama
          const c = window.GeprekAPI.getCachedBootstrap();
          if (c) { c.profil = res.profil; window.GeprekAPI.saveCachedBootstrap(c); }
          renderPengaturanTab(container);
        }
        toast('Profil usaha & logo tersimpan ke Google Sheets!', 'success');
      } catch (err) {
        toast(err.message, 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Simpan Profil ke Sheets';
      }
    };

    document.getElementById('btn-test-print').onclick = () => {
      openReceiptModal({
        id_transaksi: 'TEST-PRINT-001',
        tanggal: new Date().toISOString().slice(0, 10),
        waktu: new Date().toTimeString().slice(0, 8),
        kasir: 'owner',
        metode_bayar: 'TUNAI',
        subtotal: 19000,
        diskon: 0,
        total_bayar: 19000,
        uang_diterima: 20000,
        kembalian: 1000,
        items: [
          { nama_menu: 'Paket Ayam Geprek Original', level: 'Lv 3', qty: 1, harga: 15000, subtotal: 15000 },
          { nama_menu: 'Es Teh Manis Jumbo', level: '', qty: 1, harga: 4000, subtotal: 4000 }
        ]
      });
    };

    document.getElementById('btn-edit-server-set').onclick = openServerConfigModal;

    document.getElementById('btn-change-pw').onclick = async () => {
      try {
        await window.GeprekAPI.call('change_password', {
          old_password: document.getElementById('pw-old').value,
          new_password: document.getElementById('pw-new').value
        });
        toast('Kata sandi diubah. Silakan login ulang.', 'success');
        window.GeprekAPI.clearSession();
        showAuthView();
      } catch (err) { toast(err.message, 'error'); }
    };

    document.getElementById('btn-revoke-all').onclick = async () => {
      if (!confirm('Cabut semua sesi login di semua perangkat? Anda perlu login ulang dengan OTP Telegram.')) return;
      try {
        await window.GeprekAPI.call('logout_all');
        window.GeprekAPI.clearSession();
        showAuthView();
        toast('Semua sesi perangkat berhasil dicabut.', 'success');
      } catch (err) { toast(err.message, 'error'); }
    };

    document.getElementById('btn-add-menu-item').onclick = () => openMenuFormModal(null);

    container.querySelectorAll('[data-edit-menu]').forEach(btn => {
      btn.onclick = () => {
        const m = state.menu.find(x => x.id_menu === btn.dataset.editMenu);
        if (m) openMenuFormModal(m);
      };
    });

    const btnAddCat = document.getElementById('btn-add-cat');
    if (btnAddCat) btnAddCat.onclick = () => openCategoryModal(null);

    container.querySelectorAll('[data-edit-cat]').forEach(btn => {
      btn.onclick = () => {
        const k = state.kategori.find(x => x.id_kategori === btn.dataset.editCat);
        if (k) openCategoryModal(k);
      };
    });

    container.querySelectorAll('[data-del-cat]').forEach(btn => {
      btn.onclick = async () => {
        const k = state.kategori.find(x => x.id_kategori === btn.dataset.delCat);
        if (!confirm('Hapus kategori "' + (k ? k.nama_kategori : '') + '"?')) return;
        state.kategori = state.kategori.filter(x => x.id_kategori !== btn.dataset.delCat);
        renderPengaturanTab(container);
        try {
          await window.GeprekAPI.call('delete_category', { id_kategori: btn.dataset.delCat });
          toast('Kategori dihapus.', 'success');
          loadBootstrap(false, true);
        } catch (err) { toast(err.message, 'error'); loadBootstrap(false, true); }
      };
    });

    container.querySelectorAll('[data-toggle-menu]').forEach(btn => {
      btn.onclick = async () => {
        const m = state.menu.find(x => x.id_menu === btn.dataset.toggleMenu);
        if (m) m.aktif = (m.aktif === 'TIDAK') ? 'YA' : 'TIDAK';
        renderPengaturanTab(container);
        try {
          await window.GeprekAPI.call('delete_menu', { id_menu: btn.dataset.toggleMenu });
          loadBootstrap(false, true);
        } catch (err) { toast(err.message, 'error'); loadBootstrap(false, true); }
      };
    });

    container.querySelectorAll('[data-remove-menu]').forEach(btn => {
      btn.onclick = async () => {
        const m = state.menu.find(x => x.id_menu === btn.dataset.removeMenu);
        if (!confirm('Hapus permanen menu "' + (m ? m.nama_menu : '') + '" dari Google Sheets?')) return;
        state.menu = state.menu.filter(x => x.id_menu !== btn.dataset.removeMenu);
        renderPengaturanTab(container);
        try {
          await window.GeprekAPI.call('remove_menu', { id_menu: btn.dataset.removeMenu });
          toast('Menu dihapus permanen.', 'success');
          loadBootstrap(false, true);
        } catch (err) { toast(err.message, 'error'); loadBootstrap(false, true); }
      };
    });
  }

  function openCategoryModal(k) {
    openModal(
      k ? 'Edit Kategori Menu' : 'Tambah Kategori Menu',
      `
        <div class="field">
          <label>Nama Kategori</label>
          <input id="cat-nama-inp" class="input" value="${esc(k ? k.nama_kategori : '')}" placeholder="Contoh: Paket Hemat / Minuman Dingin" />
        </div>
      `,
      `<button type="button" class="btn btn-primary" id="btn-save-cat-modal">Simpan Kategori</button>`
    );

    document.getElementById('btn-save-cat-modal').onclick = async () => {
      const nama = document.getElementById('cat-nama-inp').value.trim();
      if (!nama) { toast('Nama kategori wajib diisi.', 'error'); return; }
      try {
        await window.GeprekAPI.call('save_category', {
          id_kategori: k ? k.id_kategori : '',
          nama_kategori: nama
        });
        closeModal();
        toast(k ? 'Kategori diperbarui.' : 'Kategori baru ditambahkan.', 'success');
        loadBootstrap(false, true);
      } catch (err) { toast(err.message, 'error'); }
    };
  }

  function openMenuFormModal(m) {
    const isEdit = !!m;
    const minStoks = state.stok.filter(s => s.id_stok !== 'STK-AYAM-01');
    openModal(
      isEdit ? 'Edit Menu' : 'Tambah Menu Baru',
      `
        <div class="logo-uploader" style="padding:10px; margin-bottom:12px;">
          <div class="logo-preview-box" id="mf-foto-preview" style="width:58px; height:58px;">
            ${m && m.foto_url ? `<img src="${esc(m.foto_url)}" alt="Foto Menu" />` : '<span style="font-size:10px; color:rgba(255,255,255,0.6);">Foto</span>'}
          </div>
          <div style="flex:1; min-width:0;">
            <div style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:6px;">
              <label class="btn btn-outline btn-sm" style="cursor:pointer;">
                Upload Foto Menu
                <input id="mf-foto-file" type="file" accept="image/*" style="display:none;" />
              </label>
              <button type="button" id="btn-mf-remove-foto" class="btn btn-ghost btn-sm" style="color:var(--crimson-700);">Hapus</button>
            </div>
            <input id="mf-foto-url" class="input" style="padding:6px 9px; font-size:12px;" value="${esc(m ? (m.foto_url || '') : '')}" placeholder="Atau tempel URL foto https://..." />
          </div>
        </div>
        <div class="field"><label>Nama Menu</label><input id="mf-nama" class="input" value="${esc(m ? m.nama_menu : '')}" /></div>
        <div class="field">
          <label>Kategori</label>
          <select id="mf-kat" class="select">
            ${getAllCategoryNames().map(c => `<option value="${esc(c)}" ${m && m.kategori === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
          </select>
        </div>
        <div class="form-grid-2">
          <div class="field"><label>Harga Jual (Rp)</label><input id="mf-harga" class="input mono money-input" type="text" inputmode="numeric" value="${formatDigits(m ? m.harga_jual : 15000)}" /></div>
          <div class="field"><label>Estimasi HPP (Rp)</label><input id="mf-hpp" class="input mono money-input" type="text" inputmode="numeric" value="${formatDigits(m ? m.hpp_estimasi : 9000)}" /></div>
        </div>
        <div class="form-grid-2">
          <div class="field"><label>Potong Ayam Terpakai</label><input id="mf-ayam" class="input mono" type="number" min="0" value="${m ? m.potong_ayam_terpakai : 1}" /></div>
          <div class="field">
            <label>Link Stok Minuman Saset</label>
            <select id="mf-link" class="select">
              <option value="">-- Tidak ada --</option>
              ${minStoks.map(s => `<option value="${esc(s.id_stok)}" ${m && m.link_stok_id === s.id_stok ? 'selected' : ''}>${esc(s.nama_item)}</option>`).join('')}
            </select>
          </div>
        </div>
      `,
      `<button type="button" class="btn btn-primary" id="btn-save-mf">Simpan Menu</button>`
    );

    document.getElementById('mf-foto-file').onchange = async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const dataUrl = await compressImageToDataUrl(file, 260, 190, 0.72);
        document.getElementById('mf-foto-url').value = dataUrl;
        document.getElementById('mf-foto-preview').innerHTML = `<img src="${esc(dataUrl)}" alt="Foto Menu" />`;
      } catch (err) { toast(err.message, 'error'); }
    };

    document.getElementById('btn-mf-remove-foto').onclick = () => {
      document.getElementById('mf-foto-url').value = '';
      document.getElementById('mf-foto-preview').innerHTML = '<span style="font-size:10px; color:rgba(255,255,255,0.6);">Foto</span>';
    };

    document.getElementById('btn-save-mf').onclick = async () => {
      const link = document.getElementById('mf-link').value;
      try {
        await window.GeprekAPI.call('save_menu', {
          id_menu: m ? m.id_menu : '',
          nama_menu: document.getElementById('mf-nama').value.trim(),
          kategori: document.getElementById('mf-kat').value,
          harga_jual: parseMoney(document.getElementById('mf-harga').value),
          hpp_estimasi: parseMoney(document.getElementById('mf-hpp').value),
          potong_ayam_terpakai: Number(document.getElementById('mf-ayam').value) || 0,
          link_stok_id: link,
          saset_terpakai: link ? 1 : 0,
          aktif: m ? m.aktif : 'YA',
          foto_url: document.getElementById('mf-foto-url').value.trim()
        });
        closeModal();
        toast('Menu berhasil disimpan.', 'success');
        loadBootstrap(false, true);
      } catch (err) { toast(err.message, 'error'); }
    };
  }

  /* ========================================================================
   * TAB: ASISTEN AI GEMINI & SCAN STRUK / LAPORAN TULIS TANGAN (OCR)
   * ======================================================================== */

  function renderAiTab(container) {
    const msgsHtml = state.aiMessages.map(m => `
      <div class="ai-bubble ${m.role === 'user' ? 'user' : 'bot'}">
        <div>${esc(m.text)}</div>
        ${(m.executed && m.executed.length) ? `<div class="ai-executed-list">${m.executed.map(x => '&#10003; ' + esc(x)).join('<br/>')}</div>` : ''}
      </div>
    `).join('');

    container.innerHTML = `
      <div class="ai-shell">
        <div class="ai-messages" id="ai-messages-box">
          ${msgsHtml}
          ${state.aiBusy ? `<div class="ai-bubble bot" style="color:var(--ink-500);">Sedang memproses dengan Gemini AI...</div>` : ''}
        </div>
        <div class="ai-chips">
          <button type="button" class="cash-chip" data-ai-prompt="Ringkas omzet, laba rugi, dan sisa ayam hari ini">Laba hari ini</button>
          <button type="button" class="cash-chip" data-ai-prompt="Stok apa saja yang menipis?">Cek stok menipis</button>
          <button type="button" class="cash-chip" data-ai-prompt="Tadi goreng ayam baru 20 potong">Ayam +20 ptg</button>
          <button type="button" class="cash-chip" data-ai-prompt="Tambahkan cabe rawit 1 kg estimasi 55000 ke list belanja">Tambah belanja cabe</button>
        </div>
        <form class="ai-composer" id="ai-form">
          <label class="btn btn-outline btn-sm" style="cursor:pointer; flex-shrink:0;" title="Scan foto struk atau laporan tulis tangan">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>
            <span>Scan Foto</span>
            <input id="ai-photo-input" type="file" accept="image/*" style="display:none;" ${state.aiBusy ? 'disabled' : ''} />
          </label>
          <input id="ai-text-input" class="input" type="text" placeholder="Tanya stok/laba atau catat transaksi pakai bahasa santai..." ${state.aiBusy ? 'disabled' : ''} />
          <button type="submit" class="btn btn-primary" ${state.aiBusy ? 'disabled' : ''}>Kirim</button>
        </form>
      </div>
    `;

    const box = document.getElementById('ai-messages-box');
    if (box) box.scrollTop = box.scrollHeight;

    container.querySelectorAll('[data-ai-prompt]').forEach(btn => {
      btn.onclick = () => sendAiPrompt(btn.dataset.aiPrompt);
    });

    document.getElementById('ai-form').onsubmit = (e) => {
      e.preventDefault();
      const inp = document.getElementById('ai-text-input');
      const txt = inp.value.trim();
      if (!txt || state.aiBusy) return;
      sendAiPrompt(txt);
    };

    document.getElementById('ai-photo-input').onchange = async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file || state.aiBusy) return;
      state.aiBusy = true;
      state.aiMessages.push({ role: 'user', text: '📸 Mengirim foto untuk OCR AI: ' + file.name, executed: [] });
      renderAiTab(container);
      try {
        const dataUrl = await compressImageToDataUrl(file, 1280, 1280, 0.82, 1800000);
        const res = await window.GeprekAPI.call('ai_scan_image', { image_data_url: dataUrl, caption: '' });
        const r = res.result || {};
        state.aiMessages.push({
          role: 'bot',
          text: `[${r.doc_type || 'SCAN'}] ${r.toko_atau_judul ? r.toko_atau_judul + ' — ' : ''}${r.ringkasan || 'Foto berhasil dibaca.'}`,
          executed: r.saved || []
        });
        if (r.saved && r.saved.length) loadBootstrap(false, true);
      } catch (err) {
        state.aiMessages.push({ role: 'bot', text: 'Gagal scan foto: ' + err.message, executed: [] });
      } finally {
        state.aiBusy = false;
        renderAiTab(container);
      }
    };
  }

  async function sendAiPrompt(text) {
    if (state.aiBusy) return;
    state.aiBusy = true;
    state.aiMessages.push({ role: 'user', text, executed: [] });
    const container = document.getElementById('tab-content');
    renderAiTab(container);

    try {
      const res = await window.GeprekAPI.call('ai_chat', { message: text });
      state.aiMessages.push({ role: 'bot', text: res.reply, executed: res.executed || [] });
      if (res.executed && res.executed.length) loadBootstrap(false, true);
    } catch (err) {
      state.aiMessages.push({ role: 'bot', text: 'Error AI: ' + err.message, executed: [] });
    } finally {
      state.aiBusy = false;
      renderAiTab(container);
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
