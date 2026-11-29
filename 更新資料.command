#!/bin/zsh
# 雙擊執行：請 GitHub 雲端立刻抓一次最新資料並發布網站，完成後同步回這台電腦
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:$PATH"
cd "$(dirname "$0")"
REPO=ares900324-creator/industry-map
echo "▶ 請雲端開始更新資料（大約 3 分鐘）…"
gh workflow run update.yml -R $REPO || { echo "無法啟動，請確認網路或 GitHub 登入狀態"; read -k 1; exit 1; }
sleep 8
ID=$(gh run list -R $REPO -w update.yml -e workflow_dispatch -L 1 --json databaseId --jq '.[0].databaseId')
gh run watch "$ID" -R $REPO --exit-status && echo "✔ 雲端更新完成，網站已發布" || echo "⚠ 雲端更新失敗，詳情：https://github.com/$REPO/actions"
git pull -q --rebase origin main && echo "✔ 已同步到這台電腦"
echo ""
echo "按任意鍵關閉。"
read -k 1
