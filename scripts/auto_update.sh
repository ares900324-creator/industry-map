#!/bin/zsh
# Mac 排程用：資料已改由 GitHub 雲端每天自動更新，這裡只把最新版同步回這台電腦
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:$PATH"
cd "$(dirname "$0")/.."
LOG=.cache/update.log
mkdir -p .cache
{
  echo "===== $(date '+%Y-%m-%d %H:%M') 同步雲端版本 ====="
  git pull -q --rebase origin main && echo "已同步" || echo "同步失敗（可能有尚未上傳的修改）"
} >> "$LOG" 2>&1
tail -n 2000 "$LOG" > "$LOG.tmp" && mv "$LOG.tmp" "$LOG"
