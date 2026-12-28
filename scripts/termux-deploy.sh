#!/data/data/com.termux/files/usr/bin/bash
# ============================================================================
# TERMUX 1-SYNTAX DEPLOY & MAINTENANCE — AYAM GEPREK RAKYAT JAMBI
# Auth: GitHub Fine-Grained Personal Access Token (github_pat_...)
# GitHub Pages: https://dimdedsec.github.io/ayam-geprek-rakyat-jambi/
# ============================================================================
set -euo pipefail

GITHUB_USER="dimdedsec"
REPO_NAME="ayam-geprek-rakyat-jambi"
REPO_URL="https://github.com/${GITHUB_USER}/${REPO_NAME}.git"
REPO_DIR="${HOME}/${REPO_NAME}"
CRED_FILE="${HOME}/.git-credentials"
DOWNLOAD_DIR="${HOME}/storage/downloads"
[ -d "$DOWNLOAD_DIR" ] || DOWNLOAD_DIR="/sdcard/Download"

GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m'

log_ok()   { echo -e "${GREEN}[OK]${NC} $1"; }
log_warn() { echo -e "${YELLOW}[INFO]${NC} $1"; }
log_err()  { echo -e "${RED}[ERROR]${NC} $1"; }

setup_github_fine_grained_token() {
  local force_prompt="${1:-0}"

  # Pastikan git user.name & user.email sudah terisi agar commit tidak gagal di Termux baru
  if [ -z "$(git config --global user.name || true)" ]; then
    git config --global user.name "${GITHUB_USER}"
  fi
  if [ -z "$(git config --global user.email || true)" ]; then
    git config --global user.email "${GITHUB_USER}@users.noreply.github.com"
  fi
  git config --global credential.helper store

  # Jika sudah ada token tersimpan dan bukan mode ganti token, langsung pakai
  if [ "$force_prompt" != "1" ] && [ -f "$CRED_FILE" ] && grep -q "https://${GITHUB_USER}:.*@github.com" "$CRED_FILE"; then
    log_ok "GitHub Fine-Grained Token sudah tersimpan aman di ${CRED_FILE}."
    return 0
  fi

  local token="${GITHUB_TOKEN:-}"
  if [ -z "$token" ]; then
    echo ""
    log_warn "Masukkan GitHub Fine-Grained Token (dimulai dengan github_pat_...)"
    log_warn "Pastikan izin token: Repository '${REPO_NAME}' -> Contents: Read and write."
    read -rsp "Fine-Grained Token (tidak tampil saat diketik): " token
    echo ""
  fi

  token="$(echo -n "$token" | tr -d '[:space:]')"
  if [ -z "$token" ]; then
    log_err "Token kosong. Setup dibatalkan."
    exit 1
  fi

  touch "$CRED_FILE"
  chmod 600 "$CRED_FILE"
  # Hapus entri lama github.com untuk user ini lalu simpan token baru
  grep -v "@github.com" "$CRED_FILE" > "${CRED_FILE}.tmp" || true
  echo "https://${GITHUB_USER}:${token}@github.com" >> "${CRED_FILE}.tmp"
  mv "${CRED_FILE}.tmp" "$CRED_FILE"
  chmod 600 "$CRED_FILE"

  log_ok "Fine-Grained Token disimpan aman (chmod 600) di ~/.git-credentials (tidak ikut ter-push ke GitHub)."
}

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

  # Pastikan Fine-Grained Token sudah terpasang
  setup_github_fine_grained_token 0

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
    log_ok "Berhasil push ke GitHub via Fine-Grained Token! Web akan live di:"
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
    log_warn "Memulai setup awal Termux untuk ${REPO_NAME} (Fine-Grained GitHub Token)..."
    pkg install -y git unzip >/dev/null 2>&1 || true
    mkdir -p "$REPO_DIR"
    SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
    if [ "$SCRIPT_DIR" != "$REPO_DIR" ]; then
      cp -rf "${SCRIPT_DIR}/." "${REPO_DIR}/"
    fi
    chmod +x "${REPO_DIR}/scripts/termux-deploy.sh"
    setup_github_fine_grained_token 0
    install_alias
    push_repo "Initial deploy: Ayam Geprek Rakyat Jambi POS & UMKM"
    echo ""
    log_ok "SELESAI! Jalankan 'source ~/.bashrc' sekali. Untuk update selanjutnya cukup ketik:"
    echo "   geprek-update"
    echo "   (Jika token kedaluwarsa, perbarui dengan: geprek-update --set-token)"
    ;;

  --set-token)
    setup_github_fine_grained_token 1
    ;;

  --sync)
    shift || true
    if [ "${1:-}" = "--set-token" ]; then
      setup_github_fine_grained_token 1
      exit 0
    fi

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
    echo "  Setup awal (minta Fine-Grained Token): bash scripts/termux-deploy.sh --init"
    echo "  Ganti Fine-Grained Token             : bash scripts/termux-deploy.sh --set-token"
    echo "  Maintenance 1-syntax (setelah init)  : geprek-update [pesan atau path.zip]"
    ;;
esac
