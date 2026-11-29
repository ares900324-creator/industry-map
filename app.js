/* 台美產業地圖：桌機版（MapLibre 地球儀 + 中文地名） */
(() => {
  let D = window.MAP_DATA || {};
  let CHAINS = D.chains || {};
  const MARKETS = {
    tw: { data: D.tw, home: [[119.6, 21.85], [122.3, 25.35]], homeLabel: "台灣全景", globalCenter: [150, 25],
          sectors: { "半導體": "#2f6fe4", "AI·電子": "#7c4dff", "金融": "#12a39a", "電信": "#e24d8a", "傳產·民生": "#a0703c" } },
    us: { data: D.us, home: [[-125, 24.5], [-66.5, 49.5]], homeLabel: "美國全景", globalCenter: [-150, 30],
          sectors: { "科技·半導體": "#2f6fe4", "網路·軟體": "#7c4dff", "金融": "#12a39a", "醫療": "#e24d8a", "能源·工業": "#a0703c", "消費": "#5f8f2f" } },
  };
  const ROLE = { supplier: { name: "上游供應商", color: "--blue" }, customer: { name: "下游客戶", color: "--orange" }, site: { name: "海外據點", color: "--green" } };

  const byId = {};
  const nameIndex = {};
  function indexData() {
    for (const k in byId) delete byId[k];
    for (const k in nameIndex) delete nameIndex[k];
    for (const mk of ["tw", "us"]) {
      for (const c of (MARKETS[mk].data?.companies || [])) {
        c.market = mk; byId[c.id] = c;
        nameIndex[c.name] = c;
      }
    }
  }
  indexData();
  const isMobile = () => matchMedia("(max-width: 900px)").matches;

  const st = { market: "tw", sector: "全部", sort: "rank", sel: null, tab: "links", metric: "om", theme: "light", globe: true, pxRange: 2 };
  const $ = (s) => document.querySelector(s);
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };

  // ── 格式 ──
  const cur = (c) => (c.currency === "USD" ? "美元" : "元");
  function fmtCap(cap, currency) {
    const u = currency === "USD" ? "美元" : "元";
    if (cap >= 1e12) return `${(cap / 1e12).toFixed(currency === "USD" ? 2 : 1)} 兆${u}`;
    return `${Math.round(cap / 1e8).toLocaleString()} 億${u}`;
  }
  function fmtYi(v, unitWord) {
    if (v == null) return "—";
    const sign = v < 0 ? "-" : "", a = Math.abs(v);
    if (a >= 10000) {
      const zh = Math.floor(a / 10000), rest = Math.round(a % 10000);
      return `${sign}${zh}<small>兆</small>${rest ? rest.toLocaleString() + "<small>億</small>" : ""}`;
    }
    return `${sign}${a >= 100 ? Math.round(a).toLocaleString() : a.toFixed(1)}<small>億${unitWord}</small>`;
  }
  const pctTxt = (v, digits = 2) => (v == null ? "—" : `${v > 0 ? "▲" : v < 0 ? "▼" : ""}${Math.abs(v).toFixed(digits)}%`);
  const cls = (v) => (v > 0 ? "up" : v < 0 ? "down" : "");
  const fmtPrice = (p) => (p == null ? "—" : p >= 1000 ? p.toLocaleString(undefined, { maximumFractionDigits: 0 }) : p.toFixed(2));
  const extLink = (c) => c.market === "tw"
    ? { url: `https://goodinfo.tw/tw/StockDetail.asp?STOCK_ID=${encodeURIComponent(c.code)}`, site: "Goodinfo!" }
    : { url: `https://stockanalysis.com/stocks/${encodeURIComponent(c.code.toLowerCase().replace("-", "."))}/financials/?p=quarterly`, site: "Stock Analysis" };

  // ── 地圖 ──
  const STYLE = { light: "https://tiles.openfreemap.org/styles/positron", dark: "https://tiles.openfreemap.org/styles/dark" };
  const ZH_NAME = ["coalesce", ["get", "name:zh-Hant"], ["get", "name:zh"], ["get", "name"]];
  let map = null, mapReady = false, lastFocus = null;

  function initMap() {
    map = new maplibregl.Map({
      container: "map", style: STYLE[st.theme], center: [121, 23.7], zoom: 6.4, minZoom: 0.8, maxZoom: 15,
      attributionControl: { compact: true }, localIdeographFontFamily: "'Noto Sans TC','PingFang TC','Microsoft JhengHei',sans-serif",
      renderWorldCopies: true,
    });
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: false }), "bottom-right");
    map.on("style.load", onStyleLoad);
    map.on("mousemove", "cos-circle", (e) => { map.getCanvas().style.cursor = "pointer"; const c = byId[e.features[0].properties.id]; if (c) showHover(c, e.point); });
    map.on("mouseleave", "cos-circle", () => { map.getCanvas().style.cursor = ""; hideHover(); });
    map.on("click", "cos-circle", (e) => select(e.features[0].properties.id));
    map.on("mousemove", "lp-circle", (e) => { map.getCanvas().style.cursor = "pointer"; showLinkHover(e.features[0].properties, e.point); });
    map.on("mouseleave", "lp-circle", () => { map.getCanvas().style.cursor = ""; hideHover(); });
    map.on("click", "lp-circle", (e) => {
      const p = e.features[0].properties;
      if (p.ref && byId[p.ref]) return select(p.ref);
      showLinkHover(p, e.point); clearTimeout(hoverTimer); hoverTimer = setTimeout(hideHover, 2600);
    });
    map.on("click", (e) => { if (!map.queryRenderedFeatures(e.point, { layers: ["cos-circle", "lp-circle"] }).length) hideHover(); });
    window.addEventListener("resize", () => map.resize());
    animate();
  }

  function onStyleLoad() {
    map.setProjection({ type: st.globe ? "globe" : "mercator" });
    // 底圖地名改成中文（沒有中文名就用原名）
    for (const l of map.getStyle().layers) {
      if (l.type !== "symbol") continue;
      const tf = JSON.stringify(map.getLayoutProperty(l.id, "text-field") || "");
      if (tf.includes("name") && !tf.includes('"ref"')) map.setLayoutProperty(l.id, "text-field", ZH_NAME);
    }
    const surface = css("--surface"), text = css("--text");
    map.addSource("links", { type: "geojson", data: fc([]) });
    map.addSource("lp", { type: "geojson", data: fc([]) });
    map.addSource("cos", { type: "geojson", data: fc([]) });
    map.addSource("sel", { type: "geojson", data: fc([]) });
    map.addLayer({ id: "links-glow", type: "line", source: "links", layout: { "line-cap": "round" }, paint: { "line-color": ["get", "color"], "line-width": 6, "line-opacity": 0.12 } });
    map.addLayer({ id: "links-line", type: "line", source: "links", layout: { "line-cap": "round" }, paint: { "line-color": ["get", "color"], "line-width": 2, "line-dasharray": [0, 4, 3] } });
    map.addLayer({ id: "cos-circle", type: "circle", source: "cos", paint: {
      "circle-radius": ["get", "r"], "circle-color": ["get", "color"], "circle-stroke-color": "#ffffff", "circle-stroke-width": 1.5, "circle-opacity": 0.9, "circle-stroke-opacity": 0.9 } });
    map.addLayer({ id: "cos-label", type: "symbol", source: "cos", layout: {
      "text-field": ["get", "name"], "text-font": ["Noto Sans Bold"], "text-size": 12, "symbol-sort-key": ["get", "rank"],
      "text-variable-anchor": ["left", "right", "top", "bottom"], "text-radial-offset": ["/", ["get", "r"], 11], "text-justify": "auto" },
      paint: { "text-color": text, "text-halo-color": surface, "text-halo-width": 1.6 } });
    map.addLayer({ id: "lp-circle", type: "circle", source: "lp", paint: {
      "circle-radius": 5.5, "circle-color": ["get", "color"], "circle-stroke-color": "#ffffff", "circle-stroke-width": 1.5 } });
    map.addLayer({ id: "lp-label", type: "symbol", source: "lp", layout: {
      "text-field": ["get", "name"], "text-font": ["Noto Sans Bold"], "text-size": 11.5, "text-anchor": "top", "text-offset": [0, 0.7], "symbol-sort-key": ["get", "order"] },
      paint: { "text-color": ["get", "color"], "text-halo-color": surface, "text-halo-width": 1.8 } });
    map.addLayer({ id: "sel-pulse", type: "circle", source: "sel", paint: { "circle-radius": 14, "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": css("--gold"), "circle-stroke-width": 2.5, "circle-stroke-opacity": 0.8 } });
    map.addLayer({ id: "sel-dot", type: "circle", source: "sel", paint: { "circle-radius": 9, "circle-color": css("--gold"), "circle-stroke-color": "#ffffff", "circle-stroke-width": 2.5 } });
    map.addLayer({ id: "sel-label", type: "symbol", source: "sel", layout: {
      "text-field": ["get", "name"], "text-font": ["Noto Sans Bold"], "text-size": 15, "text-anchor": "left", "text-offset": [1.3, 0], "text-allow-overlap": true },
      paint: { "text-color": css("--gold"), "text-halo-color": surface, "text-halo-width": 2.2 } });
    mapReady = true;
    renderMarkers();
    if (st.sel) drawLinks(byId[st.sel], false);
  }

  const fc = (features) => ({ type: "FeatureCollection", features });
  const pt = (lng, lat, props) => ({ type: "Feature", geometry: { type: "Point", coordinates: [lng, lat] }, properties: props });

  function companies() { return MARKETS[st.market].data?.companies || []; }
  function visible() { return companies().filter((c) => st.sector === "全部" || c.sector === st.sector); }

  function renderMarkers() {
    if (!mapReady) return;
    const M = MARKETS[st.market];
    const maxCap = Math.max(...companies().map((c) => c.cap));
    const feats = visible().map((c) => pt(c.lng, c.lat, { id: c.id, name: c.name, rank: c.rank, color: M.sectors[c.sector] || "#888", r: 5 + Math.sqrt(c.cap / maxCap) * 15 }));
    feats.sort((a, b) => b.properties.r - a.properties.r);  // 大的先畫，小的蓋在上面才點得到
    map.getSource("cos").setData(fc(feats));
    applySelStyle();
  }
  function applySelStyle() {
    if (!mapReady) return;
    const sel = st.sel || "";
    map.setPaintProperty("cos-circle", "circle-opacity", sel ? ["case", ["==", ["get", "id"], sel], 0, 0.18] : 0.9);
    map.setPaintProperty("cos-circle", "circle-stroke-opacity", sel ? ["case", ["==", ["get", "id"], sel], 0, 0.25] : 0.9);
    map.setLayoutProperty("cos-label", "visibility", sel ? "none" : "visible");
  }

  // 大圓航線（經度連續，避免跨換日線時斷掉）
  function greatCircle(a, b, n = 64) {
    const rad = Math.PI / 180, deg = 180 / Math.PI;
    const [l1, p1, l2, p2] = [a[0] * rad, a[1] * rad, b[0] * rad, b[1] * rad];
    const d = 2 * Math.asin(Math.sqrt(Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin((l2 - l1) / 2) ** 2));
    if (d < 1e-6) return [a, b];
    const out = [];
    let prev = null;
    for (let i = 0; i <= n; i++) {
      const f = i / n, A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d);
      const x = A * Math.cos(p1) * Math.cos(l1) + B * Math.cos(p2) * Math.cos(l2);
      const y = A * Math.cos(p1) * Math.sin(l1) + B * Math.cos(p2) * Math.sin(l2);
      const z = A * Math.sin(p1) + B * Math.sin(p2);
      let lng = Math.atan2(y, x) * deg; const lat = Math.atan2(z, Math.hypot(x, y)) * deg;
      if (prev != null) { while (lng - prev > 180) lng -= 360; while (lng - prev < -180) lng += 360; }
      prev = lng; out.push([lng, lat]);
    }
    return out;
  }
  function wrapLng(lng, ref) { while (lng - ref > 180) lng -= 360; while (lng - ref < -180) lng += 360; return lng; }

  function drawLinks(c, fit = true) {
    if (!mapReady || !c) return;
    const hq = [c.lng, c.lat];
    const lines = [], pts = [], seen = new Set();
    const order = { site: 0, supplier: 1, customer: 2 };
    c.links.forEach((l, i) => {
      const color = css(ROLE[l.role].color);
      const t = [wrapLng(l.lng, c.lng), l.lat];
      const g = greatCircle(hq, t);
      lines.push({ type: "Feature", geometry: { type: "LineString", coordinates: g }, properties: { color } });
      const key = `${l.lat.toFixed(2)},${l.lng.toFixed(2)}`;
      if (seen.has(key)) return;
      seen.add(key);
      pts.push(pt(g[g.length - 1][0], l.lat, { name: l.name, note: l.note, role: l.role, country: l.country, color, ref: l.ref || "", order: order[l.role] * 100 + i }));
    });
    map.getSource("links").setData(fc(lines));
    map.getSource("lp").setData(fc(pts));
    map.getSource("sel").setData(fc([pt(c.lng, c.lat, { name: c.name })]));
    applySelStyle();
    lastFocus = c;
    if (fit) focusLinks(c);
  }
  function clearLinks() {
    if (!mapReady) return;
    ["links", "lp", "sel"].forEach((s) => map.getSource(s).setData(fc([])));
    lastFocus = null;
    applySelStyle();
  }

  function focusLinks(c) {
    const ll = c.links.map((l) => [wrapLng(l.lng, c.lng), l.lat]).concat([[c.lng, c.lat]]);
    if (ll.length < 2) return map.flyTo({ center: [c.lng, c.lat], zoom: c.market === "tw" ? 10 : 8, duration: 900 });
    const lngs = ll.map((p) => p[0]), lats = ll.map((p) => p[1]);
    const w = Math.max(...lngs) - Math.min(...lngs), h = Math.max(...lats) - Math.min(...lats);
    if (w > 100 || h > 60) {
      // 範圍太大：轉成地球儀，以選中公司和夥伴的中心為視角
      const midLng = (Math.max(...lngs) + Math.min(...lngs)) / 2, midLat = Math.max(-30, Math.min(45, (Math.max(...lats) + Math.min(...lats)) / 2));
      const z = (st.globe ? (w > 200 ? 1.8 : 2.2) : (w > 200 ? 0.9 : 1.4)) - (isMobile() ? 0.7 : 0);
      map.flyTo({ center: [midLng, midLat], zoom: z, duration: 1200, essential: true });
    } else {
      map.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: { top: 90, bottom: 70, left: 70, right: 150 }, maxZoom: 9, duration: 1000 });
    }
  }
  function goHome() { map.fitBounds(MARKETS[st.market].home, { padding: 40, duration: 900 }); }

  // 動畫：虛線流動 + 選取光圈
  const DASH = [[0, 4, 3], [0.5, 4, 2.5], [1, 4, 2], [1.5, 4, 1.5], [2, 4, 1], [2.5, 4, 0.5], [3, 4, 0], [0, 0.5, 3, 3.5], [0, 1, 3, 3], [0, 1.5, 3, 2.5], [0, 2, 3, 2], [0, 2.5, 3, 1.5], [0, 3, 3, 1], [0, 3.5, 3, 0.5]];
  let dashStep = 0, lastT = 0;
  function animate(t = 0) {
    if (mapReady && lastFocus && t - lastT > 60) {
      lastT = t;
      dashStep = (dashStep + 1) % DASH.length;
      try {
        map.setPaintProperty("links-line", "line-dasharray", DASH[dashStep]);
        const k = (t % 1800) / 1800;
        map.setPaintProperty("sel-pulse", "circle-radius", 10 + k * 18);
        map.setPaintProperty("sel-pulse", "circle-stroke-opacity", 0.9 * (1 - k));
      } catch {}
    }
    requestAnimationFrame(animate);
  }

  const hover = $("#hoverCard");
  let hoverTimer = null;
  function showHover(c, p) {
    hover.innerHTML = `<b>${esc(c.name)}</b> <span class="num" style="color:var(--muted)">${esc(c.code)}</span>
      <div style="margin-top:4px">市值第 ${c.rank} 名 · <b style="color:var(--gold)">${fmtCap(c.cap, c.currency)}</b></div>
      <div>股價 <span class="num">${fmtPrice(c.price)}</span> <span class="${cls(c.changePct)}">${pctTxt(c.changePct)}</span></div>
      <div style="color:var(--muted)">${esc(c.sub || c.sector)} · ${esc(c.city)}</div>`;
    placeHover(p);
  }
  function showLinkHover(p, pos) {
    hover.innerHTML = `<b>${esc(p.name)}</b><div style="margin-top:4px;color:${p.color}">${esc(ROLE[p.role].name)}</div><div>${esc(p.note)}</div><div style="color:var(--muted)">${esc(p.country)}${p.ref && byId[p.ref] ? " · 點一下看這家公司" : ""}</div>`;
    placeHover(pos);
  }
  function placeHover(p) { hover.style.display = "block"; hover.style.left = p.x + 16 + "px"; hover.style.top = p.y + 12 + "px"; }
  function hideHover() { hover.style.display = "none"; }

  // ── 主題 ──
  function applyTheme(t) {
    st.theme = t;
    document.documentElement.dataset.theme = t;
    document.querySelectorAll("[data-theme-set]").forEach((b) => b.classList.toggle("on", b.dataset.themeSet === t));
    store.set("theme", t);
    if (map) { mapReady = false; map.setStyle(STYLE[t], { diff: false }); }
    if (st.sel) renderPanel(); else renderOverview();
  }
  function setGlobe(on) {
    st.globe = on;
    $("#btnProj").textContent = on ? "切換成平面地圖" : "切換成地球儀";
    store.set("globe", on ? "1" : "0");
    if (mapReady) map.setProjection({ type: on ? "globe" : "mercator" });
  }

  // ── 左欄 ──
  function renderSide() {
    const M = MARKETS[st.market], data = M.data;
    $("#sideTitle").textContent = data?.title || "";
    const tot = companies().reduce((s, c) => s + c.cap, 0);
    $("#totalCap").innerHTML = `合計市值 <b class="num">${fmtCap(tot, data?.currency)}</b> · 資料日 ${esc(data?.asof || "")}`;
    $("#asof").textContent = `股價：台股 ${D.tw?.asof || "—"}／美股 ${D.us?.asof || "—"}`;
    $("#btnRefresh").title = `重新載入最新資料（上次更新 ${lastUpdated() || "—"}）`;
    const counts = { 全部: companies().length };
    companies().forEach((c) => (counts[c.sector] = (counts[c.sector] || 0) + 1));
    $("#sectorChips").innerHTML = ["全部", ...Object.keys(M.sectors)].filter((s) => counts[s]).map((s) =>
      `<button class="chip ${st.sector === s ? "on" : ""}" data-sector="${esc(s)}">${s !== "全部" ? `<i class="dot" style="background:${M.sectors[s]}"></i>` : ""}${esc(s)} <span class="num">${counts[s]}</span></button>`).join("");
    renderList();
    $("#btnAllN").textContent = companies().length;
    $("#btnHome").textContent = M.homeLabel;
  }
  function renderList() {
    const M = MARKETS[st.market];
    let arr = visible();
    if (st.sort === "chg") arr = [...arr].sort((a, b) => (b.changePct ?? -99) - (a.changePct ?? -99));
    else if (st.sort === "pe") arr = [...arr].sort((a, b) => (a.pe ?? 1e9) - (b.pe ?? 1e9));
    $("#companyList").innerHTML = arr.map((c) => `
      <button class="row ${st.sel === c.id ? "on" : ""}" data-id="${esc(c.id)}">
        <span class="rk">${c.rank}</span>
        <span><span class="nm"><i class="dot" style="background:${M.sectors[c.sector] || "#888"}"></i><span>${esc(c.name)}</span></span>
          <span class="meta"><span class="num">${esc(c.code)}</span> · ${st.sort === "pe" ? `本益比 ${c.pe ?? "—"}` : esc(c.sub || c.sector)}</span></span>
        <span class="rt"><span class="${cls(c.changePct)} num">${pctTxt(c.changePct)}</span><br><span class="cap num">${fmtCap(c.cap, c.currency)}</span></span>
      </button>`).join("");
  }

  // ── 右側：總覽 ──
  const charts = [];
  function killCharts() { while (charts.length) charts.pop().destroy(); }

  function renderOverview() {
    killCharts();
    const M = MARKETS[st.market], cos = companies(), data = M.data;
    const tot = cos.reduce((s, c) => s + c.cap, 0);
    const bySec = {};
    cos.forEach((c) => (bySec[c.sector] = (bySec[c.sector] || 0) + c.cap));
    const secs = Object.entries(bySec).sort((a, b) => b[1] - a[1]);
    const withChg = cos.filter((c) => c.changePct != null);
    const ups = [...withChg].sort((a, b) => b.changePct - a.changePct).slice(0, 5);
    const downs = [...withChg].sort((a, b) => a.changePct - b.changePct).slice(0, 5);
    const top = cos[0];
    $("#panel").innerHTML = `<div class="ov">
      <h2>${esc(data?.title || "")}</h2>
      <p class="lead">點地圖上的公司或${isMobile() ? "「市值排行」清單" : "左邊清單"}，就能看到它的全球供應鏈連線、產業位置、財報和股價。${top ? `目前市值最大的是 <b>${esc(top.name)}</b>，約佔這 ${cos.length} 家合計的 <b>${((top.cap / tot) * 100).toFixed(0)}%</b>。` : ""}</p>
      <div class="sec-title">產業市值占比 <small>合計 ${fmtCap(tot, data?.currency)}</small></div>
      <div class="bar-stack">${secs.map(([s, v]) => `<div title="${esc(s)}" style="width:${(v / tot) * 100}%;background:${M.sectors[s]}"></div>`).join("")}</div>
      <div class="bar-legend">${secs.map(([s, v]) => `<div><i class="dot" style="background:${M.sectors[s]}"></i>${esc(s)}<b>${((v / tot) * 100).toFixed(1)}%</b></div>`).join("")}</div>
      <div class="sec-title">今日漲跌 <small>${esc(data?.asof || "")}</small></div>
      <div class="movers">
        <div class="mv-col"><h4>漲幅前 5</h4>${ups.map((c) => `<button class="mv" data-id="${esc(c.id)}"><span>${esc(c.name)}</span><span class="up num">${pctTxt(c.changePct)}</span></button>`).join("")}</div>
        <div class="mv-col"><h4>跌幅前 5</h4>${downs.map((c) => `<button class="mv" data-id="${esc(c.id)}"><span>${esc(c.name)}</span><span class="down num">${pctTxt(c.changePct)}</span></button>`).join("")}</div>
      </div>
      <div class="sec-title">市值前 10</div>
      <div class="chart-box" style="height:260px"><canvas id="ovChart"></canvas></div>
      <div class="credit"><img src="brand/avatar.png" alt=""><div>由 <b>瑞斯 Ares</b> 整理製作 · <a href="https://www.instagram.com/ares_0324/" target="_blank" rel="noopener">IG @ares_0324</a><br>資料更新於 ${esc(lastUpdated() || "—")} · 僅供參考，不構成投資建議 · <button class="link-btn" data-disclaimer>免責聲明</button></div></div>
      <div class="tip">小提示：選了公司之後，連線上的點如果是資料集裡的公司（例如台積電的客戶 NVIDIA），點一下就能直接跳過去，台股和美股可以互相切換。地圖可以拖曳旋轉地球。</div>
    </div>`;
    const t10 = cos.slice(0, 10);
    charts.push(new Chart($("#ovChart"), {
      type: "bar",
      data: { labels: t10.map((c) => c.name), datasets: [{ data: t10.map((c) => c.cap / (data.currency === "USD" ? 1e9 : 1e12)), backgroundColor: t10.map((c) => M.sectors[c.sector]), borderRadius: 4 }] },
      options: chartOpts({ indexAxis: "y", xTitle: data.currency === "USD" ? "十億美元" : "兆元", onClick: (_, el) => el.length && select(t10[el[0].index].id) }),
    }));
  }

  // ── 右側：公司 ──
  function renderPanel() {
    killCharts();
    const c = byId[st.sel];
    if (!c) return renderOverview();
    const M = MARKETS[c.market];
    const ext = extLink(c);
    $("#panel").innerHTML = `
      <div class="p-head" id="pHead">
        <button class="close-btn" id="closeSel" title="回到總覽">✕</button>
        <div class="p-rank"><span class="tag ${c.market}">${c.market === "tw" ? "台股" : "美股"}</span>市值第 ${c.rank} 名 · <span style="color:${M.sectors[c.sector]}">● ${esc(c.sector)}</span>${c.sub ? `<span class="tag">${esc(c.sub)}</span>` : ""}</div>
        <div class="p-name"><h2>${esc(c.name)}</h2><span class="code">${esc(c.code)}</span></div>
        <div class="p-quote">
          <span class="price">${fmtPrice(c.price)}</span>
          <span class="${cls(c.changePct)} num">${c.change > 0 ? "+" : ""}${c.change?.toFixed(2) ?? "—"}（${pctTxt(c.changePct)}）</span>
          <span class="cap">市值 <b>${fmtCap(c.cap, c.currency)}</b></span>
        </div>
        <div class="p-sub"><span>總部：${esc(c.city)}</span>${c.pe ? `<span>本益比 ${c.pe}</span>` : ""}${c.pb ? `<span>股價淨值比 ${c.pb}</span>` : ""}</div>
      </div>
      <div class="p-desc">${esc(c.desc)}</div>
      <div class="tabs" id="tabs">
        ${[["links", "上下游"], ["chain", "產業架構"], ["fin", "財報"], ["px", "股價"]].map(([k, n]) => `<button data-tab="${k}" class="${st.tab === k ? "on" : ""}">${n}</button>`).join("")}
        <a class="ext" href="${ext.url}" target="_blank" rel="noopener">完整財報 ↗</a>
      </div>
      <div class="p-body" id="pBody"></div>`;
    document.documentElement.style.setProperty("--head-h", $("#pHead").offsetHeight + "px");
    renderTab(c);
  }

  function renderTab(c) {
    killCharts();
    const body = $("#pBody");
    if (st.tab === "links") body.innerHTML = tabLinks(c);
    else if (st.tab === "chain") body.innerHTML = tabChain(c);
    else if (st.tab === "fin") { body.innerHTML = tabFin(c); drawFin(c); }
    else { body.innerHTML = tabPx(c); drawPx(c); }
  }

  function tabLinks(c) {
    if (!c.links.length) return `<div class="empty">這家公司還沒有整理供應鏈資料。<br>可以在 scripts/curated 裡補上。</div>`;
    const groups = ["supplier", "customer", "site"].map((role) => {
      const ls = c.links.filter((l) => l.role === role);
      if (!ls.length) return "";
      return `<div class="link-group"><h4><i class="ln ${ROLE[role].color.slice(2)}"></i>${ROLE[role].name}（${ls.length}）</h4>
        ${ls.map((l) => `<button class="link-item" data-lat="${l.lat}" data-lng="${l.lng}" ${l.ref && byId[l.ref] ? `data-ref="${esc(l.ref)}"` : ""}>
          <span><span class="t">${esc(l.name)}</span><br><span class="n">${esc(l.note)} · ${esc(l.country)}</span></span>
          <span class="go">${l.ref && byId[l.ref] ? (byId[l.ref].market !== c.market ? "切換市場看 →" : "看這家 →") : "地圖定位"}</span>
        </button>`).join("")}</div>`;
    }).join("");
    return `<div class="sec-title">全球供應鏈 <small>共 ${c.links.length} 條連線</small></div>${groups}
      <div class="src">連線為公開資訊（年報、法說會、新聞）整理的主要往來對象，僅供參考，不代表完整名單。<button class="link-btn" data-disclaimer>免責聲明</button></div>`;
  }

  function tabChain(c) {
    const ch = CHAINS[c.chain];
    if (!ch) return `<div class="empty">尚未設定產業鏈。</div>`;
    const linkNames = new Set(c.links.map((l) => l.name));
    const inChain = new Set(ch.stages.flatMap((s) => s.members));
    const outside = c.links.filter((l) => !inChain.has(l.name));
    let html = `<div class="sec-title">${esc(ch.title)}</div>
      <div class="flow-legend"><span class="b">供應商</span> → <span class="g">${esc(c.name)}</span> → <span class="o">客戶</span></div>`;
    let lastTier = null, myStage = null;
    for (const s of ch.stages) {
      if (s.tier !== lastTier) { html += `<div class="chain-tier">${s.tier}</div>`; lastTier = s.tier; }
      const on = s.id === c.stage;
      if (on) myStage = s;
      const members = [...new Set(s.members)];
      if (on && !members.includes(c.name)) members.unshift(c.name);
      html += `<div class="stage ${on ? "on" : ""}"><div class="s-name">${esc(s.name)}</div>${members.map((m) => {
        const t = nameIndex[m];
        const self = m === c.name;
        return `<button class="m-chip ${self ? "self" : linkNames.has(m) ? "link" : ""}" ${t && !self ? `data-ref="${esc(t.id)}" style="cursor:pointer;text-decoration:underline dotted"` : ""}>${esc(m)}</button>`;
      }).join("")}</div>`;
    }
    html += `<div class="chain-note">■ 金色：${esc(c.name)}所在的「${esc(myStage?.name || "—")}」環節 · <span style="color:var(--orange)">■ 橘色</span>：和它有直接往來的公司 · 有底線的名稱可以點過去</div>`;
    if (outside.length) html += `<div class="chain-note">不在這條產業鏈裡的夥伴 ${outside.length} 家（海外據點、其他產業、能源與材料商）都畫在地圖上，可以到「上下游」分頁查看。</div>`;
    return html;
  }

  function tabFin(c) {
    const f = c.fin;
    const ext = extLink(c);
    if (!f || !f.q?.length) return `<div class="empty">目前抓不到這家公司的季報（新上市公司或資料源尚未更新）。<br><a href="${ext.url}" target="_blank" rel="noopener">到 ${ext.site} 看完整財報 ↗</a></div>`;
    const u = cur(c);
    const kpi = (k, v, h) => `<div class="kpi"><div class="k">${k}</div><div class="v">${v}</div><div class="h">${h}</div></div>`;
    const yo = (v) => (v == null ? "" : `比去年同期 <span class="${cls(v)}">${v > 0 ? "+" : ""}${v}%</span>`);
    return `
      <a class="ext-card" href="${ext.url}" target="_blank" rel="noopener"><span><b>看${esc(c.name)}的完整財報</b><br><small>${ext.site} · 另開新分頁</small></span><span>↗</span></a>
      <div class="sec-title">每股數字 <small>近四季合計 · 單位：${u}</small></div>
      <div class="kpis">
        ${kpi("每股盈餘（EPS）", f.epsTTM != null ? `${f.epsTTM}<small>${u}</small>` : "—", yo(f.epsYoY) || "近四季加總")}
        ${kpi("每股淨值", f.bvps != null ? `${f.bvps}<small>${u}</small>` : "—", "資產扣掉負債，平均每股")}
      </div>
      <div class="sec-title">營收 <small>每季 · ${f.unit}</small></div>
      <div class="kpis">${kpi("近四季營收", fmtYi(f.revTTM, u), yo(f.revYoY))}${kpi("最新一季", fmtYi(f.rev[f.rev.length - 1], u), f.q[f.q.length - 1])}</div>
      <div class="chart-box"><canvas id="cRev"></canvas></div>
      <div class="sec-title">獲利能力</div>
      <div class="kpis">
        ${kpi("營業利益率", f.om.at(-1) != null ? `${f.om.at(-1)}<small>%</small>` : "—", "本業賺的 ÷ 營收")}
        ${kpi("淨利率", f.nm.at(-1) != null ? `${f.nm.at(-1)}<small>%</small>` : "—", `每 100 ${u}營收賺多少`)}
        ${kpi("ROE 股東權益報酬率", f.roe != null ? `${f.roe}<small>%</small>` : "—", "近四季淨利 ÷ 股東權益")}
        ${kpi("負債比", f.debt != null ? `${f.debt}<small>%</small>` : "—", "負債 ÷ 總資產")}
      </div>
      <div class="toggle-row" id="metricRow">
        ${[["gm", "毛利率"], ["om", "營業利益率"], ["nm", "淨利率"], ["eps", "EPS"]].map(([k, n]) => `<button data-metric="${k}" class="${st.metric === k ? "on" : ""}">${n}</button>`).join("")}
      </div>
      <div class="chart-box"><canvas id="cMargin"></canvas></div>
      <div class="sec-title">現金流 <small>近四季合計</small></div>
      <div class="kpis">${kpi("營業現金流", fmtYi(f.ocfTTM, u), "本業實際收進來的現金")}${kpi("自由現金流", fmtYi(f.fcfTTM, u), "營業現金流 − 資本支出")}</div>
      <div class="chart-box"><canvas id="cCash"></canvas></div>
      <div class="sec-title">估值 <small>用 ${esc(MARKETS[c.market].data.asof)} 收盤價</small></div>
      <div class="kpis">${kpi("本益比", c.pe ?? "—", "股價 ÷ 近四季 EPS")}${kpi("股價淨值比", c.pb ?? "—", "股價 ÷ 每股淨值")}
        ${kpi("最新收盤", fmtPrice(c.price), `${esc(MARKETS[c.market].data.asof)}`)}${kpi("近兩年漲跌", retTxt(c, 2), "收盤價相比兩年前")}</div>
      <div class="src">資料來源：${c.market === "tw" ? "FinMind（公開資訊觀測站季報）、TWSE OpenAPI" : "SEC EDGAR（10-Q／10-K）、Nasdaq"}。金融業沒有毛利率，部分欄位會顯示「—」。數字為自動計算，可能有誤差，請以公司公告為準；本頁不構成投資建議。<button class="link-btn" data-disclaimer>免責聲明</button></div>`;
  }

  function pxSlice(c, years) {
    const p = c.px;
    if (!p || !p.d.length) return null;
    const last = new Date(p.d[p.d.length - 1]);
    const from = new Date(last); from.setMonth(from.getMonth() - Math.round(years * 12));
    const fs = from.toISOString().slice(0, 10);
    const i = Math.max(0, p.d.findIndex((d) => d >= fs));
    return { d: p.d.slice(i), c: p.c.slice(i), full: i > 0 || p.d[0] <= fs };
  }
  function retTxt(c, years) {
    const s = pxSlice(c, years);
    if (!s || s.c.length < 2) return "—";
    const r = (s.c[s.c.length - 1] / s.c[0] - 1) * 100;
    return `<span class="${cls(r)}">${r > 0 ? "+" : ""}${r.toFixed(1)}<small>%</small></span>`;
  }

  function chartOpts({ indexAxis = "x", yFmt, xTitle, onClick, legend = false } = {}) {
    const grid = css("--line"), tick = css("--muted");
    return {
      responsive: true, maintainAspectRatio: false, indexAxis, animation: { duration: 400 },
      onClick, plugins: { legend: { display: legend, labels: { color: tick, boxWidth: 10, font: { size: 11 } } },
        tooltip: { callbacks: yFmt ? { label: (ctx) => `${ctx.dataset.label ? ctx.dataset.label + "：" : ""}${yFmt(ctx.parsed[indexAxis === "y" ? "x" : "y"])}` } : {} } },
      scales: {
        x: { grid: { color: indexAxis === "y" ? grid : "transparent" }, ticks: { color: tick, font: { size: 10 }, maxRotation: 0, autoSkip: true }, ...(xTitle ? { title: { display: true, text: xTitle, color: tick, font: { size: 10 } } } : {}) },
        y: { grid: { color: indexAxis === "y" ? "transparent" : grid }, ticks: { color: tick, font: { size: indexAxis === "y" ? 11 : 10 }, ...(yFmt && indexAxis !== "y" ? { callback: (v) => yFmt(v) } : {}) } },
      },
    };
  }

  function drawFin(c) {
    const f = c.fin;
    if (!f || !f.q?.length) return;
    const blue = css("--blue"), orange = css("--orange"), gold = css("--gold");
    const u = f.unit, n = f.rev.length;
    charts.push(new Chart($("#cRev"), {
      type: "bar",
      data: { labels: f.q, datasets: [{ label: "營收", data: f.rev, backgroundColor: f.rev.map((_, i) => (i === n - 1 ? gold : blue)), borderRadius: 3 }] },
      options: chartOpts({ yFmt: (v) => `${Math.round(v).toLocaleString()} ${u}` }),
    }));
    const drawMetric = () => {
      const key = st.metric, isEps = key === "eps";
      const label = { gm: "毛利率", om: "營業利益率", nm: "淨利率", eps: "EPS" }[key];
      const ch = new Chart($("#cMargin"), {
        type: "line",
        data: { labels: f.q, datasets: [{ label, data: f[key], borderColor: blue, backgroundColor: blue, tension: 0.3, pointRadius: f.q.map((_, i) => (i === n - 1 ? 5 : 2.5)), pointBackgroundColor: f.q.map((_, i) => (i === n - 1 ? gold : blue)), spanGaps: true }] },
        options: chartOpts({ yFmt: (v) => (isEps ? v.toFixed(2) : `${v.toFixed(1)}%`) }),
      });
      charts.push(ch);
      return ch;
    };
    let mChart = drawMetric();
    $("#metricRow").addEventListener("click", (e) => {
      const b = e.target.closest("[data-metric]");
      if (!b) return;
      st.metric = b.dataset.metric;
      document.querySelectorAll("#metricRow button").forEach((x) => x.classList.toggle("on", x === b));
      charts.splice(charts.indexOf(mChart), 1); mChart.destroy();
      mChart = drawMetric();
    });
    charts.push(new Chart($("#cCash"), {
      type: "bar",
      data: { labels: f.q, datasets: [
        { label: "營業現金流", data: f.ocf, backgroundColor: blue, borderRadius: 2 },
        { label: "自由現金流", data: f.fcf, backgroundColor: orange, borderRadius: 2 },
      ] },
      options: chartOpts({ legend: true, yFmt: (v) => `${Math.round(v).toLocaleString()} ${u}` }),
    }));
  }

  function tabPx(c) {
    const s = pxSlice(c, st.pxRange);
    if (!s || s.c.length < 2) return `<div class="empty">沒有股價歷史資料。</div>`;
    const hi = Math.max(...s.c), lo = Math.min(...s.c), last = s.c[s.c.length - 1];
    const kpi = (k, v, h) => `<div class="kpi"><div class="k">${k}</div><div class="v">${v}</div><div class="h">${h}</div></div>`;
    const label = { 0.5: "近半年", 1: "近一年", 2: "近兩年" }[st.pxRange];
    return `<div class="sec-title">${label}股價 <small>${esc(s.d[0])} ～ ${esc(s.d[s.d.length - 1])}</small></div>
      <div class="toggle-row" id="rangeRow">${[[0.5, "半年"], [1, "1 年"], [2, "2 年"]].map(([k, n]) => `<button data-range="${k}" class="${st.pxRange === k ? "on" : ""}">${n}</button>`).join("")}</div>
      <div class="chart-box" style="height:260px"><canvas id="cPx"></canvas></div>
      <div class="kpis" style="margin-top:12px">
        ${kpi("近一年漲跌", retTxt(c, 1), "收盤價相比一年前")}
        ${kpi("近兩年漲跌", retTxt(c, 2), pxSlice(c, 2)?.full ? "收盤價相比兩年前" : "上市未滿兩年，從上市日起算")}
        ${kpi(`${label}最高`, fmtPrice(hi), `距高點 ${((last / hi - 1) * 100).toFixed(1)}%`)}
        ${kpi(`${label}最低`, fmtPrice(lo), "收盤價")}
      </div>
      <div class="src">資料來源：${c.market === "tw" ? "FinMind（證交所日成交資料）" : "Nasdaq 歷史行情"}，收盤價未還原除權息。過去表現不代表未來結果。<button class="link-btn" data-disclaimer>免責聲明</button></div>`;
  }
  function drawPx(c) {
    const s = pxSlice(c, st.pxRange);
    if (!s || s.c.length < 2) return;
    const up = s.c[s.c.length - 1] >= s.c[0];
    const col = up ? css("--up") : css("--down");
    const ctx = $("#cPx").getContext("2d");
    const g = ctx.createLinearGradient(0, 0, 0, 260);
    g.addColorStop(0, col + "55"); g.addColorStop(1, col + "00");
    charts.push(new Chart(ctx, {
      type: "line",
      data: { labels: s.d, datasets: [{ data: s.c, borderColor: col, backgroundColor: g, fill: true, pointRadius: 0, borderWidth: 1.8, tension: 0.15 }] },
      options: { ...chartOpts({ yFmt: (v) => fmtPrice(v) }), interaction: { mode: "index", intersect: false } },
    }));
  }

  // ── 手機版分頁 ──
  function setMView(v) {
    document.body.classList.toggle("m-list", v === "list");
    document.querySelectorAll("[data-mview]").forEach((b) => b.classList.toggle("on", b.dataset.mview === v));
  }

  // ── 手動更新：重新抓伺服器上最新的資料檔，不用重新整理整頁 ──
  function lastUpdated() {
    const t = [D.tw?.updated, D.us?.updated].filter(Boolean).sort().pop();
    return t ? t.slice(5).replace("-", "/") : "";
  }
  function toast(msg) {
    const el = $("#toast");
    el.textContent = msg; el.classList.add("show");
    clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove("show"), 2800);
  }
  function loadScript(src) {
    return new Promise((res, rej) => {
      const sc = document.createElement("script");
      sc.src = src; sc.onload = () => { sc.remove(); res(); }; sc.onerror = () => { sc.remove(); rej(new Error(src)); };
      document.head.appendChild(sc);
    });
  }
  async function reloadData() {
    const btn = $("#btnRefresh");
    if (btn.disabled) return;
    const before = lastUpdated();
    btn.disabled = true; btn.classList.add("spin");
    try {
      const t = Date.now();
      await Promise.all(["chains", "tw", "us"].map((n) => loadScript(`data/${n}.js?t=${t}`)));
      D = window.MAP_DATA || D; CHAINS = D.chains || CHAINS;
      MARKETS.tw.data = D.tw; MARKETS.us.data = D.us;
      indexData();
      renderSide(); renderMarkers();
      if (st.sel && byId[st.sel]) { drawLinks(byId[st.sel], false); renderPanel(); }
      else if (st.sel) deselect();
      else renderOverview();
      const now = lastUpdated();
      toast(now && now !== before ? `已載入最新資料（更新於 ${now}）` : `已經是最新資料（更新於 ${now || "—"}），每天 07:00、18:00 自動更新`);
    } catch (e) {
      toast("更新失敗，請檢查網路後再試一次");
    } finally {
      btn.disabled = false; btn.classList.remove("spin");
    }
  }

  // ── 動作 ──
  function setMarket(mk, keepSel = false) {
    if (!MARKETS[mk]?.data) return;
    st.market = mk; st.sector = "全部";
    if (!keepSel) st.sel = null;
    document.querySelectorAll("[data-market]").forEach((b) => b.classList.toggle("on", b.dataset.market === mk));
    clearLinks();
    renderSide(); renderMarkers();
    if (!keepSel) { if (map) goHome(); renderOverview(); }
  }

  function select(id) {
    const c = byId[id];
    if (!c) return;
    hideHover();
    if (c.market !== st.market) setMarket(c.market, true);
    if (st.sector !== "全部" && c.sector !== st.sector) { st.sector = "全部"; renderSide(); renderMarkers(); }
    st.sel = id;
    renderList(); drawLinks(c); renderPanel();
    if (isMobile()) { setMView("panel"); window.scrollTo({ top: 0, behavior: "smooth" }); }
    const row = document.querySelector(`.row[data-id="${CSS.escape(id)}"]`);
    if (row) row.scrollIntoView({ block: "nearest" });
  }
  function deselect() { st.sel = null; clearLinks(); renderList(); renderOverview(); goHome(); }

  // ── 事件 ──
  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-market],[data-sector],[data-sort],[data-id],[data-tab],[data-ref],[data-lat],[data-theme-set],[data-range],[data-mview],#closeSel");
    if (!t) return;
    if (t.dataset.mview) return setMView(t.dataset.mview);
    if (t.id === "closeSel") return deselect();
    if (t.dataset.themeSet) return applyTheme(t.dataset.themeSet);
    if (t.dataset.market) return setMarket(t.dataset.market);
    if (t.dataset.sector) { st.sector = t.dataset.sector; st.sel = null; clearLinks(); renderSide(); renderMarkers(); renderOverview(); return; }
    if (t.dataset.sort) { st.sort = t.dataset.sort; document.querySelectorAll("[data-sort]").forEach((b) => b.classList.toggle("on", b === t)); return renderList(); }
    if (t.dataset.tab) { st.tab = t.dataset.tab; document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("on", b === t)); return renderTab(byId[st.sel]); }
    if (t.dataset.range) { st.pxRange = +t.dataset.range; return renderTab(byId[st.sel]); }
    if (t.dataset.ref) return select(t.dataset.ref);
    if (t.dataset.id) return select(t.dataset.id);
    if (t.dataset.lat) {
      const c = byId[st.sel];
      map.flyTo({ center: [wrapLng(+t.dataset.lng, c ? c.lng : 0), +t.dataset.lat], zoom: 5, duration: 900 });
      if (isMobile()) window.scrollTo({ top: 0, behavior: "smooth" });
    }
  });
  $("#btnAll").onclick = deselect;
  $("#btnRefresh").onclick = reloadData;
  matchMedia("(max-width: 900px)").addEventListener("change", () => setTimeout(() => map && map.resize(), 50));
  $("#btnHome").onclick = goHome;
  $("#btnProj").onclick = () => setGlobe(!st.globe);
  $("#btnGlobal").onclick = () => {
    if (st.sel) focusLinks(byId[st.sel]);
    else map.flyTo({ center: MARKETS[st.market].globalCenter, zoom: st.globe ? 1.8 : 1, duration: 1100 });
  };

  // 搜尋（台美一起）
  const sInput = $("#search"), sRes = $("#searchResults");
  let sHits = [], sIdx = 0;
  function doSearch() {
    const q = sInput.value.trim().toLowerCase();
    if (!q) { sRes.classList.remove("show"); return; }
    sHits = Object.values(byId).filter((c) => c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q) || (c.full || "").toLowerCase().includes(q) || (c.sub || "").toLowerCase().includes(q)).slice(0, 12);
    sIdx = 0;
    sRes.innerHTML = sHits.length ? sHits.map((c, i) => `<button class="${i === 0 ? "active" : ""}" data-pick="${esc(c.id)}"><span class="tag ${c.market}">${c.market === "tw" ? "台股" : "美股"}</span><b>${esc(c.name)}</b><span class="num" style="color:var(--muted)">${esc(c.code)}</span><span style="margin-left:auto;color:var(--muted);font-size:12px">${esc(c.sub || "")} · 第 ${c.rank} 名</span></button>`).join("")
      : `<div style="padding:12px;color:var(--muted)">找不到「${esc(sInput.value)}」</div>`;
    sRes.classList.add("show");
  }
  sInput.addEventListener("input", doSearch);
  sInput.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      sIdx = Math.max(0, Math.min(sHits.length - 1, sIdx + (e.key === "ArrowDown" ? 1 : -1)));
      sRes.querySelectorAll("button").forEach((b, i) => b.classList.toggle("active", i === sIdx));
    } else if (e.key === "Enter" && sHits[sIdx]) { pick(sHits[sIdx].id); }
    else if (e.key === "Escape") { sRes.classList.remove("show"); sInput.blur(); }
  });
  sRes.addEventListener("click", (e) => { const b = e.target.closest("[data-pick]"); if (b) pick(b.dataset.pick); });
  document.addEventListener("click", (e) => { if (!e.target.closest(".search")) sRes.classList.remove("show"); });
  function pick(id) { sRes.classList.remove("show"); sInput.value = ""; select(id); }
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && document.activeElement !== sInput) { e.preventDefault(); sInput.focus(); }
    if (e.key === "Escape" && st.sel && document.activeElement !== sInput) deselect();
  });

  // ── 免責聲明 ──
  const modal = $("#disclaimer");
  function openDisclaimer() { modal.hidden = false; modal.querySelector(".notice-ok").focus(); }
  function closeDisclaimer() { modal.hidden = true; }
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-disclaimer]")) { e.preventDefault(); openDisclaimer(); }
    else if (e.target.closest("[data-close-modal]") || e.target === modal) closeDisclaimer();
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !modal.hidden) closeDisclaimer(); });
  if (store.get("noticeOk") !== "1") $("#notice").hidden = false;
  $("#noticeOk").onclick = () => { $("#notice").hidden = true; store.set("noticeOk", "1"); };

  // ── 啟動 ──
  if (!D.tw && !D.us) {
    $("#panel").innerHTML = `<div class="ov"><h2>還沒有資料</h2><p class="lead">請先在專案資料夾執行 <code>python3 scripts/update_data.py</code>。</p></div>`;
    return;
  }
  st.theme = store.get("theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  document.documentElement.dataset.theme = st.theme;
  document.querySelectorAll("[data-theme-set]").forEach((b) => b.classList.toggle("on", b.dataset.themeSet === st.theme));
  st.globe = store.get("globe") !== "0";
  $("#btnProj").textContent = st.globe ? "切換成平面地圖" : "切換成地球儀";
  initMap();
  setMarket(D.tw ? "tw" : "us");
})();
