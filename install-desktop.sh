#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
ICON_256_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor/256x256/apps"
ICON_512_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor/512x512/apps"
ICON_SVG_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor/scalable/apps"

mkdir -p "$APP_DIR" "$ICON_256_DIR" "$ICON_512_DIR"

# 0. 清理舊名 KomaCanvas 的選單項目與圖示（避免重複出現在應用程式選單）
rm -f "${APP_DIR}/komacanvas.desktop" \
      "${ICON_SVG_DIR}/komacanvas.svg" \
      "${ICON_256_DIR}/komacanvas.png"

# 1. 安裝 512px 與 256px PNG 圓角圖示
cp "${SCRIPT_DIR}/build/yumeframe.png" "${ICON_512_DIR}/yumeframe.png"

QT_QPA_PLATFORM=offscreen python3 - "${SCRIPT_DIR}/build/yumeframe.png" "${ICON_256_DIR}/yumeframe.png" <<'PY' 2>/dev/null || cp "${SCRIPT_DIR}/build/yumeframe.png" "${ICON_256_DIR}/yumeframe.png"
import sys
from PySide6.QtCore import Qt
from PySide6.QtGui import QGuiApplication, QImage

app = QGuiApplication([])
img = QImage(sys.argv[1])
if not img.isNull():
    img.scaled(256, 256, Qt.KeepAspectRatio, Qt.SmoothTransformation).save(sys.argv[2], "PNG")
PY

# 2. 建立標準 XDG .desktop 選單快捷方式（無需開啟終端機、免打包安裝包）
cat > "${APP_DIR}/yumeframe.desktop" <<EOF
[Desktop Entry]
Type=Application
Version=1.0
Name=YumeFrame
Name[zh_TW]=YumeFrame 夢映畫布
Name[zh_CN]=YumeFrame 梦映画布
GenericName=Visual Script & Storyboard Canvas
GenericName[zh_TW]=二次元分鏡與劇本可視化無限畫布
GenericName[zh_CN]=二次元分镜与剧本可视化无限画布
Comment=像 Obsidian Canvas 一樣自由拖放影片、圖片與邏輯整理劇本的二次元分鏡畫布
Exec=${SCRIPT_DIR}/run.sh
Path=${SCRIPT_DIR}
Icon=yumeframe
Terminal=false
StartupNotify=true
StartupWMClass=yumeframe
Categories=AudioVideo;Video;Graphics;
Keywords=YumeFrame;canvas;storyboard;video;script;anime;夢映;分鏡;畫布;劇本;影片;梦映;分镜;画布;剧本;
EOF

chmod +x "${SCRIPT_DIR}/run.sh" "${APP_DIR}/yumeframe.desktop"

# 3. 刷新系統應用程式選單與圖示快取
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$APP_DIR" 2>/dev/null || true
command -v gtk-update-icon-cache >/dev/null 2>&1 && gtk-update-icon-cache -f -t "${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor" 2>/dev/null || true
command -v kbuildsycoca6 >/dev/null 2>&1 && kbuildsycoca6 --noincremental 2>/dev/null || true

echo "已在系統應用程式選單建立「YumeFrame 夢映畫布」快捷方式：${APP_DIR}/yumeframe.desktop"
