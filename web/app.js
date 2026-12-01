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
      canvasContextAttributes: { preserveDrawingBuffer: true }, preserveDrawingBuffer: true,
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
    if (st.sel) drawLinks(byId[st.sel], pendingFocus);
    pendingFocus = false;
  }
  let pendingFocus = false;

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
    else if (st.sort === "yield") arr = [...arr].sort((a, b) => (b.div?.yield ?? -1) - (a.div?.yield ?? -1));
    $("#companyList").innerHTML = arr.map((c) => `
      <button class="row ${st.sel === c.id ? "on" : ""}" data-id="${esc(c.id)}">
        <span class="rk">${c.rank}</span>
        <span><span class="nm"><i class="dot" style="background:${M.sectors[c.sector] || "#888"}"></i><span>${esc(c.name)}</span></span>
          <span class="meta"><span class="num">${esc(c.code)}</span> · ${st.sort === "pe" ? `本益比 ${c.pe ?? "—"}` : st.sort === "yield" ? `殖利率 ${c.div?.yield != null ? c.div.yield + "%" : "—"}${c.div?.freq && c.div.yield ? " · " + c.div.freq : ""}` : esc(c.sub || c.sector)}</span></span>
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
      <button class="tool-card" data-calc-open=""><span class="ti">💰</span><span><b>存股試算</b><br><small>輸入想買的股票和金額，算每年、每月能領多少股利，順便看配息穩不穩</small></span><span class="go">開啟 →</span></button>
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
        <div class="p-sub"><span>總部：${esc(c.city)}</span>${c.pe ? `<span>本益比 ${c.pe}</span>` : ""}${c.pb ? `<span>股價淨值比 ${c.pb}</span>` : ""}${c.div?.yield ? `<span>殖利率 ${c.div.yield}%</span>` : ""}</div>
        <div class="p-actions"><button data-share>🔗 分享這家公司</button><button data-card class="ig-card-btn">產生 IG 圖卡</button></div>
      </div>
      <div class="p-desc">${esc(c.desc)}</div>
      <div class="tabs" id="tabs">
        ${[["links", "上下游"], ["sync", "連動"], ["chain", "產業架構"], ["fin", "財報"], ["div", "配息"], ["px", "股價"]].map(([k, n]) => `<button data-tab="${k}" class="${st.tab === k ? "on" : ""}">${n}</button>`).join("")}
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
    else if (st.tab === "div") { body.innerHTML = tabDiv(c); drawDiv(c); }
    else if (st.tab === "sync") { body.innerHTML = tabSync(c); drawSync(c); }
    else { body.innerHTML = tabPx(c); drawPx(c); }
    updateHash();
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
      ${f.flagged?.length || f.hidden?.length ? `<div class="data-warn">⚠ 資料檢查：${f.flagged?.length ? `${f.flagged.join("、")} 的數字與公司公布的月營收對不上，已從圖表與近四季合計排除。` : ""}${f.hidden?.length ? `${f.hidden.join("、")} 的營收基期異常（金融業常見），利潤率不顯示。` : ""}請以公司公告為準。</div>` : ""}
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

  // ── 瀏覽統計（GoatCounter；本機測試時它會自動略過） ──
  function track(path, title, event = false) {
    try {
      if (window.goatcounter && window.goatcounter.count) window.goatcounter.count({ path, title, event });
      else setTimeout(() => window.goatcounter?.count?.({ path, title, event }), 1500);
    } catch {}
  }

  // 公開的累計瀏覽次數（GoatCounter 後台要開啟「允許在網站顯示瀏覽次數」才讀得到，讀不到就不顯示）
  async function showViews() {
    if (!/github\.io$/.test(location.hostname)) return;
    try {
      // 用全站總數（含個股頁），並加 no-store：GoatCounter 回應帶 4 小時 Expires，不加的話瀏覽器會一直顯示舊數字
      const r = await fetch("https://aresmap.goatcounter.com/counter/TOTAL.json", { cache: "no-store" });
      if (!r.ok) return;
      const j = await r.json();
      if (j && j.count) { const el = $("#views"); el.textContent = `👀 累計瀏覽 ${j.count} 次`; el.hidden = false; }
    } catch {}
  }
  setTimeout(showViews, 1200);

  // ── 資料過期提醒：最後更新超過 3 天就提示 ──
  function checkStale() {
    const el = $("#staleBar");
    const t = [D.tw?.updated, D.us?.updated].filter(Boolean).sort().pop();
    if (!t) { el.hidden = true; return; }
    const days = (Date.now() - new Date(t.replace(" ", "T") + ":00+08:00").getTime()) / 864e5;
    el.hidden = days < 3;
    if (!el.hidden) el.innerHTML = `⚠ 資料最後更新於 ${esc(lastUpdated())}（${Math.floor(days)} 天前），數字可能不是最新`;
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
      renderSide(); renderMarkers(); checkStale();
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
    if (st.view === "heat") drawHeat();
    if (!keepSel) { if (map) goHome(); renderOverview(); updateHash(); }
  }

  function select(id) {
    if (!byId[id] && id.startsWith("us:") && !D.us) { ensureUS().then(() => byId[id] && select(id)); return; }
    const c = byId[id];
    if (!c) return;
    hideHover();
    if (c.market !== st.market) setMarket(c.market, true);
    if (st.sector !== "全部" && c.sector !== st.sector) { st.sector = "全部"; renderSide(); renderMarkers(); }
    st.sel = id;
    track(`/company/${id.replace(":", "-")}`, `${c.name}（${c.code}）`);
    if (st.view === "heat") setView("map");
    renderList(); drawLinks(c); renderPanel();
    if (isMobile()) { setMView("panel"); window.scrollTo({ top: 0, behavior: "smooth" }); }
    const row = document.querySelector(`.row[data-id="${CSS.escape(id)}"]`);
    if (row) row.scrollIntoView({ block: "nearest" });
  }
  function deselect() { st.sel = null; clearLinks(); renderList(); renderOverview(); goHome(); updateHash(); }

  // ── 事件 ──
  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-market],[data-sector],[data-sort],[data-id],[data-tab],[data-ref],[data-lat],[data-theme-set],[data-range],[data-mview],[data-share],[data-card],[data-view],[data-heat-range],#closeSel");
    if (!t) return;
    if (t.hasAttribute("data-share")) return shareCompany(byId[st.sel]);
    if (t.hasAttribute("data-card")) return makeCompanyCard(byId[st.sel]);
    if (t.dataset.view) return setView(t.dataset.view);
    if (t.dataset.heatRange) { st.heatRange = t.dataset.heatRange; document.querySelectorAll("[data-heat-range]").forEach((b) => b.classList.toggle("on", b === t)); return drawHeat(); }
    if (t.dataset.mview) return setMView(t.dataset.mview);
    if (t.id === "closeSel") return deselect();
    if (t.dataset.themeSet) return applyTheme(t.dataset.themeSet);
    if (t.dataset.market) return switchMarket(t.dataset.market);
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
    if (e.key === "Escape" && st.sel && document.activeElement !== sInput && $("#calcModal").hidden && $("#cardModal").hidden) deselect();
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

  // ════════════════ 配息 ════════════════
  function totalReturn(c, years = 1) {
    const s_ = pxSlice(c, years);
    if (!s_ || s_.c.length < 2) return null;
    const start = s_.d[0], p0 = s_.c[0], p1 = s_.c[s_.c.length - 1];
    const divs = (c.div?.events || []).filter((e) => e.ex > start && e.ex <= s_.d[s_.d.length - 1]).reduce((a, e) => a + e.amt, 0);
    return { price: (p1 / p0 - 1) * 100, div: (divs / p0) * 100, total: ((p1 + divs) / p0 - 1) * 100 };
  }
  function tabDiv(c) {
    const v = c.div;
    const u = cur(c);
    if (!v || !v.events?.length) return `<div class="empty">這家公司近幾年沒有配發現金股利，或資料來源沒有提供。</div>`;
    const kpi = (k, val, h) => `<div class="kpi"><div class="k">${k}</div><div class="v">${val}</div><div class="h">${h}</div></div>`;
    const tr = totalReturn(c, 1);
    const sign = (x) => (x > 0 ? "+" : "") + x.toFixed(1);
    const recent = [...v.events].reverse().slice(0, 8);
    return `
      <button class="tool-card" data-calc-open="${esc(c.id)}"><span class="ti">💰</span><span><b>把${esc(c.name)}加入存股試算</b><br><small>算投入多少錢、每年每月能領多少</small></span><span class="go">試算 →</span></button>
      <div class="sec-title">現金配息 <small>${v.approx ? "依 SEC 財報季別推估" : c.market === "tw" ? "公開資訊觀測站" : "Nasdaq 配息紀錄"}</small></div>
      ${v.next ? `<div class="next-div">📅 下次除息 <b>${esc(v.next.ex)}</b>・每股 <b>${v.next.amt}</b> ${u}${v.next.pay ? `・${esc(v.next.pay)} 發放` : ""}</div>` : ""}
      <div class="kpis">
        ${kpi("現金殖利率", v.yield != null ? `${v.yield}<small>%</small>` : "—", "近一年配息 ÷ 股價")}
        ${kpi("預估殖利率", v.fwdYield != null ? `${v.fwdYield}<small>%</small>` : "—", "最近一次配息 × 年配次數")}
        ${kpi("配息頻率", esc(v.freq) + (v.approx ? "<small>（推估）</small>" : ""), `近一年配 ${v.ttm} ${u}`)}
        ${kpi("連續配息", v.approx ? "—" : `${v.streak}${v.streakPlus ? "+" : ""}<small>年</small>`, v.approx ? "財報資料不完整，不顯示" : v.streakPlus ? "資料期間內每年都有配" : "以完整年度計算")}
        ${kpi("配發率", v.payout != null ? `${v.payout}<small>%</small>` : "—", "配息 ÷ 近四季 EPS")}
        ${kpi("5 年配息成長", v.cagr5 != null ? `${v.cagr5}<small>%／年</small>` : "—", "年複合成長率")}
      </div>
      ${v.hasSpecial ? `<div class="chain-note">⚠ 近一年含特別股利（一次性），所以殖利率偏高；預估殖利率已排除。</div>` : ""}
      <div class="sec-title">每年配息 <small>${u}／股</small></div>
      <div class="chart-box"><canvas id="cDiv"></canvas></div>
      ${tr ? `<div class="sec-title">近一年總報酬 <small>股價漲跌＋配息</small></div>
      <div class="tr-bar">
        <div><span>股價漲跌</span><b class="${cls(tr.price)}">${sign(tr.price)}%</b></div>
        <div><span>＋ 配息</span><b class="up">+${tr.div.toFixed(1)}%</b></div>
        <div class="tot"><span>＝ 總報酬</span><b class="${cls(tr.total)}">${sign(tr.total)}%</b></div>
      </div>
      <div class="edu">💡 配息不等於賺錢：股價跌的時候，領到的配息可能還補不回來。評估任何配息型資產（個股、ETF、月配息基金）都要看「總報酬」，也要留意配息是不是來自本金。</div>` : ""}
      <div class="sec-title">最近配息紀錄</div>
      <table class="div-table"><thead><tr><th>${v.approx ? "財報季底" : "除息日"}</th><th>每股配息</th><th>發放日</th></tr></thead><tbody>
        ${recent.map((e) => `<tr><td>${esc(e.ex)}${e.ex > new Date().toISOString().slice(0, 10) ? ' <span class="tag">即將除息</span>' : ""}</td><td class="num">${e.amt}${e.special ? ' <span class="tag">特別股利</span>' : ""}</td><td>${esc(e.pay || "—")}</td></tr>`).join("")}
      </tbody></table>
      <div class="src">配息為現金股利，未含股票股利；${c.market === "us" ? "美股配息需扣 30% 預扣稅。" : ""}過去配息不代表未來一定會配。<button class="link-btn" data-disclaimer>免責聲明</button></div>`;
  }
  function drawDiv(c) {
    const v = c.div;
    if (!v || !v.events?.length || !$("#cDiv")) return;
    const gold = css("--gold"), blue = css("--blue");
    // 開頭沒有資料的年份（多半是資料缺漏）不畫
    const first = v.perYear.findIndex((x) => x > 0);
    const years = first > 0 ? v.years.slice(first) : v.years, perYear = first > 0 ? v.perYear.slice(first) : v.perYear;
    charts.push(new Chart($("#cDiv"), {
      type: "bar",
      data: { labels: years.map(String), datasets: [{ label: "每年配息", data: perYear, backgroundColor: years.map((_, i) => (i === years.length - 1 ? gold : blue)), borderRadius: 3 }] },
      options: chartOpts({ yFmt: (x) => x.toFixed(2) }),
    }));
  }

  // ════════════════ 供應鏈連動 ════════════════
  st.syncRange = "m";
  const SYNC_CHART_MONTHS = { d: 1, w: 1, m: 3, y: null };  // null = 今年以來
  // 上下游：自己登記的連線 + 別家把自己登記成客戶／供應商（反向）
  function partners(c) {
    const sup = new Map(), cus = new Map();
    for (const l of c.links) {
      const t = l.ref && byId[l.ref];
      if (!t || t === c) continue;
      if (l.role === "supplier") sup.set(t.id, { c: t, note: l.note });
      else if (l.role === "customer") cus.set(t.id, { c: t, note: l.note });
    }
    for (const x of Object.values(byId)) {
      if (x === c) continue;
      for (const l of x.links) {
        if (l.ref !== c.id) continue;
        if (l.role === "customer" && !sup.has(x.id)) sup.set(x.id, { c: x, note: l.note });
        else if (l.role === "supplier" && !cus.has(x.id)) cus.set(x.id, { c: x, note: l.note });
      }
    }
    return { sup: [...sup.values()], cus: [...cus.values()] };
  }
  // 最新一季營收比去年同季
  function qRevYoY(c) {
    const f = c.fin;
    if (!f?.rev || f.rev.length < 5) return null;
    const a = f.rev.at(-1), b = f.rev.at(-5);
    if (a == null || !b || (f.flagged || []).includes(f.q.at(-1))) return null;
    return (a / b - 1) * 100;
  }
  // 週報酬相關係數（台美收盤時間不同，用「週」對齊比日更合理）
  function weekly(c) {
    const p = c.px, m = new Map();
    if (!p) return m;
    const from = new Date(p.d.at(-1)); from.setFullYear(from.getFullYear() - 1);
    const fs = from.toISOString().slice(0, 10);
    for (let i = 0; i < p.d.length; i++) {
      if (p.d[i] < fs) continue;
      const d = new Date(p.d[i] + "T00:00:00Z");
      d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));  // 該週週一
      m.set(d.toISOString().slice(0, 10), p.c[i]);
    }
    return m;
  }
  const weeklyCache = new WeakMap();
  function corr(a, b) {
    if (!weeklyCache.has(a)) weeklyCache.set(a, weekly(a));
    if (!weeklyCache.has(b)) weeklyCache.set(b, weekly(b));
    const A = weeklyCache.get(a), B = weeklyCache.get(b);
    const keys = [...A.keys()].filter((k) => B.has(k)).sort();
    const x = [], y = [];
    for (let i = 1; i < keys.length; i++) {
      x.push(A.get(keys[i]) / A.get(keys[i - 1]) - 1);
      y.push(B.get(keys[i]) / B.get(keys[i - 1]) - 1);
    }
    if (x.length < 20) return null;
    const mx = x.reduce((s, v) => s + v, 0) / x.length, my = y.reduce((s, v) => s + v, 0) / y.length;
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < x.length; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; }
    return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
  }
  const corrTag = (r) => r == null ? `<span class="sy-c">—</span>` : `<span class="sy-c ${r >= 0.6 ? "hi" : r >= 0.3 ? "md" : "lo"}" title="近一年週報酬相關係數 ${r.toFixed(2)}">${r >= 0.6 ? "高" : r >= 0.3 ? "中" : "低"} ${r.toFixed(2)}</span>`;
  const avg = (arr) => { const v = arr.filter((x) => x != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
  const sgn = (v, d = 1) => (v == null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(d)}%`);

  function tabSync(c) {
    if (!D.us) { ensureUS(); return `<div class="empty">正在載入美股資料，才能比對台美上下游…</div>`; }
    const { sup, cus } = partners(c);
    if (!sup.length && !cus.length) return `<div class="empty">資料集裡還沒有和${esc(c.name)}直接往來的公司（只比對台股前 50、美股前 100）。<br>可以到「上下游」分頁看完整連線。</div>`;
    const r = st.syncRange, rn = RANGE_NAME[r];
    const me = periodReturn(c, r);
    const sAvg = avg(sup.map((p) => periodReturn(p.c, r))), cAvg = avg(cus.map((p) => periodReturn(p.c, r)));
    const box = (label, v, n, cl = "") => `<div class="${cl}"><span>${label}</span><b class="${cls(v)}">${sgn(v)}</b>${n != null ? `<small>${n} 家平均</small>` : ""}</div>`;
    let insight = "";
    if (me != null && (sAvg != null || cAvg != null)) {
      const parts = [];
      if (sAvg != null) parts.push(`上游${sAvg > me + 2 ? "漲得比它多" : sAvg < me - 2 ? "表現落後它" : "和它差不多"}`);
      if (cAvg != null) parts.push(`下游${cAvg > me + 2 ? "漲得比它多" : cAvg < me - 2 ? "表現落後它" : "和它差不多"}`);
      insight = `<div class="edu">📊 ${rn}，${esc(c.name)} ${sgn(me)}；${parts.join("、")}（差距超過 2 個百分點才算明顯）。</div>`;
    }
    const rows = (list) => list
      .map((p) => ({ ...p, r: periodReturn(p.c, r), y: qRevYoY(p.c), k: corr(c, p.c) }))
      .sort((a, b) => (b.r ?? -1e9) - (a.r ?? -1e9))
      .map((p) => `<button class="sy-row" data-ref="${esc(p.c.id)}">
          <span class="sy-n"><span class="tag ${p.c.market}">${p.c.market === "tw" ? "台" : "美"}</span><b>${esc(p.c.name)}</b><small>${esc(p.note || p.c.sub || "")}</small></span>
          <span class="num ${cls(p.r)}">${sgn(p.r)}</span>
          <span class="num ${cls(p.y)}">${sgn(p.y, 0)}</span>
          ${corrTag(p.k)}
        </button>`).join("");
    const head = `<div class="sy-head"><span>公司</span><span>${rn}</span><span>季營收年增</span><span>連動度</span></div>`;
    const chartLbl = SYNC_CHART_MONTHS[r] ? `近 ${SYNC_CHART_MONTHS[r]} 個月` : "今年以來";
    return `<div class="sec-title">供應鏈連動 <small>比對資料集內 ${sup.length + cus.length} 家上下游</small></div>
      <div class="toggle-row" id="syncRow">${Object.entries(RANGE_NAME).map(([k, n]) => `<button data-sync-range="${k}" class="${r === k ? "on" : ""}">${n}</button>`).join("")}</div>
      <div class="tr-bar sy-bar">${box("上游供應商", sAvg, sup.length || null)}${box(esc(c.name), me, null, "tot")}${box("下游客戶", cAvg, cus.length || null)}</div>
      ${insight}
      <div class="sec-title">走勢比較 <small>${chartLbl} · 起點＝100</small></div>
      <div class="chart-box" style="height:230px"><canvas id="cSync"></canvas></div>
      ${sup.length ? `<div class="sec-title"><span><i class="ln blue"></i> 上游供應商（${sup.length}）</span></div>${head}${rows(sup)}` : ""}
      ${cus.length ? `<div class="sec-title"><span><i class="ln orange"></i> 下游客戶（${cus.length}）</span></div>${head}${rows(cus)}` : ""}
      <div class="src">連動度＝近一年「週」報酬的相關係數（1 代表完全同漲同跌，0 代表沒關係）；台美收盤時間不同，所以用週對齊。季營收年增＝最新一季營收比去年同季。上下游包含對方把${esc(c.name)}列為客戶或供應商的反向連線，只計入台股前 50、美股前 100。漲跌為股價、未含配息，過去表現不代表未來結果。<button class="link-btn" data-disclaimer>免責聲明</button></div>`;
  }
  function drawSync(c) {
    if (!$("#cSync")) return;
    const p = c.px;
    if (!p || p.c.length < 2) return;
    const mo = SYNC_CHART_MONTHS[st.syncRange];
    let fs;
    if (mo) { const f = new Date(p.d.at(-1)); f.setMonth(f.getMonth() - mo); fs = f.toISOString().slice(0, 10); }
    else fs = `${p.d.at(-1).slice(0, 4)}-01-01`;
    const i0 = Math.max(0, p.d.findIndex((d) => d >= fs));
    const dates = p.d.slice(i0);
    // 把別家股價對到自己的交易日（沒交易那天沿用前一天收盤）再換算成起點 100
    const rebase = (x) => {
      const q = x.px;
      if (!q || !q.d.length) return null;
      let j = 0, last = null;
      const out = dates.map((d) => { while (j < q.d.length && q.d[j] <= d) last = q.c[j++]; return last; });
      const b = out.find((v) => v != null);
      return b ? out.map((v) => (v == null ? null : (v / b) * 100)) : null;
    };
    const basket = (list) => {
      const ser = list.map((pp) => rebase(pp.c)).filter(Boolean);
      if (!ser.length) return null;
      return dates.map((_, k) => avg(ser.map((s) => s[k])));
    };
    const { sup, cus } = partners(c);
    const ds = [{ label: c.name, data: rebase(c), borderColor: css("--gold"), borderWidth: 2.6 }];
    const sb = basket(sup), cb = basket(cus);
    if (sb) ds.push({ label: `上游平均（${sup.length}）`, data: sb, borderColor: css("--blue"), borderWidth: 1.6 });
    if (cb) ds.push({ label: `下游平均（${cus.length}）`, data: cb, borderColor: css("--orange"), borderWidth: 1.6 });
    ds.forEach((d) => Object.assign(d, { pointRadius: 0, tension: 0.15, spanGaps: true, backgroundColor: d.borderColor }));
    charts.push(new Chart($("#cSync"), {
      type: "line",
      data: { labels: dates, datasets: ds },
      options: { ...chartOpts({ legend: true, yFmt: (v) => v.toFixed(1) }), interaction: { mode: "index", intersect: false } },
    }));
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-sync-range]");
    if (!b || !st.sel) return;
    st.syncRange = b.dataset.syncRange;
    renderTab(byId[st.sel]);
  });

  // ════════════════ 存股試算 ════════════════
  const calc = { items: [], fx: 32, basis: "ttm", tax: true, bt: 1, reinvest: false, mode: "lump", dcaAmt: 10000 };
  const BT_NAME = { 0.5: "半年前", 1: "一年前", 2: "兩年前", 3: "三年前", 5: "五年前", 10: "十年前" };
  // 回測：照實際持股模擬（台股股票股利會讓股數變多；可選股利再投入）。
  // 單筆：兩年內用日線，更久用十年月線；定期定額：一律用月線，每月月底扣款買進（可買零股）。
  // 回傳的金額都以「單位」表示：單筆 1 單位＝投入金額；定期定額 1 單位＝每月扣款金額
  function backtest(c, years, reinvest, dca) {
    let d, cl, full;
    if (!dca && years <= 2) {
      const s_ = pxSlice(c, years);
      if (!s_ || s_.c.length < 2) return null;
      d = s_.d; cl = s_.c; full = s_.full;
    } else {
      const m = c.pxm;
      if (!m || m.c.length < 2) return null;
      let [y, mo] = m.s.split("-").map(Number);
      const ds = m.c.map(() => { const k = `${y}-${String(mo).padStart(2, "0")}-31`; if (mo === 12) { y++; mo = 1; } else mo++; return k; });
      ds[ds.length - 1] = c.px?.d.at(-1) || ds.at(-1);
      const n = Math.round(years * 12), i0 = Math.max(0, ds.length - 1 - n);
      full = ds.length - 1 >= n;
      d = ds.slice(i0); cl = m.c.slice(i0);
    }
    const start = d[0], end = d.at(-1), L = d.length;
    const evs = [...(c.div?.events || []).map((e) => ({ ex: e.ex, amt: e.amt })), ...(c.sdiv || []).map((e) => ({ ex: e.ex, f: e.f }))]
      .filter((e) => e.ex > start && e.ex <= end).sort((a, b) => (a.ex < b.ex ? -1 : 1));
    let sh = dca ? 0 : 1 / cl[0], inv = dca ? 0 : 1, divSum = 0, j = 0;
    const invPath = [];
    const path = d.map((dd, i) => {
      while (j < evs.length && evs[j].ex <= dd) {
        const e = evs[j++];
        if (e.f) sh *= e.f;
        else { const cash = sh * e.amt; divSum += cash; if (reinvest) sh += cash / cl[i]; }
      }
      if (dca && i < L - 1) { sh += 1 / cl[i]; inv += 1; }  // 最後一點是「現在」，只估值不扣款
      invPath.push(inv);
      return sh * cl[i] + (reinvest ? 0 : divSum);
    });
    const endV = path.at(-1);
    const yrs = (new Date(end) - new Date(dca || years > 2 ? start.slice(0, 7) + "-28" : start)) / 3.15576e10;
    const flows = dca ? d.map((_, i) => (i < L - 1 ? -1 : endV)) : null;
    return { inv, endV, div: divSum, cap: endV - inv - divSum, total: (endV / inv - 1) * 100,
      cagr: dca ? irr(flows) : yrs >= 0.95 ? (Math.pow(endV, 1 / yrs) - 1) * 100 : null,
      full, from: start.slice(0, 7), path, invPath, flows, dates: d };
  }
  // 每月現金流的內部報酬率（年化 %），二分法求解
  function irr(flows) {
    if (!flows || flows.length < 13) return null;
    const npv = (r) => flows.reduce((s, f, k) => s + f / Math.pow(1 + r, k), 0);
    let lo = -0.5, hi = 0.5;
    if (npv(lo) * npv(hi) > 0) return null;
    for (let k = 0; k < 80; k++) { const mid = (lo + hi) / 2; if (npv(lo) * npv(mid) <= 0) hi = mid; else lo = mid; }
    return (Math.pow(1 + (lo + hi) / 2, 12) - 1) * 100;
  }
  // 賣出成本估計：台股手續費 0.1425% + 證交稅 0.3%；美股複委託手續費約 0.1%（各券商不同）
  const SELL_COST = { tw: 0.001425 + 0.003, us: 0.001 };
  try { Object.assign(calc, JSON.parse(store.get("calc") || "{}")); } catch {}
  const saveCalc = () => store.set("calc", JSON.stringify(calc));
  const calcModal = $("#calcModal");
  const nt = (v) => Math.round(v).toLocaleString();
  function divStability(v) {
    if (!v || !v.events?.length) return { t: "沒配息", k: "lo", why: "近幾年沒有現金股利" };
    if (v.approx) return { t: "資料不足", k: "md", why: "配息由財報推估，歷史不完整" };
    const why = [];
    if (v.streak < 5 && !v.streakPlus) why.push(`連續配息只有 ${v.streak} 年`);
    if (v.cagr5 != null && v.cagr5 < 0) why.push("5 年配息在減少");
    if (v.payout == null || v.payout > 90) why.push(v.payout == null ? "配發率無法計算（可能虧損）" : `配發率 ${v.payout}% 偏高`);
    if (v.hasSpecial) why.push("近一年含一次性特別股利");
    return why.length === 0 ? { t: "穩定", k: "hi", why: "連續配息、配息沒有變少、配發率合理" }
      : why.length === 1 ? { t: "普通", k: "md", why: why[0] } : { t: "留意", k: "lo", why: why.join("、") };
  }
  function calcRows() {
    const today = new Date().toISOString().slice(0, 10);
    const yAgo = new Date(); yAgo.setFullYear(yAgo.getFullYear() - 1);
    const ya = yAgo.toISOString().slice(0, 10);
    return calc.items.map((it) => {
      const c = byId[it.id];
      if (!c) return null;
      const usd = c.currency === "USD";
      const pxTwd = (c.price || 0) * (usd ? calc.fx : 1);
      // 有填成本價＝已經持有：用成本價換算股數；沒填＝現在買進
      const costTwd = it.cost > 0 ? it.cost * (usd ? calc.fx : 1) : null;
      const buyPx = costTwd || pxTwd;
      const shares = buyPx ? (usd ? Math.floor((it.amt / buyPx) * 100) / 100 : Math.floor(it.amt / buyPx)) : 0;
      const gain = costTwd ? shares * (pxTwd - costTwd) : null;
      const sellFee = costTwd ? shares * pxTwd * SELL_COST[c.market] : 0;
      const v = c.div || {};
      const dps = (calc.basis === "fwd" ? v.fwd ?? v.ttm : v.ttm) || 0;
      const gross = shares * dps * (usd ? calc.fx : 1);
      const net = gross * (usd && calc.tax ? 0.7 : 1);
      // 依近一年實際配息的發放月份，排出每月現金流
      const months = Array(12).fill(0);
      const evs = (v.events || []).filter((e) => e.ex > ya && e.ex <= today && !e.special && !v.approx);
      const evSum = evs.reduce((s, e) => s + e.amt, 0);
      for (const e of evs) months[+(e.pay || e.ex).slice(5, 7) - 1] += evSum ? net * (e.amt / evSum) : 0;
      if (!evs.length && net) for (let m = 0; m < 12; m++) months[m] += net / 12;  // 沒有明確月份就平均攤
      const big = !usd && evs.some((e) => shares * e.amt >= 20000);
      const tr = backtest(c, calc.bt, calc.reinvest, calc.mode === "dca");
      return { it, c, usd, shares, dps, gross, net, months, guessMonths: !evs.length && net > 0, big, tr, stab: divStability(v), costTwd, pxTwd, gain, sellFee,
        yoc: costTwd && dps ? (dps * (usd ? calc.fx : 1) / costTwd) * 100 : null };
    }).filter(Boolean);
  }
  function renderCalc() {
    const rows = calcRows();
    const tot = rows.reduce((s, r) => s + r.it.amt, 0);
    const net = rows.reduce((s, r) => s + r.net, 0), gross = rows.reduce((s, r) => s + r.gross, 0);
    const months = Array(12).fill(0);
    rows.forEach((r) => r.months.forEach((v, i) => (months[i] += v)));
    const dca = calc.mode === "dca";
    const bt = rows.filter((r) => r.tr);
    // 每單位代表的金額：單筆＝該檔投入金額；定期定額＝每月總扣款依各檔投入金額比例分配
    const wSum = bt.reduce((s, r) => s + r.it.amt, 0) || 1;
    bt.forEach((r) => (r.base = dca ? calc.dcaAmt * (r.it.amt / wSum) : r.it.amt));
    const sumB = (f) => bt.reduce((s, r) => s + r.base * f(r.tr), 0);
    const btAmt = sumB((t) => t.inv), btPx = sumB((t) => t.cap), btDiv = sumB((t) => t.div), btEnd = sumB((t) => t.endV);
    const partial = bt.filter((r) => !r.tr.full);
    // 組合的路徑、投入、現金流都對齊到最新月份（上市較晚的前面補：單筆當現金、定期定額還沒開始扣）
    const L = bt.length ? Math.max(...bt.map((r) => r.tr.path.length)) : 0;
    const align = (key, pad) => Array.from({ length: L }, (_, k) => bt.reduce((s, r) => { const o = L - r.tr[key].length; return s + r.base * (k < o ? pad : r.tr[key][k - o]); }, 0));
    const pathOK = bt.length > 0 && (calc.bt > 2 || dca);
    const val = pathOK ? align("path", dca ? 0 : 1) : null, invest = pathOK ? align("invPath", dca ? 0 : 1) : null;
    const pathDates = pathOK ? bt.find((r) => r.tr.path.length === L).tr.dates : null;
    const btCagr = dca ? irr(align("flows", 0)) : calc.bt >= 1 && btAmt && btEnd > 0 && !partial.length ? (Math.pow(btEnd / btAmt, 1 / calc.bt) - 1) * 100 : null;
    const held = rows.filter((r) => r.gain != null);
    const gainSum = held.reduce((s, r) => s + r.gain, 0), feeSum = held.reduce((s, r) => s + r.sellFee, 0);
    const heldAmt = held.reduce((s, r) => s + r.it.amt, 0) || 1;
    const kpi = (k, val, h) => `<div class="kpi"><div class="k">${k}</div><div class="v">${val}</div><div class="h">${h}</div></div>`;
    calcLast = { rows, tot, net, months, dca, bt, btAmt, btEnd, btPx, btDiv, btCagr, partial, val, invest, pathDates };
    $("#calcBody").innerHTML = rows.length ? `
      <div class="calc-list">${rows.map((r) => `
        <div class="calc-row">
          <div class="cr-name"><button class="link-btn" data-calc-go="${esc(r.c.id)}"><span class="tag ${r.c.market}">${r.usd ? "美" : "台"}</span><b>${esc(r.c.name)}</b></button><span class="num">${esc(r.c.code)}</span>
            <span class="sy-c ${r.stab.k}" title="${esc(r.stab.why)}">${r.stab.t}</span></div>
          <div class="cr-ins">
            <label class="cr-amt">投入 <input type="number" min="0" step="1000" inputmode="numeric" value="${r.it.amt}" data-calc-amt="${esc(r.c.id)}"> 元</label>
            <label class="cr-amt">成本價 <input class="cost" type="number" min="0" step="any" inputmode="decimal" value="${r.it.cost || ""}" placeholder="現價 ${fmtPrice(r.c.price)}" data-calc-cost="${esc(r.c.id)}"> ${r.usd ? "美元" : "元"}</label>
          </div>
          <div class="cr-out">
            <span>約 <b class="num">${r.shares.toLocaleString()}</b> 股 · 每股配 ${r.dps ? `${r.dps} ${r.usd ? "美元" : "元"}` : "—"} · 殖利率 ${r.c.div?.[calc.basis === "fwd" ? "fwdYield" : "yield"] ?? "—"}%${r.yoc != null ? ` · 成本殖利率 ${r.yoc.toFixed(2)}%` : ""}</span>
            <span>每年約領 <b class="num up">${nt(r.net)}</b> 元${r.usd && calc.tax ? "（已扣 30%）" : ""}</span>
          </div>
          ${r.gain != null ? `<div class="cr-out cr-gain">
            <span>成本 ${fmtPrice(r.it.cost)} → 現價 ${fmtPrice(r.c.price)}（${sgn((r.pxTwd / r.costTwd - 1) * 100)}）</span>
            <span>資本利得 <b class="num ${cls(r.gain)}">${r.gain >= 0 ? "+" : "−"}${nt(Math.abs(r.gain))}</b> 元</span>
          </div>` : ""}
          <button class="cr-del" data-calc-del="${esc(r.c.id)}" title="移除">✕</button>
          <div class="cr-why">${esc(r.stab.why)}</div>
        </div>`).join("")}</div>
      <div class="kpis kpis3" style="margin-top:14px">
        ${kpi("投入總額", `${nt(tot)}<small>元</small>`, `${rows.length} 檔`)}
        ${kpi("每年股利", `${nt(net)}<small>元</small>`, calc.tax && rows.some((r) => r.usd) ? `稅前 ${nt(gross)} 元` : calc.basis === "fwd" ? "以預估配息計算" : "以近一年實配計算")}
        ${kpi("平均每月", `${nt(net / 12)}<small>元</small>`, `整體殖利率 ${tot ? ((net / tot) * 100).toFixed(2) : "—"}%`)}
      </div>
      ${held.length ? `<div class="sec-title">資本利得 <small>有填成本價的 ${held.length} 檔 · 以最新收盤價計算、尚未賣出</small></div>
      <div class="tr-bar">
        <div><span>帳面資本利得</span><b class="${cls(gainSum)}">${gainSum >= 0 ? "+" : "−"}${nt(Math.abs(gainSum))}</b></div>
        <div><span>− 賣出手續費／稅</span><b>−${nt(feeSum)}</b></div>
        <div class="tot"><span>＝ 現在賣出實拿（${sgn(((gainSum - feeSum) / heldAmt) * 100)}）</span><b class="${cls(gainSum - feeSum)}">${gainSum - feeSum >= 0 ? "+" : "−"}${nt(Math.abs(gainSum - feeSum))}</b></div>
      </div>
      <div class="chain-note">賣出成本以台股手續費 0.1425%＋證交稅 0.3%、美股手續費約 0.1% 估算（實際依券商折扣）。美股成本用目前匯率換算，沒有計入匯差。股票的資本利得目前在台灣免稅；美股賣出的利得屬於海外所得，金額大時要留意最低稅負制。</div>` : ""}
      <div class="sec-title">每月領多少 <small>依近一年各股的發放月份</small></div>
      <div class="chart-box" style="height:190px"><canvas id="cCalc"></canvas></div>
      ${rows.some((r) => r.guessMonths) ? `<div class="chain-note">部分股票沒有近一年的配息月份資料，先平均攤到 12 個月。</div>` : ""}
      ${bt.length ? `<div class="sec-title">${dca ? `如果${BT_NAME[calc.bt]}開始定期定額` : `如果${BT_NAME[calc.bt]}就買`} <small>${dca ? "每月月底扣款" : "同樣金額"} · 資本利得＋配息</small></div>
      <div class="toggle-row" style="margin-bottom:4px"><button data-calc-mode="lump" class="${dca ? "" : "on"}">單筆投入</button><button data-calc-mode="dca" class="${dca ? "on" : ""}">定期定額</button></div>
      ${dca ? `<label class="dca-amt">每月投入 <input id="calcDca" type="number" min="0" step="1000" inputmode="numeric" value="${calc.dcaAmt}"> 元 <small>${bt.length > 1 ? `依上面各檔的投入金額比例分配：${bt.map((r) => `${esc(r.c.name)} ${nt(r.base)}`).join("、")}` : ""}</small></label>` : ""}
      <div class="toggle-row" style="margin-bottom:4px;flex-wrap:wrap">${[0.5, 1, 2, 3, 5, 10].map((k) => `<button data-calc-bt="${k}" class="${k === calc.bt ? "on" : ""}">${BT_NAME[k]}</button>`).join("")}</div>
      <div class="toggle-row" style="margin-bottom:8px"><button data-calc-re="0" class="${calc.reinvest ? "" : "on"}">股利領現金</button><button data-calc-re="1" class="${calc.reinvest ? "on" : ""}">股利再投入</button></div>
      ${calc.bt > 2 || dca ? `<div class="chart-box" style="height:200px"><canvas id="cBt"></canvas></div>` : ""}
      ${dca ? `<div class="kpis kpis3" style="margin-bottom:8px">
        ${kpi("累計投入", `${nt(btAmt)}<small>元</small>`, `${Math.max(...bt.map((r) => r.tr.inv))} 個月`)}
        ${kpi("現在價值", `${nt(btEnd)}<small>元</small>`, calc.reinvest ? "股利已再投入" : "含領到的股利")}
        ${kpi("年化報酬", btCagr != null ? `${sgn(btCagr)}` : "—", btCagr != null ? "內部報酬率（IRR）" : "期間太短不計算")}
      </div>` : ""}
      <div class="tr-bar">
        <div><span>資本利得</span><b class="${cls(btPx)}">${btPx >= 0 ? "+" : "−"}${nt(Math.abs(btPx))}</b></div>
        <div><span>＋ ${calc.reinvest ? "配息（已再投入）" : "領到配息"}</span><b class="up">+${nt(btDiv)}</b></div>
        <div class="tot"><span>＝ 總損益（${sgn(((btPx + btDiv) / btAmt) * 100)}${btCagr != null && !dca ? `・年化 ${sgn(btCagr)}` : ""}）</span><b class="${cls(btPx + btDiv)}">${btPx + btDiv >= 0 ? "+" : "−"}${nt(Math.abs(btPx + btDiv))}</b></div>
      </div>
      <table class="div-table bt-table"><thead><tr><th>股票</th>${dca ? "<th>累計投入</th>" : ""}<th>資本利得</th><th>配息</th><th>合計</th><th>年化</th></tr></thead><tbody>
        ${bt.map((r) => { const g = r.base * r.tr.cap, d = r.base * r.tr.div; return `<tr><td>${esc(r.c.name)}${r.tr.full ? "" : ` <span class="tag">${esc(r.tr.from)} 起</span>`}</td>${dca ? `<td class="num">${nt(r.base * r.tr.inv)}</td>` : ""}<td class="num ${cls(g)}">${g >= 0 ? "+" : "−"}${nt(Math.abs(g))}</td><td class="num up">+${nt(d)}</td><td class="num ${cls(g + d)}">${sgn(r.tr.total, 0)}</td><td class="num ${cls(r.tr.cagr)}">${sgn(r.tr.cagr)}</td></tr>`; }).join("")}
      </tbody></table>
      <div class="chain-note">${dca ? "定期定額以每月底收盤價扣款買進（實際扣款日多為 6、16、26 日），可買零股，年化為內部報酬率；" : calc.bt > 2 ? "超過兩年用每月底收盤價計算；" : ""}台股的股票股利（配股）已計入股數，美股股價已含分割調整；${calc.reinvest ? "再投入是在除息當月以月底收盤價買回同一檔；" : ""}未計手續費、稅與匯差，也沒有處理減資。${partial.length ? `標「起」的股票資料沒有涵蓋整段期間（上市較晚或資料源只到那時），從該月${dca ? "才開始扣款" : "起算"}。` : ""}過去表現不代表未來結果。</div>` : ""}
      ${rows.some((r) => r.big) ? `<div class="data-warn">⚠ 有台股單次配息超過 2 萬元，會被扣 2.11% 二代健保補充保費（上面未扣）。</div>` : ""}
      <div class="edu">💡 殖利率高不一定好：要一起看「穩定度」和總報酬。股價下跌時，領到的股利可能補不回價差。</div>`
      : `<div class="empty">還沒有加入股票。<br>用上面的搜尋框加入想存的股票（台美都可以），例如：中華電、台積電、富邦金。</div>`;
    $("#calcFx").value = calc.fx;
    $("#calcTax").checked = calc.tax;
    document.querySelectorAll("[data-calc-basis]").forEach((b) => b.classList.toggle("on", b.dataset.calcBasis === calc.basis));
    while (calcCharts.length) calcCharts.pop().destroy();
    if (bt.length && $("#cBt")) {
      const longest = pathDates;
      calcCharts.push(new Chart($("#cBt"), {
        type: "line",
        data: { labels: longest.map((x) => x.slice(0, 7)), datasets: [
          { label: "資產價值", data: val.map(Math.round), borderColor: css("--gold"), backgroundColor: css("--gold"), pointRadius: 0, borderWidth: 2.2, tension: 0.15 },
          { label: dca ? "累計投入" : "投入本金", data: invest.map(Math.round), borderColor: css("--faint"), backgroundColor: css("--faint"), pointRadius: 0, borderWidth: 1.2, borderDash: [4, 4] },
        ] },
        options: { ...chartOpts({ legend: true, yFmt: (v) => `${nt(v)} 元` }), interaction: { mode: "index", intersect: false } },
      }));
    }
    if (rows.length && $("#cCalc")) {
      calcCharts.push(new Chart($("#cCalc"), {
        type: "bar",
        data: { labels: months.map((_, i) => `${i + 1}月`), datasets: [{ label: "股利", data: months.map(Math.round), backgroundColor: months.map((v) => (v ? css("--gold") : css("--line"))), borderRadius: 3 }] },
        options: chartOpts({ yFmt: (v) => `${nt(v)} 元` }),
      }));
    }
  }
  const calcCharts = [];
  let calcLast = null;
  function openCalc(addId) {
    if (addId && !calc.items.some((x) => x.id === addId)) { calc.items.push({ id: addId, amt: 100000 }); saveCalc(); }
    calcModal.hidden = false;
    if (location.hash !== "#calc") history.replaceState(null, "", location.pathname + location.search + "#calc");
    track("/tool/dividend-calc", "存股試算");
    if (!D.us && calc.items.some((x) => x.id.startsWith("us:"))) ensureUS().then(renderCalc);
    renderCalc();
  }
  function closeCalc() { calcModal.hidden = true; while (calcCharts.length) calcCharts.pop().destroy(); updateHash(); }
  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-calc-open],[data-close-calc],[data-calc-share],[data-calc-card],[data-calc-del],[data-calc-basis],[data-calc-bt],[data-calc-re],[data-calc-mode],[data-calc-go],[data-calc-pick]");
    if (e.target === calcModal) return closeCalc();
    if (!t) return;
    if (t.hasAttribute("data-calc-open")) return openCalc(t.dataset.calcOpen || null);
    if (t.hasAttribute("data-close-calc")) return closeCalc();
    if (t.hasAttribute("data-calc-card")) {
      if (!calcLast?.rows.length) return toast("先加入至少一檔股票");
      track("ig-card-calc", "IG 圖卡：存股試算", true);
      return makeCalcCard();
    }
    if (t.hasAttribute("data-calc-share")) {
      const url = `${location.origin}${location.pathname}#calc`;
      track("share-calc", "分享連結：存股試算", true);
      if (isMobile() && navigator.share) { navigator.share({ title: "存股試算｜台美產業地圖", url }).catch(() => {}); return; }
      navigator.clipboard.writeText(url).then(() => toast("連結已複製，打開就會直接進入存股試算"), () => prompt("複製這個連結：", url));
      return;
    }
    if (t.dataset.calcDel) { calc.items = calc.items.filter((x) => x.id !== t.dataset.calcDel); saveCalc(); return renderCalc(); }
    if (t.dataset.calcBasis) { calc.basis = t.dataset.calcBasis; saveCalc(); return renderCalc(); }
    if (t.dataset.calcBt) { calc.bt = +t.dataset.calcBt; saveCalc(); return renderCalc(); }
    if (t.dataset.calcMode) { calc.mode = t.dataset.calcMode; saveCalc(); return renderCalc(); }
    if (t.dataset.calcRe) { calc.reinvest = t.dataset.calcRe === "1"; saveCalc(); return renderCalc(); }
    if (t.dataset.calcGo) { closeCalc(); return select(t.dataset.calcGo); }
    if (t.dataset.calcPick) {
      if (!calc.items.some((x) => x.id === t.dataset.calcPick)) calc.items.push({ id: t.dataset.calcPick, amt: 100000 });
      saveCalc(); $("#calcSearch").value = ""; $("#calcHits").innerHTML = ""; return renderCalc();
    }
  });
  calcModal.addEventListener("change", (e) => {
    const t = e.target;
    if (t.dataset.calcAmt) { const it = calc.items.find((x) => x.id === t.dataset.calcAmt); if (it) it.amt = Math.max(0, +t.value || 0); }
    else if (t.dataset.calcCost) { const it = calc.items.find((x) => x.id === t.dataset.calcCost); if (it) it.cost = Math.max(0, +t.value || 0) || null; }
    else if (t.id === "calcFx") calc.fx = Math.max(1, +t.value || 32);
    else if (t.id === "calcDca") calc.dcaAmt = Math.max(0, +t.value || 0);
    else if (t.id === "calcTax") calc.tax = t.checked;
    else return;
    saveCalc(); renderCalc();
  });
  $("#calcSearch").addEventListener("input", () => {
    if (!D.us) ensureUS();
    const q = $("#calcSearch").value.trim().toLowerCase();
    const hits = q ? Object.values(byId).filter((c) => c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q)).slice(0, 8) : [];
    $("#calcHits").innerHTML = hits.map((c) => `<button data-calc-pick="${esc(c.id)}"><span class="tag ${c.market}">${c.market === "tw" ? "台" : "美"}</span><b>${esc(c.name)}</b><span class="num">${esc(c.code)}</span><span class="h">殖利率 ${c.div?.yield ?? "—"}%${calc.items.some((x) => x.id === c.id) ? " · 已加入" : ""}</span></button>`).join("");
  });
  $("#calcSearch").addEventListener("keydown", (e) => { if (e.key === "Enter") $("#calcHits [data-calc-pick]")?.click(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !calcModal.hidden) closeCalc(); });

  // ════════════════ 分享連結 ════════════════
  function updateHash() {
    const h = st.sel ? `#${st.sel}${st.tab && st.tab !== "links" ? "/" + st.tab : ""}` : (st.market === "us" ? "#us" : "");
    if (location.hash !== h) history.replaceState(null, "", location.pathname + location.search + h);
  }
  function readHash() {
    const h = decodeURIComponent(location.hash.slice(1));
    if (!h) return null;
    const [id, tab] = h.split("/");
    return { id, tab };
  }
  async function shareCompany(c) {
    if (!c) return;
    track(`share-${c.id.replace(":", "-")}`, `分享連結：${c.name}`, true);
    const url = `${location.origin}${location.pathname}#${c.id}`;
    const text = `${c.name}（${c.code}）的全球供應鏈、產業位置與財報｜台美產業地圖`;
    if (isMobile() && navigator.share) { try { await navigator.share({ title: text, url }); return; } catch (e) { if (e.name === "AbortError") return; } }
    try { await navigator.clipboard.writeText(url); toast("連結已複製，可以直接貼給朋友"); }
    catch { prompt("複製這個連結：", url); }
  }

  // ════════════════ 圖片工具 ════════════════
  const avatarImg = new Image();
  avatarImg.src = "brand/avatar.png";
  const SITE_URL = "ares900324-creator.github.io/industry-map";
  const FONT = '"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';
  async function fontsReady() {
    try { await Promise.all(["900 40px", "700 30px", "400 24px"].map((f) => document.fonts.load(`${f} "Noto Sans TC"`, "台積電"))); } catch {}
  }
  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); }
  function drawBrand(ctx, x, y, size, color, sub) {
    ctx.save();
    ctx.beginPath(); ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2); ctx.closePath();
    ctx.lineWidth = 4; ctx.strokeStyle = "#d6a228"; ctx.stroke(); ctx.clip();
    if (avatarImg.complete && avatarImg.naturalWidth) ctx.drawImage(avatarImg, x, y, size, size);
    ctx.restore();
    ctx.fillStyle = color; ctx.textBaseline = "alphabetic";
    ctx.font = `900 ${size * 0.42}px ${FONT}`; ctx.fillText("瑞斯 Ares", x + size + 18, y + size * 0.48);
    ctx.font = `500 ${size * 0.28}px ${FONT}`; ctx.globalAlpha = 0.75; ctx.fillText(sub, x + size + 18, y + size * 0.9); ctx.globalAlpha = 1;
  }
  function fitText(ctx, text, maxW, weight, size) {
    let s_ = size;
    do { ctx.font = `${weight} ${s_}px ${FONT}`; s_ -= 2; } while (ctx.measureText(text).width > maxW && s_ > 12);
  }
  let cardBlob = null, cardName = "";
  async function showCard(canvas, name, title) {
    cardBlob = await new Promise((r) => canvas.toBlob(r, "image/png"));
    cardName = name;
    $("#cardImg").src = URL.createObjectURL(cardBlob);
    $("#cardTitle").textContent = title;
    const file = new File([cardBlob], name, { type: "image/png" });
    $("#cardShare").hidden = !(navigator.canShare && navigator.canShare({ files: [file] }));
    if (cardKind !== "calc") $("#cardAmt").hidden = true;
    $("#cardModal").hidden = false;
  }
  $("#cardSave").onclick = () => {
    if (!cardBlob) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(cardBlob); a.download = cardName; document.body.appendChild(a); a.click(); a.remove();
    toast("圖片已下載");
  };
  $("#cardShare").onclick = async () => {
    try { await navigator.share({ files: [new File([cardBlob], cardName, { type: "image/png" })] }); } catch {}
  };
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-close-card]") || e.target === $("#cardModal")) $("#cardModal").hidden = true;
  });

  // ════════════════ IG 公司圖卡（1080×1920 限動尺寸，兩種風格） ════════════════
  const CARD_THEMES = {
    ink: { name: "墨金", dark: true, bg0: "#0a0d12", bg1: "#121a25", text: "#f3eee4", muted: "#8d95a3", gold: "#c9a45c", line: "rgba(201,164,92,.38)",
           soft: "rgba(255,255,255,.045)", up: "#e2705f", down: "#52b88f", sup: "#6fa8ff", cus: "#f0a35e", site: "#5fcf9e" },
    paper: { name: "米白", dark: false, bg0: "#f6f1e7", bg1: "#ece4d4", text: "#1b2230", muted: "#7b7f87", gold: "#9c7631", line: "rgba(156,118,49,.4)",
             soft: "rgba(27,34,48,.045)", up: "#c4453a", down: "#2f8a64", sup: "#2c66c4", cus: "#cc6a1f", site: "#2c8f64" },
  };
  let cardTheme = "ink", cardCompany = null, cardKind = "company";
  const SERIF = '"Noto Serif TC","Songti TC","PMingLiU",serif';

  function grain(ctx, W, H, alpha) {
    const n = document.createElement("canvas"); n.width = n.height = 160;
    const nx = n.getContext("2d"), img = nx.createImageData(160, 160);
    for (let i = 0; i < img.data.length; i += 4) { const v = Math.random() * 255; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
    nx.putImageData(img, 0, 0);
    ctx.save(); ctx.globalAlpha = alpha; ctx.globalCompositeOperation = "overlay";
    ctx.fillStyle = ctx.createPattern(n, "repeat"); ctx.fillRect(0, 0, W, H); ctx.restore();
  }
  function spaced(ctx, text, x, y, spacing, align = "left") {
    const w = [...text].reduce((a, ch) => a + ctx.measureText(ch).width + spacing, -spacing);
    let cx = align === "right" ? x - w : align === "center" ? x - w / 2 : x;
    for (const ch of text) { ctx.fillText(ch, cx, y); cx += ctx.measureText(ch).width + spacing; }
    return w;
  }
  function hair(ctx, x1, y, x2, color) { ctx.fillStyle = color; ctx.fillRect(x1, y, x2 - x1, 1.5); }

  // 圖卡專用地圖：另開一個看不見的地圖，固定用地球儀和卡片的配色截圖
  async function snapshotGlobe(c, T, size) {
    const el = document.createElement("div");
    el.style.cssText = `position:fixed;left:-30000px;top:0;width:${size}px;height:${size}px;`;
    document.body.appendChild(el);
    const ll = c.links.map((l) => [wrapLng(l.lng, c.lng), l.lat]).concat([[c.lng, c.lat]]);
    const lngs = ll.map((p) => p[0]), lats = ll.map((p) => p[1]);
    const w = Math.max(...lngs) - Math.min(...lngs);
    const center = [(Math.max(...lngs) + Math.min(...lngs)) / 2, Math.max(-25, Math.min(40, (Math.max(...lats) + Math.min(...lats)) / 2))];
    const zoom = c.links.length < 1 ? 6 : w > 200 ? 1.72 : w > 100 ? 1.95 : w > 40 ? 2.6 : 4.2;
    const m = new maplibregl.Map({ container: el, style: STYLE.light, center, zoom, interactive: false, attributionControl: false,
      pixelRatio: 1, fadeDuration: 0, canvasContextAttributes: { preserveDrawingBuffer: true }, preserveDrawingBuffer: true,
      localIdeographFontFamily: "'Noto Sans TC','PingFang TC',sans-serif" });
    try {
      await new Promise((res, rej) => { m.once("style.load", res); m.once("error", rej); setTimeout(res, 6000); });
      m.setProjection({ type: "globe" });
      for (const l of m.getStyle().layers) {
        if (l.type !== "symbol") continue;
        if (/country/.test(l.id)) { m.setLayoutProperty(l.id, "text-field", ZH_NAME); m.setPaintProperty(l.id, "text-opacity", 0.5); }
        else m.setLayoutProperty(l.id, "visibility", "none");
      }
      const roleCol = { supplier: T.sup, customer: T.cus, site: T.site };
      const lines = [], pts = [], seen = new Set();
      for (const l of c.links) {
        const g = greatCircle([c.lng, c.lat], [wrapLng(l.lng, c.lng), l.lat]);
        lines.push({ type: "Feature", geometry: { type: "LineString", coordinates: g }, properties: { color: roleCol[l.role] } });
        const k = `${l.lat.toFixed(1)},${l.lng.toFixed(1)}`;
        if (!seen.has(k)) { seen.add(k); pts.push(pt(g[g.length - 1][0], l.lat, { color: roleCol[l.role] })); }
      }
      m.addSource("l", { type: "geojson", data: fc(lines) });
      m.addSource("p", { type: "geojson", data: fc(pts) });
      m.addSource("s", { type: "geojson", data: fc([pt(c.lng, c.lat, {})]) });
      m.addLayer({ id: "lg", type: "line", source: "l", layout: { "line-cap": "round" }, paint: { "line-color": ["get", "color"], "line-width": 7, "line-opacity": 0.14 } });
      m.addLayer({ id: "ll", type: "line", source: "l", layout: { "line-cap": "round" }, paint: { "line-color": ["get", "color"], "line-width": 2.4, "line-opacity": 0.95 } });
      m.addLayer({ id: "pp", type: "circle", source: "p", paint: { "circle-radius": 5.5, "circle-color": ["get", "color"], "circle-stroke-color": "#ffffff", "circle-stroke-width": 2 } });
      m.addLayer({ id: "sr", type: "circle", source: "s", paint: { "circle-radius": 22, "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": T.gold, "circle-stroke-width": 2, "circle-stroke-opacity": 0.7 } });
      m.addLayer({ id: "sd", type: "circle", source: "s", paint: { "circle-radius": 10, "circle-color": T.gold, "circle-stroke-color": "#ffffff", "circle-stroke-width": 3 } });
      await Promise.race([new Promise((r) => m.once("idle", r)), new Promise((r) => setTimeout(r, 7000))]);
      const out = document.createElement("canvas"); out.width = out.height = size;
      out.getContext("2d").drawImage(m.getCanvas(), 0, 0, size, size);
      return out;
    } catch (e) { return null; }
    finally { m.remove(); el.remove(); }
  }

  async function makeCompanyCard(c, themeKey) {
    if (!c) return;
    if (!themeKey) track(`ig-card-${c.id.replace(":", "-")}`, `IG 圖卡：${c.name}`, true);
    cardCompany = c; cardKind = "company"; cardTheme = themeKey || cardTheme;
    const T = CARD_THEMES[cardTheme];
    toast("正在產生圖卡…");
    await fontsReady();
    try { await Promise.all(["900 120px", "700 60px"].map((f) => document.fonts.load(`${f} "Noto Serif TC"`, c.name + "台股美股市值第名關鍵數據上游下游0123456789"))); } catch {}
    const W = 1080, H = 1920, P = 84;
    const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    const ctx = cv.getContext("2d");
    // 底色：柔和漸層＋光暈＋顆粒
    const bg = ctx.createLinearGradient(0, 0, W * 0.3, H);
    bg.addColorStop(0, T.bg1); bg.addColorStop(1, T.bg0);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(W * 0.85, 260, 20, W * 0.85, 260, 700);
    glow.addColorStop(0, T.dark ? "rgba(201,164,92,.16)" : "rgba(156,118,49,.12)"); glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);

    // ── 頁首：品牌 ──
    const av = 76, ay = 92;
    ctx.save(); ctx.beginPath(); ctx.arc(P + av / 2, ay + av / 2, av / 2, 0, Math.PI * 2); ctx.clip();
    if (avatarImg.complete && avatarImg.naturalWidth) ctx.drawImage(avatarImg, P, ay, av, av);
    ctx.restore();
    ctx.strokeStyle = T.gold; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(P + av / 2, ay + av / 2, av / 2 + 5, 0, Math.PI * 2); ctx.stroke();
    ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
    ctx.fillStyle = T.text; ctx.font = `700 34px ${SERIF}`; ctx.fillText("瑞斯 Ares", P + av + 26, ay + 36);
    ctx.fillStyle = T.muted; ctx.font = `500 23px ${FONT}`; ctx.fillText("@ares_0324", P + av + 26, ay + 70);
    ctx.fillStyle = T.gold; ctx.font = `600 20px ${FONT}`; spaced(ctx, "INDUSTRY  MAP", W - P, ay + 34, 5, "right");
    ctx.fillStyle = T.muted; ctx.font = `500 22px ${FONT}`; spaced(ctx, MARKETS[c.market].data.asof.replace(/-/g, "."), W - P, ay + 70, 3, "right");
    hair(ctx, P, 214, W - P, T.line);

    // ── 主標：公司 ──
    ctx.fillStyle = T.gold; ctx.font = `600 27px ${FONT}`;
    spaced(ctx, `${c.market === "tw" ? "台股" : "美股"}市值第 ${c.rank} 名　｜　${c.sub || c.sector}`, P, 300, 3);
    ctx.fillStyle = T.text; fitText(ctx, c.name, W - P * 2, 900, 150); ctx.font = ctx.font.replace(FONT, SERIF);
    let ns = 150; ctx.font = `900 ${ns}px ${SERIF}`; while (ctx.measureText(c.name).width > W - P * 2 && ns > 60) { ns -= 4; ctx.font = `900 ${ns}px ${SERIF}`; }
    ctx.fillText(c.name, P - 4, 300 + 26 + ns * 0.92);
    const nameBase = 300 + 26 + ns * 0.92;
    ctx.fillStyle = T.muted; ctx.font = `500 27px ${FONT}`;
    const fullName = (c.full || "").replace(/股份有限公司|Common Stock|Inc\.|Corporation|Class A/g, "").trim();
    let sub = `${c.code}${fullName && fullName !== c.name ? "　·　" + fullName : ""}`;
    while (ctx.measureText(sub).width > W - P * 2 && sub.length > 6) sub = sub.slice(0, -2) + "…";
    ctx.fillText(sub, P, nameBase + 56);

    // ── 股價列 ──
    const py = nameBase + 160;
    ctx.fillStyle = T.text; ctx.font = `700 92px ${SERIF}`; const ptxt = fmtPrice(c.price); ctx.fillText(ptxt, P - 2, py);
    const pw = ctx.measureText(ptxt).width;
    const chgCol = (c.changePct ?? 0) >= 0 ? T.up : T.down;
    const chg = `${(c.changePct ?? 0) >= 0 ? "▲" : "▼"} ${Math.abs(c.changePct ?? 0).toFixed(2)}%`;
    ctx.font = `700 30px ${FONT}`; const cw = ctx.measureText(chg).width + 36;
    ctx.fillStyle = chgCol + "22"; rr(ctx, P + pw + 26, py - 52, cw, 54, 27); ctx.fill();
    ctx.fillStyle = chgCol; ctx.fillText(chg, P + pw + 44, py - 15);
    ctx.textAlign = "right"; ctx.fillStyle = T.muted; ctx.font = `500 22px ${FONT}`; spaced(ctx, "市值", W - P, py - 54, 4, "right");
    ctx.fillStyle = T.gold; ctx.font = `700 46px ${SERIF}`; ctx.fillText(fmtCap(c.cap, c.currency).replace(" ", ""), W - P, py); ctx.textAlign = "left";

    // ── 地球儀 ──
    const gy = py + 36, gsize = 620;
    const globe = await snapshotGlobe(c, T, gsize);
    if (globe) {
      ctx.save();
      ctx.beginPath(); ctx.rect(0, gy, W, gsize); ctx.clip();
      ctx.drawImage(globe, (W - gsize) / 2, gy, gsize, gsize);
      // 邊緣漸隱，讓地球融入底色
      const fadeT = ctx.createLinearGradient(0, gy, 0, gy + 90); fadeT.addColorStop(0, T.bg1); fadeT.addColorStop(1, "rgba(0,0,0,0)");
      const midBg = T.dark ? "rgba(14,20,29,0)" : "rgba(240,233,220,0)";
      ctx.globalCompositeOperation = "source-over";
      const rad = ctx.createRadialGradient(W / 2, gy + gsize / 2, gsize * 0.5, W / 2, gy + gsize / 2, gsize * 0.72);
      rad.addColorStop(0, "rgba(0,0,0,0)"); rad.addColorStop(1, midBg);
      ctx.fillStyle = rad; ctx.fillRect(0, gy, W, gsize);
      ctx.restore();
    }
    // 圖例
    const legend = [["上游供應商", T.sup], ["下游客戶", T.cus], ["海外據點", T.site]];
    ctx.font = `500 22px ${FONT}`;
    let lx = P; const ly = gy + gsize + 22;
    for (const [t, col] of legend) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(lx + 7, ly - 7, 7, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = T.muted; ctx.fillText(t, lx + 22, ly); lx += ctx.measureText(t).width + 56; }
    ctx.textAlign = "right"; ctx.fillStyle = T.muted; ctx.fillText(`全球供應鏈 ${c.links.length} 條連線`, W - P, ly); ctx.textAlign = "left";

    // ── 關鍵數據 ──
    let ky = ly + 62;
    ctx.fillStyle = T.gold; ctx.font = `600 22px ${FONT}`; spaced(ctx, "KEY  METRICS　關鍵數據", P, ky, 4);
    hair(ctx, P, ky + 22, W - P, T.line);
    const f = c.fin || {}, d = c.div || {};
    const pc = (x) => (x != null ? `${x}%` : "—");
    const k = [["EPS 近四季", f.epsTTM != null ? String(f.epsTTM) : "—"], ["毛利率", pc(f.gm?.at(-1))], ["營業利益率", pc(f.om?.at(-1))],
               ["本益比", c.pe != null ? String(c.pe) : "—"], ["現金殖利率", pc(d.yield)], ["ROE", pc(f.roe)]];
    const colW = (W - P * 2) / 3, rowH = 116;
    k.forEach(([t, v], i) => {
      const x = P + (i % 3) * colW, y = ky + 48 + Math.floor(i / 3) * rowH;
      if (i % 3) { ctx.fillStyle = T.line; ctx.fillRect(x, y + 6, 1.5, rowH - 34); }
      const ix = x + (i % 3 ? 30 : 0);
      ctx.fillStyle = T.muted; ctx.font = `500 23px ${FONT}`; ctx.fillText(t, ix, y + 32);
      ctx.fillStyle = T.text; ctx.font = `700 54px ${SERIF}`; ctx.fillText(v, ix, y + 94);
    });
    hair(ctx, P, ky + 48 + rowH * 2 - 6, W - P, T.line);

    // ── 主要往來 ──
    let sy = ky + 48 + rowH * 2 + 52;
    const names = (role, n) => c.links.filter((l) => l.role === role).slice(0, n).map((l) => l.name);
    for (const [label, role, col] of [["上游", "supplier", T.sup], ["下游", "customer", T.cus]]) {
      const arr = names(role, 6);
      ctx.fillStyle = col; ctx.font = `700 25px ${FONT}`; ctx.fillText(label, P, sy);
      ctx.fillStyle = T.text; ctx.font = `500 26px ${FONT}`;
      let txt = arr.join("　·　") || "—";
      while (ctx.measureText(txt).width > W - P * 2 - 84 && txt.includes("·")) txt = txt.slice(0, txt.lastIndexOf("　·　"));
      ctx.fillText(txt, P + 84, sy);
      sy += 50;
    }

    // ── 頁尾 ──
    const fy = H - 120;
    hair(ctx, P, fy, W - P, T.line);
    ctx.fillStyle = T.gold; ctx.font = `600 25px ${FONT}`; ctx.fillText(SITE_URL, P, fy + 52);
    ctx.textAlign = "right"; ctx.fillStyle = T.muted; ctx.font = `500 20px ${FONT}`;
    ctx.fillText("僅供資訊參考，不構成投資建議", W - P, fy + 52); ctx.textAlign = "left";

    grain(ctx, W, H, T.dark ? 0.06 : 0.05);
    document.querySelectorAll("[data-card-theme]").forEach((b) => b.classList.toggle("on", b.dataset.cardTheme === cardTheme));
    $("#cardThemes").hidden = false;
    await showCard(cv, `${c.code}_${c.name}_${T.name}.png`, `${c.name} IG 限動圖卡`);
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-card-theme]");
    if (!b || b.dataset.cardTheme === cardTheme) return;
    if (cardKind === "heat") makeHeatCard(b.dataset.cardTheme);
    else if (cardKind === "calc") makeCalcCard(b.dataset.cardTheme);
    else if (cardCompany) makeCompanyCard(cardCompany, b.dataset.cardTheme);
  });
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-card-amt]");
    if (!b || (b.dataset.cardAmt === "1") === cardShowAmt) return;
    cardShowAmt = b.dataset.cardAmt === "1";
    makeCalcCard(cardTheme);
  });

  // ════════════════ 存股試算 IG 圖卡（1080×1920） ════════════════
  let cardShowAmt = false;
  const wan = (v) => (Math.abs(v) >= 1e8 ? `${(v / 1e8).toFixed(2)} 億` : Math.abs(v) >= 1e4 ? `${(v / 1e4).toFixed(Math.abs(v) >= 1e6 ? 0 : 1)} 萬` : `${nt(v)}`);
  async function makeCalcCard(themeKey) {
    const R = calcLast;
    if (!R?.rows.length) return;
    cardKind = "calc"; cardTheme = themeKey || cardTheme;
    const T = CARD_THEMES[cardTheme], show = cardShowAmt;
    toast("正在產生圖卡…");
    await fontsReady();
    try { await Promise.all(["900 130px", "700 60px"].map((f) => document.fonts.load(`${f} "Noto Serif TC"`, "年化總報酬每年約領股利組合殖利率萬億元0123456789+-%.×倍"))); } catch {}
    const W = 1080, H = 1920, P = 84;
    const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    const ctx = cv.getContext("2d");
    const bg = ctx.createLinearGradient(0, 0, W * 0.3, H); bg.addColorStop(0, T.bg1); bg.addColorStop(1, T.bg0);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(W * 0.85, 260, 20, W * 0.85, 260, 700);
    glow.addColorStop(0, T.dark ? "rgba(201,164,92,.16)" : "rgba(156,118,49,.12)"); glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
    const pct = (v, d = 1) => (v == null ? "—" : `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(d)}%`);

    // ── 頁首 ──
    const av = 76, ay = 92;
    ctx.save(); ctx.beginPath(); ctx.arc(P + av / 2, ay + av / 2, av / 2, 0, Math.PI * 2); ctx.clip();
    if (avatarImg.complete && avatarImg.naturalWidth) ctx.drawImage(avatarImg, P, ay, av, av);
    ctx.restore();
    ctx.strokeStyle = T.gold; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(P + av / 2, ay + av / 2, av / 2 + 5, 0, Math.PI * 2); ctx.stroke();
    ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
    ctx.fillStyle = T.text; ctx.font = `700 34px ${SERIF}`; ctx.fillText("瑞斯 Ares", P + av + 26, ay + 36);
    ctx.fillStyle = T.muted; ctx.font = `500 23px ${FONT}`; ctx.fillText("@ares_0324", P + av + 26, ay + 70);
    ctx.fillStyle = T.gold; ctx.font = `600 20px ${FONT}`; spaced(ctx, "DIVIDEND  PLAN", W - P, ay + 34, 5, "right");
    ctx.fillStyle = T.muted; ctx.font = `500 22px ${FONT}`; spaced(ctx, (D.tw?.asof || "").replace(/-/g, "."), W - P, ay + 70, 3, "right");
    hair(ctx, P, 214, W - P, T.line);

    // ── 主標：回測結果 ──
    const hasBt = R.bt.length > 0, mult = R.btAmt ? R.btEnd / R.btAmt : null;
    const yrsTxt = BT_NAME[calc.bt];
    let kicker, big, bigLabel, sub;
    if (hasBt && R.dca) {
      kicker = `定期定額回測　｜　${yrsTxt}開始每月扣款`;
      bigLabel = "年化報酬"; big = pct(R.btCagr);
      sub = show ? `每月 ${nt(calc.dcaAmt)} 元，累計投入 ${wan(R.btAmt)} → 現在 ${wan(R.btEnd)}` : `累計投入的錢，現在變成 ${mult.toFixed(2)} 倍`;
    } else if (hasBt) {
      kicker = `單筆投入回測　｜　${yrsTxt}買進`;
      bigLabel = "總報酬"; big = pct(R.btEnd / R.btAmt * 100 - 100, 0);
      sub = (show ? `投入 ${wan(R.btAmt)} → 現在 ${wan(R.btEnd)}` : `本金變成 ${mult.toFixed(2)} 倍`) + (R.btCagr != null ? `　·　年化 ${pct(R.btCagr)}` : "");
    } else {
      kicker = "存股試算"; bigLabel = "組合殖利率"; big = R.tot ? `${(R.net / R.tot * 100).toFixed(2)}%` : "—";
      sub = show ? `每年約領 ${nt(R.net)} 元股利` : "以近一年配息計算";
    }
    if (calc.reinvest && hasBt) kicker += "　·　股利再投入";
    ctx.fillStyle = T.gold; ctx.font = `600 27px ${FONT}`; spaced(ctx, kicker, P, 300, 3);
    ctx.fillStyle = T.muted; ctx.font = `500 30px ${FONT}`; ctx.fillText(bigLabel, P, 372);
    const upCol = (s) => (s.startsWith("−") ? T.down : T.up);
    ctx.fillStyle = hasBt ? upCol(big) : T.text; ctx.font = `900 150px ${SERIF}`;
    let bs = 150; while (ctx.measureText(big).width > W - P * 2 && bs > 70) { bs -= 6; ctx.font = `900 ${bs}px ${SERIF}`; }
    ctx.fillText(big, P - 6, 372 + bs * 0.95);
    let y = 372 + bs * 0.95 + 64;
    ctx.fillStyle = T.text; fitText(ctx, sub, W - P * 2, 500, 32); ctx.fillText(sub, P, y);

    // ── 資產走勢 ──
    y += 46;
    if (R.val && R.val.length > 1) {
      const cx0 = P, cx1 = W - P, cy0 = y + 20, cy1 = y + 380;
      const max = Math.max(...R.val, ...R.invest) * 1.06;
      const X = (i) => cx0 + (i / (R.val.length - 1)) * (cx1 - cx0), Y = (v) => cy1 - (v / max) * (cy1 - cy0);
      ctx.fillStyle = T.soft; rr(ctx, cx0 - 20, cy0 - 20, cx1 - cx0 + 40, cy1 - cy0 + 40, 18); ctx.fill();
      for (let g = 1; g <= 3; g++) hair(ctx, cx0, cy1 - (g / 4) * (cy1 - cy0), cx1, T.dark ? "rgba(255,255,255,.06)" : "rgba(0,0,0,.06)");
      const grad = ctx.createLinearGradient(0, cy0, 0, cy1); grad.addColorStop(0, T.gold + "66"); grad.addColorStop(1, T.gold + "00");
      ctx.beginPath(); R.val.forEach((v, i) => (i ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v)))); ctx.lineTo(X(R.val.length - 1), cy1); ctx.lineTo(cx0, cy1); ctx.closePath();
      ctx.fillStyle = grad; ctx.fill();
      ctx.beginPath(); R.val.forEach((v, i) => (i ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v)))); ctx.strokeStyle = T.gold; ctx.lineWidth = 5; ctx.lineJoin = "round"; ctx.stroke();
      ctx.beginPath(); R.invest.forEach((v, i) => (i ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v)))); ctx.setLineDash([10, 9]); ctx.strokeStyle = T.muted; ctx.lineWidth = 2.5; ctx.stroke(); ctx.setLineDash([]);
      const ex = X(R.val.length - 1), ey = Y(R.val.at(-1));
      ctx.fillStyle = T.gold; ctx.beginPath(); ctx.arc(ex, ey, 9, 0, Math.PI * 2); ctx.fill();
      ctx.font = `700 30px ${SERIF}`; ctx.textAlign = "right"; ctx.fillStyle = T.text;
      ctx.fillText(show ? wan(R.val.at(-1)) : `×${mult.toFixed(1)}`, ex - 20, Math.max(cy0 + 34, ey + 10));
      ctx.font = `500 22px ${FONT}`; ctx.fillStyle = T.muted; ctx.fillText(R.pathDates.at(-1).slice(0, 7).replace("-", "."), cx1, cy1 + 48);
      ctx.textAlign = "left"; ctx.fillText(R.pathDates[0].slice(0, 7).replace("-", "."), cx0, cy1 + 48);
      // 圖例
      ctx.font = `500 22px ${FONT}`; let lx = cx0 + 260;
      for (const [t, col, dash] of [["資產價值", T.gold, false], [R.dca ? "累計投入" : "投入本金", T.muted, true]]) {
        ctx.strokeStyle = col; ctx.lineWidth = dash ? 2.5 : 5; ctx.setLineDash(dash ? [8, 6] : []);
        ctx.beginPath(); ctx.moveTo(lx, cy1 + 40); ctx.lineTo(lx + 40, cy1 + 40); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = T.muted; ctx.fillText(t, lx + 52, cy1 + 48); lx += ctx.measureText(t).width + 110;
      }
      y = cy1 + 110;
    }

    // ── 組合明細 ──
    ctx.fillStyle = T.gold; ctx.font = `600 22px ${FONT}`; spaced(ctx, `PORTFOLIO　組合　${R.rows.length} 檔`, P, y, 4);
    ctx.textAlign = "right"; ctx.fillStyle = T.muted; ctx.font = `500 21px ${FONT}`;
    ctx.fillText(hasBt ? `比例　殖利率　${R.dca ? "年化" : calc.bt >= 1 ? "年化" : "報酬"}` : "比例　殖利率", W - P, y); ctx.textAlign = "left";
    hair(ctx, P, y + 20, W - P, T.line);
    const list = [...R.rows].sort((a, b) => b.it.amt - a.it.amt);
    const footY = H - 120, divBlockH = 250;
    const maxRows = Math.max(2, Math.floor((footY - divBlockH - (y + 40)) / 74));
    const shown = list.slice(0, list.length > maxRows ? maxRows - 1 : maxRows);
    let ry = y + 40;
    for (const r of shown) {
      ry += 56;
      const tagTxt = r.usd ? "美" : "台";
      ctx.font = `700 20px ${FONT}`; ctx.fillStyle = r.usd ? T.cus + "33" : T.sup + "33"; rr(ctx, P, ry - 30, 38, 36, 8); ctx.fill();
      ctx.fillStyle = r.usd ? T.cus : T.sup; ctx.textAlign = "center"; ctx.fillText(tagTxt, P + 19, ry - 5); ctx.textAlign = "left";
      ctx.fillStyle = T.text; ctx.font = `700 36px ${SERIF}`; let nm = r.c.name; while (ctx.measureText(nm).width > 330 && nm.length > 2) nm = nm.slice(0, -1);
      ctx.fillText(nm, P + 56, ry);
      const nw = ctx.measureText(nm).width;
      ctx.fillStyle = T.muted; ctx.font = `500 22px ${FONT}`; ctx.fillText(r.c.code, P + 66 + nw, ry);
      // 穩定度
      const sc = { hi: T.gold, md: T.sup, lo: T.muted }[r.stab.k];
      ctx.font = `700 20px ${FONT}`; const stw = ctx.measureText(r.stab.t).width + 24, stx = P + 66 + nw + ctx.measureText(r.c.code).width + 18;
      if (stx + stw < W - P - 380) { ctx.strokeStyle = sc; ctx.lineWidth = 1.5; rr(ctx, stx, ry - 29, stw, 34, 17); ctx.stroke(); ctx.fillStyle = sc; ctx.fillText(r.stab.t, stx + 12, ry - 5); }
      // 右側數字
      ctx.textAlign = "right"; ctx.font = `700 30px ${SERIF}`;
      const ret = hasBt && r.tr ? (calc.bt >= 1 || R.dca ? r.tr.cagr : r.tr.total) : undefined;
      let rx = W - P;
      if (hasBt) { ctx.fillStyle = ret == null ? T.muted : ret >= 0 ? T.up : T.down; ctx.fillText(ret == null ? "—" : pct(ret), rx, ry); rx -= 150; }
      ctx.fillStyle = T.text; ctx.fillText(`${r.c.div?.yield ?? "—"}%`, rx, ry); rx -= 140;
      ctx.fillStyle = T.muted; ctx.fillText(`${Math.round(r.it.amt / R.tot * 100)}%`, rx, ry);
      ctx.textAlign = "left";
      ry += 18; hair(ctx, P, ry, W - P, T.dark ? "rgba(255,255,255,.07)" : "rgba(0,0,0,.07)");
    }
    if (list.length > shown.length) { ry += 44; ctx.fillStyle = T.muted; ctx.font = `500 24px ${FONT}`; ctx.fillText(`另外還有 ${list.length - shown.length} 檔`, P, ry); }

    // ── 股利現金流 ──
    const dy = footY - divBlockH + 40;
    ctx.fillStyle = T.gold; ctx.font = `600 22px ${FONT}`; spaced(ctx, "DIVIDENDS　每年股利", P, dy, 4);
    hair(ctx, P, dy + 20, W - P, T.line);
    ctx.fillStyle = T.muted; ctx.font = `500 23px ${FONT}`; ctx.fillText(show ? "每年約領" : "組合殖利率", P, dy + 70);
    ctx.fillStyle = T.text; ctx.font = `700 64px ${SERIF}`;
    ctx.fillText(show ? `${nt(R.net)}` : `${R.tot ? (R.net / R.tot * 100).toFixed(2) : "—"}%`, P, dy + 146);
    if (show) { const w_ = ctx.measureText(nt(R.net)).width; ctx.fillStyle = T.muted; ctx.font = `500 26px ${FONT}`; ctx.fillText(`元　平均每月 ${nt(R.net / 12)}`, P + w_ + 12, dy + 146); }
    // 12 個月長條（只看比例，不標金額）
    const mMax = Math.max(...R.months, 1), bx0 = W - P - 12 * 34 + 8, by1 = dy + 148, bh = 72;
    R.months.forEach((v, i) => {
      const h = Math.max(4, (v / mMax) * bh);
      ctx.fillStyle = v ? T.gold : T.soft.replace(".045", ".12"); rr(ctx, bx0 + i * 34, by1 - h, 24, h, 4); ctx.fill();
    });
    ctx.fillStyle = T.muted; ctx.font = `500 19px ${FONT}`; ctx.textAlign = "center";
    [1, 4, 7, 10, 12].forEach((m) => ctx.fillText(`${m}月`, bx0 + (m - 1) * 34 + 12, by1 + 28));
    ctx.textAlign = "right"; ctx.fillText(`${R.months.filter((v) => v > 0).length} 個月有股利入帳`, W - P, dy + 64); ctx.textAlign = "left";

    // ── 頁尾 ──
    hair(ctx, P, footY, W - P, T.line);
    ctx.fillStyle = T.gold; ctx.font = `600 25px ${FONT}`; ctx.fillText(`${SITE_URL}/#calc`, P, footY + 50);
    ctx.textAlign = "right"; ctx.fillStyle = T.text; ctx.font = `700 22px ${FONT}`; ctx.fillText("免費試算你的存股組合 →", W - P, footY + 50);
    ctx.textAlign = "left"; ctx.fillStyle = T.muted; ctx.font = `500 19px ${FONT}`;
    ctx.fillText("歷史回測不代表未來報酬，未計手續費、稅與匯差；本圖僅供參考，不構成投資建議。", P, footY + 88);

    grain(ctx, W, H, T.dark ? 0.06 : 0.05);
    document.querySelectorAll("[data-card-theme]").forEach((b) => b.classList.toggle("on", b.dataset.cardTheme === cardTheme));
    document.querySelectorAll("[data-card-amt]").forEach((b) => b.classList.toggle("on", (b.dataset.cardAmt === "1") === show));
    $("#cardThemes").hidden = false; $("#cardAmt").hidden = false;
    await showCard(cv, `存股試算_${R.dca ? "定期定額" : "單筆"}_${yrsTxt}_${T.name}.png`, "存股試算 IG 圖卡");
  }

  // ════════════════ 產業熱力圖 ════════════════
  st.view = "map"; st.heatRange = "d";
  const heatCv = $("#heat");
  let heatRects = [];
  function setView(v) {
    st.view = v;
    document.querySelectorAll("[data-view]").forEach((b) => b.classList.toggle("on", b.dataset.view === v));
    const heat = v === "heat";
    heatCv.hidden = !heat; $("#heatCtrl").hidden = !heat;
    document.querySelector(".map-ctrl").hidden = heat; document.querySelector(".legend").hidden = heat;
    if (heat) { hideHover(); drawHeat(); }
  }
  function periodReturn(c, r_) {
    if (r_ === "d") return c.changePct;
    const p = c.px;
    if (!p || p.c.length < 2) return null;
    const last = p.c[p.c.length - 1];
    let base = null;
    if (r_ === "w") base = p.c[Math.max(0, p.c.length - 6)];
    else if (r_ === "m") base = p.c[Math.max(0, p.c.length - 22)];
    else { const y0 = `${p.d[p.d.length - 1].slice(0, 4)}-01-01`; const i = p.d.findIndex((d) => d >= y0); base = i > 0 ? p.c[i - 1] : p.c[0]; }
    return base ? (last / base - 1) * 100 : null;
  }
  const RANGE_NAME = { d: "今日", w: "近一週", m: "近一月", y: "今年以來" };
  const RANGE_SCALE = { d: 3, w: 6, m: 12, y: 40 };
  function heatColor(v, scale, dark, pal) {
    const neutral = pal?.neutral ?? (dark ? [52, 60, 74] : [196, 202, 212]);
    if (v == null) return `rgb(${neutral.join(",")})`;
    const t = Math.min(1, Math.abs(v) / scale);
    const target = v >= 0 ? (pal?.up ?? [214, 48, 49]) : (pal?.down ?? [26, 152, 100]);
    const c_ = neutral.map((n, i) => Math.round(n + (target[i] - n) * (0.25 + 0.75 * t)));
    return Math.abs(v) < 0.05 ? `rgb(${neutral.join(",")})` : `rgb(${c_.join(",")})`;
  }
  // squarified treemap
  function squarify(items, x, y, w, h) {
    const out = [];
    const total = items.reduce((a, b) => a + b.value, 0);
    if (!total || w <= 0 || h <= 0) return out;
    const scaled = items.map((it) => ({ ...it, area: (it.value / total) * w * h })).sort((a, b) => b.area - a.area);
    let row = [], rx = x, ry = y, rw = w, rh = h;
    const worst = (r, side) => { const s_ = r.reduce((a, b) => a + b.area, 0); const mx = Math.max(...r.map((i) => i.area)), mn = Math.min(...r.map((i) => i.area)); return Math.max((side * side * mx) / (s_ * s_), (s_ * s_) / (side * side * mn)); };
    const layout = (r) => {
      const s_ = r.reduce((a, b) => a + b.area, 0);
      if (rw >= rh) { const cw = s_ / rh; let cy = ry; for (const it of r) { const ch = it.area / cw; out.push({ ...it, x: rx, y: cy, w: cw, h: ch }); cy += ch; } rx += cw; rw -= cw; }
      else { const ch = s_ / rw; let cx = rx; for (const it of r) { const cw = it.area / ch; out.push({ ...it, x: cx, y: ry, w: cw, h: ch }); cx += cw; } ry += ch; rh -= ch; }
    };
    for (const it of scaled) {
      const side = Math.min(rw, rh);
      if (!row.length || worst([...row, it], side) <= worst(row, side)) row.push(it);
      else { layout(row); row = [it]; }
    }
    if (row.length) layout(row);
    return out;
  }
  function renderHeat(ctx, x0, y0, W, H, opts = {}) {
    const dark = opts.dark ?? st.theme === "dark";
    const M = MARKETS[st.market];
    const cos = visible();
    const bySec = {};
    cos.forEach((c) => (bySec[c.sector] = bySec[c.sector] || []).push(c));
    const secItems = Object.entries(bySec).map(([sec, arr]) => ({ sec, arr, value: arr.reduce((a, c) => a + c.cap, 0) }));
    const secRects = squarify(secItems, x0, y0, W, H);
    const scale = RANGE_SCALE[st.heatRange];
    const rects = [];
    const pad = opts.pad ?? 2, head = opts.head ?? 22;
    const pal = opts.pal;
    if (!pal) { ctx.fillStyle = dark ? "#0d131c" : "#eef2f6"; ctx.fillRect(x0, y0, W, H); }
    for (const sr of secRects) {
      ctx.fillStyle = pal?.box ?? (dark ? "#151d29" : "#ffffff");
      ctx.fillRect(sr.x + pad, sr.y + pad, sr.w - pad * 2, sr.h - pad * 2);
      const showHead = sr.h > head * 2.2 && sr.w > 60;
      if (showHead) {
        ctx.fillStyle = M.sectors[sr.sec] || "#888"; ctx.fillRect(sr.x + pad, sr.y + pad, 4 * (opts.k || 1), head - 4);
        ctx.fillStyle = pal?.text ?? (dark ? "#e8eef6" : "#16202e"); ctx.font = `700 ${head * 0.58}px ${FONT}`; ctx.textBaseline = "middle";
        ctx.fillText(sr.sec, sr.x + pad + 10 * (opts.k || 1), sr.y + pad + head / 2 - 2);
      }
      const inner = squarify(sr.arr.map((c) => ({ c, value: c.cap })), sr.x + pad, sr.y + pad + (showHead ? head : 0), sr.w - pad * 2, sr.h - pad * 2 - (showHead ? head : 0));
      for (const t of inner) {
        const v = periodReturn(t.c, st.heatRange);
        ctx.fillStyle = heatColor(v, scale, dark, pal);
        ctx.fillRect(t.x + 1, t.y + 1, Math.max(0, t.w - 2), Math.max(0, t.h - 2));
        rects.push({ ...t, v });
        const minSide = Math.min(t.w, t.h);
        if (t.w > 34 * (opts.k || 1) && t.h > 22 * (opts.k || 1)) {
          const fs = Math.max(10 * (opts.k || 1), Math.min(minSide / 3.2, 34 * (opts.k || 1)));
          ctx.fillStyle = pal?.tileText ? pal.tileText(v, scale) : "#ffffff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
          ctx.font = `700 ${fs}px ${FONT}`;
          let name = t.c.name;
          while (ctx.measureText(name).width > t.w - 8 && name.length > 1) name = name.slice(0, -1);
          const two = t.h > fs * 2.6;
          ctx.fillText(name, t.x + t.w / 2, t.y + t.h / 2 - (two ? fs * 0.45 : 0));
          if (two) { ctx.font = `500 ${fs * 0.72}px ${FONT}`; ctx.fillText(v == null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(2)}%`, t.x + t.w / 2, t.y + t.h / 2 + fs * 0.62); }
          ctx.textAlign = "left";
        }
      }
    }
    ctx.textBaseline = "alphabetic";
    return rects;
  }
  function drawHeat() {
    if (st.view !== "heat") return;
    const wrap = document.querySelector(".map-wrap");
    const dpr = window.devicePixelRatio || 1, W = wrap.clientWidth, H = wrap.clientHeight;
    heatCv.width = W * dpr; heatCv.height = H * dpr; heatCv.style.width = W + "px"; heatCv.style.height = H + "px";
    const ctx = heatCv.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const top = isMobile() ? 92 : 56;
    ctx.fillStyle = st.theme === "dark" ? "#0d131c" : "#eef2f6"; ctx.fillRect(0, 0, W, H);
    heatRects = renderHeat(ctx, 8, top, W - 16, H - top - 8, { head: isMobile() ? 18 : 22 });
  }
  heatCv.addEventListener("mousemove", (e) => {
    const r = heatCv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const t = heatRects.find((q) => x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h);
    if (!t) return hideHover();
    heatCv.style.cursor = "pointer";
    hover.innerHTML = `<b>${esc(t.c.name)}</b> <span class="num" style="color:var(--muted)">${esc(t.c.code)}</span><div>${RANGE_NAME[st.heatRange]} <b class="${cls(t.v)}">${t.v == null ? "—" : (t.v > 0 ? "+" : "") + t.v.toFixed(2) + "%"}</b></div><div style="color:var(--muted)">${esc(t.c.sub || t.c.sector)} · ${fmtCap(t.c.cap, t.c.currency)}</div>`;
    placeHover({ x, y });
  });
  heatCv.addEventListener("mouseleave", hideHover);
  heatCv.addEventListener("click", (e) => {
    const r = heatCv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const t = heatRects.find((q) => x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h);
    if (t) select(t.c.id);
  });
  window.addEventListener("resize", () => drawHeat());
  const HEAT_PAL = {
    ink: { box: "rgba(255,255,255,.045)", text: "#f3eee4", neutral: [56, 62, 74], up: [196, 78, 64], down: [44, 142, 106], tileText: () => "#fbf8f2" },
    paper: { box: "rgba(27,34,48,.05)", text: "#1b2230", neutral: [216, 208, 194], up: [186, 68, 56], down: [48, 126, 94],
             tileText: (v, sc) => (v == null || Math.abs(v) < sc * 0.18 ? "#1b2230" : "#ffffff") },
  };
  async function makeHeatCard(themeKey) {
    cardKind = "heat"; cardTheme = themeKey || cardTheme;
    const T = CARD_THEMES[cardTheme], pal = HEAT_PAL[cardTheme];
    await fontsReady();
    try { await document.fonts.load(`900 68px "Noto Serif TC"`, "今日近一週月今年以來產業熱力圖"); } catch {}
    const W = 1080, H = 1350, P = 72;
    const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    const ctx = cv.getContext("2d");
    const bg = ctx.createLinearGradient(0, 0, W * 0.3, H); bg.addColorStop(0, T.bg1); bg.addColorStop(1, T.bg0);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(W * 0.88, 120, 10, W * 0.88, 120, 560);
    glow.addColorStop(0, T.dark ? "rgba(201,164,92,.15)" : "rgba(156,118,49,.11)"); glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
    const M = MARKETS[st.market];
    // 頁首
    const av = 64, ay = 60;
    ctx.save(); ctx.beginPath(); ctx.arc(P + av / 2, ay + av / 2, av / 2, 0, Math.PI * 2); ctx.clip();
    if (avatarImg.complete && avatarImg.naturalWidth) ctx.drawImage(avatarImg, P, ay, av, av);
    ctx.restore();
    ctx.strokeStyle = T.gold; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(P + av / 2, ay + av / 2, av / 2 + 5, 0, Math.PI * 2); ctx.stroke();
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    ctx.fillStyle = T.text; ctx.font = `700 30px ${SERIF}`; ctx.fillText("瑞斯 Ares", P + av + 24, ay + 30);
    ctx.fillStyle = T.muted; ctx.font = `500 21px ${FONT}`; ctx.fillText("@ares_0324", P + av + 24, ay + 60);
    ctx.fillStyle = T.gold; ctx.font = `600 19px ${FONT}`; spaced(ctx, "INDUSTRY  MAP", W - P, ay + 28, 5, "right");
    ctx.fillStyle = T.muted; ctx.font = `500 21px ${FONT}`; spaced(ctx, M.data.asof.replace(/-/g, "."), W - P, ay + 60, 3, "right");
    hair(ctx, P, 166, W - P, T.line);
    // 標題
    ctx.fillStyle = T.gold; ctx.font = `600 25px ${FONT}`;
    spaced(ctx, `${st.market === "tw" ? "台股市值前 50" : "美股市值前 100"}${st.sector !== "全部" ? "　·　" + st.sector : ""}　｜　產業熱力圖`, P, 222, 3);
    ctx.fillStyle = T.text; ctx.font = `900 68px ${SERIF}`;
    ctx.fillText(`${RANGE_NAME[st.heatRange]}漲跌一覽`, P - 2, 304);
    const vals = visible().map((c) => periodReturn(c, st.heatRange)).filter((v) => v != null);
    const ups = vals.filter((v) => v > 0).length, downs = vals.filter((v) => v < 0).length;
    ctx.textAlign = "right"; ctx.font = `700 30px ${FONT}`;
    ctx.fillStyle = T.down; const dTxt = `▼ ${downs}`; ctx.fillText(dTxt, W - P, 300);
    const dW = ctx.measureText(dTxt).width;
    ctx.fillStyle = T.up; ctx.fillText(`▲ ${ups}`, W - P - dW - 30, 300);
    ctx.fillStyle = T.muted; ctx.font = `500 20px ${FONT}`; ctx.fillText("上漲／下跌家數", W - P, 254); ctx.textAlign = "left";
    // 熱力圖本體
    const tx = 52, ty = 340, tw = W - 104, th = 840;
    renderHeat(ctx, tx, ty, tw, th, { pal, dark: T.dark, head: 34, pad: 4, k: 1.6 });
    // 色階
    const sy = ty + th + 52;
    ctx.font = `500 22px ${FONT}`; ctx.fillStyle = T.muted; ctx.fillText("跌", P, sy);
    const sc = RANGE_SCALE[st.heatRange];
    for (let i = 0; i <= 10; i++) { const v = ((i - 5) / 5) * sc; ctx.fillStyle = heatColor(v, sc, T.dark, pal); rr(ctx, P + 36 + i * 30, sy - 22, 26, 26, 4); ctx.fill(); }
    ctx.fillStyle = T.muted; ctx.fillText("漲", P + 36 + 11 * 30 + 6, sy);
    ctx.fillText(`±${sc}% 以上為最深色`, P + 36 + 11 * 30 + 50, sy);
    ctx.textAlign = "right"; ctx.fillText("方塊大小＝市值", W - P, sy); ctx.textAlign = "left";
    // 頁尾
    const fy = H - 104;
    hair(ctx, P, fy, W - P, T.line);
    ctx.fillStyle = T.gold; ctx.font = `600 24px ${FONT}`; ctx.fillText(SITE_URL, P, fy + 50);
    ctx.textAlign = "right"; ctx.fillStyle = T.muted; ctx.font = `500 20px ${FONT}`; ctx.fillText("僅供資訊參考，不構成投資建議", W - P, fy + 50); ctx.textAlign = "left";
    grain(ctx, W, H, T.dark ? 0.06 : 0.05);
    document.querySelectorAll("[data-card-theme]").forEach((b) => b.classList.toggle("on", b.dataset.cardTheme === cardTheme));
    $("#cardThemes").hidden = false;
    await showCard(cv, `熱力圖_${st.market === "tw" ? "台股" : "美股"}_${RANGE_NAME[st.heatRange]}_${M.data.asof}_${T.name}.png`, `${RANGE_NAME[st.heatRange]}產業熱力圖`);
  }
  $("#heatDownload").onclick = () => {
    track(`heatmap-download-${st.market}-${st.heatRange}`, "下載熱力圖", true);
    makeHeatCard();
  };

  // ── 分享預覽圖（1200×630）產生器：只在網址帶 ?og=1 時開放，平常不會用到 ──
  if (/[?&]og=1/.test(location.search)) {
    window.__makeOG = async () => {
      const T = CARD_THEMES.ink, c = byId["tw:2330"];
      await fontsReady();
      try { await document.fonts.load(`900 96px "Noto Serif TC"`, "台美產業地圖瑞斯"); } catch {}
      const W = 1200, H = 630, P = 70;
      const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
      const ctx = cv.getContext("2d");
      const bg = ctx.createLinearGradient(0, 0, W, H); bg.addColorStop(0, T.bg1); bg.addColorStop(1, T.bg0);
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
      const glow = ctx.createRadialGradient(900, 300, 20, 900, 300, 520);
      glow.addColorStop(0, "rgba(201,164,92,.18)"); glow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
      const globe = await snapshotGlobe(c, T, 660);
      if (globe) {
        ctx.drawImage(globe, 590, -15, 660, 660);
      }
      // 品牌
      const av = 62;
      ctx.save(); ctx.beginPath(); ctx.arc(P + av / 2, 64 + av / 2, av / 2, 0, Math.PI * 2); ctx.clip();
      if (avatarImg.complete) ctx.drawImage(avatarImg, P, 64, av, av); ctx.restore();
      ctx.strokeStyle = T.gold; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(P + av / 2, 64 + av / 2, av / 2 + 5, 0, Math.PI * 2); ctx.stroke();
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = T.text; ctx.font = `700 30px ${SERIF}`; ctx.fillText("瑞斯 Ares", P + av + 22, 94);
      ctx.fillStyle = T.muted; ctx.font = `500 20px ${FONT}`; ctx.fillText("@ares_0324", P + av + 22, 122);
      // 標題
      ctx.fillStyle = T.gold; ctx.font = `600 21px ${FONT}`; spaced(ctx, "TW50 × US100　·　INDUSTRY MAP", P, 236, 4);
      ctx.fillStyle = T.text; ctx.font = `900 96px ${SERIF}`; ctx.fillText("台美產業地圖", P - 4, 340);
      hair(ctx, P, 378, P + 120, T.gold);
      ctx.fillStyle = T.text; ctx.font = `500 30px ${FONT}`; ctx.fillText("台股前 50・美股前 100", P, 434);
      ctx.fillStyle = T.muted; ctx.font = `500 25px ${FONT}`; ctx.fillText("全球供應鏈｜產業架構｜財報｜配息｜熱力圖", P, 478);
      ctx.fillStyle = T.gold; ctx.font = `600 22px ${FONT}`; ctx.fillText(SITE_URL, P, H - 62);
      grain(ctx, W, H, 0.06);
      return cv;
    };
  }

  // ── 美股資料改成背景載入：先讓台股畫面出來，美股資料隨後才抓 ──
  let usLoading = null;
  function ensureUS() {
    if (D.us) return Promise.resolve();
    if (!usLoading) {
      usLoading = loadScript(`data/us.js?v=${encodeURIComponent(D.tw?.updated || Date.now())}`).then(() => {
        D = window.MAP_DATA || D;
        MARKETS.us.data = D.us;
        indexData();
        renderSide();
        if (st.sel && byId[st.sel]) renderPanel();
      }).catch(() => { usLoading = null; toast("美股資料載入失敗，請稍後再試"); });
    }
    return usLoading;
  }
  async function switchMarket(mk) {
    if (mk === "us" && !D.us) { toast("正在載入美股資料…"); await ensureUS(); }
    setMarket(mk);
  }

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
  checkStale();
  (async () => {
    const h0 = readHash();
    const wantUS = h0?.id === "us" || h0?.id?.startsWith("us:");
    if (wantUS || !D.tw) await ensureUS();
    setMarket(wantUS ? "us" : "tw");
    if (h0?.id && byId[h0.id]) {
      if (h0.tab && ["links", "sync", "chain", "fin", "div", "px"].includes(h0.tab)) st.tab = h0.tab;
      pendingFocus = true;
      select(h0.id);
    }
    if (h0?.id === "calc") openCalc();
    if (!D.us) setTimeout(ensureUS, 1200);  // 畫面出來後再抓美股
  })();
  window.addEventListener("hashchange", () => { const h = readHash(); if (h?.id === "calc") return openCalc(); if (h?.id && byId[h.id] && h.id !== st.sel) { if (h.tab) st.tab = h.tab; select(h.id); } });
})();
