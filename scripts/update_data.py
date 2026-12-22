#!/usr/bin/env python3
"""
更新台股前 50 大、美股前 100 大的市值、股價與財報，輸出成網站讀取的 web/data/*.js

資料來源（皆免費、免金鑰）：
  台股：TWSE OpenAPI（收盤價、發行股數）、FinMind（季報）、Yahoo Finance（一年股價）
  美股：Nasdaq 篩選器（市值、漲跌）、SEC EDGAR（季報）、Yahoo Finance（一年股價）

用法：python3 scripts/update_data.py          # 兩邊都更新
      python3 scripts/update_data.py tw       # 只更新台股
"""
import json, os, sys, time, math, random, datetime, urllib.request, urllib.parse
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
from curated.places import PLACES
from curated.chains import CHAINS
from curated.meta_tw import META_TW
from curated.meta_us import META_US, EXTRA_PLACES
from curated.extra import MORE_PLACES, SUB_TW, SUB_US, MORE_LINKS_TW, MORE_LINKS_US

PLACES = {**PLACES, **EXTRA_PLACES, **MORE_PLACES}
CACHE = os.path.join(ROOT, ".cache")
OUT = os.path.join(ROOT, "web", "data")
UA_BROWSER = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"
UA_SEC = "IndustryMap personal-research admin@example.com"  # SEC 要求 User-Agent 帶聯絡方式

# 美股在 places 裡的 key → 代碼，讓台股連線點到美股公司時可以直接跳轉
PLACE_TO_US = {"apple": "AAPL", "google": "GOOGL", "meta": "META", "microsoft": "MSFT", "amazon": "AMZN", "nvidia": "NVDA",
               "amd": "AMD", "intel": "INTC", "qualcomm": "QCOM", "broadcom": "AVGO", "marvell": "MRVL", "cisco": "CSCO",
               "arista": "ANET", "dell": "DELL", "oracle": "ORCL", "tesla": "TSLA", "micron": "MU", "amat": "AMAT",
               "lam": "LRCX", "kla": "KLAC", "anthropic": "ANT", "spacex": "SPCX", "boeing": "BA", "ge": "GE",
               "medtronic": "MDT", "abbott": "ABT", "pfizer": "PFE", "walmart": "WMT", "home_depot": "HD", "costco": "COST"}


# ───────────────────────── 共用工具 ─────────────────────────
def fetch(url, ua=UA_BROWSER, cache_name=None, ttl_h=20, retries=3):
    path = os.path.join(CACHE, cache_name) if cache_name else None
    if path and os.path.exists(path) and time.time() - os.path.getmtime(path) < ttl_h * 3600:
        with open(path, "rb") as f:
            return json.loads(f.read())
    last = None
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": ua, "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=40) as r:
                raw = r.read()
            data = json.loads(raw)
            if path:
                os.makedirs(os.path.dirname(path), exist_ok=True)
                with open(path, "wb") as f:
                    f.write(raw)
            return data
        except Exception as e:  # noqa
            last = e
            time.sleep(1.5 * (i + 1))
    raise RuntimeError(f"抓取失敗 {url}: {last}")


def qlabel(date_str):
    # 往前推 15 天再判斷季別，處理 10/2、1/3 這類 52／53 週會計年度的季底
    d = datetime.date.fromisoformat(date_str) - datetime.timedelta(days=15)
    y, mth = d.year, d.month
    return f"{str(y)[2:]}Q{(mth - 1) // 3 + 1}"


def r(x, n=2):
    return None if x is None or (isinstance(x, float) and math.isnan(x)) else round(x, n)


def safe_div(a, b):
    return a / b if a is not None and b not in (None, 0) else None


def resolve_link(target, role, note, market):
    """把 links 的對象轉成 {name, lat, lng, ref, country}"""
    ref = None
    if target.startswith("tw:"):
        code = target[3:]
        mt = META_TW.get(code)
        if not mt:
            return None
        name, lat, lng, country = TW_NAMES.get(code, code), mt["lat"], mt["lng"], "台灣"
        ref = target
    elif target.startswith("us:"):
        tk = target[3:]
        mu = META_US.get(tk)
        if mu:
            name, lat, lng, country = mu["name"], mu["lat"], mu["lng"], "美國"
            ref = target
        elif tk.lower() in PLACES:
            name, lat, lng, country = PLACES[tk.lower()]
        else:
            return None
    else:
        if target not in PLACES:
            print("  ! 找不到據點", target)
            return None
        name, lat, lng, country = PLACES[target]
        if target in PLACE_TO_US:
            ref = "us:" + PLACE_TO_US[target]
    return {"name": name, "lat": lat, "lng": lng, "role": role, "note": note or name, "ref": ref, "country": country}


TW_NAMES = {}  # 代號 → 簡稱，抓完 TWSE 後填入


def merged_links(base, more, market):
    seen, out = set(), []
    for t, ro, n in list(base) + list(more):
        if t in seen:
            continue
        seen.add(t)
        l = resolve_link(t, ro, n, market)
        if l:
            out.append(l)
    return out


def chain_info(chain_id, stage_id):
    ch = CHAINS.get(chain_id)
    return {"chain": chain_id if ch else None, "stage": stage_id if ch else None}


# ───────────────────────── 台股 ─────────────────────────
TW_CITY = {"台北": (25.04, 121.55), "臺北": (25.04, 121.55), "新北": (25.01, 121.46), "桃園": (24.99, 121.30),
           "新竹": (24.80, 120.99), "苗栗": (24.56, 120.82), "台中": (24.15, 120.67), "臺中": (24.15, 120.67),
           "彰化": (24.08, 120.54), "南投": (23.91, 120.68), "雲林": (23.71, 120.43), "嘉義": (23.48, 120.45),
           "台南": (23.00, 120.21), "臺南": (23.00, 120.21), "高雄": (22.63, 120.30), "屏東": (22.67, 120.49),
           "宜蘭": (24.70, 121.74), "花蓮": (23.98, 121.60), "台東": (22.75, 121.15)}
TW_SECTOR_BY_CODE = {"24": "半導體", "17": "金融", "27": "電信", "25": "AI·電子", "28": "AI·電子", "26": "AI·電子", "31": "AI·電子"}


def tw_fallback_loc(addr):
    for k, v in TW_CITY.items():
        if k in addr:
            return v[0] + random.uniform(-.02, .02), v[1] + random.uniform(-.02, .02)
    return 23.7, 120.95


def finmind(dataset, code, start, ttl_h=24, key=""):
    url = f"https://api.finmindtrade.com/api/v4/data?dataset={dataset}&data_id={code}&start_date={start}"
    token = os.environ.get("FINMIND_TOKEN")
    if token:
        url += "&token=" + token
    d = fetch(url, cache_name=f"finmind/{dataset}{key}_{code}.json", ttl_h=ttl_h)
    if d.get("status") != 200:
        raise RuntimeError(d.get("msg"))
    return d["data"]


def pivot(rows):
    out = {}
    for x in rows:
        out.setdefault(x["date"], {})[x["type"]] = x["value"]
    return out


def tw_financials(code, shares):
    start = f"{datetime.date.today().year - 4}-01-01"
    inc = pivot(finmind("TaiwanStockFinancialStatements", code, start))
    bal = pivot(finmind("TaiwanStockBalanceSheet", code, start))
    cf = pivot(finmind("TaiwanStockCashFlowsStatement", code, start))
    dates = sorted(inc)[-13:]
    Q = []
    for d in dates:
        i = inc[d]
        rev = i.get("Revenue")
        net = i.get("EquityAttributableToOwnersOfParent", i.get("IncomeAfterTaxes", i.get("IncomeAfterTax")))
        Q.append({"date": d, "rev": rev, "gp": i.get("GrossProfit"), "op": i.get("OperatingIncome"), "net": net, "eps": i.get("EPS")})

    # 現金流量表為年初累計數，轉成單季
    def single(field):
        res = {}
        for d in sorted(cf):
            v = cf[d].get(field)
            if v is None:
                continue
            y, mth = d[:4], int(d[5:7])
            if mth == 3:
                res[d] = v
            else:
                prev = f"{y}-{mth - 3:02d}-{30 if mth - 3 in (6, 9) else 31}"
                pv = cf.get(prev, {}).get(field)
                res[d] = v - pv if pv is not None else None
        return res
    ocf = single("CashFlowsFromOperatingActivities")
    capex = single("PropertyAndPlantAndEquipment")
    for q in Q:
        q["ocf"] = ocf.get(q["date"])
        cx = capex.get(q["date"])
        q["fcf"] = q["ocf"] + cx if q["ocf"] is not None and cx is not None else None  # capex 為負數

    lb = bal[sorted(bal)[-1]] if bal else {}
    equity = lb.get("EquityAttributableToOwnersOfParent", lb.get("Equity"))
    assets, liab = lb.get("TotalAssets"), lb.get("Liabilities")
    month_cache = {}

    def verify_rev(qdate):
        """該季三個月的月營收加總（台股公開資訊觀測站）"""
        if "rows" not in month_cache:
            try:
                month_cache["rows"] = finmind("TaiwanStockMonthRevenue", code, start, ttl_h=72)
            except Exception:
                month_cache["rows"] = []
        y, m = int(qdate[:4]), int(qdate[5:7])
        months = {(y, mm) for mm in range(m - 2, m + 1)}
        vals = [x["revenue"] for x in month_cache["rows"] if (x["revenue_year"], x["revenue_month"]) in months]
        return sum(vals) if len(vals) == 3 else None

    return build_fin(Q, equity, assets, liab, shares, unit=1e8, unit_name="億元", who=f"台股 {code}", verify_rev=verify_rev)


CHECK_LOG = []  # 每次更新時記下可疑的財報數字


def sanity_flags(Q, verify_rev=None):
    """只抓「明顯是資料錯誤」的季別，正常的大幅波動（景氣循環、一次性損益）不動。
    回傳 {索引: (種類, 原因)}；種類 all＝整季剔除，margin＝只隱藏利潤率"""
    def pct(a, b):
        return a / b * 100 if a is not None and b else None
    flags = {}
    for i, q in enumerate(Q):
        rev, gp = q.get("rev"), q.get("gp")
        # 1) 累計數混進單季：同一年度內營收翻倍，但成本幾乎沒變
        if i > 0 and q["date"][:4] == Q[i - 1]["date"][:4]:
            p = Q[i - 1]
            if rev and p.get("rev") and gp is not None and p.get("gp") is not None and p["rev"] > 0:
                rr = rev / p["rev"]
                c_now, c_prev = rev - gp, p["rev"] - p["gp"]
                cr = c_now / c_prev if c_prev > 0 else None
                if verify_rev and rr >= 1.6 and cr is not None and cr <= rr * 0.65:
                    real = verify_rev(q["date"])
                    # 用月營收加總核對：對得上就是真的成長（例如記憶體景氣），對不上才是資料錯誤
                    if real is None or abs(rev / real - 1) > 0.2:
                        flags[i] = ("all", f"季營收與月營收加總不符（{rev / 1e8:.0f} 億 vs {real / 1e8:.0f} 億）" if real else f"營收是上一季的 {rr:.1f} 倍但成本只有 {cr:.1f} 倍，疑似累計數")
                        continue
        # 2) 不可能的比率
        gm, nm = pct(gp, rev), pct(q.get("net"), rev)
        if gm is not None and (gm > 100 or gm < -100):
            flags[i] = ("margin", f"毛利率 {gm:.0f}% 不合理")
        elif nm is not None and abs(nm) > 150:
            flags[i] = ("margin", f"淨利率 {nm:.0f}% 不合理（營收基期異常）")
    # 被判定為累計數的季別，同年度後面幾季多半也是累計數
    for i in sorted(flags):
        if flags[i][0] != "all":
            continue
        for j in range(i + 1, len(Q)):
            if Q[j]["date"][:4] != Q[i]["date"][:4] or j in flags:
                break
            if Q[j].get("rev") and Q[i].get("rev") and Q[j]["rev"] >= Q[i]["rev"] * 1.2:
                real = verify_rev(Q[j]["date"]) if verify_rev else None
                if real is None or abs(Q[j]["rev"] / real - 1) > 0.2:
                    flags[j] = ("all", "接續前一季的累計數")
    return flags


def build_fin(Q, equity, assets, liab, shares, unit, unit_name, who="", verify_rev=None):
    Q = [q for q in Q if q.get("rev") is not None or q.get("net") is not None][-12:]
    flags = sanity_flags(Q, verify_rev)
    flagged_labels = [qlabel(Q[i]["date"]) for i, (kind, _) in flags.items() if kind == "all"]
    for i, (kind, why) in flags.items():
        CHECK_LOG.append(f"{who} {qlabel(Q[i]['date'])}：{why}（{'整季剔除' if kind == 'all' else '隱藏利潤率'}）")
        # 可疑的季別不畫進圖表，也不算進近四季合計
        for k in (("rev", "gp", "op", "net", "eps", "ocf", "fcf") if kind == "all" else ("rev", "gp", "op")):
            Q[i][k] = None
    last4 = Q[-4:]
    prev4 = Q[-8:-4]

    def ssum(arr, k):
        vals = [q.get(k) for q in arr]
        return sum(vals) if len(vals) == 4 and None not in vals else None
    eps_ttm, ni_ttm = ssum(last4, "eps"), ssum(last4, "net")
    rev_ttm, rev_prev = ssum(last4, "rev"), ssum(prev4, "rev")
    eps_prev = ssum(prev4, "eps")
    bvps = safe_div(equity, shares)
    pct = lambda a, b: r(safe_div(a, b) * 100, 1) if safe_div(a, b) is not None else None
    return {
        "unit": unit_name,
        "flagged": flagged_labels,
        "hidden": [qlabel(Q[i]["date"]) for i, (kind, _) in flags.items() if kind == "margin"],
        "q": [qlabel(q["date"]) for q in Q],
        "rev": [r(q["rev"] / unit, 1) if q.get("rev") is not None else None for q in Q],
        "gm": [pct(q.get("gp"), q.get("rev")) for q in Q],
        "om": [pct(q.get("op"), q.get("rev")) for q in Q],
        "nm": [pct(q.get("net"), q.get("rev")) for q in Q],
        "eps": [r(q.get("eps"), 2) for q in Q],
        "ocf": [r(q["ocf"] / unit, 1) if q.get("ocf") is not None else None for q in Q],
        "fcf": [r(q["fcf"] / unit, 1) if q.get("fcf") is not None else None for q in Q],
        "epsTTM": r(eps_ttm), "epsYoY": pct(eps_ttm - eps_prev, abs(eps_prev)) if eps_ttm is not None and eps_prev else None,
        "revTTM": r(rev_ttm / unit, 1) if rev_ttm else None, "revYoY": pct(rev_ttm - rev_prev, rev_prev) if rev_ttm and rev_prev else None,
        "bvps": r(bvps) if bvps and bvps > 0 else None, "roe": pct(ni_ttm, equity) if equity and equity > 0 else None, "debt": pct(liab, assets),
        "ocfTTM": r(ssum(last4, "ocf") / unit, 1) if ssum(last4, "ocf") is not None else None,
        "fcfTTM": r(ssum(last4, "fcf") / unit, 1) if ssum(last4, "fcf") is not None else None,
    }


LONG_YEARS = 10  # 存股試算回測用的月線長度


def long_start():
    return str(datetime.date.today() - datetime.timedelta(days=365 * LONG_YEARS + 40))


def catch_up(row, px, key_pct=None, force=False):
    """收盤快照（TWSE STOCK_DAY_ALL、Nasdaq screener）常常晚一天才更新，歷史股價卻已經有最新收盤。
    若快照的價格與漲跌剛好等於「前一個交易日」，就改用歷史股價最後兩天，並等比例調整市值。"""
    if not px or len(px["c"]) < 3:
        return False
    c = px["c"]
    near = lambda a, b: abs(a - b) <= max(0.01, abs(b) * 0.0005)
    p0, ch0 = row["price"], row["change"]
    if near(p0, c[-1]) and near(ch0, c[-1] - c[-2]):
        return False  # 快照已是最新
    if not force and not (near(p0, c[-2]) and near(ch0, c[-2] - c[-3])):
        return False  # 對不上，維持原樣
    row["cap"] = row["cap"] * c[-1] / p0 if p0 else row["cap"]
    row["price"], row["change"] = c[-1], round(c[-1] - c[-2], 4)
    if key_pct:
        row[key_pct] = round(row["change"] / c[-2] * 100, 3) if c[-2] else None
    row["date"] = px["d"][-1]
    return True


def split_long(px):
    """日線 → 近兩年日線（圖表用）＋ 十年月線（每月最後一個交易日收盤，回測用）"""
    d, c = px["d"], px["c"]
    cut = str(datetime.date.today() - datetime.timedelta(days=740))
    i = next((k for k, x in enumerate(d) if x >= cut), len(d))
    last = {}
    for dd, cc in zip(d, c):
        last[dd[:7]] = cc
    pxm = None
    if last:
        ks = sorted(last)
        y, m = int(ks[0][:4]), int(ks[0][5:7])
        out, prev = [], None
        while f"{y:04d}-{m:02d}" <= ks[-1]:
            prev = last.get(f"{y:04d}-{m:02d}", prev)  # 停牌的月份沿用前一個月
            out.append(prev)
            y, m = (y + 1, 1) if m == 12 else (y, m + 1)
        pxm = {"s": ks[0], "c": out}
    return {"d": d[i:], "c": c[i:]}, pxm


def yahoo_prices(symbol):
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(symbol)}?range=10y&interval=1d"
    # Yahoo 對完整的瀏覽器 User-Agent 回 429（要 cookie），簡短的反而可以
    d = fetch(url, ua="Mozilla/5.0", cache_name=f"yahoo/{symbol}_10y.json", ttl_h=12)
    res = d["chart"]["result"][0]
    ts, closes = res.get("timestamp") or [], res["indicators"]["quote"][0].get("close") or []
    out_d, out_c = [], []
    for t, c in zip(ts, closes):
        if c is not None:
            out_d.append(datetime.datetime.utcfromtimestamp(t).strftime("%Y-%m-%d"))
            out_c.append(round(c, 2))
    return {"d": out_d, "c": out_c}


def tw_prices(code):
    """未還原收盤價（股票股利另外記在 sdiv，回測時調整股數）"""
    rows = finmind("TaiwanStockPrice", code, long_start(), ttl_h=4, key="_10y")
    return {"d": [x["date"] for x in rows], "c": [x["close"] for x in rows]}


PREV_US = {}  # 備援模式：上次輸出的美股資料，新的抓不到時沿用
NASDAQ_DOWN = False  # Nasdaq API 擋連線時設 True，其餘 Nasdaq 端點直接跳過（每個逾時 40 秒，100 檔會拖很久）


def nasdaq_prices(sym):
    """Nasdaq 的歷史股價已經依股票分割調整"""
    if NASDAQ_DOWN:
        return yahoo_prices(sym)
    start = long_start()
    for s in (sym, sym.replace("-", "."), sym.replace("-", "/")):
        url = (f"https://api.nasdaq.com/api/quote/{urllib.parse.quote(s, safe='')}/historical"
               f"?assetclass=stocks&fromdate={start}&limit=3000")
        try:
            d = fetch(url, cache_name=f"nasdaq/hist10_{sym}.json", ttl_h=4, retries=2)
        except Exception:
            continue
        rows = ((d.get("data") or {}).get("tradesTable") or {}).get("rows")
        if rows:
            rows = rows[::-1]
            fmt = lambda t: f"{t[6:10]}-{t[0:2]}-{t[3:5]}"
            return {"d": [fmt(x["date"]) for x in rows], "c": [float(x["close"].replace("$", "").replace(",", "")) for x in rows]}
        cp = os.path.join(CACHE, f"nasdaq/hist10_{sym}.json")
        if os.path.exists(cp):
            os.remove(cp)
    return yahoo_prices(sym)


# ───────────────────────── 配息 ─────────────────────────
def tw_dividends(code):
    start = f"{datetime.date.today().year - 20}-01-01"
    rows = finmind("TaiwanStockDividend", code, start, ttl_h=72)
    ev = []
    for x in rows:
        amt = (x.get("CashEarningsDistribution") or 0) + (x.get("CashStatutorySurplus") or 0)
        ex = x.get("CashExDividendTradingDate") or ""
        if amt > 0 and ex:
            ev.append({"ex": ex, "pay": x.get("CashDividendPaymentDate") or "", "amt": round(amt, 4)})
    return ev


def tw_stock_divs(code):
    """股票股利（盈餘＋公積配股）：每股配 s 元 = 每 1 股多 s/10 股，回測時股數乘上 f"""
    rows = finmind("TaiwanStockDividend", code, f"{datetime.date.today().year - 20}-01-01", ttl_h=72)
    out = []
    for x in rows:
        s_ = (x.get("StockEarningsDistribution") or 0) + (x.get("StockStatutorySurplus") or 0)
        ex = x.get("StockExDividendTradingDate") or ""
        if s_ > 0 and ex and ex >= long_start():
            out.append({"ex": ex, "f": round(1 + s_ / 10, 4)})
    return sorted(out, key=lambda e: e["ex"])


def us_dividends(sym):
    if NASDAQ_DOWN:
        # 連不上時沿用上次抓到的 Nasdaq 配息（比 SEC 用季底代替除息日準），沒有就回空讓 SEC 補
        cp = os.path.join(CACHE, f"nasdaq/div_{sym}.json")
        if not os.path.exists(cp):
            return []
        with open(cp, "rb") as f:
            d = json.loads(f.read())
        return parse_us_divs(d)
    for s_ in (sym, sym.replace("-", "."), sym.replace("-", "/")):
        url = f"https://api.nasdaq.com/api/quote/{urllib.parse.quote(s_, safe='')}/dividends?assetclass=stocks"
        try:
            d = fetch(url, cache_name=f"nasdaq/div_{sym}.json", ttl_h=72, retries=2)
        except Exception:
            continue
        ev = parse_us_divs(d)
        if ev or d.get("data"):
            return ev
    return []


def parse_us_divs(d):
    rows = (((d.get("data") or {}).get("dividends") or {}).get("rows")) or []
    ev = []
    for x in rows:
        if (x.get("type") or "").lower() != "cash":
            continue
        try:
            amt = float(x["amount"].replace("$", "").replace(",", ""))
        except Exception:
            continue
        f = lambda t: f"{t[6:10]}-{t[0:2]}-{t[3:5]}" if t and t.count("/") == 2 else ""
        if amt > 0 and f(x.get("exOrEffDate")):
            ev.append({"ex": f(x["exOrEffDate"]), "pay": f(x.get("paymentDate")), "amt": amt})
    return sorted(ev, key=lambda e: e["ex"])


def sec_dividends(cik):
    """SEC 財報裡的每股宣告股利（單季），沒有除息日，以財報季底日期代替"""
    facts = fetch(f"https://data.sec.gov/api/xbrl/companyfacts/CIK{int(cik):010d}.json", ua=UA_SEC,
                  cache_name=f"sec/{cik}.json", ttl_h=24 * 5)["facts"]
    q = sec_quarterly(facts, ["CommonStockDividendsPerShareDeclared", "CommonStockDividendsPerShareCashPaid"])
    q.pop("_direct", None)
    return [{"ex": e, "pay": "", "amt": round(v, 4), "approx": True} for e, v in sorted(q.items()) if v and v > 0]


def clean_events(ev):
    """股票分割調整 + 標記特別股利（金額大於平常 2.5 倍）"""
    ev = sorted(ev, key=lambda e: e["ex"])
    # 分割：從新到舊，如果較舊的配息持續是新的 1.8 倍以上，就把舊的除以倍數
    for i in range(len(ev) - 1, 0, -1):
        newer = sorted(x["amt"] for x in ev[i:i + 3])
        older = sorted(x["amt"] for x in ev[max(0, i - 3):i])
        if len(newer) >= 2 and len(older) >= 2:
            ratio = older[len(older) // 2] / newer[len(newer) // 2]
            if ratio >= 1.8:
                for x in ev[:i]:
                    x["amt"] = round(x["amt"] / ratio, 4)
    # 特別股利：比前後鄰居的中位數高 2.5 倍以上（只是調高配息的話，後面幾次也會一樣高，不算）
    for i, x in enumerate(ev):
        nb = sorted(y["amt"] for y in ev[max(0, i - 2):i] + ev[i + 1:i + 3])
        if not nb:
            continue
        med = nb[len(nb) // 2]
        need = 2.5 if i < len(ev) - 1 else 4  # 最新一筆沒有後續可比，門檻拉高
        if med and x["amt"] > med * need:
            x["special"] = True
    return ev


def div_summary(ev, price, eps_ttm):
    ev = clean_events(ev)
    today = datetime.date.today()
    iso = today.isoformat()
    year_ago = (today - datetime.timedelta(days=365)).isoformat()
    past = [e for e in ev if e["ex"] <= iso]
    future = [e for e in ev if e["ex"] > iso]
    ttm = sum(e["amt"] for e in past if e["ex"] > year_ago)
    n12 = len([e for e in past if e["ex"] > (today - datetime.timedelta(days=380)).isoformat() and not e.get("special")])
    freq = "月配" if n12 >= 10 else "季配" if n12 >= 3 else "半年配" if n12 == 2 else "年配" if n12 == 1 else "近一年未配息"
    per_year = {}
    for e in past:
        per_year[int(e["ex"][:4])] = per_year.get(int(e["ex"][:4]), 0) + e["amt"]
    last_full = today.year - 1
    years = list(range(last_full - 4, last_full + 1))
    streak, y = 0, last_full
    while per_year.get(y, 0) > 0:
        streak += 1; y -= 1
    a, b = per_year.get(last_full - 5, 0), per_year.get(last_full, 0)
    cagr = ((b / a) ** (1 / 5) - 1) * 100 if a > 0 and b > 0 else None
    regular = [e for e in past if not e.get("special")]
    latest = regular[-1]["amt"] if regular else None
    mult = {"月配": 12, "季配": 4, "半年配": 2, "年配": 1}.get(freq)
    fwd = latest * mult if latest and mult else None
    return {
        "events": [e for e in ev if e["ex"] >= f"{today.year - LONG_YEARS - 1}-01-01"],  # 回測要用到十年
        "ttm": r(ttm, 4) if ttm else 0, "yield": r(ttm / price * 100, 2) if ttm and price else None,
        "fwd": r(fwd, 4), "fwdYield": r(fwd / price * 100, 2) if fwd and price else None,
        "freq": freq, "streak": streak, "cagr5": r(cagr, 1),
        "years": years, "perYear": [r(per_year.get(y_, 0), 4) for y_ in years],
        "payout": r(ttm / eps_ttm * 100, 1) if ttm and eps_ttm and eps_ttm > 0 else None,
        "next": future[0] if future else None, "last": past[-1] if past else None,
        "streakPlus": bool(past) and streak >= last_full - int(past[0]["ex"][:4]),
        "approx": bool(ev and ev[-1].get("approx")), "hasSpecial": any(e.get("special") for e in past if e["ex"] > year_ago),
    }


def build_tw():
    print("▶ 台股：抓收盤價與發行股數")
    day = fetch("https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL", cache_name="twse/day.json", ttl_h=2)
    info = fetch("https://openapi.twse.com.tw/v1/opendata/t187ap03_L", cache_name="twse/info.json", ttl_h=72)
    price = {x["Code"]: x for x in day}
    rows = []
    for c in info:
        code, q = c["公司代號"], price.get(c["公司代號"])
        TW_NAMES[code] = c["公司簡稱"]
        try:
            p, sh = float(q["ClosingPrice"]), int(c["已發行普通股數或TDR原股發行股數"])
        except Exception:
            continue
        rows.append(dict(code=code, name=c["公司簡稱"], full=c["公司名稱"], addr=c["住址"], ind=c["產業別"], price=p,
                         change=float(q["Change"] or 0), shares=sh, cap=p * sh, date=q["Date"]))
    rows.sort(key=lambda x: -x["cap"])
    top = rows[:50]
    roc = top[0]["date"]
    asof = f"{int(roc[:3]) + 1911}-{roc[3:5]}-{roc[5:7]}"

    def one(i_row):
        i, row = i_row
        code = row["code"]
        mt = META_TW.get(code)
        if not mt:
            lat, lng = tw_fallback_loc(row["addr"])
            mt = dict(sector=TW_SECTOR_BY_CODE.get(row["ind"], "傳產·民生"), chain=None, stage=None, lat=lat, lng=lng,
                      city=row["addr"][:6], desc=f"{row['full']}。", links=[])
            print("  ! 無人工資料，使用預設：", code, row["name"])
        try:
            fin = tw_financials(code, row["shares"])
        except Exception as e:
            print("  ! 財報失敗", code, e); fin = None
        px = pxm = None
        try:
            px, pxm = split_long(tw_prices(code))
        except Exception as e:
            print("  ! 股價失敗", code, e)
        row = dict(row)
        if catch_up(row, px, force=bool(px and px["d"] and px["d"][-1] > asof)):
            print("  ↻ 快照較舊，改用最新收盤：", code, row["date"], row["price"])
        try:
            sdiv = tw_stock_divs(code)
        except Exception as e:
            print("  ! 股票股利失敗", code, e); sdiv = []
        try:
            div = div_summary(tw_dividends(code), row["price"], fin["epsTTM"] if fin else None)
            # FinMind 的配息資料約從 2010 年起（2009 年有缺），連續到 2010 年就視為「以上」
            if div and div["streak"] >= datetime.date.today().year - 1 - 2009:
                div["streakPlus"] = True
        except Exception as e:
            print("  ! 配息失敗", code, e); div = None
        prev = row["price"] - row["change"]
        links = merged_links(mt["links"], MORE_LINKS_TW.get(code, []), "tw")
        price_ = row["price"]
        return {
            "id": "tw:" + code, "code": code, "name": row["name"], "full": row["full"], "rank": i + 1,
            "sector": mt["sector"], "sub": SUB_TW.get(code), **chain_info(mt.get("chain"), mt.get("stage")),
            "lat": mt["lat"], "lng": mt["lng"], "city": mt["city"], "addr": row["addr"], "desc": mt["desc"],
            "price": price_, "change": row["change"], "changePct": r(row["change"] / prev * 100, 2) if prev else None,
            "cap": row["cap"], "currency": "TWD", "links": links, "fin": fin, "px": px, "pxm": pxm, "sdiv": sdiv, "div": div,
            "pe": r(safe_div(price_, fin["epsTTM"]), 1) if fin and fin["epsTTM"] and fin["epsTTM"] > 0 else None,
            "pb": r(safe_div(price_, fin["bvps"]), 2) if fin and fin["bvps"] else None,
        }

    print("▶ 台股：抓 50 家季報與股價（FinMind 免費額度約 300 次／小時，已做快取）")
    with ThreadPoolExecutor(4) as ex:
        cos = list(ex.map(one, enumerate(top)))
    asof = max([asof] + [c["px"]["d"][-1] for c in cos if c["px"] and c["px"]["d"]])
    return {"market": "tw", "title": "台股市值前 50 大", "asof": asof, "currency": "TWD", "companies": cos}


# ───────────────────────── 美股 ─────────────────────────
SEC_TAGS = {
    "rev": ["Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax", "SalesRevenueNet", "RevenuesNetOfInterestExpense",
            "RevenueFromContractWithCustomerIncludingAssessedTax", "InterestAndDividendIncomeOperating"],
    "gp": ["GrossProfit"],
    "cogs": ["CostOfRevenue", "CostOfGoodsAndServicesSold", "CostOfGoodsSold"],
    "op": ["OperatingIncomeLoss"],
    "net": ["NetIncomeLoss", "NetIncomeLossAvailableToCommonStockholdersBasic", "ProfitLoss"],
    "eps": ["EarningsPerShareDiluted", "EarningsPerShareBasic"],
    "ocf": ["NetCashProvidedByUsedInOperatingActivities", "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations"],
    "capex": ["PaymentsToAcquirePropertyPlantAndEquipment", "PaymentsToAcquireProductiveAssets"],
    "assets": ["Assets"], "liab": ["Liabilities"],
    "equity": ["StockholdersEquity", "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest"],
}


def _days(a, b):
    return (datetime.date.fromisoformat(b) - datetime.date.fromisoformat(a)).days


def sec_quarterly(facts, tags):
    """從 SEC companyfacts 的期間型數據推出單季數值；取最新資料的 tag"""
    best = None
    for tag in tags:
        node = facts.get("us-gaap", {}).get(tag)
        if not node:
            continue
        units = node["units"]
        arr = units.get("USD") or units.get("USD/shares") or next(iter(units.values()))
        arr = [x for x in arr if x.get("form") in ("10-K", "10-Q", "10-K/A", "10-Q/A") and "start" in x]
        if not arr:
            continue
        latest = max(x["end"] for x in arr)
        if best is None or latest > best[0]:
            best = (latest, arr)
    if not best:
        return {}
    by = {}
    for x in best[1]:
        by[(x["start"], x["end"])] = x["val"]  # 後出現的覆蓋前面（較新的申報）
    q = {}
    for (s, e), v in by.items():
        if 80 <= _days(s, e) <= 100:
            q[e] = v
    direct = set(q)
    # 用年初累計數相減推算缺的單季（例如第四季、或只揭露累計數的現金流）
    for (s, e), v in sorted(by.items(), key=lambda kv: _days(*kv[0])):
        dur = _days(s, e)
        if dur <= 100 or e in q:
            continue
        shorter = [(e2, v2) for (s2, e2), v2 in by.items() if s2 == s and e2 < e and 60 <= _days(e2, e) <= 100]
        if shorter:
            e2, v2 = max(shorter)
            q[e] = v - v2
        elif dur > 340:  # 年報：減掉前三季
            prevs = sorted(k for k in q if s < k < e)
            if len(prevs) == 3:
                q[e] = v - sum(q[k] for k in prevs)
    q["_direct"] = direct
    return q


def sec_instant(facts, tags):
    for tag in tags:
        node = facts.get("us-gaap", {}).get(tag)
        if node:
            arr = [x for x in node["units"].get("USD", []) if x.get("form") in ("10-K", "10-Q", "10-K/A", "10-Q/A")]
            if arr:
                x = max(arr, key=lambda x: x["end"])
                return x["val"], x["end"]
    return None, None


def us_financials(cik, shares):
    facts = fetch(f"https://data.sec.gov/api/xbrl/companyfacts/CIK{int(cik):010d}.json", ua=UA_SEC,
                  cache_name=f"sec/{cik}.json", ttl_h=24 * 5)["facts"]
    S = {k: sec_quarterly(facts, v) for k, v in SEC_TAGS.items() if k not in ("assets", "liab", "equity")}
    direct_eps = S["eps"].pop("_direct", set())
    for k in S:
        S[k].pop("_direct", None)
    # 每股盈餘不能直接相減（股數會變），推算出的季別改用「淨利 ÷ 鄰近季的約當股數」
    ratio_pts = sorted((e, S["net"][e] / S["eps"][e]) for e in direct_eps
                       if S["eps"].get(e) and S["net"].get(e) and S["net"][e] / S["eps"][e] > 0)
    for e in list(S["eps"]):
        if e not in direct_eps and S["net"].get(e) is not None and ratio_pts:
            near = min(ratio_pts, key=lambda p: abs(_days(p[0], e)))
            S["eps"][e] = S["net"][e] / near[1]
    # 股票分割調整：約當股數跟最新一季差 1.8 倍以上，就把舊的 EPS 換算成分割後
    if ratio_pts:
        latest_sh = ratio_pts[-1][1]
        for e in list(S["eps"]):
            if S["net"].get(e) is None or not S["eps"].get(e):
                continue
            sh = S["net"][e] / S["eps"][e]
            if sh > 0 and (latest_sh / sh > 1.8 or sh / latest_sh > 1.8):
                S["eps"][e] = S["net"][e] / latest_sh
    ends = sorted(set(S["rev"]) | set(S["net"]))[-13:]
    Q = []
    for e in ends:
        rev = S["rev"].get(e)
        gp = S["gp"].get(e)
        if gp is None and rev is not None and S["cogs"].get(e) is not None:
            gp = rev - S["cogs"][e]
        ocf, cx = S["ocf"].get(e), S["capex"].get(e)
        Q.append({"date": e, "rev": rev, "gp": gp, "op": S["op"].get(e), "net": S["net"].get(e), "eps": S["eps"].get(e),
                  "ocf": ocf, "fcf": ocf - cx if ocf is not None and cx is not None else None})
    assets, _ = sec_instant(facts, SEC_TAGS["assets"])
    equity, _ = sec_instant(facts, SEC_TAGS["equity"])
    liab, _ = sec_instant(facts, SEC_TAGS["liab"])
    if liab is None and assets is not None and equity is not None:
        liab = assets - equity
    return build_fin(Q, equity, assets, liab, shares, unit=1e8, unit_name="億美元", who=f"美股 CIK{cik}")


US_STATE_FALLBACK = (39.5, -98.35)


def previous_us_top(cikmap):
    """Nasdaq 擋連線時的備援：沿用上次輸出的 web/data/us.js 名單與市值（市值之後依最新收盤等比例調整）"""
    path = os.path.join(OUT, "us.js")
    with open(path, encoding="utf-8") as f:
        s = f.read()
    old = json.loads(s[s.index("=", s.index("]")) + 1:].rstrip().rstrip(";"))
    top = []
    for c in old["companies"]:
        PREV_US[c["code"]] = c
        cik = cikmap.get(c["code"])
        if cik and c.get("price"):
            top.append(dict(sym=c["code"], cik=cik, name=c["full"], cap=c["cap"], price=c["price"],
                            change=c.get("change") or 0, pct=c.get("changePct") or 0))
    print(f"  ↻ 改用上次的美股名單（{old.get('asof')}，{len(top)} 家），股價改抓 Yahoo")
    return top


def build_us():
    global NASDAQ_DOWN
    print("▶ 美股：抓 Nasdaq 市值與 SEC 代碼表")
    tick = fetch("https://www.sec.gov/files/company_tickers.json", ua=UA_SEC, cache_name="sec/tickers.json", ttl_h=24 * 7)
    cikmap = {v["ticker"].upper(): v["cik_str"] for v in tick.values()}
    try:
        nq = fetch("https://api.nasdaq.com/api/screener/stocks?tableonly=true&download=true",
                   cache_name="nasdaq/screener.json", ttl_h=2, retries=2)
    except Exception as e:
        print("  ! Nasdaq 連不上，改用備援：", e)
        NASDAQ_DOWN = True
    best = {}
    for x in ([] if NASDAQ_DOWN else nq["data"]["rows"]):
        if x.get("country") != "United States":
            continue
        nm = x["name"]
        if any(s in nm for s in ["Depositary Shares represen", "Notes", "ZONES", "Preferred", "Debentures", "%"]):
            continue
        sym = x["symbol"].replace("/", "-").strip()
        cik = cikmap.get(sym)
        if not cik:
            continue
        try:
            mc = float(x["marketCap"] or 0)
            price = float(x["lastsale"].replace("$", "").replace(",", ""))
        except Exception:
            continue
        if cik not in best or mc > best[cik]["cap"]:
            best[cik] = dict(sym=sym, cik=cik, name=nm, cap=mc, price=price,
                             change=float(x["netchange"] or 0), pct=float((x["pctchange"] or "0").replace("%", "") or 0))
    top = previous_us_top(cikmap) if NASDAQ_DOWN else sorted(best.values(), key=lambda x: -x["cap"])[:100]

    def one(i_row):
        i, row = i_row
        sym = row["sym"]
        mt = META_US.get(sym)
        if not mt:
            print("  ! 無人工資料，使用預設：", sym, row["name"])
            mt = dict(name=row["name"].split(" Common")[0].split(" Class")[0], sector="能源·工業", chain=None, stage=None,
                      lat=US_STATE_FALLBACK[0] + random.uniform(-2, 2), lng=US_STATE_FALLBACK[1] + random.uniform(-3, 3),
                      city="美國", desc=row["name"], links=[])
        shares = row["cap"] / row["price"] if row["price"] else None
        try:
            fin = us_financials(row["cik"], shares)
        except Exception as e:
            print("  ! 財報失敗", sym, e); fin = None
        px = pxm = None
        try:
            px, pxm = split_long(nasdaq_prices(sym))
        except Exception as e:
            print("  ! 股價失敗", sym, e)
        prev = PREV_US.get(sym) or {}
        if fin is None and prev.get("fin"):
            fin = prev["fin"]
        if px is None and prev.get("px"):
            px, pxm = prev["px"], prev.get("pxm")
        row = dict(row)
        if catch_up(row, px, "pct", force=bool(stale and px and px["d"][-1] >= latest)):
            print("  ↻ 快照較舊，改用最新收盤：", sym, row["date"], row["price"])
        links = merged_links(mt["links"], MORE_LINKS_US.get(sym, []), "us")
        try:
            ev = us_dividends(sym) or sec_dividends(row["cik"])
            div = div_summary(ev, row["price"], fin["epsTTM"] if fin else None)
        except Exception as e:
            print("  ! 配息失敗", sym, e); div = prev.get("div")
        return {
            "id": "us:" + sym, "code": sym, "name": mt["name"], "full": row["name"].replace(" Common Stock", ""), "rank": i + 1,
            "sector": mt["sector"], "sub": SUB_US.get(sym), **chain_info(mt.get("chain"), mt.get("stage")),
            "lat": mt["lat"], "lng": mt["lng"], "city": mt["city"], "desc": mt["desc"],
            "price": row["price"], "change": row["change"], "changePct": row["pct"],
            "cap": row["cap"], "currency": "USD", "links": links, "fin": fin, "px": px, "pxm": pxm, "div": div,
            "pe": r(safe_div(row["price"], fin["epsTTM"]), 1) if fin and fin["epsTTM"] and fin["epsTTM"] > 0 else None,
            "pb": r(safe_div(row["price"], fin["bvps"]), 2) if fin and fin["bvps"] and fin["bvps"] > 0 else None,
        }

    # Nasdaq screener 常常隔天中午才更新；用前幾大公司判斷整份快照是不是停在前一個交易日
    votes, latest = 0, ""
    for row in top[:5]:
        try:
            hp = nasdaq_prices(row["sym"])
            votes += catch_up(dict(row), hp)
            latest = max(latest, hp["d"][-1])
        except Exception:
            pass
    stale = votes >= 3 or NASDAQ_DOWN  # 備援名單的價格一定是舊的，一律改用最新收盤
    if stale:
        print("  ↻ Nasdaq 快照停在前一個交易日，全部改用歷史股價的最新收盤")

    print("▶ 美股：抓 100 家 SEC 季報與股價")
    with ThreadPoolExecutor(6) as ex:
        cos = list(ex.map(one, enumerate(top)))
    if NASDAQ_DOWN:  # 市值依最新收盤調整過，重新排名
        cos.sort(key=lambda c: -(c["cap"] or 0))
        for i, c in enumerate(cos):
            c["rank"] = i + 1
    asof = max((c["px"]["d"][-1] for c in cos if c["px"] and c["px"]["d"]), default=str(datetime.date.today()))
    return {"market": "us", "title": "美股市值前 100 大", "asof": asof, "currency": "USD", "companies": cos}


# ───────────────────────── 輸出 ─────────────────────────
def write_js(name, obj):
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, name + ".js")
    if isinstance(obj, dict) and "companies" in obj:
        obj["updated"] = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    with open(path, "w", encoding="utf-8") as f:
        f.write("window.MAP_DATA=window.MAP_DATA||{};window.MAP_DATA[%s]=" % json.dumps(name))
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")
    print(f"✔ 輸出 {path}（{os.path.getsize(path) // 1024} KB）")


def main():
    random.seed(7)
    print(f"===== {datetime.datetime.now():%Y-%m-%d %H:%M} 開始更新 =====")
    which = sys.argv[1:] or ["tw", "us"]
    # 台股名稱表在美股的連線也會用到
    try:
        for c in fetch("https://openapi.twse.com.tw/v1/opendata/t187ap03_L", cache_name="twse/info.json", ttl_h=72):
            TW_NAMES[c["公司代號"]] = c["公司簡稱"]
    except Exception as e:
        print("  ! 台股名稱表失敗", e)
    write_js("chains", CHAINS)
    if "tw" in which:
        write_js("tw", build_tw())
    if "us" in which:
        write_js("us", build_us())
    report = os.path.join(CACHE, "data_check.txt")
    with open(report, "w", encoding="utf-8") as f:
        f.write(f"資料檢查 {datetime.datetime.now():%Y-%m-%d %H:%M}\n" + ("\n".join(CHECK_LOG) or "沒有發現異常") + "\n")
    print(f"⚠ 財報數字異常 {len(CHECK_LOG)} 筆（已從圖表與合計排除），明細：{report}" if CHECK_LOG else "✔ 財報數字檢查通過")


if __name__ == "__main__":
    main()
