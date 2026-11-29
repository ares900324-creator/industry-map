#!/bin/zsh
# 給排程用：更新資料 → 有變動就上傳到 GitHub Pages；紀錄只保留最後 2000 行
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:$PATH"
cd "$(dirname "$0")/.."
LOG=.cache/update.log
mkdir -p .cache
/usr/bin/python3 scripts/update_data.py >> "$LOG" 2>&1
echo "結束代碼 $?" >> "$LOG"
if [ -d web/.git ]; then
  (
    cd web
    git add -A
    if ! git diff --cached --quiet; then
      git commit -q -m "自動更新資料 $(date '+%Y-%m-%d %H:%M')" && git push -q origin main && echo "已上傳到 GitHub Pages" || echo "上傳失敗"
    else
      echo "資料沒有變動，不用上傳"
    fi
  ) >> "$LOG" 2>&1
fi
tail -n 2000 "$LOG" > "$LOG.tmp" && mv "$LOG.tmp" "$LOG"
