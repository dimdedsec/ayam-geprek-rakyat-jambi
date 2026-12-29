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
    users: [],
    activeShift: null,
    shifts: [],
    auditLogs: [],
    telegramSettings: null,
    systemConfig: null,
    role: 'DEVELOPER',
    userName: '', 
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

  const DEFAULT_SPICE_LEVELS = ['Original', 'Lv 1', 'Lv 2', 'Lv 3', 'Lv 4', 'Lv 5'];

  function getSpiceLevels() {
    const raw = state.profil && typeof state.profil.varian_level === 'string'
      ? state.profil.varian_level.trim()
      : '';
    if (raw === '-') return [];
    if (!raw) return DEFAULT_SPICE_LEVELS;
    return raw.split(',').map(s => s.trim()).filter(Boolean);
  }

  function formatTrxTime(tanggal, waktu) {
    const tgl = String(tanggal || '').slice(0, 10);
    let w = String(waktu || '').trim();
    const m = w.match(/(\d{2}:\d{2})(?::\d{2})?/);
    if (m) w = m[1];
    return (tgl + (w ? ' ' + w : '')).trim();
  }

  function applySmartMarqueeToEl(el) {
    if (!el) return;
    const rawText = (el.dataset.mqText !== undefined) ? el.dataset.mqText : el.textContent;
    el.dataset.mqText = rawText;
    el.classList.add('smart-marquee-host');
    el.classList.remove('is-overflowing');
    el.innerHTML = '<span class="smart-marquee-inner">' + esc(rawText) + '</span>';
    const inner = el.firstElementChild;
    if (!inner) return;
    const hostW = el.clientWidth;
    const textW = inner.scrollWidth;
    if (hostW > 12 && textW > hostW + 3) {
      const dist = textW - hostW + 14;
      const dur = Math.max(5.5, Math.min(14, (dist / 26) + 3.2));
      el.style.setProperty('--mq-dist', '-' + Math.ceil(dist) + 'px');
      el.style.setProperty('--mq-dur', dur.toFixed(1) + 's');
      el.classList.add('is-overflowing');
    } else {
      el.style.removeProperty('--mq-dist');
      el.style.removeProperty('--mq-dur');
    }
  }

  function setSmartText(el, text) {
    if (!el) return;
    el.dataset.mqText = String(text || '');
    applySmartMarqueeToEl(el);
  }

  function refreshSmartMarquees() {
    requestAnimationFrame(() => {
      ['sidebar-brand-title', 'sidebar-brand-sub', 'page-title', 'page-subtitle'].forEach(id => {
        applySmartMarqueeToEl(document.getElementById(id));
      });
    });
  }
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
    setSmartText(document.getElementById('sidebar-brand-title'), name);
    setSmartText(document.getElementById('sidebar-brand-sub'), sub);
    refreshSmartMarquees();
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

  const EYE_OPEN_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
  const EYE_OFF_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';

  function pwInputHtml(id, placeholder) {
    return `
      <div class="pw-wrap">
        <input id="${id}" class="input" type="password" placeholder="${esc(placeholder || '')}" autocomplete="new-password" />
        <button type="button" class="pw-toggle-btn" data-pw-target="${id}" aria-label="Tampilkan atau sembunyikan kata sandi" title="Tampilkan / Sembunyikan">
          ${EYE_OPEN_SVG}
        </button>
      </div>
    `;
  }

  function bindPasswordToggles(root) {
    if (!root) return;
    root.querySelectorAll('[data-pw-target]').forEach(btn => {
      if (btn.dataset.pwBound) return;
      btn.dataset.pwBound = '1';
      btn.addEventListener('click', () => {
        const inp = document.getElementById(btn.dataset.pwTarget);
        if (!inp) return;
        const show = inp.type === 'password';
        inp.type = show ? 'text' : 'password';
        btn.innerHTML = show ? EYE_OFF_SVG : EYE_OPEN_SVG;
      });
    });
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
    bindPasswordToggles(root);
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

  function isDeveloper() {
    return String(state.role || '').toUpperCase() === 'DEVELOPER';
  }

  function isOwner() {
    const r = String(state.role || '').toUpperCase();
    return r === 'OWNER' || r === 'DEVELOPER';
  }

  function syncRoleFromSession() {
    const u = window.GeprekAPI.getUser();
    if (u && typeof u === 'object') {
      if (u.role) state.role = String(u.role).toUpperCase();
      state.userName = u.name || u.nama_lengkap || u.username || '';
    } else if (typeof u === 'string' && u) {
      state.userName = u;
    }
  }

  function applyRolePermissions() {
    const dev = isDeveloper();
    const owner = isOwner();
    const devOnlyTabs = ['developer'];
    const ownerOnlyTabs = ['laporan', 'audit', 'ai', 'pengaturan'];
    document.querySelectorAll('#sidebar-nav [data-tab], #mobile-nav [data-tab]').forEach(btn => {
      const t = btn.dataset.tab;
      if (devOnlyTabs.includes(t)) {
        btn.classList.toggle('hidden', !dev);
      } else if (ownerOnlyTabs.includes(t)) {
        btn.classList.toggle('hidden', !owner);
      }
    });
    const pill = document.getElementById('user-role-pill');
    if (pill) {
      pill.classList.remove('hidden', 'kasir', 'dev');
      if (dev) pill.classList.add('dev');
      else if (!owner) pill.classList.add('kasir');
      const roleTag = dev ? 'DEVELOPER' : (owner ? 'OWNER' : 'KARYAWAN');
      const labelName = state.userName ? ' • ' + state.userName : '';
      pill.textContent = roleTag + labelName;
    }
    const btnMore = document.getElementById('btn-mobile-more');
    if (btnMore) btnMore.classList.toggle('hidden', !owner);
    if (!dev && devOnlyTabs.includes(state.activeTab)) {
      state.activeTab = 'pos';
    } else if (!owner && ownerOnlyTabs.includes(state.activeTab)) {
      state.activeTab = 'pos';
    }
  }

  function toggleDrawer(forceOpen) {
    const sb = document.getElementById('app-sidebar');
    const bd = document.getElementById('sidebar-backdrop');
    if (!sb || !bd) return;
    const shouldOpen = typeof forceOpen === 'boolean' ? forceOpen : !sb.classList.contains('drawer-open');
    sb.classList.toggle('drawer-open', shouldOpen);
    bd.classList.toggle('open', shouldOpen);
    if (shouldOpen) setTimeout(refreshSmartMarquees, 260);
  }

  async function withBusyButton(btn, busyText, asyncFn) {
    if (btn && btn.dataset.busy === '1') return;
    const origText = btn ? btn.textContent : '';
    if (btn) {
      btn.dataset.busy = '1';
      btn.disabled = true;
      btn.setAttribute('aria-busy', 'true');
      if (busyText) btn.textContent = busyText;
    }
    try {
      return await asyncFn();
    } finally {
      if (btn && document.body.contains(btn)) {
        btn.dataset.busy = '0';
        btn.disabled = false;
        btn.removeAttribute('aria-busy');
        if (busyText) btn.textContent = origText;
      }
    }
  }

  function resetAppState() {
    state.activeTab = 'pos';
    state.role = 'KASIR';
    state.userName = '';
    state.activeShift = null;
    state.users = [];
    state.keuangan = [];
    state.report = null;
    state.auditLogs = [];
    state.shifts = [];
    state.telegramSettings = null;
    state.systemConfig = null;
    state.transaksi = [];
    state.belanja = [];
    state.logStok = [];
    state.cart = [];
    state.discount = 0;
    state.cashReceived = 0;
    state.mobileCartOpen = false;
    closeModal();
    toggleDrawer(false);
    const tc = document.getElementById('tab-content');
    if (tc) tc.innerHTML = '';
  }

  /* ========================================================================
   * INITIALIZATION & AUTHENTICATION FLOW
   * ======================================================================== */

  function getCurrentFeVersion() {
    return String((window.GEPREK_CONFIG && window.GEPREK_CONFIG.APP_VERSION) || '0');
  }

  async function forceReloadForNewVersion(targetVersion) {
    const localVer = getCurrentFeVersion();
    const target = String(targetVersion || '').trim();
    if (!target || target === localVer) return;
    if (sessionStorage.getItem('geprek_reloaded_for_v') === target) return;
    sessionStorage.setItem('geprek_reloaded_for_v', target);
    try { window.GeprekAPI.clearCachedBootstrap(); } catch (e) {}
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map(k => caches.delete(k)));
      }
    } catch (e) {}
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map(r => r.unregister()));
      }
    } catch (e) {}
    try { toast('Pembaruan aplikasi v' + target + ' ditemukan. Memuat versi terbaru...', 'info'); } catch (e) {}
    setTimeout(() => {
      window.location.replace(window.location.pathname + '?_v=' + encodeURIComponent(target) + '&_t=' + Date.now());
    }, 350);
  }

  function checkLiveFrontendVersion() {
    try {
      fetch('./assets/js/config.js?_chk=' + Date.now(), { cache: 'no-store' })
        .then(r => r.ok ? r.text() : '')
        .then(txt => {
          const m = txt.match(/APP_VERSION\s*:\s*["']([^"']+)["']/);
          if (m && m[1] && m[1] !== getCurrentFeVersion()) {
            forceReloadForNewVersion(m[1]);
          }
        })
        .catch(() => {});
    } catch (e) {}
  }

  function applyBootstrapPayload(data) {
    if (!data) return;
    if (data.app_version) forceReloadForNewVersion(data.app_version);
    if (data.role) state.role = String(data.role).toUpperCase();
    state.kategori = data.kategori || [];
    state.menu = data.menu || [];
    state.stok = data.stok || [];
    state.belanja = data.belanja || [];
    state.transaksi = data.transaksi || [];
    state.keuangan = data.keuangan || [];
    state.logStok = data.log_stok || [];
    state.users = data.users || [];
    state.activeShift = data.active_shift || null;
    state.shifts = data.shifts || [];
    state.auditLogs = data.audit_logs || [];
    state.telegramSettings = data.telegram_settings || null;
    state.systemConfig = data.system_config || null;
    state.report = data.report || null;
    if (data.profil) syncProfileToLocal(data.profil);
    applyRolePermissions();
    updateNavBadges();
  }

  async function init() {
    const curVer = getCurrentFeVersion();
    const prevVer = localStorage.getItem('geprek_fe_version') || '';
    if (prevVer !== curVer) {
      window.GeprekAPI.clearCachedBootstrap();
      localStorage.setItem('geprek_fe_version', curVer);
    }
    checkLiveFrontendVersion();
    bindGlobalEvents();
    window.addEventListener('resize', refreshSmartMarquees);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(refreshSmartMarquees);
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
        .then(r => {
          if (r && r.app_version) forceReloadForNewVersion(r.app_version);
          if (r && r.profile) applyBrandIdentity(r.profile);
        })
        .catch(() => {});
    }
  }

  function checkServerUrlNotice() {
    const hasUrl = !!window.GeprekAPI.getApiUrl();
    const warn = document.getElementById('api-url-warning');
    if (warn) warn.classList.toggle('hidden', hasUrl);
    const srvFoot = document.getElementById('login-server-footer');
    if (srvFoot) srvFoot.classList.toggle('hidden', hasUrl);
  }

  function showAuthView() {
    document.getElementById('auth-view').classList.remove('hidden');
    document.getElementById('app-view').classList.add('hidden');
    document.getElementById('login-step1-form').classList.remove('hidden');
    document.getElementById('login-step2-form').classList.add('hidden');
    checkServerUrlNotice();
  }

  function showAppView() {
    syncRoleFromSession();
    document.getElementById('auth-view').classList.add('hidden');
    document.getElementById('app-view').classList.remove('hidden');
    applyRolePermissions();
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
          resetAppState();
          window.GeprekAPI.clearCachedBootstrap();
          window.GeprekAPI.setSession(res.token, res.user, state.rememberSession);
          showAppView();
          switchTab('pos');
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

        resetAppState();
        window.GeprekAPI.clearCachedBootstrap();
        window.GeprekAPI.setSession(res.token, res.user, state.rememberSession);
        document.getElementById('login-password').value = '';
        showAppView();
        switchTab('pos');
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

    const btnForgotPw = document.getElementById('btn-forgot-password');
    if (btnForgotPw) btnForgotPw.onclick = openForgotPasswordModal;
    document.getElementById('btn-open-server-modal').onclick = openServerConfigModal;
    document.getElementById('btn-open-server-modal-inline').onclick = openServerConfigModal;

    // Navigation (Sidebar + Mobile Bottom Nav + Slide-Out Drawer)
    document.querySelectorAll('#sidebar-nav [data-tab], #mobile-nav [data-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        toggleDrawer(false);
        switchTab(btn.dataset.tab);
      });
    });

    const btnDrawer = document.getElementById('btn-toggle-drawer');
    if (btnDrawer) btnDrawer.onclick = () => toggleDrawer();
    const btnMobileMore = document.getElementById('btn-mobile-more');
    if (btnMobileMore) btnMobileMore.onclick = () => toggleDrawer(true);
    const sbBackdrop = document.getElementById('sidebar-backdrop');
    if (sbBackdrop) sbBackdrop.onclick = () => toggleDrawer(false);

    document.getElementById('btn-refresh').onclick = () => loadBootstrap(true);

    const doLogout = () => {
      window.GeprekAPI.clearSession();
      window.GeprekAPI.clearCachedBootstrap();
      resetAppState();
      showAuthView();
      toast('Anda telah keluar dari sesi.');
    };
    document.getElementById('btn-logout').onclick = doLogout;
    const mobLogout = document.getElementById('btn-mobile-logout');
    if (mobLogout) mobLogout.onclick = doLogout;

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
      window.GeprekAPI.clearCachedBootstrap();
      resetAppState();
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

  function openForgotPasswordModal() {
    const prefillUser = (document.getElementById('login-username') && document.getElementById('login-username').value.trim()) || '';
    let resetChallengeId = '';

    function renderStep1() {
      openModal(
        'Lupa Kata Sandi',
        `
          <p style="margin-top:0; font-size:13px; color:var(--ink-600);">
            Masukkan username akun Anda. Kode OTP reset 6 digit akan dikirim ke Bot Telegram Admin/Owner untuk verifikasi keamanan.
          </p>
          <div class="field">
            <label>Username Akun</label>
            <input id="fpw-username" class="input mono" type="text" value="${esc(prefillUser)}" placeholder="Contoh: developer / owner / kasir1" />
          </div>
        `,
        `<button type="button" class="btn btn-primary" id="btn-fpw-send">Kirim Kode OTP Reset</button>`
      );

      document.getElementById('btn-fpw-send').onclick = (e) => withBusyButton(e.currentTarget, 'Mengirim OTP...', async () => {
        const uname = document.getElementById('fpw-username').value.trim();
        if (!uname) { toast('Masukkan username akun Anda.', 'error'); return; }
        try {
          const res = await window.GeprekAPI.call('forgot_password_step1', {
            username: uname,
            device: getDeviceLabel()
          }, { public: true });
          resetChallengeId = res.challenge_id;
          toast(res.message || 'Kode OTP reset terkirim ke Telegram.', 'success');
          renderStep2(uname);
        } catch (err) { toast(err.message, 'error'); }
      });
    }

    function renderStep2(uname) {
      openModal(
        'Reset Kata Sandi: ' + uname,
        `
          <p style="margin-top:0; font-size:12.5px; color:var(--ink-600);">
            Masukkan 6 digit kode OTP reset dari Telegram dan buat kata sandi baru (minimal 6 karakter).
          </p>
          <div class="field">
            <label>Kode OTP Reset (6 Digit)</label>
            <input id="fpw-otp" class="input mono" type="text" inputmode="numeric" maxlength="6" placeholder="000000" />
          </div>
          <div class="field">
            <label>Kata Sandi Baru</label>
            ${pwInputHtml('fpw-new', 'Minimal 6 karakter')}
          </div>
          <div class="field">
            <label>Ulangi Kata Sandi Baru (Retype Password)</label>
            ${pwInputHtml('fpw-confirm', 'Ketik ulang kata sandi baru')}
          </div>
        `,
        `
          <button type="button" class="btn btn-outline" id="btn-fpw-back">Kembali</button>
          <button type="button" class="btn btn-primary" id="btn-fpw-submit">Simpan Kata Sandi Baru</button>
        `
      );

      document.getElementById('btn-fpw-back').onclick = renderStep1;
      document.getElementById('btn-fpw-submit').onclick = (e) => withBusyButton(e.currentTarget, 'Menyimpan...', async () => {
        const otp = document.getElementById('fpw-otp').value.trim();
        const newPw = document.getElementById('fpw-new').value;
        const confirmPw = document.getElementById('fpw-confirm').value;
        if (otp.length !== 6) { toast('Masukkan 6 digit kode OTP.', 'error'); return; }
        if (newPw.length < 6) { toast('Kata sandi baru minimal 6 karakter.', 'error'); return; }
        if (newPw !== confirmPw) { toast('Ulangi kata sandi (Retype Password) tidak cocok.', 'error'); return; }
        try {
          const res = await window.GeprekAPI.call('forgot_password_step2', {
            challenge_id: resetChallengeId,
            otp: otp,
            new_password: newPw,
            confirm_password: confirmPw
          }, { public: true });
          closeModal();
          toast(res.message || 'Kata sandi berhasil direset! Silakan login.', 'success');
          const lu = document.getElementById('login-username');
          const lp = document.getElementById('login-password');
          if (lu) lu.value = uname;
          if (lp) { lp.value = ''; lp.focus(); }
        } catch (err) { toast(err.message, 'error'); }
      });
    }

    renderStep1();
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

    const pvCount = state.transaksi.filter(t => String(t.status) === 'PENDING_VOID').length;
    const bPv = document.getElementById('badge-pending-void');
    if (bPv) {
      bPv.textContent = pvCount;
      bPv.classList.toggle('hidden', pvCount === 0 || !isOwner());
    }
  }

  function switchTab(tab) {
    if (!isDeveloper() && tab === 'developer') {
      toast('Menu Sistem & Developer khusus untuk akun Developer (Superadmin).', 'error');
      tab = 'pos';
    } else if (!isOwner() && ['laporan', 'audit', 'ai', 'pengaturan'].includes(tab)) {
      toast('Menu ini khusus untuk akun Owner / Developer.', 'error');
      tab = 'pos';
    }
    state.activeTab = tab;
    state.mobileCartOpen = false;
    toggleDrawer(false);
    document.querySelectorAll('#sidebar-nav [data-tab], #mobile-nav [data-tab]').forEach(el => {
      el.classList.toggle('active', el.dataset.tab === tab);
    });
    const btnMore = document.getElementById('btn-mobile-more');
    if (btnMore) {
      btnMore.classList.toggle('active', ['laporan', 'audit', 'ai', 'pengaturan', 'developer'].includes(tab));
    }

    const titles = {
      pos: ['Kasir Penjualan', 'Pilih menu, atur level pedas & cetak struk thermal Bluetooth'],
      stok: ['Stok Ayam & Minuman Saset', 'Pantau sisa ayam goreng geprek siap jual dan stok minuman'],
      belanja: ['List Belanja Bahan Pokok', 'Daftar belanja pasar harian yang otomatis masuk perhitungan modal'],
      laporan: ['Modal & Laba Rugi', 'Rekap omzet, pengeluaran bahan pokok, operasional, dan profit bersih'],
      riwayat: ['Riwayat Transaksi & Struk', 'Cari transaksi, cetak ulang nota, atau ajukan/batalkan pesanan'],
      audit: ['Void & Audit Log Anti-Fraud', 'Persetujuan permintaan void kasir, riwayat Blind Closing shift & log keamanan'],
      ai: ['Asisten AI & Scan Struk OCR', 'Didukung Gemini 3.5 Flash-Lite — chat operasional & baca foto struk otomatis'],
      pengaturan: ['Menu, Profil & Karyawan', 'Kelola profil usaha, printer Bluetooth, daftar menu, kategori, dan akun karyawan'],
      developer: ['Sistem & Developer (Superadmin)', 'Konfigurasi API Server, Bot Telegram, Allowed User IDs, Gemini AI, 2FA & Keamanan Global']
    };

    const meta = titles[tab] || ['Ayam Geprek Rakyat', 'Jambi'];
    setSmartText(document.getElementById('page-title'), meta[0]);
    setSmartText(document.getElementById('page-subtitle'), meta[1]);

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
    if (!isDeveloper() && state.activeTab === 'developer') {
      state.activeTab = 'pos';
    } else if (!isOwner() && ['laporan', 'audit', 'ai', 'pengaturan'].includes(state.activeTab)) {
      state.activeTab = 'pos';
    }
    const container = document.getElementById('tab-content');
    const fab = document.getElementById('mobile-cart-fab');
    if (fab) fab.classList.toggle('hidden', state.activeTab !== 'pos');

    switch (state.activeTab) {
      case 'pos': renderPosTab(container); break;
      case 'stok': renderStokTab(container); break;
      case 'belanja': renderBelanjaTab(container); break;
      case 'laporan': renderLaporanTab(container); break;
      case 'riwayat': renderRiwayatTab(container); break;
      case 'audit': renderAuditTab(container); break;
      case 'ai': renderAiTab(container); break;
      case 'pengaturan': renderPengaturanTab(container); break;
      case 'developer': renderDeveloperTab(container); break;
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
    const ayamBakarStok = getStockById('STK-AYAM-BAKAR-01');
    const sisaAyamBakar = ayamBakarStok ? Number(ayamBakarStok.stok_saat_ini) : 0;
    if (!isOwner()) state.discount = 0;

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

    const shiftLocked = !isOwner() && !state.activeShift;
    const shiftBannerHtml = !isOwner() ? (
      shiftLocked
        ? `<div class="shift-banner locked">
             <div>
               <div style="font-weight:800; font-size:14px;">🔒 Kasir Terkunci — Anda Belum Buka Shift</div>
               <div style="font-size:12.5px; opacity:0.88;">Masukkan modal awal laci terlebih dahulu sebelum melayani transaksi.</div>
             </div>
             <button type="button" id="btn-open-shift" class="btn btn-primary btn-sm">Buka Shift Sekarang</button>
           </div>`
        : `<div class="shift-banner active">
             <div>
               <div style="font-weight:800; font-size:13.5px;">🟢 Shift Aktif &bull; Mulai ${esc(String(state.activeShift.waktu_buka || '').replace('T', ' ').slice(0, 16))}</div>
               <div style="font-size:12px; opacity:0.88;">Modal Awal Laci: <b class="mono">${rp(state.activeShift.modal_awal)}</b> &bull; Harga menu terkunci otomatis</div>
             </div>
             <button type="button" id="btn-close-shift" class="btn btn-danger-soft btn-sm">Tutup Shift (Blind Closing)</button>
           </div>`
    ) : '';

    const cartRowsHtml = state.cart.length === 0
      ? `<div style="text-align:center; padding:34px 12px; color:var(--ink-400);">Belum ada pesanan.<br/>Ketuk menu di sebelah kiri untuk menambahkan.</div>`
      : state.cart.map((it, idx) => `
          <div class="cart-row">
            <div class="cart-row-top">
              <span>${esc(it.nama_menu)}${!isOwner() ? '<span class="locked-price-tag">Harga Terkunci</span>' : ''}</span>
              <span class="mono" style="color:var(--crimson-700);">${rp(it.harga * it.qty)}</span>
            </div>
            <div class="cart-row-controls">
              <div class="qty-stepper">
                <button type="button" data-qty-dec="${idx}">-</button>
                <span>${it.qty}</span>
                <button type="button" data-qty-inc="${idx}">+</button>
              </div>
              ${(it.allowLevel && getSpiceLevels().length > 0) ? `
                <select class="level-select" data-level-idx="${idx}">
                  ${getSpiceLevels().map(lv => `<option value="${esc(lv)}" ${it.level === lv ? 'selected' : ''}>${esc(lv)}</option>`).join('')}
                </select>
              ` : `<span style="font-size:11.5px; color:var(--ink-400);">${rp(it.harga)}/item</span>`}
            </div>
          </div>
        `).join('');

    container.innerHTML = `
      ${shiftBannerHtml}
      <div class="pos-layout">
        <div>
          <div class="pos-stock-grid">
            <div class="pos-stock-banner">
              <div>
                <div style="font-size:11px; text-transform:uppercase; letter-spacing:0.08em; color:rgba(250,248,245,0.68);">Ayam Geprek Siap Jual</div>
                <div style="display:flex; align-items:baseline; gap:8px; margin-top:2px; flex-wrap:wrap;">
                  <strong>${sisaAyam} potong</strong>
                  <span style="font-size:11.5px; color:rgba(250,248,245,0.65);">terjual: ${ayamStok ? ayamStok.keluar_hari : 0}</span>
                </div>
              </div>
              ${isOwner() ? `<button type="button" class="btn btn-sm" style="background:rgba(255,255,255,0.12); color:#FFF; border:1px solid rgba(255,255,255,0.2); flex-shrink:0;" id="btn-quick-add-ayam-pos">+ Geprek</button>` : ''}
            </div>

            <div class="pos-stock-banner bakar">
              <div>
                <div style="font-size:11px; text-transform:uppercase; letter-spacing:0.08em; color:rgba(254,215,170,0.82);">Ayam Bakar Siap Jual</div>
                <div style="display:flex; align-items:baseline; gap:8px; margin-top:2px; flex-wrap:wrap;">
                  <strong>${sisaAyamBakar} potong</strong>
                  <span style="font-size:11.5px; color:rgba(254,215,170,0.72);">terjual: ${ayamBakarStok ? ayamBakarStok.keluar_hari : 0}</span>
                </div>
              </div>
              ${isOwner() ? `<button type="button" class="btn btn-sm" style="background:rgba(255,255,255,0.14); color:#FFF; border:1px solid rgba(253,186,116,0.32); flex-shrink:0;" id="btn-quick-add-ayambakar-pos">+ Bakar</button>` : ''}
            </div>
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
            ${isOwner() ? `
            <div class="summary-line" style="align-items:center;">
              <span>Diskon (Rp)</span>
              <input id="pos-discount" class="input mono money-input" type="text" inputmode="numeric" value="${state.discount ? formatDigits(state.discount) : ''}" placeholder="0" style="width:115px; padding:4px 8px; text-align:right;" />
            </div>` : ''}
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

            <button id="btn-checkout" type="button" class="btn btn-primary btn-block" style="padding:12px;" ${(state.cart.length === 0 || shiftLocked) ? 'disabled' : ''}>
              ${shiftLocked ? 'Buka Shift Dulu untuk Transaksi' : 'Bayar &amp; Cetak Struk'}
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

    const btnOpenShift = document.getElementById('btn-open-shift');
    if (btnOpenShift) btnOpenShift.onclick = openShiftModal;
    const btnCloseShift = document.getElementById('btn-close-shift');
    if (btnCloseShift) btnCloseShift.onclick = openBlindClosingModal;

    container.querySelectorAll('[data-add-menu]').forEach(btn => {
      btn.onclick = () => {
        if (btn.classList.contains('out-of-stock')) return;
        if (!isOwner() && !state.activeShift) {
          toast('Silakan klik "Buka Shift Sekarang" terlebih dahulu.', 'error');
          openShiftModal();
          return;
        }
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

    const quickBakarBtn = document.getElementById('btn-quick-add-ayambakar-pos');
    if (quickBakarBtn) quickBakarBtn.onclick = () => openAdjustStockModal(ayamBakarStok || { id_stok: 'STK-AYAM-BAKAR-01', nama_item: 'Ayam Bakar Siap Jual', satuan: 'potong', stok_saat_ini: sisaAyamBakar });

    const checkoutBtn = document.getElementById('btn-checkout');
    if (checkoutBtn) checkoutBtn.onclick = submitCheckout;
  }

  function addToCart(menuId) {
    const m = state.menu.find(x => x.id_menu === menuId);
    if (!m) return;
    const allowLevel = Number(m.potong_ayam_terpakai) > 0 || m.link_stok_id === 'STK-AYAM-BAKAR-01' || /geprek|bakar/i.test(String(m.kategori) + ' ' + String(m.nama_menu));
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
        level: allowLevel ? (getSpiceLevels()[0] || '') : '',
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
    if (btn && btn.dataset.busy === '1') return;
    if (btn) {
      btn.dataset.busy = '1';
      btn.disabled = true;
      btn.textContent = 'Menyimpan transaksi...';
    }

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
      if (btn) {
        btn.dataset.busy = '0';
        btn.disabled = false;
        btn.textContent = 'Bayar & Cetak Struk';
      }
    }
  }

  function openShiftModal() {
    const ayam = getStockById('STK-AYAM-01');
    const bakar = getStockById('STK-AYAM-BAKAR-01');
    openModal(
      'Buka Shift Kasir',
      `
        <p style="margin-top:0; font-size:13px; color:var(--ink-600);">
          Catat modal uang kembalian di laci sebelum mulai berjualan. Stok awal shift otomatis direkam untuk perbandingan saat Tutup Shift (Blind Closing).
        </p>
        <div class="field">
          <label>Modal Awal Laci Kasir (Rp)</label>
          <input id="shf-modal" class="input mono money-input" type="text" inputmode="numeric" value="200.000" />
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; padding:10px 12px; background:var(--surface-alt); border:1px solid var(--border); border-radius:8px; font-size:12.5px;">
          <div>Stok Awal Geprek:<br/><b class="mono">${ayam ? ayam.stok_saat_ini : 0} potong</b></div>
          <div>Stok Awal Bakar:<br/><b class="mono">${bakar ? bakar.stok_saat_ini : 0} potong</b></div>
        </div>
      `,
      `<button type="button" class="btn btn-primary" id="btn-confirm-open-shift">Mulai Shift Sekarang</button>`
    );

    document.getElementById('btn-confirm-open-shift').onclick = async () => {
      const btn = document.getElementById('btn-confirm-open-shift');
      btn.disabled = true;
      btn.textContent = 'Membuka shift...';
      try {
        const res = await window.GeprekAPI.call('open_shift', {
          modal_awal: parseMoney(document.getElementById('shf-modal').value)
        });
        state.activeShift = res.shift;
        closeModal();
        toast(res.message || 'Shift kasir dibuka!', 'success');
        renderCurrentTab();
        loadBootstrap(false, true);
      } catch (err) {
        toast(err.message, 'error');
        btn.disabled = false;
        btn.textContent = 'Mulai Shift Sekarang';
      }
    };
  }

  function openBlindClosingModal() {
    openModal(
      'Tutup Shift Buta (Blind Closing)',
      `
        <div style="padding:10px 12px; background:#FEF2F2; border:1px solid #FECACA; border-radius:8px; font-size:12.5px; color:#991B1B; margin-bottom:14px;">
          <b>Mode Anti-Fraud:</b> Angka sistem disembunyikan agar penghitungan uang fisik di laci &amp; sisa ayam di etalase dilakukan secara jujur. Selisih otomatis dilaporkan ke Telegram Owner.
        </div>
        <div class="field">
          <label>Total Uang Tunai Fisik di Laci (Rp)</label>
          <input id="bc-tunai" class="input mono money-input" type="text" inputmode="numeric" placeholder="Hitung seluruh uang tunai di laci..." />
        </div>
        <div class="form-grid-2">
          <div class="field">
            <label>Sisa Fisik Ayam Geprek (Ptg)</label>
            <input id="bc-geprek" class="input mono" type="number" min="0" value="0" />
          </div>
          <div class="field">
            <label>Sisa Fisik Ayam Bakar (Ptg)</label>
            <input id="bc-bakar" class="input mono" type="number" min="0" value="0" />
          </div>
        </div>
        <div class="field">
          <label>Catatan Shift (Opsional)</label>
          <textarea id="bc-note" class="textarea" rows="2" placeholder="Misal: 1 potong ayam jatuh, atau serah terima ke shift malam..."></textarea>
        </div>
      `,
      `<button type="button" class="btn btn-primary" id="btn-submit-blind-close">Submit &amp; Tutup Shift</button>`
    );

    document.getElementById('btn-submit-blind-close').onclick = async () => {
      if (!confirm('Pastikan hitungan uang fisik dan sisa ayam sudah benar. Lanjutkan Tutup Shift?')) return;
      const btn = document.getElementById('btn-submit-blind-close');
      btn.disabled = true;
      btn.textContent = 'Mengirim laporan...';
      try {
        const res = await window.GeprekAPI.call('close_shift', {
          fisik_tunai: parseMoney(document.getElementById('bc-tunai').value),
          fisik_sisa_geprek: Number(document.getElementById('bc-geprek').value) || 0,
          fisik_sisa_bakar: Number(document.getElementById('bc-bakar').value) || 0,
          catatan: document.getElementById('bc-note').value.trim()
        });
        state.activeShift = null;
        closeModal();
        toast(res.message || 'Shift berhasil ditutup!', 'success');
        renderCurrentTab();
        loadBootstrap(false, true);
      } catch (err) {
        toast(err.message, 'error');
        btn.disabled = false;
        btn.textContent = 'Submit & Tutup Shift';
      }
    };
  }

  function openReceiptModal(trx) {
    const outlet = window.GeprekAPI.getOutletMeta();
    const parsedTrx = Object.assign({}, trx);
    if (!parsedTrx.items && parsedTrx.items_json) {
      try { parsedTrx.items = JSON.parse(parsedTrx.items_json); } catch (e) { parsedTrx.items = []; }
    }
    const previewText = window.ThermalPrinter.buildReceiptTextPreview(parsedTrx, outlet);

    const isTestPrint = parsedTrx.id_transaksi === 'TEST-PRINT-001';
    openModal(
      'Struk Transaksi ' + (parsedTrx.id_transaksi || ''),
      `
        <div class="receipt-paper">${outlet.logo ? `<img class="receipt-logo" src="${esc(outlet.logo)}" alt="Logo" />` : ""}${esc(previewText)}</div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:14px;">
          <button type="button" id="btn-print-ble" class="btn btn-primary">Cetak Thermal (BLE)</button>
          <button type="button" id="btn-print-rawbt" class="btn btn-dark">Cetak via RawBT</button>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:8px;">
          <button type="button" id="btn-print-browser" class="btn btn-outline">Export PDF / 58mm</button>
          <button type="button" id="btn-send-tg-receipt" class="btn btn-telegram" ${isTestPrint ? 'disabled title="Hanya untuk transaksi nyata"' : ''}>Kirim ke Telegram</button>
        </div>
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
    const btnTg = document.getElementById('btn-send-tg-receipt');
    if (btnTg && !isTestPrint) {
      btnTg.onclick = async () => {
        btnTg.disabled = true;
        btnTg.textContent = 'Mengirim...';
        try {
          const res = await window.GeprekAPI.call('send_receipt_telegram', { id_transaksi: parsedTrx.id_transaksi });
          toast(res.message || 'Struk dikirim ke semua Allowed User ID Telegram!', 'success');
          btnTg.textContent = 'Terkirim ke Telegram';
        } catch (err) {
          toast(err.message, 'error');
          btnTg.disabled = false;
          btnTg.textContent = 'Kirim ke Telegram';
        }
      };
    }
  }

  /* ========================================================================
   * TAB 2: STOK AYAM GORENG GEPREK & MINUMAN SASET
   * ======================================================================== */

  function renderStokTab(container) {
    const owner = isOwner();
    const ayam = state.stok.find(s => s.id_stok === 'STK-AYAM-01') || state.stok.find(s => s.tipe === 'AYAM_POTONG');
    const ayamBakar = state.stok.find(s => s.id_stok === 'STK-AYAM-BAKAR-01') || state.stok.find(s => s.tipe === 'AYAM_BAKAR');
    const heroIds = [ayam && ayam.id_stok, ayamBakar && ayamBakar.id_stok].filter(Boolean);
    const others = state.stok.filter(s => !heroIds.includes(s.id_stok));

    container.innerHTML = `
      <div class="hero-ayam-grid">
        ${ayam ? `
          <div class="hero-ayam-card">
            <div>
              <div style="font-size:11.5px; text-transform:uppercase; letter-spacing:0.09em; color:rgba(255,255,255,0.72);">
                Stok Utama &bull; Ayam Goreng Geprek
              </div>
              <div style="display:flex; align-items:baseline; gap:10px; margin:6px 0;">
                <div class="hero-ayam-count">${ayam.stok_saat_ini}</div>
                <div style="font-size:15px; color:rgba(255,255,255,0.82);">potong siap jual</div>
              </div>
              <div style="font-size:12.5px; color:rgba(255,255,255,0.74);">
                Awal: <b class="mono">${ayam.stok_awal_hari}</b> &bull;
                Masuk: <b class="mono">+${ayam.masuk_hari}</b> &bull;
                Keluar: <b class="mono">-${ayam.keluar_hari}</b> &bull;
                Min: <b class="mono">${ayam.min_alert}</b>
              </div>
            </div>
            ${owner ? `
            <div>
              <div style="font-size:11px; color:rgba(255,255,255,0.72); margin-bottom:7px;">Tambah Batch Goreng Baru:</div>
              <div class="quick-adjust-group">
                <button type="button" class="btn-quick-stock" data-quick-ayam="5">+5</button>
                <button type="button" class="btn-quick-stock" data-quick-ayam="10">+10</button>
                <button type="button" class="btn-quick-stock" data-quick-ayam="20">+20</button>
                <button type="button" class="btn-quick-stock" data-quick-ayam="-1">-1</button>
                <button type="button" class="btn-quick-stock" id="btn-opname-ayam" style="background:rgba(255,255,255,0.2);">Atur Manual</button>
              </div>
            </div>` : ''}
          </div>
        ` : ''}

        ${ayamBakar ? `
          <div class="hero-ayam-card bakar">
            <div>
              <div style="font-size:11.5px; text-transform:uppercase; letter-spacing:0.09em; color:rgba(254,215,170,0.84);">
                Stok Olahan Khusus &bull; Ayam Bakar
              </div>
              <div style="display:flex; align-items:baseline; gap:10px; margin:6px 0;">
                <div class="hero-ayam-count" style="color:#FFEDD5;">${ayamBakar.stok_saat_ini}</div>
                <div style="font-size:15px; color:rgba(254,215,170,0.88);">potong siap jual</div>
              </div>
              <div style="font-size:12.5px; color:rgba(254,215,170,0.78);">
                Awal: <b class="mono">${ayamBakar.stok_awal_hari}</b> &bull;
                Masuk: <b class="mono">+${ayamBakar.masuk_hari}</b> &bull;
                Keluar: <b class="mono">-${ayamBakar.keluar_hari}</b> &bull;
                Min: <b class="mono">${ayamBakar.min_alert}</b>
              </div>
            </div>
            ${owner ? `
            <div>
              <div style="font-size:11px; color:rgba(254,215,170,0.78); margin-bottom:7px;">Tambah Batch Ayam Bakar Baru:</div>
              <div class="quick-adjust-group">
                <button type="button" class="btn-quick-stock" data-quick-bakar="5">+5</button>
                <button type="button" class="btn-quick-stock" data-quick-bakar="10">+10</button>
                <button type="button" class="btn-quick-stock" data-quick-bakar="20">+20</button>
                <button type="button" class="btn-quick-stock" data-quick-bakar="-1">-1</button>
                <button type="button" class="btn-quick-stock" id="btn-opname-bakar" style="background:rgba(255,255,255,0.2);">Atur Manual</button>
              </div>
            </div>` : ''}
          </div>
        ` : ''}
      </div>

      ${owner ? `
        <div class="card card-pad" style="margin-bottom:22px;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:12px;">
            <div>
              <h3 style="margin:0; font-size:15.5px;">Stock Opname Fisik (Deteksi Ayam Hilang)</h3>
              <div style="font-size:12px; color:var(--ink-500);">Masukkan jumlah fisik ayam di etalase untuk membandingkan dengan sistem &amp; mencatat selisih ke Audit Log.</div>
            </div>
          </div>
          <div class="form-grid-2" style="margin-bottom:10px;">
            <div class="field" style="margin-bottom:0;">
              <label>Fisik Ayam Geprek (Ptg)</label>
              <input id="opn-geprek" class="input mono" type="number" min="0" value="${ayam ? ayam.stok_saat_ini : 0}" />
            </div>
            <div class="field" style="margin-bottom:0;">
              <label>Fisik Ayam Bakar (Ptg)</label>
              <input id="opn-bakar" class="input mono" type="number" min="0" value="${ayamBakar ? ayamBakar.stok_saat_ini : 0}" />
            </div>
          </div>
          <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
            <input id="opn-note" class="input" style="flex:1; min-width:200px;" placeholder="Catatan opname (misal: Cek fisik malam hari)" />
            <button type="button" id="btn-save-opname" class="btn btn-dark">Simpan Hasil Stock Opname</button>
          </div>
        </div>
      ` : `
        <div class="card card-pad" style="margin-bottom:22px;">
          <h3 style="margin:0 0 4px; font-size:15.5px;">Kirim Laporan Stok ke Owner</h3>
          <div style="font-size:12px; color:var(--ink-500); margin-bottom:12px;">Demi keamanan anti-selisih, perubahan stok hanya dilakukan oleh Owner. Laporkan stok masak baru / habis / rusak melalui form ini agar langsung masuk ke Telegram Owner.</div>
          <div class="form-grid-2">
            <div class="field">
              <label>Jenis Ayam / Item</label>
              <select id="rep-stk-item" class="select">
                <option value="Ayam Geprek">Ayam Geprek (Bumbu Crispy)</option>
                <option value="Ayam Bakar">Ayam Bakar (Bumbu Ungkep)</option>
                <option value="Minuman Saset">Minuman Saset / Botol</option>
              </select>
            </div>
            <div class="field">
              <label>Jenis Laporan</label>
              <select id="rep-stk-type" class="select">
                <option value="Masak Baru (Minta Tambah)">Masak Baru (Minta Tambah)</option>
                <option value="Stok Hampir Habis">Stok Hampir Habis</option>
                <option value="Ayam Rusak / Jatuh">Ayam Rusak / Jatuh</option>
              </select>
            </div>
          </div>
          <div class="form-grid-2">
            <div class="field">
              <label>Jumlah (Potong / Saset)</label>
              <input id="rep-stk-qty" class="input mono" type="number" min="1" value="10" />
            </div>
            <div class="field">
              <label>Keterangan</label>
              <input id="rep-stk-note" class="input" placeholder="Contoh: Kloter 2 baru matang" />
            </div>
          </div>
          <button type="button" id="btn-submit-stock-report" class="btn btn-primary">Kirim Laporan ke Owner</button>
        </div>
      `}

      <div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px; margin-bottom:14px;">
        <h2 class="serif" style="margin:0; font-size:20px;">Stok Minuman Saset &amp; Produk Lain</h2>
        ${owner ? `
        <div style="display:flex; gap:8px;">
          <button type="button" id="btn-reset-daily-stock" class="btn btn-outline btn-sm">Reset Counter Harian</button>
          <button type="button" id="btn-add-stock-item" class="btn btn-primary btn-sm">+ Tambah Item Stok</button>
        </div>` : `<span class="badge badge-amber">Mode Kasir: pantau sisa stok (ubah stok khusus Owner)</span>`}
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
              ${owner ? `
              <div style="display:flex; gap:6px;">
                <button type="button" class="btn btn-outline btn-sm" style="flex:1;" data-quick-stok="${esc(s.id_stok)}" data-delta="10">+10</button>
                <button type="button" class="btn btn-outline btn-sm" style="flex:1;" data-quick-stok="${esc(s.id_stok)}" data-delta="24">+24</button>
                <button type="button" class="btn btn-primary btn-sm" style="flex:1.2;" data-edit-stok="${esc(s.id_stok)}">Sesuaikan</button>
              </div>` : ''}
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
      btn.onclick = () => withBusyButton(btn, '...', () => quickAdjustStock('STK-AYAM-01', Number(btn.dataset.quickAyam), 'Batch cepat dari Web'));
    });

    const opnameBtn = document.getElementById('btn-opname-ayam');
    if (opnameBtn && ayam) opnameBtn.onclick = () => openAdjustStockModal(ayam);

    container.querySelectorAll('[data-quick-bakar]').forEach(btn => {
      btn.onclick = () => withBusyButton(btn, '...', () => quickAdjustStock('STK-AYAM-BAKAR-01', Number(btn.dataset.quickBakar), 'Batch ayam bakar dari Web'));
    });

    const opnameBakarBtn = document.getElementById('btn-opname-bakar');
    if (opnameBakarBtn && ayamBakar) opnameBakarBtn.onclick = () => openAdjustStockModal(ayamBakar);

    container.querySelectorAll('[data-quick-stok]').forEach(btn => {
      btn.onclick = () => withBusyButton(btn, '...', () => quickAdjustStock(btn.dataset.quickStok, Number(btn.dataset.delta), 'Restock cepat'));
    });

    container.querySelectorAll('[data-edit-stok]').forEach(btn => {
      btn.onclick = () => {
        const s = getStockById(btn.dataset.editStok);
        if (s) openAdjustStockModal(s);
      };
    });

    const btnSaveOpn = document.getElementById('btn-save-opname');
    if (btnSaveOpn) {
      btnSaveOpn.onclick = async () => {
        if (!confirm('Simpan hasil Stock Opname fisik? Stok sistem akan disesuaikan dengan jumlah fisik dan selisih akan dicatat di Audit Log.')) return;
        btnSaveOpn.disabled = true;
        btnSaveOpn.textContent = 'Menyimpan...';
        try {
          const res = await window.GeprekAPI.call('stock_opname', {
            fisik_geprek: Number(document.getElementById('opn-geprek').value) || 0,
            fisik_bakar: Number(document.getElementById('opn-bakar').value) || 0,
            catatan: document.getElementById('opn-note').value.trim()
          });
          toast(res.message || 'Stock Opname tersimpan!', 'success');
          loadBootstrap(false, true);
        } catch (err) {
          toast(err.message, 'error');
          btnSaveOpn.disabled = false;
          btnSaveOpn.textContent = 'Simpan Hasil Stock Opname';
        }
      };
    }

    const btnRepStk = document.getElementById('btn-submit-stock-report');
    if (btnRepStk) {
      btnRepStk.onclick = async () => {
        btnRepStk.disabled = true;
        btnRepStk.textContent = 'Mengirim...';
        try {
          const res = await window.GeprekAPI.call('report_stock_issue', {
            jenis_ayam: document.getElementById('rep-stk-item').value,
            jenis_laporan: document.getElementById('rep-stk-type').value,
            jumlah: Number(document.getElementById('rep-stk-qty').value) || 0,
            keterangan: document.getElementById('rep-stk-note').value.trim()
          });
          toast(res.message || 'Laporan stok terkirim ke Owner!', 'success');
          document.getElementById('rep-stk-note').value = '';
        } catch (err) {
          toast(err.message, 'error');
        } finally {
          btnRepStk.disabled = false;
          btnRepStk.textContent = 'Kirim Laporan ke Owner';
        }
      };
    }

    const btnAddStok = document.getElementById('btn-add-stock-item');
    if (btnAddStok) btnAddStok.onclick = openNewStockItemModal;
    const btnResetDaily = document.getElementById('btn-reset-daily-stock');
    if (btnResetDaily) btnResetDaily.onclick = async () => {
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
            ${isOwner() ? '<option value="sub">Kurangi Stok (-)</option><option value="set">Stok Opname (Atur Sisa Aktual)</option>' : ''}
          </select>
          ${!isOwner() ? '<p style="font-size:11.5px; color:var(--amber-700); margin:6px 0 0;">Demi keamanan anti-selisih, akun Kasir hanya dapat menambah stok. Setiap penambahan otomatis tercatat &amp; dilaporkan ke Telegram Owner.</p>' : ''}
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

    document.getElementById('btn-save-adj').onclick = (e) => withBusyButton(e.currentTarget, 'Menyimpan...', async () => {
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
    });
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

    document.getElementById('btn-save-ns').onclick = (e) => withBusyButton(e.currentTarget, 'Menyimpan...', async () => {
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
    });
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
                  ${isOwner() ? `<button type="button" class="btn btn-danger-soft btn-sm" data-del-shop="${esc(b.id_belanja)}">Hapus</button>` : ''}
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

    document.getElementById('btn-save-sh').onclick = (e) => withBusyButton(e.currentTarget, 'Menyimpan...', async () => {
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
    });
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

    document.getElementById('btn-confirm-cs').onclick = (e) => withBusyButton(e.currentTarget, 'Menyimpan...', async () => {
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
    });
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

      ${(() => {
        const pv = (r.pending_void_count || 0);
        const fa = (state.auditLogs || []).filter(a => String(a.event) === 'FRAUD_ALERT' || String(a.status) === 'BLOCKED').length;
        if (pv === 0 && fa === 0) return '';
        return `<div class="shift-banner locked" style="margin-bottom:16px;">
          <div>
            <b>⚠️ Pantauan Anti-Fraud &amp; Void:</b> ${pv} permintaan void menunggu persetujuan &bull; ${fa} catatan alert keamanan/selisih.
          </div>
          <button type="button" id="btn-goto-audit" class="btn btn-primary btn-sm">Buka Void &amp; Audit Log</button>
        </div>`;
      })()}

      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Omzet Penjualan</div>
          <div class="kpi-value">${rp(r.omzet)}</div>
          <div class="kpi-meta">${r.jumlah_transaksi} struk &bull; Geprek: <b>${r.terjual_geprek || 0}</b> vs Bakar: <b>${r.terjual_bakar || 0}</b> ptg</div>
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

    const btnGotoAudit = document.getElementById('btn-goto-audit');
    if (btnGotoAudit) btnGotoAudit.onclick = () => switchTab('audit');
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

    document.getElementById('btn-save-fin').onclick = (e) => withBusyButton(e.currentTarget, 'Menyimpan...', async () => {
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
    });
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
        <span style="font-size:12.5px; color:var(--ink-500);">Menampilkan ${list.length} transaksi${isOwner() ? ' terakhir' : ' hari ini (Mode Kasir)'}</span>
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
                  <td class="mono" style="font-size:12px; color:var(--ink-500);">${esc(formatTrxTime(t.tanggal, t.waktu))}</td>
                  <td style="max-width:280px;">${esc(t.items_ringkas)}</td>
                  <td><span class="badge badge-neutral">${esc(t.metode_bayar)}</span></td>
                  <td class="text-right mono" style="font-weight:700;">${rp(t.total_bayar)}</td>
                  <td><span class="badge ${t.status === 'LUNAS' ? 'badge-green' : (t.status === 'PENDING_VOID' ? 'badge-amber' : 'badge-crimson')}">${esc(t.status)}</span></td>
                  <td class="text-right" style="white-space:nowrap;">
                    <button type="button" class="btn btn-outline btn-sm" data-reprint="${esc(t.id_transaksi)}">Struk</button>
                    ${(t.status === 'LUNAS' && isOwner()) ? `<button type="button" class="btn btn-danger-soft btn-sm" data-void="${esc(t.id_transaksi)}">Void</button>` : ''}
                    ${(t.status === 'LUNAS' && !isOwner()) ? `<button type="button" class="btn btn-danger-soft btn-sm" data-req-void="${esc(t.id_transaksi)}">Ajukan Void</button>` : ''}
                    ${(t.status === 'PENDING_VOID' && isOwner()) ? `<button type="button" class="btn btn-primary btn-sm" data-review-void="${esc(t.id_transaksi)}">Review</button>` : ''}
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
        if (trx) {
          window.GeprekAPI.call('log_reprint', { id_transaksi: trx.id_transaksi }).catch(() => {});
          openReceiptModal(trx);
        }
      };
    });

    container.querySelectorAll('[data-req-void]').forEach(btn => {
      btn.onclick = async () => {
        const reason = prompt('Alasan pengajuan VOID untuk struk ' + btn.dataset.reqVoid + ' (wajib diisi, akan dikirim ke Owner):');
        if (!reason || !reason.trim()) return;
        try {
          const res = await window.GeprekAPI.call('request_void', { id_transaksi: btn.dataset.reqVoid, alasan: reason.trim() });
          toast(res.message || 'Permintaan void dikirim ke Owner.', 'success');
          loadBootstrap(false, true);
        } catch (err) { toast(err.message, 'error'); }
      };
    });

    container.querySelectorAll('[data-review-void]').forEach(btn => {
      btn.onclick = () => switchTab('audit');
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
   * TAB: VOID APPROVAL, RIWAYAT BLIND CLOSING & AUDIT LOG ANTI-FRAUD (OWNER)
   * ======================================================================== */

  function renderAuditTab(container) {
    const pendingVoids = state.transaksi.filter(t => String(t.status) === 'PENDING_VOID');
    const shifts = state.shifts || [];
    const logs = state.auditLogs || [];

    container.innerHTML = `
      <div class="card" style="margin-bottom:20px;">
        <div class="card-header">
          <div>
            <h3>Permintaan Void Menunggu Persetujuan (${pendingVoids.length})</h3>
            <div style="font-size:12px; color:var(--ink-500);">Kasir tidak dapat menghapus transaksi sendiri. Setujui untuk membatalkan &amp; mengembalikan stok, atau Tolak jika tidak valid.</div>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr><th>No. Struk</th><th>Waktu</th><th>Kasir</th><th>Pesanan &amp; Alasan</th><th class="text-right">Total</th><th class="text-right">Keputusan Owner</th></tr>
            </thead>
            <tbody>
              ${pendingVoids.map(t => `
                <tr>
                  <td class="mono" style="font-weight:700; font-size:12px;">${esc(t.id_transaksi)}</td>
                  <td class="mono" style="font-size:12px;">${esc(formatTrxTime(t.tanggal, t.waktu))}</td>
                  <td><b>${esc(t.kasir)}</b></td>
                  <td>
                    <div>${esc(t.items_ringkas)}</div>
                    <div style="font-size:12px; color:var(--crimson-700); margin-top:2px;">${esc(t.catatan || '')}</div>
                  </td>
                  <td class="text-right mono" style="font-weight:700;">${rp(t.total_bayar)}</td>
                  <td class="text-right" style="white-space:nowrap;">
                    <button type="button" class="btn btn-primary btn-sm" data-approve-void="${esc(t.id_transaksi)}">Setujui Void</button>
                    <button type="button" class="btn btn-outline btn-sm" data-reject-void="${esc(t.id_transaksi)}">Tolak</button>
                  </td>
                </tr>
              `).join('') || '<tr><td colspan="6" style="text-align:center; color:var(--ink-400); padding:22px;">Tidak ada permintaan void yang menunggu persetujuan.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card" style="margin-bottom:20px;">
        <div class="card-header">
          <div>
            <h3>Riwayat Shift &amp; Blind Closing (${shifts.length})</h3>
            <div style="font-size:12px; color:var(--ink-500);">Perbandingan otomatis antara hitungan fisik kasir vs ekspektasi sistem (kas, ayam geprek &amp; ayam bakar).</div>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr><th>Shift &amp; Kasir</th><th>Status</th><th class="text-right">Modal Awal</th><th class="text-right">Tunai Sistem / Fisik</th><th class="text-right">Selisih Kas</th><th class="text-right">Selisih Ayam (G / B)</th></tr>
            </thead>
            <tbody>
              ${shifts.map(s => {
                const sk = Number(s.selisih_kas) || 0;
                const sg = Number(s.selisih_geprek) || 0;
                const sb = Number(s.selisih_bakar) || 0;
                const expCash = (Number(s.modal_awal) || 0) + (Number(s.sistem_tunai) || 0);
                return `
                  <tr>
                    <td>
                      <div class="mono" style="font-size:12px; font-weight:700;">${esc(s.id_shift)}</div>
                      <div style="font-size:12.5px;"><b>${esc(s.nama_kasir)}</b> &bull; ${esc(String(s.waktu_buka || '').replace('T', ' ').slice(0, 16))}</div>
                      ${s.catatan ? `<div style="font-size:11.5px; color:var(--ink-500);">${esc(s.catatan)}</div>` : ''}
                    </td>
                    <td><span class="badge ${s.status === 'AKTIF' ? 'badge-green' : 'badge-neutral'}">${esc(s.status)}</span></td>
                    <td class="text-right mono">${rp(s.modal_awal)}</td>
                    <td class="text-right mono">${s.status === 'AKTIF' ? '-' : `${rp(expCash)} / ${rp(s.fisik_tunai)}`}</td>
                    <td class="text-right mono" style="font-weight:700; color:${sk === 0 ? 'var(--emerald-700)' : 'var(--crimson-700)'};">${s.status === 'AKTIF' ? '-' : (sk > 0 ? '+' : '') + rp(sk)}</td>
                    <td class="text-right mono" style="font-weight:700; color:${(sg === 0 && sb === 0) ? 'var(--emerald-700)' : 'var(--crimson-700)'};">${s.status === 'AKTIF' ? '-' : `${sg >= 0 ? '+' : ''}${sg} / ${sb >= 0 ? '+' : ''}${sb}`}</td>
                  </tr>
                `;
              }).join('') || '<tr><td colspan="6" style="text-align:center; color:var(--ink-400); padding:22px;">Belum ada riwayat shift kasir.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3>Audit Log Anti-Fraud &amp; Aktivitas Sistem (${logs.length})</h3>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr><th>Waktu</th><th>Event</th><th>Aktor</th><th>Status</th><th>Detail</th></tr>
            </thead>
            <tbody>
              ${logs.map(l => {
                const isAlert = /FRAUD|FORBIDDEN|BLOCKED|SELISIH|VOID_REQUEST/i.test(String(l.event) + ' ' + String(l.status));
                return `
                  <tr>
                    <td class="mono" style="font-size:11.5px; white-space:nowrap;">${esc(String(l.timestamp || '').replace('T', ' ').slice(0, 19))}</td>
                    <td><span class="badge ${isAlert ? 'badge-crimson' : 'badge-neutral'}">${esc(l.event)}</span></td>
                    <td><b>${esc(l.actor)}</b></td>
                    <td><span class="badge ${isAlert ? 'badge-amber' : 'badge-green'}">${esc(l.status)}</span></td>
                    <td style="font-size:12.5px; color:var(--ink-600);">${esc(l.detail)}</td>
                  </tr>
                `;
              }).join('') || '<tr><td colspan="5" style="text-align:center; color:var(--ink-400); padding:22px;">Belum ada catatan audit.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-approve-void]').forEach(btn => {
      btn.onclick = async () => {
        if (!confirm('Setujui pembatalan (VOID) untuk struk ' + btn.dataset.approveVoid + '? Stok ayam & minuman akan otomatis dikembalikan.')) return;
        try {
          await window.GeprekAPI.call('approve_void', { id_transaksi: btn.dataset.approveVoid, alasan: 'Disetujui Owner' });
          toast('Void disetujui & stok dikembalikan.', 'success');
          loadBootstrap(false, true);
        } catch (err) { toast(err.message, 'error'); }
      };
    });

    container.querySelectorAll('[data-reject-void]').forEach(btn => {
      btn.onclick = async () => {
        if (!confirm('Tolak permintaan void untuk struk ' + btn.dataset.rejectVoid + '? Transaksi akan kembali berstatus LUNAS.')) return;
        try {
          await window.GeprekAPI.call('reject_void', { id_transaksi: btn.dataset.rejectVoid });
          toast('Permintaan void ditolak.', 'info');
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
          <div class="field">
            <label>Pilihan Level / Varian Pesanan (pisahkan koma)</label>
            <input id="out-varian-level" class="input" value="${esc((state.profil && state.profil.varian_level !== undefined) ? state.profil.varian_level : 'Original, Lv 1, Lv 2, Lv 3, Lv 4, Lv 5')}" placeholder="Contoh: Original, Lv 1, Lv 2, Lv 3 (isi - untuk menonaktifkan)" />
            <div style="font-size:11.5px; color:var(--ink-500); margin-top:4px;">Muncul di dropdown keranjang &amp; dalam tanda kurung pesanan pada struk. Isi <code>-</code> jika tidak ingin ada pilihan varian.</div>
          </div>
          <div class="field"><label>Catatan Kaki Struk</label><textarea id="out-footer" class="textarea" rows="2">${esc(outlet.footer)}</textarea></div>
          <div style="display:flex; flex-wrap:wrap; gap:8px;">
            <button type="button" id="btn-save-outlet" class="btn btn-primary">Simpan Profil ke Sheets</button>
            <button type="button" id="btn-test-print" class="btn btn-outline">Tes Cetak Struk</button>
          </div>
        </div>

        <!-- Keamanan Akun -->
        <div class="card card-pad">
          <h3 style="margin:0 0 12px; font-size:16px;">Keamanan Akun Login</h3>
          <div style="margin-bottom:12px;">
            <div style="font-weight:700; margin-bottom:10px;">Ganti Kata Sandi Login</div>
            <div class="field"><label>Kata Sandi Lama</label>${pwInputHtml('pw-old', 'Masukkan kata sandi lama')}</div>
            <div class="field"><label>Kata Sandi Baru (min. 8 karakter)</label>${pwInputHtml('pw-new', 'Minimal 8 karakter')}</div>
            <div class="field"><label>Ulangi Kata Sandi Baru</label>${pwInputHtml('pw-new-confirm', 'Ketik ulang kata sandi baru')}</div>
            <button type="button" id="btn-change-pw" class="btn btn-dark">Perbarui Kata Sandi</button>
          </div>
          ${isDeveloper() ? `
            <div style="padding-top:14px; margin-top:16px; border-top:1px solid var(--border);">
              <div style="font-weight:700; color:#3730A3; margin-bottom:6px;">Pengaturan Sistem &amp; API (Superadmin)</div>
              <p style="font-size:12.5px; color:var(--ink-500); margin:0 0 10px;">
                URL Server GAS, Bot Telegram, Allowed User IDs, Gemini AI, 2FA, dan Kunci Global tersedia di tab <b>Sistem &amp; Developer</b>.
              </p>
              <button type="button" id="btn-jump-dev-tab" class="btn btn-outline btn-sm">Buka Menu Sistem &amp; Developer</button>
            </div>
          ` : ''}
        </div>
      </div>

      <!-- Kelola User & Karyawan (Anti-Fraud) -->
      <div class="card" style="margin-bottom:20px;">
        <div class="card-header">
          <div>
            <h3>Kelola User &amp; Karyawan (${(state.users || []).length})</h3>
            <div style="font-size:12px; color:var(--ink-500); margin-top:2px;">Akun <b>KASIR</b> hanya bisa transaksi, tambah stok, belanja &amp; cetak struk (tidak bisa void, diskon, kurangi stok, edit menu, atau lihat laba). OTP login karyawan selalu dikirim ke Telegram Owner.</div>
          </div>
          <button type="button" id="btn-add-user" class="btn btn-primary btn-sm" style="flex-shrink:0;">+ Tambah Karyawan</button>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr><th>Nama Lengkap</th><th>Username</th><th>Role</th><th>Telegram Chat ID</th><th>Status</th><th class="text-right">Aksi</th></tr>
            </thead>
            <tbody>
              ${(state.users || []).map(u => `
                <tr>
                  <td><b>${esc(u.nama_lengkap)}</b></td>
                  <td class="mono">${esc(u.username)}</td>
                  <td><span class="badge ${u.role === 'DEVELOPER' ? 'badge-indigo' : (u.role === 'OWNER' ? 'badge-crimson' : 'badge-amber')}">${esc(u.role === 'KASIR' ? 'KARYAWAN' : u.role)}</span></td>
                  <td class="mono" style="font-size:12px; color:var(--ink-500);">${esc(u.telegram_chat_id || 'OTP ke Owner')}</td>
                  <td><span class="badge ${u.aktif !== 'TIDAK' ? 'badge-green' : 'badge-neutral'}">${u.aktif !== 'TIDAK' ? 'Aktif' : 'Nonaktif'}</span></td>
                  <td class="text-right" style="white-space:nowrap;">
                    ${u.is_system ? `
                      <span class="badge badge-neutral" style="font-size:11px;">Akun Sistem Utama</span>
                    ` : ((u.role !== 'DEVELOPER' || isDeveloper()) ? `
                      <button type="button" class="btn btn-outline btn-sm" data-edit-user="${esc(u.username)}">Edit</button>
                      <button type="button" class="btn btn-danger-soft btn-sm" data-del-user="${esc(u.username)}">Hapus</button>
                    ` : `<span style="font-size:11.5px; color:var(--ink-400);">Terkunci (Dev)</span>`)}
                  </td>
                </tr>
              `).join('') || '<tr><td colspan="6" style="text-align:center; color:var(--ink-400); padding:20px;">Belum ada akun karyawan. Klik "+ Tambah Karyawan" untuk membuat akses kasir.</td></tr>'}
            </tbody>
          </table>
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
          varian_level: document.getElementById('out-varian-level').value.trim(),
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

    const btnJumpDev = document.getElementById('btn-jump-dev-tab');
    if (btnJumpDev) btnJumpDev.onclick = () => switchTab('developer');

    bindPasswordToggles(container);
    document.getElementById('btn-change-pw').onclick = (e) => withBusyButton(e.currentTarget, 'Menyimpan...', async () => {
      const npw = document.getElementById('pw-new').value;
      const cpw = document.getElementById('pw-new-confirm').value;
      if (npw !== cpw) { toast('Ulangi kata sandi baru tidak cocok.', 'error'); return; }
      try {
        await window.GeprekAPI.call('change_password', {
          old_password: document.getElementById('pw-old').value,
          new_password: npw
        });
        toast('Kata sandi diubah. Silakan login ulang.', 'success');
        window.GeprekAPI.clearSession();
        window.GeprekAPI.clearCachedBootstrap();
        resetAppState();
        showAuthView();
      } catch (err) { toast(err.message, 'error'); }
    });



    document.getElementById('btn-add-menu-item').onclick = () => openMenuFormModal(null);

    container.querySelectorAll('[data-edit-menu]').forEach(btn => {
      btn.onclick = () => {
        const m = state.menu.find(x => x.id_menu === btn.dataset.editMenu);
        if (m) openMenuFormModal(m);
      };
    });

    const btnAddUser = document.getElementById('btn-add-user');
    if (btnAddUser) btnAddUser.onclick = () => openUserFormModal(null);

    container.querySelectorAll('[data-edit-user]').forEach(btn => {
      btn.onclick = () => {
        const u = (state.users || []).find(x => x.username === btn.dataset.editUser);
        if (u) openUserFormModal(u);
      };
    });

    container.querySelectorAll('[data-del-user]').forEach(btn => {
      btn.onclick = async () => {
        const uname = btn.dataset.delUser;
        if (!confirm('Hapus akun karyawan "' + uname + '"? Demi keamanan, seluruh sesi aktif akan dicabut agar karyawan langsung keluar.')) return;
        try {
          await window.GeprekAPI.call('delete_user', { username: uname });
          toast('Akun "' + uname + '" dihapus & semua sesi dicabut.', 'success');
          window.GeprekAPI.clearSession();
          window.GeprekAPI.clearCachedBootstrap();
          resetAppState();
          showAuthView();
        } catch (err) { toast(err.message, 'error'); }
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

  function openUserFormModal(u) {
    const isEdit = !!u;
    openModal(
      isEdit ? 'Edit Akun Karyawan: ' + u.username : 'Tambah Akun Karyawan Baru',
      `
        <div class="form-grid-2">
          <div class="field">
            <label>Username Login</label>
            <input id="uf-user" class="input mono" value="${esc(u ? u.username : '')}" placeholder="kasir1" ${isEdit ? 'readonly style="background:var(--surface-alt);"' : ''} />
          </div>
          <div class="field">
            <label>Role / Hak Akses</label>
            <select id="uf-role" class="select">
              <option value="KASIR" ${!u || u.role === 'KASIR' ? 'selected' : ''}>KARYAWAN / KASIR (Terbatas &amp; Anti-Fraud)</option>
              <option value="OWNER" ${u && u.role === 'OWNER' ? 'selected' : ''}>OWNER (Kelola Usaha &amp; Laporan)</option>
              ${isDeveloper() ? `<option value="DEVELOPER" ${u && u.role === 'DEVELOPER' ? 'selected' : ''}>DEVELOPER (Superadmin Sistem)</option>` : ''}
            </select>
          </div>
        </div>
        <div class="field">
          <label>Nama Lengkap Karyawan</label>
          <input id="uf-nama" class="input" value="${esc(u ? u.nama_lengkap : '')}" placeholder="Contoh: Budi Santoso" />
        </div>
        <div class="form-grid-2">
          <div class="field">
            <label>${isEdit ? 'Kata Sandi Baru (opsional)' : 'Kata Sandi (min. 6 karakter)'}</label>
            ${pwInputHtml('uf-pw', isEdit ? 'Kosongkan jika tetap' : 'Minimal 6 karakter')}
          </div>
          <div class="field">
            <label>Ulangi Kata Sandi (Retype)</label>
            ${pwInputHtml('uf-pw-confirm', isEdit ? 'Ketik ulang jika diganti' : 'Ketik ulang kata sandi')}
          </div>
        </div>
        <div class="form-grid-2">
          <div class="field">
            <label>Telegram Chat ID Karyawan (Opsional)</label>
            <input id="uf-tg" class="input mono" value="${esc(u ? (u.telegram_chat_id || '') : '')}" placeholder="Kosongkan = OTP hanya ke Owner" />
          </div>
          <div class="field">
            <label>Status Akun</label>
            <select id="uf-aktif" class="select">
              <option value="YA" ${!u || u.aktif !== 'TIDAK' ? 'selected' : ''}>Aktif</option>
              <option value="TIDAK" ${u && u.aktif === 'TIDAK' ? 'selected' : ''}>Nonaktif (Blokir Login)</option>
            </select>
          </div>
        </div>
        <p style="font-size:12px; color:var(--ink-500); margin:4px 0 0;">
          Setiap login karyawan selalu mengirim notifikasi &amp; kode 2FA OTP ke Telegram Owner sehingga Anda bisa memantau siapa yang login dan kapan.
        </p>
      `,
      `<button type="button" class="btn btn-primary" id="btn-save-user-modal">Simpan Akun</button>`
    );

    document.getElementById('btn-save-user-modal').onclick = (e) => withBusyButton(e.currentTarget, 'Menyimpan...', async () => {
      const pw = document.getElementById('uf-pw').value;
      const pw2 = document.getElementById('uf-pw-confirm').value;
      if (!isEdit && pw.length < 6) {
        toast('Kata sandi user baru minimal 6 karakter.', 'error');
        return;
      }
      if ((pw || pw2) && pw !== pw2) {
        toast('Kata sandi dan Ulangi Kata Sandi (Retype) tidak cocok.', 'error');
        return;
      }
      try {
        const res = await window.GeprekAPI.call('save_user', {
          username: document.getElementById('uf-user').value.trim(),
          nama_lengkap: document.getElementById('uf-nama').value.trim(),
          role: document.getElementById('uf-role').value,
          password: pw,
          telegram_chat_id: document.getElementById('uf-tg').value.trim(),
          aktif: document.getElementById('uf-aktif').value
        });
        closeModal();
        toast(res.message || 'Akun user berhasil disimpan.', 'success');
        loadBootstrap(false, true);
      } catch (err) {
        toast(err.message, 'error');
      }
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

    document.getElementById('btn-save-cat-modal').onclick = (e) => withBusyButton(e.currentTarget, 'Menyimpan...', async () => {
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
    });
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
          <div class="field"><label>Potong Ayam Geprek</label><input id="mf-ayam" class="input mono" type="number" min="0" value="${m ? m.potong_ayam_terpakai : 1}" /></div>
          <div class="field">
            <label>Link Stok (Ayam Bakar / Minuman)</label>
            <select id="mf-link" class="select">
              <option value="">-- Tidak ada --</option>
              ${minStoks.map(s => `<option value="${esc(s.id_stok)}" ${m && m.link_stok_id === s.id_stok ? 'selected' : ''}>${esc(s.nama_item)}</option>`).join('')}
            </select>
          </div>
        </div>
        <p style="font-size:11.5px; color:var(--ink-500); margin:-6px 0 8px;">Tips: Untuk menu <b>Ayam Bakar</b>, isi Potong Ayam Geprek = <code>0</code> lalu pilih <b>Ayam Bakar Siap Jual</b> pada Link Stok.</p>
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

    document.getElementById('btn-save-mf').onclick = (e) => withBusyButton(e.currentTarget, 'Menyimpan...', async () => {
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
    });
  }

  /* ========================================================================
   * TAB: SISTEM & DEVELOPER (SUPERADMIN ONLY — API, TELEGRAM, AI, 2FA, KILL-SWITCH)
   * ======================================================================== */

  function renderDeveloperTab(container) {
    const sys = state.systemConfig || {
      app_version: '1.6.0', has_bot_token: false, has_gemini_key: false,
      gemini_model: 'gemini-3.5-flash-lite', require_2fa: true,
      web_app_url: '', github_pages_url: '', spreadsheet_url: '', session_version: '1'
    };
    const tg = state.telegramSettings || {
      has_bot_token: sys.has_bot_token, alert_fraud: true, alert_shift: true, allowed_users: []
    };

    container.innerHTML = `
      <div class="kpi-grid" style="margin-bottom:20px;">
        <div class="kpi-card">
          <div class="kpi-label">Versi Aplikasi</div>
          <div class="kpi-value" style="font-size:20px;">FE v${esc((window.GEPREK_CONFIG && window.GEPREK_CONFIG.APP_VERSION) || '1.6.0')}</div>
          <div class="kpi-meta">Backend GAS: <b class="mono">v${esc(sys.app_version)}</b> &bull; Sesi #${esc(sys.session_version)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Bot Telegram &amp; 2FA</div>
          <div class="kpi-value" style="font-size:20px; color:${sys.has_bot_token ? 'var(--emerald-700)' : 'var(--crimson-700)'};">${sys.has_bot_token ? 'Aktif' : 'Belum Diset'}</div>
          <div class="kpi-meta">2FA OTP: <b>${sys.require_2fa ? 'WAJIB' : 'Nonaktif'}</b> &bull; ${(tg.allowed_users || []).length} Admin ID</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Mesin Gemini AI</div>
          <div class="kpi-value" style="font-size:18px; color:${sys.has_gemini_key ? 'var(--emerald-700)' : 'var(--amber-700)'};">${sys.has_gemini_key ? 'Terpasang' : 'Belum Diset'}</div>
          <div class="kpi-meta mono">${esc(sys.gemini_model)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Database Sheets</div>
          <div class="kpi-value" style="font-size:18px;">Google Sheets</div>
          <div class="kpi-meta">${sys.spreadsheet_url ? `<a href="${esc(sys.spreadsheet_url)}" target="_blank" rel="noopener noreferrer" style="color:var(--crimson-700); font-weight:700;">Buka Spreadsheet &rarr;</a>` : 'Terhubung'}</div>
        </div>
      </div>

      <div style="display:grid; grid-template-columns:1fr 1fr; gap:18px; margin-bottom:20px;" class="settings-grid">
        <!-- Koneksi API Server & Konfigurasi Mesin -->
        <div class="card card-pad">
          <h3 style="margin:0 0 12px; font-size:16px;">Konfigurasi API Server, AI &amp; Secret Keys</h3>

          <div class="field">
            <label>URL Google Apps Script API (Browser Lokal)</label>
            <div style="display:flex; gap:8px;">
              <input class="input mono" value="${esc(window.GeprekAPI.getApiUrl())}" readonly />
              <button type="button" id="btn-dev-edit-server" class="btn btn-outline btn-sm">Ubah</button>
            </div>
          </div>

          <div class="field">
            <label>WEB_APP_URL Backend (untuk Webhook Telegram)</label>
            <input id="dev-webapp-url" class="input mono" value="${esc(sys.web_app_url || window.GeprekAPI.getApiUrl())}" placeholder="https://script.google.com/macros/s/.../exec" />
          </div>

          <div class="form-grid-2">
            <div class="field">
              <label>Model Gemini AI</label>
              <input id="dev-gemini-model" class="input mono" value="${esc(sys.gemini_model)}" />
            </div>
            <div class="field">
              <label>URL GitHub Pages</label>
              <input id="dev-gh-url" class="input mono" value="${esc(sys.github_pages_url)}" />
            </div>
          </div>

          <div class="field">
            <label>Allowed User ID Telegram Khusus Developer (OTP Superadmin)</label>
            <input id="dev-tg-ids" class="input mono" value="${esc(sys.dev_telegram_chat_ids || '')}" placeholder="Contoh: 123456789 (pisahkan koma jika >1)" />
            <div style="font-size:11.5px; color:var(--ink-500); margin-top:4px;">OTP login &amp; reset password akun <b>DEVELOPER</b> hanya dikirim ke ID ini (tidak dikirim ke Owner).</div>
          </div>

          <div class="field">
            <label style="display:inline-flex; align-items:center; gap:8px; cursor:pointer; font-weight:600;">
              <input type="checkbox" id="dev-require-2fa" ${sys.require_2fa ? 'checked' : ''} />
              Wajibkan 2FA OTP Telegram saat login semua user
            </label>
          </div>

          <div style="padding-top:10px; margin-top:10px; border-top:1px dashed var(--border);">
            <div style="font-size:12px; color:var(--ink-500); margin-bottom:8px;">
              Update Secret Keys (Write-Only — kosongkan jika tidak ingin mengganti token yang sudah tersimpan di ScriptProperties):
            </div>
            <div class="field">
              <label>Ganti Telegram Bot Token (Opsional)</label>
              <input id="dev-new-tg-token" class="input mono" type="password" placeholder="${sys.has_bot_token ? '•••••••• (sudah terpasang)' : 'Masukkan token dari @BotFather'}" />
            </div>
            <div class="field">
              <label>Ganti Gemini API Key (Opsional)</label>
              <input id="dev-new-gemini-key" class="input mono" type="password" placeholder="${sys.has_gemini_key ? '•••••••• (sudah terpasang)' : 'Masukkan API Key AI Studio'}" />
            </div>
          </div>

          <div style="display:flex; flex-wrap:wrap; gap:8px;">
            <button type="button" id="btn-dev-save-sys" class="btn btn-primary">Simpan Konfigurasi Sistem</button>
            <button type="button" id="btn-dev-reg-webhook" class="btn btn-outline">Register Webhook Telegram</button>
          </div>
        </div>

        <!-- Pengaturan Bot Telegram & Allowed User IDs + Kill Switch -->
        <div class="card card-pad">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:12px;">
            <h3 style="margin:0; font-size:16px;">Notifikasi Bot Telegram &amp; Allowed User IDs</h3>
            <span class="badge ${tg.has_bot_token ? 'badge-green' : 'badge-amber'}">${tg.has_bot_token ? 'Bot Token OK' : 'Token Kosong'}</span>
          </div>

          <div style="display:flex; flex-direction:column; gap:8px; margin-bottom:14px;">
            <label style="display:inline-flex; align-items:center; gap:8px; font-size:13px; cursor:pointer;">
              <input type="checkbox" id="tg-alert-fraud" ${tg.alert_fraud !== false ? 'checked' : ''} />
              Kirim otomatis saat terdeteksi selisih kas / stok (Fraud Alert)
            </label>
            <label style="display:inline-flex; align-items:center; gap:8px; font-size:13px; cursor:pointer;">
              <input type="checkbox" id="tg-alert-shift" ${tg.alert_shift !== false ? 'checked' : ''} />
              Kirim otomatis laporan Tutup Shift (Blind Closing)
            </label>
          </div>

          <div style="font-weight:700; font-size:13px; margin-bottom:8px;">Daftar Allowed User IDs Telegram (${(tg.allowed_users || []).length})</div>
          <div id="tg-users-list" style="display:flex; flex-direction:column; gap:8px; margin-bottom:12px;">
            ${(tg.allowed_users || []).map((u, idx) => `
              <div class="tg-user-row">
                <div>
                  <b class="mono" style="font-size:13px;">${esc(u.id)}</b>
                  <span style="font-size:12.5px; color:var(--ink-500); margin-left:8px;">${esc(u.label)}</span>
                </div>
                <button type="button" class="btn btn-danger-soft btn-sm" data-del-tg-id="${idx}">Hapus</button>
              </div>
            `).join('') || '<div style="font-size:12.5px; color:var(--ink-400);">Belum ada User ID terdaftar.</div>'}
          </div>

          <div style="display:flex; flex-wrap:wrap; gap:8px; margin-bottom:12px;">
            <input id="tg-new-id" class="input mono" style="flex:1; min-width:130px;" placeholder="User ID (angka)" />
            <input id="tg-new-label" class="input" style="flex:1; min-width:130px;" placeholder="Label (Owner / Dev)" />
            <button type="button" id="btn-add-tg-id" class="btn btn-outline">+ Tambah</button>
          </div>

          <button type="button" id="btn-save-tg-settings" class="btn btn-primary">Simpan Pengaturan Telegram</button>

          <div style="padding-top:16px; margin-top:18px; border-top:1px solid var(--border);">
            <div style="font-weight:700; color:var(--crimson-700); margin-bottom:6px;">Darurat Keamanan Global (/kunciweb)</div>
            <p style="font-size:12.5px; color:var(--ink-500); margin:0 0 10px;">
              Cabut paksa seluruh sesi login aktif (Owner, Karyawan, dan Developer) di semua perangkat sekaligus.
            </p>
            <button type="button" id="btn-dev-revoke-all" class="btn btn-danger-soft">Keluarkan Semua Perangkat</button>
          </div>
        </div>
      </div>
    `;

    document.getElementById('btn-dev-edit-server').onclick = openServerConfigModal;

    document.getElementById('btn-dev-save-sys').onclick = (e) => withBusyButton(e.currentTarget, 'Menyimpan...', async () => {
      try {
        const res = await window.GeprekAPI.call('save_system_config', {
          web_app_url: document.getElementById('dev-webapp-url').value.trim(),
          gemini_model: document.getElementById('dev-gemini-model').value.trim(),
          github_pages_url: document.getElementById('dev-gh-url').value.trim(),
          dev_telegram_chat_ids: document.getElementById('dev-tg-ids').value.trim(),
          require_2fa: document.getElementById('dev-require-2fa').checked,
          new_bot_token: document.getElementById('dev-new-tg-token').value.trim(),
          new_gemini_key: document.getElementById('dev-new-gemini-key').value.trim()
        });
        if (res.system_config) state.systemConfig = res.system_config;
        toast(res.message || 'Konfigurasi sistem tersimpan!', 'success');
        renderDeveloperTab(container);
      } catch (err) { toast(err.message, 'error'); }
    });

    document.getElementById('btn-dev-reg-webhook').onclick = (e) => withBusyButton(e.currentTarget, 'Mendaftarkan...', async () => {
      try {
        const res = await window.GeprekAPI.call('register_webhook_api', {});
        toast(res.message || 'Webhook Telegram aktif!', 'success');
      } catch (err) { toast(err.message, 'error'); }
    });

    document.getElementById('btn-add-tg-id').onclick = () => {
      const newId = document.getElementById('tg-new-id').value.replace(/[^0-9-]/g, '').trim();
      const newLbl = document.getElementById('tg-new-label').value.trim() || 'Admin Telegram';
      if (!newId) { toast('Masukkan User ID Telegram (angka).', 'error'); return; }
      if (!state.telegramSettings) state.telegramSettings = { has_bot_token: true, alert_fraud: true, alert_shift: true, allowed_users: [] };
      state.telegramSettings.allowed_users = state.telegramSettings.allowed_users || [];
      if (state.telegramSettings.allowed_users.some(x => x.id === newId)) {
        toast('User ID sudah ada di daftar.', 'error');
        return;
      }
      state.telegramSettings.allowed_users.push({ id: newId, label: newLbl });
      renderDeveloperTab(container);
    };

    container.querySelectorAll('[data-del-tg-id]').forEach(btn => {
      btn.onclick = () => {
        const idx = Number(btn.dataset.delTgId);
        if (state.telegramSettings && Array.isArray(state.telegramSettings.allowed_users)) {
          state.telegramSettings.allowed_users.splice(idx, 1);
          renderDeveloperTab(container);
        }
      };
    });

    document.getElementById('btn-save-tg-settings').onclick = (e) => withBusyButton(e.currentTarget, 'Menyimpan...', async () => {
      try {
        const res = await window.GeprekAPI.call('save_telegram_settings', {
          alert_fraud: document.getElementById('tg-alert-fraud').checked,
          alert_shift: document.getElementById('tg-alert-shift').checked,
          allowed_users: (state.telegramSettings && state.telegramSettings.allowed_users) || []
        });
        if (res.settings) state.telegramSettings = res.settings;
        toast(res.message || 'Pengaturan Telegram tersimpan!', 'success');
        renderDeveloperTab(container);
      } catch (err) { toast(err.message, 'error'); }
    });

    document.getElementById('btn-dev-revoke-all').onclick = (e) => withBusyButton(e.currentTarget, 'Memproses...', async () => {
      if (!confirm('Cabut semua sesi login di semua perangkat? Seluruh akun perlu login ulang dengan OTP Telegram.')) return;
      try {
        await window.GeprekAPI.call('logout_all');
        window.GeprekAPI.clearSession();
        window.GeprekAPI.clearCachedBootstrap();
        resetAppState();
        showAuthView();
        toast('Semua sesi perangkat berhasil dicabut.', 'success');
      } catch (err) { toast(err.message, 'error'); }
    });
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
