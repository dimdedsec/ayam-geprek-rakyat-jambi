#!/data/data/com.termux/files/usr/bin/bash
# ============================================================================
# TERMUX 1-SYNTAX DEPLOY & MAINTENANCE — AYAM GEPREK RAKYAT JAMBI
# GitHub Pages: https://dimdedsec.github.io/ayam-geprek-rakyat-jambi/
# ============================================================================
set -euo pipefail

GITHUB_USER="dimdedsec"
REPO_NAME="ayam-geprek-rakyat-jambi"
REPO_URL="https://github.com/${GITHUB_USER}/${REPO_NAME}.git"
REPO_DIR="${HOME}/${REPO_NAME}"
DOWNLOAD_DIR="${HOME}/storage/downloads"
[ -d "$DOWNLOAD_DIR" ] || DOWNLOAD_DIR="/sdcard/Download"

GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m'

log_ok()   { echo -e "${GREEN}[OK]${NC} $1"; }
log_warn() { echo -e "${YELLOW}[INFO]${NC} $1"; }
log_err()  { echo -e "${RED}[ERROR]${NC} $1"; }

install_alias() {
  local fn_block='
# >>> Ayam Geprek Rakyat Jambi 1-Syntax Maintenance >>>
geprek-update() {
  bash "${HOME}/ayam-geprek-rakyat-jambi/scripts/termux-deploy.sh" --sync "$@"
}
# <<< Ayam Geprek Rakyat Jambi 1-Syntax Maintenance <<<'

  for rc in "${HOME}/.bashrc" "${HOME}/.zshrc"; do
    if [ -f "$rc" ] || [ "$rc" = "${HOME}/.bashrc" ]; then
      touch "$rc"
      if ! grep -q "geprek-update()" "$rc"; then
        echo "$fn_block" >> "$rc"
        log_ok "Fungsi 1-syntax 'geprek-update' ditambahkan ke $rc"
      else
        log_warn "Fungsi 'geprek-update' sudah terpasang di $rc"
      fi
    fi
  done
}

find_latest_zip() {
  if [ -n "${1:-}" ] && [ -f "${1:-}" ]; then
    echo "$1"
    return 0
  fi
  ls -t "${DOWNLOAD_DIR}"/ayam-geprek-rakyat*.zip 2>/dev/null | head -n 1 || true
}

extract_zip_into_repo() {
  local zip_path="$1"
  local tmp_dir
  tmp_dir="$(mktemp -d)"

  log_warn "Mengekstrak arsip: $(basename "$zip_path")"
  unzip -qo "$zip_path" -d "$tmp_dir"

  local src_root="$tmp_dir"
  if [ -d "${tmp_dir}/${REPO_NAME}" ]; then
    src_root="${tmp_dir}/${REPO_NAME}"
  fi

  # Backup config.js lokal agar DEFAULT_API_URL tidak tertimpa saat update
  local cfg_backup=""
  if [ -f "${REPO_DIR}/assets/js/config.js" ]; then
    cfg_backup="$(mktemp)"
    cp "${REPO_DIR}/assets/js/config.js" "$cfg_backup"
  fi

  mkdir -p "$REPO_DIR"
  cp -rf "${src_root}/." "${REPO_DIR}/"

  if [ -n "$cfg_backup" ] && [ -f "$cfg_backup" ]; then
    # Pertahankan DEFAULT_API_URL dari config lama jika sudah diisi
    local old_url
    old_url=$(grep -oE 'DEFAULT_API_URL:\s*"[^"]+"' "$cfg_backup" | head -n 1 || true)
    if [ -n "$old_url" ] && [ "$old_url" != 'DEFAULT_API_URL: ""' ]; then
      sed -i "s|DEFAULT_API_URL: \".*\"|${old_url}|g" "${REPO_DIR}/assets/js/config.js" || true
      log_ok "DEFAULT_API_URL lama dipertahankan otomatis."
    fi
    rm -f "$cfg_backup"
  fi

  rm -rf "$tmp_dir"
}

push_repo() {
  local commit_msg="${1:-Update Ayam Geprek Rakyat Jambi ($(date '+%Y-%m-%d %H:%M'))}"
  cd "$REPO_DIR"

  if [ ! -d ".git" ]; then
    git init -b main
    git remote add origin "$REPO_URL"
  else
    git remote set-url origin "$REPO_URL" 2>/dev/null || git remote add origin "$REPO_URL"
  fi

  git add -A
  if git diff --cached --quiet; then
    log_warn "Tidak ada perubahan file baru untuk di-push."
  else
    git commit -m "$commit_msg"
    git push -u origin main
    log_ok "Berhasil push ke GitHub! Web akan live di:"
    echo "   https://${GITHUB_USER}.github.io/${REPO_NAME}/"
  fi

  # Salin Code.gs ke clipboard Android jika termux-api tersedia
  if command -v termux-clipboard-set >/dev/null 2>&1 && [ -f "${REPO_DIR}/gas-backend/Code.gs" ]; then
    cat "${REPO_DIR}/gas-backend/Code.gs" | termux-clipboard-set
    log_ok "Isi gas-backend/Code.gs otomatis disalin ke clipboard (siap paste ke Apps Script jika ada update backend)."
  fi
}

case "${1:-}" in
  --init)
    log_warn "Memulai setup awal Termux untuk ${REPO_NAME}..."
    pkg install -y git unzip >/dev/null 2>&1 || true
    mkdir -p "$REPO_DIR"
    SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
    if [ "$SCRIPT_DIR" != "$REPO_DIR" ]; then
      cp -rf "${SCRIPT_DIR}/." "${REPO_DIR}/"
    fi
    chmod +x "${REPO_DIR}/scripts/termux-deploy.sh"
    install_alias
    push_repo "Initial deploy: Ayam Geprek Rakyat Jambi POS & UMKM"
    echo ""
    log_ok "SELESAI! Jalankan 'source ~/.bashrc' sekali. Untuk update selanjutnya cukup ketik:"
    echo "   geprek-update"
    ;;

  --sync)
    shift || true
    ZIP_ARG=""
    MSG_ARG=""
    if [ -n "${1:-}" ] && [[ "${1:-}" == *.zip ]]; then
      ZIP_ARG="$1"
      MSG_ARG="${2:-}"
    else
      MSG_ARG="${1:-}"
    fi

    LATEST_ZIP="$(find_latest_zip "$ZIP_ARG")"
    if [ -n "$LATEST_ZIP" ] && [ -f "$LATEST_ZIP" ]; then
      extract_zip_into_repo "$LATEST_ZIP"
      chmod +x "${REPO_DIR}/scripts/termux-deploy.sh"
    else
      log_warn "Tidak ditemukan file zip baru di ${DOWNLOAD_DIR}; langsung push perubahan lokal di ${REPO_DIR}."
    fi
    push_repo "$MSG_ARG"
    ;;

  *)
    echo "Penggunaan:"
    echo "  Setup awal & pasang fungsi 1-syntax : bash scripts/termux-deploy.sh --init"
    echo "  Maintenance 1-syntax (setelah init) : geprep-update -> geprek-update [pesan atau path.zip]"
    ;;
esac
