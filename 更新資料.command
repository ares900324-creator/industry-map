#!/bin/zsh
# 雙擊執行：更新資料並同步到 GitHub Pages（跟每天排程做的事一樣）
cd "$(dirname "$0")"
zsh scripts/auto_update.sh
tail -n 12 .cache/update.log
echo ""
echo "更新完成，可以重新整理網頁了。按任意鍵關閉。"
read -k 1
