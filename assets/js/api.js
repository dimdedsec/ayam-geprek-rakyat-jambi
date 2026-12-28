/**
 * Secure API Client — Ayam Geprek Rakyat Jambi
 * Menggunakan Content-Type: text/plain;charset=utf-8 agar bebas CORS preflight
 * saat GitHub Pages berkomunikasi dengan Google Apps Script Web App.
 */
window.GeprekAPI = (function () {
  const STORAGE_URL_KEY = 'geprek_api_url';
  const STORAGE_TOKEN_KEY = 'geprek_session_token';
  const STORAGE_USER_KEY = 'geprek_session_user';
  const STORAGE_OUTLET_KEY = 'geprek_outlet_meta';

  function getApiUrl() {
    const saved = localStorage.getItem(STORAGE_URL_KEY);
    if (saved && saved.trim()) return saved.trim();
    return (window.GEPREK_CONFIG && window.GEPREK_CONFIG.DEFAULT_API_URL) || '';
  }

  function setApiUrl(url) {
    const clean = String(url || '').trim();
    if (clean) localStorage.setItem(STORAGE_URL_KEY, clean);
    else localStorage.removeItem(STORAGE_URL_KEY);
  }

  function getToken() {
    return sessionStorage.getItem(STORAGE_TOKEN_KEY) || localStorage.getItem(STORAGE_TOKEN_KEY) || '';
  }

  function setSession(token, user, remember) {
    clearSession();
    const store = remember ? localStorage : sessionStorage;
    store.setItem(STORAGE_TOKEN_KEY, token);
    store.setItem(STORAGE_USER_KEY, JSON.stringify(user || {}));
  }

  function getUser() {
    try {
      const raw = sessionStorage.getItem(STORAGE_USER_KEY) || localStorage.getItem(STORAGE_USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function clearSession() {
    sessionStorage.removeItem(STORAGE_TOKEN_KEY);
    sessionStorage.removeItem(STORAGE_USER_KEY);
    localStorage.removeItem(STORAGE_TOKEN_KEY);
    localStorage.removeItem(STORAGE_USER_KEY);
  }

  const STORAGE_CACHE_KEY = 'geprek_bootstrap_cache_v1';

  function getOutletMeta() {
    const cfg = window.GEPREK_CONFIG || {};
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_OUTLET_KEY) || '{}');
      return {
        name: saved.name || cfg.APP_NAME || 'Ayam Geprek Rakyat',
        subtitle: saved.subtitle || cfg.OUTLET_SUBTITLE || 'Jambi',
        address: saved.address || cfg.OUTLET_ADDRESS || 'Kota Jambi, Provinsi Jambi',
        phone: saved.phone || cfg.OUTLET_PHONE || '',
        instagram: saved.instagram || '',
        hours: saved.hours || '',
        tagline: saved.tagline || '',
        footer: saved.footer || cfg.RECEIPT_FOOTER || 'Terima kasih sudah jajan!',
        printerWidth: Number(saved.printerWidth || cfg.DEFAULT_PRINTER_WIDTH || 58),
        logo: saved.logo || ''
      };
    } catch (e) {
      return {
        name: 'Ayam Geprek Rakyat',
        subtitle: 'Jambi',
        address: 'Kota Jambi',
        phone: '',
        instagram: '',
        hours: '',
        tagline: '',
        footer: 'Terima kasih!',
        printerWidth: 58,
        logo: ''
      };
    }
  }

  function saveOutletMeta(meta) {
    localStorage.setItem(STORAGE_OUTLET_KEY, JSON.stringify(meta));
  }

  function getCachedBootstrap() {
    try {
      const raw = localStorage.getItem(STORAGE_CACHE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function saveCachedBootstrap(data) {
    try {
      localStorage.setItem(STORAGE_CACHE_KEY, JSON.stringify(data));
    } catch (e) {}
  }

  function clearCachedBootstrap() {
    localStorage.removeItem(STORAGE_CACHE_KEY);
  }

  const READ_ONLY_ACTIONS = new Set([
    'ping', 'bootstrap', 'get_report', 'get_public_profile',
    'verify_session', 'get_telegram_settings', 'list_users'
  ]);
  const inFlightMutations = new Map();

  async function call(action, payload = {}, options = {}) {
    const url = getApiUrl();
    if (!url) {
      throw new Error('URL Server Google Apps Script belum diatur. Klik "Atur Server" terlebih dahulu.');
    }

    const isMutation = !READ_ONLY_ACTIONS.has(action);
    const lockKey = isMutation ? (action + ':' + JSON.stringify(payload || {})) : '';
    if (isMutation && inFlightMutations.has(lockKey)) {
      return inFlightMutations.get(lockKey);
    }

    const execPromise = (async () => {
    const body = {
      action: action,
      payload: payload
    };

    if (!options.public) {
      body.token = getToken();
    }

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body: JSON.stringify(body),
      redirect: 'follow'
    });

    if (!response.ok) {
      throw new Error('Server mengembalikan status HTTP ' + response.status);
    }

    const text = await response.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch (e) {
      throw new Error('Respons server bukan JSON valid. Pastikan URL GAS benar dan akses Web App = Anyone.');
    }

    if (json && json.code === 'UNAUTHORIZED') {
      clearSession();
      window.dispatchEvent(new CustomEvent('geprek:unauthorized', { detail: json.error }));
      throw new Error(json.error || 'Sesi berakhir. Silakan login ulang.');
    }

    if (!json || json.ok === false) {
      throw new Error((json && json.error) || 'Permintaan gagal diproses.');
    }

    return json;
    })();

    if (isMutation) {
      inFlightMutations.set(lockKey, execPromise);
      execPromise.finally(() => { inFlightMutations.delete(lockKey); }).catch(() => {});
    }
    return execPromise;
  }

  return {
    getApiUrl,
    setApiUrl,
    getToken,
    setSession,
    getUser,
    clearSession,
    getOutletMeta,
    saveOutletMeta,
    getCachedBootstrap,
    saveCachedBootstrap,
    clearCachedBootstrap,
    call
  };
})();
