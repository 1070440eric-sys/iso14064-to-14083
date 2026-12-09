/* 延伸展區：低碳採購試算
   - 計算：assets/calc/calculation.mjs（碳路領航計算組 v4.2，原檔未改）
   - 資料：assets/calc/automotive.json（同版本唯一正式輸入）
   - 求解：assets/vendor/glpk/glpk.js（glpk.js 4.0.2，GPL-3.0，原檔未改），在瀏覽器內執行
   這支檔案只負責介面：讀資料、呼叫求解、把結果畫出來。 */
import { buildModel, solveWithGLPK, transport } from "./calc/calculation.mjs";
import { initAI } from "./decision-ai.js?v=20261209a";

window.__dcBoot = true;

var $ = function (s, r) { return (r || document).querySelector(s); };
var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

var DEF = { gamma: 60, local_min: 40, max_suppliers: 3, min_quality: 80 };
var state = { cp: 1900, cpT: 1900, link: true, scope: "parts", gamma: 60, local_min: 40, max_suppliers: 3, min_quality: 80, part: { parts: "P06", raw: "R02" } };
var data = null, glpk = null;
var last = null; // 最近一次成功的試算結果
var ai = { update: function () {} };

/* 供應商的在地／進口、再生料比例都從資料讀，家數改了不用改程式 */
function supNote(s) { return s.local ? "台灣在地" : "海運進口"; }
function supShare(id) {
  var o = data.offers.find(function (x) { return x.supplier === id; });
  return o && typeof o.recycled_share === "number" ? o.recycled_share : null;
}
function localIds() { return data.suppliers.filter(function (s) { return s.local; }).map(function (s) { return s.id; }).join("、"); }
var MODE = { road: "公路", road_eu: "公路（歐洲）", rail: "鐵路", sea: "海運", sea_eu_asia: "海運（亞洲—北歐）", hub: "轉運" };
/* 某家供應商的運輸鏈有幾次轉運（從資料算，不寫死） */
function hubCount(id) {
  var o = data.offers.find(function (x) { return x.supplier === id; });
  var r = o && data.routes[o.route];
  return r ? r.filter(function (x) { return x.kind === "hub"; }).length : 0;
}
/* 兩個碳價：材料碳價 cp、運輸碳價 cpT；預設兩者相同 */
function cpText(cp, cpT) { return cp === cpT ? "碳價 " + nf(cp) : "材料碳價 " + nf(cp) + "／運輸碳價 " + nf(cpT); }
function cpp(o, e, t, cp, cpT) { return o.price + (cp * e + cpT * t) / 1000; }

function nf(n, d) { d = d || 0; return Number(n).toLocaleString("zh-TW", { minimumFractionDigits: d, maximumFractionDigits: d }); }
function signed(x, d) { var s = x > 0 ? "+" : x < 0 ? "−" : "±"; return s + nf(Math.abs(x), d); }
function pctSigned(x) { return signed(x * 100, 2) + "%"; }
function wan(n) { return nf(n / 10000, 2); }
function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
function unitOf(scope) { return scope === "parts" ? "件" : "kg"; }
function cfgOf() { return { gamma: state.gamma / 100, local_min: state.local_min / 100, max_suppliers: state.max_suppliers, min_quality: state.min_quality }; }

function setStatus(msg, kind) {
  var el = $("#dcStatus");
  el.textContent = msg;
  el.className = "dc-status" + (kind ? " is-" + kind : "");
}

/* ---------- 深色／淺色（與首頁同一套邏輯、同一個 localStorage 鍵） ---------- */
function themeToggle() {
  var btn = document.getElementById("themeBtn");
  if (!btn) { return; }
  var html = document.documentElement;
  var sys = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  function isDark() { var t = html.getAttribute("data-theme"); return t ? t === "dark" : !!(sys && sys.matches); }
  function sync() {
    var d = isDark();
    btn.setAttribute("aria-pressed", d ? "true" : "false");
    btn.querySelector(".theme-txt").textContent = d ? "淺色" : "深色";
    btn.setAttribute("aria-label", d ? "切換成淺色模式" : "切換成深色模式");
  }
  btn.addEventListener("click", function () {
    var next = isDark() ? "light" : "dark";
    html.setAttribute("data-theme", next);
    try { localStorage.setItem("theme", next); } catch (e) {}
    sync();
  });
  if (sys && sys.addEventListener) { sys.addEventListener("change", sync); }
  sync();
}

/* ---------- 求解：一次只送一個給 worker，結果依參數快取 ---------- */
var queue = Promise.resolve();
var cache = new Map();
function solve(cp, cpT, scope, cfg, snap) {
  var key = JSON.stringify([scope, cp, cpT, cfg, demSig(snap, scope)]);
  if (cache.has(key)) { return cache.get(key); }
  var p = queue.then(function () { return solveWithGLPK(glpk, snap, cp, scope, cfg, cpT); });
  queue = p.catch(function () {});
  cache.set(key, p);
  p.catch(function () { cache.delete(key); });
  return p;
}

var runSeq = 0, timer = 0;
function schedule() { clearTimeout(timer); timer = setTimeout(run, 90); }

async function run() {
  var my = ++runSeq;
  var cp = state.cp, cpT = state.link ? state.cp : state.cpT, scope = state.scope, cfg = cfgOf();
  var snap = snapshot();
  var tot = snap.parts.filter(function (p) { return p.scope === scope; }).reduce(function (s, p) { return s + p.demand; }, 0);
  if (tot <= 0) { renderNone(); return; }
  setStatus("求解中…", "busy");
  var t0 = performance.now(), base, opt;
  try {
    base = await solve(0, 0, scope, cfg, snap);
    opt = cp === 0 && cpT === 0 ? base : await solve(cp, cpT, scope, cfg, snap);
  } catch (e) {
    if (my === runSeq) { setStatus("求解時發生錯誤：" + e.message, "error"); }
    console.error(e);
    return;
  }
  if (my !== runSeq) { return; }
  if (base.status !== "optimal" || opt.status !== "optimal") { renderInfeasible(snap, scope, cfg); return; }
  if (base.violations.length || opt.violations.length) {
    setStatus("求解結果沒有通過限制檢查（" + base.violations.concat(opt.violations).slice(0, 3).join("、") + "），請回報計算組。", "error");
    return;
  }
  var model = buildModel(snap, cp, scope, cfg, cpT);
  last = { cp: cp, cpT: cpT, scope: scope, cfg: cfg, base: base, opt: opt, model: model, data: snap };
  var ms = Math.max(1, Math.round(performance.now() - t0));
  var nCh = demChanged(snap, scope).length;
  setStatus(cpText(cp, cpT) + " 元／t CO₂e：已在你的瀏覽器裡求得最佳解（GLPK，約 " + nf(ms) + " ms）。比較對象是同一組限制" + (nCh ? "、同一份自訂需求" : "") + "、碳價 0 的基準。", "");
  renderKpis();
  renderSplit();
  renderTable();
  renderDetail();
  renderLegs();
  ai.update();
}

function hideOut(msg) {
  $("#dcKpis").hidden = true; $("#dcCheck").hidden = true; $("#dcSplit").hidden = true; $("#dcDetail").hidden = true;
  $("#dcTbody").innerHTML = '<tr><td colspan="5" class="dc-empty">' + esc(msg) + "</td></tr>";
}
function renderInfeasible(snap, scope, cfg) {
  last = null;
  ai.update();
  var bad = snap ? demHints(snap, scope, cfg) : [], u = unitOf(scope);
  if (bad.length) {
    setStatus("這些品項的數量排不出可行的分配：" + bad.map(function (b) {
      return b.p.name + " " + nf(b.p.demand) + " " + u + "（各家最小訂購量 " + b.moq + "，可買上限合計 " + nf(b.cap) + "）";
    }).join("；") + "。數量太小時，分給兩家後達不到最小訂購量；太大則超過產能。請調整「採購需求」或放寬「進階」限制。", "error");
  } else {
    setStatus("在這組限制下找不到可行的訂單分配。常見原因：合作家數太少，但同一家又不能超過單一來源上限；或在地比例太高。請放寬「進階」裡的限制。", "error");
  }
  hideOut("這組需求與限制沒有可行解");
}
function renderNone() {
  last = null;
  ai.update();
  setStatus("這次沒有要買的品項：請在「採購需求」至少填一項數量。", "error");
  hideOut("沒有要買的品項");
}

/* ---------- 採購需求：每個品項的數量可以改，0 = 這次不買 ---------- */
var DEM0 = {};
function snapshot() { return Object.assign({}, data, { parts: data.parts.map(function (p) { return Object.assign({}, p); }) }); }
function demSig(snap, scope) { return snap.parts.filter(function (p) { return p.scope === scope; }).map(function (p) { return p.demand; }).join(","); }
function demChanged(snap, scope) { return snap.parts.filter(function (p) { return p.scope === scope && p.demand !== DEM0[p.id]; }); }
/* 單一品項能不能排出解：在合作家數內找一組供應商，同時滿足需求、產能、單一來源上限、最小訂購量與在地比例 */
function demHints(snap, scope, cfg) {
  var m = buildModel(snap, 0, scope, cfg), S = {}, out = [];
  snap.suppliers.forEach(function (s) { S[s.id] = s; });
  snap.parts.filter(function (p) { return p.scope === scope && p.demand > 0; }).forEach(function (p) {
    var offs = m.offers.filter(function (o) { return o.part === p.id; }).map(function (o) {
      return { c: Math.min(o.capacity, Math.floor(cfg.gamma * p.demand + 1e-9)), m: o.moq, loc: S[o.supplier].local };
    });
    var need = Math.ceil(cfg.local_min * p.demand - 1e-9), ok = false;
    for (var mask = 1; mask < (1 << offs.length) && !ok; mask++) {
      var k = 0, c = 0, mm = 0, lc = 0, valid = true;
      for (var i = 0; i < offs.length; i++) {
        if (!(mask & (1 << i))) { continue; }
        k++; c += offs[i].c; mm += offs[i].m; if (offs[i].loc) { lc += offs[i].c; }
        if (offs[i].m > offs[i].c) { valid = false; }
      }
      ok = valid && k <= cfg.max_suppliers && c >= p.demand && mm <= p.demand && lc >= need;
    }
    if (!ok) {
      var moqs = offs.map(function (o) { return o.m; });
      out.push({ p: p, moq: nf(Math.min.apply(null, moqs)) + (Math.min.apply(null, moqs) === Math.max.apply(null, moqs) ? "" : "–" + nf(Math.max.apply(null, moqs))),
        cap: offs.reduce(function (s, o) { return s + o.c; }, 0) });
    }
  });
  return out;
}
function renderDemand() {
  var u = unitOf(state.scope), step = state.scope === "parts" ? 100 : 500;
  $("#dcDemList").innerHTML = data.parts.filter(function (p) { return p.scope === state.scope; }).map(function (p) {
    return '<label class="dc-dem-row' + (p.demand !== DEM0[p.id] ? " is-mod" : "") + '"><span class="dc-dem-name">' + esc(p.name) +
      "<small>" + esc(p.id) + "・預設 " + nf(DEM0[p.id]) + " " + u + "</small></span>" +
      '<input type="number" inputmode="numeric" min="0" step="' + step + '" value="' + p.demand + '" data-part="' + esc(p.id) +
      '" aria-label="' + esc(p.name) + "採購量（" + u + "）\"></label>";
  }).join("");
  demNote();
}
function demNote() {
  var u = unitOf(state.scope), ps = data.parts.filter(function (p) { return p.scope === state.scope; });
  var tot = ps.reduce(function (s, p) { return s + p.demand; }, 0), tot0 = ps.reduce(function (s, p) { return s + DEM0[p.id]; }, 0);
  var ch = ps.filter(function (p) { return p.demand !== DEM0[p.id]; }), off = ps.filter(function (p) { return p.demand === 0; }).length;
  $("#dcDemNote").textContent = ch.length
    ? "已改 " + ch.length + " 項" + (off ? "（其中 " + off + " 項不買）" : "") + "，合計 " + nf(tot) + " " + u + "（預設 " + nf(tot0) + "）。"
    : "目前是預設需求，合計 " + nf(tot0) + " " + u + "。";
  $("#dcDemSum").textContent = ch.length ? "（已自訂 " + ch.length + " 項）" : "";
}
function bindDemand() {
  data.parts.forEach(function (p) { DEM0[p.id] = p.demand; });
  var list = $("#dcDemList");
  list.addEventListener("input", function (e) {
    var el = e.target.closest("input[data-part]"); if (!el) { return; }
    var v = Number(el.value);
    if (el.value === "" || !Number.isFinite(v) || v < 0 || Math.floor(v) !== v) { return; }
    var p = data.parts.find(function (x) { return x.id === el.getAttribute("data-part"); });
    p.demand = v;
    el.closest(".dc-dem-row").classList.toggle("is-mod", v !== DEM0[p.id]);
    demNote();
    schedule();
  });
  list.addEventListener("change", function (e) {
    var el = e.target.closest("input[data-part]"); if (!el) { return; }
    var p = data.parts.find(function (x) { return x.id === el.getAttribute("data-part"); });
    if (String(p.demand) !== el.value) { el.value = String(p.demand); }
  });
  $("#resetDem").addEventListener("click", function () {
    data.parts.forEach(function (p) { p.demand = DEM0[p.id]; });
    renderDemand();
    schedule();
  });
  renderDemand();
}

/* ---------- KPI ---------- */
function renderKpis() {
  var b = last.base, o = last.opt;
  var red = (b.carbon_kg - o.carbon_kg) / b.carbon_kg;
  var pur = (o.purchase_cost - b.purchase_cost) / b.purchase_cost;
  var cost = (o.cost - b.cost) / b.cost;
  $("#kCarbon").textContent = nf(o.carbon_kg / 1000, 2) + " t";
  $("#kCarbonS").textContent = "碳價 0：" + nf(b.carbon_kg / 1000, 2) + " t｜運輸段 " + nf(o.transport_kg / 1000, 2) + " t（碳價 0：" + nf(b.transport_kg / 1000, 2) + " t）";
  $("#kRed").textContent = nf(red * 100, 2) + "%";
  $("#kRedS").textContent = "少排 " + nf((b.carbon_kg - o.carbon_kg) / 1000, 2) + " t CO₂e";
  $("#kPur").textContent = pctSigned(pur);
  $("#kPurS").textContent = wan(b.purchase_cost) + " → " + wan(o.purchase_cost) + " 萬元（單價 × 數量）";
  $("#kCost").textContent = pctSigned(cost);
  $("#kCostS").textContent = wan(b.cost) + " → " + wan(o.cost) + " 萬元（加上啟用供應商的固定費）";
  $("#dcKpis").hidden = false;

  var chk = $("#dcCheck");
  if (last.cp === 0 && last.cpT === 0) {
    chk.innerHTML = "碳價 0 就是基準：只看價格，再加上各種限制。往右拉碳價，看訂單怎麼移動。";
  } else {
    var okR = red >= 0.10, okC = pur <= 0.03 && cost <= 0.03;
    chk.innerHTML = "模擬 KPI：減碳 ≥ 10% " + (okR ? '<span class="ok">達到</span>' : '<span class="no">未達</span>') +
      "；兩種成本增幅 ≤ 3% " + (okC ? '<span class="ok">達到</span>' : '<span class="no">超過</span>') +
      "。內部碳成本 " + wan(o.carbon_cost) + " 萬元（材料 " + wan(o.material_carbon_cost) + "、運輸 " + wan(o.transport_carbon_cost) + "）只用來比較方案，不是實際要付的錢。";
    var df = o.fixed_cost - b.fixed_cost;
    if (cost > 0.03 && pur <= 0.03 && df > 0) {
      chk.innerHTML += '<span class="dc-fixed-note">含固定費超過 3%，主因是固定合作費：啟用的供應商從 ' + activeIds(b.allocation) + " 換成 " + activeIds(o.allocation) +
        "，固定費 " + wan(b.fixed_cost) + " → " + wan(o.fixed_cost) + " 萬元，光這一項就占 " + signed(df / b.cost * 100, 2) + " 個百分點；純採購只 " + pctSigned(pur) +
        "。這個情境的採購總額小（約 " + nf(b.purchase_cost / 10000) + " 萬元），一筆固定費的影響會被放大。模型把零件和原物料分開求解，固定費各算一次。</span>";
    }
  }
  chk.hidden = false;
}
function activeIds(alloc) {
  var by = sumBySupplier(alloc);
  return data.suppliers.filter(function (s) { return by[s.id] > 0; }).map(function (s) { return s.id; }).join("、");
}

/* ---------- 供應商合計 ---------- */
function offerById() {
  var m = {};
  data.offers.forEach(function (o) { m[o.id] = o; });
  return m;
}
function sumBySupplier(alloc) {
  var by = {}, ob = offerById();
  data.suppliers.forEach(function (s) { by[s.id] = 0; });
  Object.keys(alloc).forEach(function (id) { by[ob[id].supplier] += alloc[id]; });
  return by;
}
function barHTML(by, total, small) {
  var html = '<div class="dc-bar' + (small ? " sm" : "") + '" role="img" aria-label="' +
    data.suppliers.map(function (s) { return s.id + " " + nf(by[s.id]); }).join("，") + '">';
  data.suppliers.forEach(function (s) {
    var share = total ? by[s.id] / total : 0;
    if (share <= 0) { return; }
    var txt = small ? (share >= 0.18 ? s.id + " " + Math.round(share * 100) + "%" : s.id) : (share >= 0.2 ? s.id + "  " + nf(by[s.id]) + "（" + Math.round(share * 100) + "%）" : s.id + " " + Math.round(share * 100) + "%");
    html += '<span class="dc-seg s' + s.id + '" style="flex-basis:' + (share * 100).toFixed(3) + '%"><i>' + esc(txt) + "</i></span>";
  });
  return html + "</div>";
}
function renderSplit() {
  var u = unitOf(last.scope);
  var bb = sumBySupplier(last.base.allocation), oo = sumBySupplier(last.opt.allocation);
  var tot = Object.keys(bb).reduce(function (s, k) { return s + bb[k]; }, 0);
  $("#dcSplitRows").innerHTML =
    '<div class="dc-split-row"><span>碳價 0</span>' + barHTML(bb, tot) + "</div>" +
    '<div class="dc-split-row"><span>' + (last.cp === last.cpT ? "碳價 " + nf(last.cp) : "材料 " + nf(last.cp) + "<br>運輸 " + nf(last.cpT)) + "</span>" + barHTML(oo, tot) + "</div>";
  $("#dcLegend").innerHTML = data.suppliers.map(function (s) {
    var sh = supShare(s.id);
    return '<span><i style="background:var(--sup' + s.id + ')"></i>' + esc(s.id) + "｜" + esc(s.region) + "・" + supNote(s) +
      (sh === null ? "" : "・再生料 " + Math.round(sh * 100) + "%") + "・固定費 " + nf(s.fixed) + " 元</span>";
  }).join("") + "<span>單位：" + u + "</span>";
  $("#dcSplit").hidden = false;
}

/* ---------- 逐項表 ---------- */
function curParts() { return (last && last.data ? last.data : data).parts; }
function partsInScope() { return curParts().filter(function (p) { return p.scope === last.scope; }); }
function perPart(alloc, partId) {
  var by = {};
  data.suppliers.forEach(function (s) { by[s.id] = 0; });
  last.model.offers.forEach(function (o) { if (o.part === partId) { by[o.supplier] += alloc[o.id] || 0; } });
  return by;
}
function carbonDelta(partId) {
  return last.model.offers.reduce(function (s, o) {
    if (o.part !== partId) { return s; }
    return s + ((last.opt.allocation[o.id] || 0) - (last.base.allocation[o.id] || 0)) * (o.e + o.t);
  }, 0);
}
function renderTable() {
  var u = unitOf(last.scope), sel = state.part[last.scope];
  var rows = partsInScope().map(function (p) {
    var b = perPart(last.base.allocation, p.id), o = perPart(last.opt.allocation, p.id);
    var changed = data.suppliers.some(function (s) { return b[s.id] !== o[s.id]; });
    var d = carbonDelta(p.id);
    var dTxt = Math.abs(d) < 0.5 ? "—" : signed(d, 0) + " kg";
    return '<tr tabindex="0" data-part="' + p.id + '"' + (p.id === sel ? ' class="is-sel" aria-selected="true"' : "") + ">" +
      "<td>" + esc(p.name) + (changed ? '<span class="chg">換手</span>' : "") + "<small>" + esc(p.id) + "・" + esc(p.category) + "</small></td>" +
      '<td class="num">' + nf(p.demand) + " " + u + "</td>" +
      '<td class="bar-cell">' + barHTML(b, p.demand, true) + "</td>" +
      '<td class="bar-cell">' + barHTML(o, p.demand, true) + "</td>" +
      '<td class="num ' + (d < -0.5 ? "down" : d > 0.5 ? "up" : "") + '">' + dTxt + "</td></tr>";
  });
  $("#dcTbody").innerHTML = rows.join("");
}
function selectPart(id) {
  state.part[state.scope] = id;
  $$("#dcTbody tr").forEach(function (tr) {
    var on = tr.getAttribute("data-part") === id;
    tr.classList.toggle("is-sel", on);
    if (on) { tr.setAttribute("aria-selected", "true"); } else { tr.removeAttribute("aria-selected"); }
  });
  renderDetail();
  renderLegs();
}

/* ---------- 單項細節：比含碳單價 ---------- */
function renderDetail() {
  var pid = state.part[last.scope];
  var part = curParts().find(function (p) { return p.id === pid; });
  if (!part) { $("#dcDetail").hidden = true; return; }
  var u = unitOf(last.scope), cp = last.cp, cpT = last.cpT, gamma = last.cfg.gamma, on = cp > 0 || cpT > 0;
  var inModel = {};
  last.model.offers.forEach(function (o) { inModel[o.id] = o; });
  var all = data.offers.filter(function (o) { return o.part === pid; });
  var live = all.filter(function (o) { return inModel[o.id]; }).map(function (o) {
    var m = inModel[o.id];
    return { id: o.id, s: o.supplier, price: o.price, e: m.e, t: m.t, cpp: cpp(o, m.e, m.t, cp, cpT),
      ub: Math.min(o.capacity, Math.floor(gamma * part.demand + 1e-9)), moq: o.moq, cap: o.capacity,
      b: last.base.allocation[o.id] || 0, x: last.opt.allocation[o.id] || 0 };
  });
  var best = live.slice().sort(function (a, b) { return a.cpp - b.cpp; })[0];
  var cheap = live.slice().sort(function (a, b) { return a.price - b.price; })[0];
  var green = live.slice().sort(function (a, b) { return (a.e + a.t) - (b.e + b.t); })[0];

  var cards = all.map(function (o) {
    var L = live.find(function (x) { return x.id === o.id; });
    var sup = data.suppliers.find(function (s) { return s.id === o.supplier; });
    var head = '<h5><i style="background:var(--sup' + o.supplier + ')">' + o.supplier + "</i>" + esc(sup.region) +
      (L && best && L.id === best.id && on ? ' <span class="dc-tag">含碳單價最低</span>' : "") + "</h5>";
    if (!L) {
      return '<div class="dc-offer is-out">' + head + '<p class="caption" style="margin-top:0">品質 ' + o.quality +
        " 分，低於門檻 " + last.cfg.min_quality + " 分，<strong>不進模型</strong>。</p></div>";
    }
    return '<div class="dc-offer' + (best && L.id === best.id && on ? " is-best" : "") + '">' + head + "<dl>" +
      "<dt>單價</dt><dd>" + nf(L.price, 1) + " 元</dd>" +
      (typeof o.recycled_share === "number" ? "<dt>再生料</dt><dd>" + Math.round(o.recycled_share * 100) + "%</dd>" : "") +
      "<dt>材料排放</dt><dd>" + nf(L.e, 3) + " kg</dd>" +
      "<dt>運輸排放</dt><dd>" + nf(L.t, 4) + " kg</dd>" +
      "<dt>碳成本</dt><dd>" + nf((cp * L.e + cpT * L.t) / 1000, 2) + " 元</dd>" +
      '<dt>含碳單價</dt><dd class="em">' + nf(L.cpp, 2) + " 元</dd>" +
      "<dt>MOQ／上限</dt><dd>" + nf(L.moq) + "／" + nf(L.ub) + "</dd></dl>" +
      '<p class="dc-qty"><span>碳價 0：<b>' + nf(L.b) + "</b></span><span>現在：<b>" + nf(L.x) + "</b> " + u + "</span></p></div>";
  }).join("");

  var name = function (L) { return L.s; };
  var why = "";
  if (live.length) {
    why = "只看單價，<strong>" + name(cheap) + "</strong> 最便宜（" + nf(cheap.price, 1) + " 元）；材料＋運輸排放最低的是 <strong>" + name(green) +
      "</strong>（" + nf(green.e + green.t, 2) + " kg/" + u + "）。";
    if (on) {
      why += cpText(cp, cpT) + " 元時，含碳單價最低的是 <strong>" + name(best) + "</strong>（" + nf(best.cpp, 2) + " 元）。";
    }
    var res = live.filter(function (L) { return L.x > 0; }).map(function (L) { return L.s + " " + nf(L.x); });
    why += "<br>模型的分配：" + (res.length ? res.join("、") : "—") + " " + u + "。同一家最多 " + Math.round(gamma * 100) +
      "%、台灣供應至少 " + Math.round(last.cfg.local_min * 100) + "%，再加上 MOQ 和要不要多付一家的固定合作費，所以通常不會全押同一家。";
  }
  var el = $("#dcDetail");
  el.innerHTML = "<h4>" + esc(part.name) + "（" + esc(part.id) + "）</h4>" +
    '<p class="dc-sub">需求 ' + nf(part.demand) + " " + u + "・" + esc(part.limitation || "") + "・含碳單價＝單價＋（材料碳價 × 材料排放＋運輸碳價 × 運輸排放）÷ 1000</p>" +
    '<div class="dc-offers">' + cards + "</div>" + (why ? '<p class="dc-why">' + why + "</p>" : "");
  el.hidden = false;
}

/* ---------- 運輸段：把每家路線拆成 TCE ---------- */
function renderLegs() {
  var pid = state.part[last.scope];
  var part = curParts().find(function (p) { return p.id === pid; });
  if (!part) { return; }
  var u = unitOf(last.scope), f = data.factors;
  $("#legsPart").textContent = part.name + "（" + part.id + "）";
  var html = data.offers.filter(function (o) { return o.part === pid; }).map(function (o) {
    var sup = data.suppliers.find(function (s) { return s.id === o.supplier; });
    var route = data.routes[o.route], w = o.shipment_weight_kg / 1000;
    var legs = route.map(function (r) {
      var v, expr;
      if (r.kind === "leg") {
        v = w * r.distance_km * f[r.factor].value;
        expr = nf(w, 3) + " t × " + nf(r.distance_km) + " km × " + f[r.factor].value;
      } else {
        v = w * f[r.factor].value;
        expr = nf(w, 3) + " t × " + f[r.factor].value;
      }
      return '<div class="dc-leg ' + r.factor + '"><b>' + esc(MODE[r.factor] || r.factor) + "｜" + esc(r.name) + "</b><code>" + expr + "</code><span>" + nf(v, 4) + " kg</span></div>";
    }).join("");
    var t = transport(o.shipment_weight_kg, route, f);
    var e = o.bom.reduce(function (s, b) { return s + b.mass_kg * f[b.factor].value; }, 0);
    return '<div class="dc-route"><h4><span style="color:var(--sup' + o.supplier + ')">供應商 ' + o.supplier + "</span>" + esc(sup.region) +
      "<em>路線 " + esc(o.route) + "・單件出貨重 " + nf(o.shipment_weight_kg, 2) + " kg</em></h4>" +
      '<div class="dc-chain">' + legs + "</div>" +
      '<p class="dc-route-tot"><span>運輸合計 <b>' + nf(t, 4) + "</b> kg CO₂e/" + u + "</span><span>材料 <b>" + nf(e, 3) +
      "</b> kg</span><span>運輸占這件的 <b>" + nf(t / (t + e) * 100, 2) + "%</b></span></p></div>";
  }).join("");
  $("#dcRoutes").innerHTML = html +
    '<p class="caption">這個案例裡運輸只占總排放的一小部分，排放差異主要來自材料（原生或再生）。但跨海進口的路線至少有兩次轉運，歐洲航線中途還要轉船；即使距離不計，轉運站仍有排放，這點和展區 04 一樣。歐洲的遠洋大船每噸公里排放比區內短程航線低，可是距離長了 20 倍以上。</p>';
}

/* ---------- 係數與資料說明 ---------- */
function renderFactors() {
  var f = data.factors;
  $("#dcFactors").innerHTML = ["road", "road_eu", "rail", "sea", "sea_eu_asia", "hub"].filter(function (k) { return f[k]; }).map(function (k) {
    return '<div class="dc-factor ' + k + '"><b>' + f[k].value + "</b><span>" + esc(f[k].unit) + "・" + esc(f[k].name) + "</span></div>";
  }).join("");
  if (data.meta) {
    $("#metaVer").textContent = "碳路領航計算組 v" + String(data.meta.version).split("-")[0] + "（" + data.meta.gwp_version + " GWP" + data.meta.gwp_horizon_years + "）";
  }
}

/* ---------- 給 AI 的試算摘要：只放模型算出的數字，AI 只能引用這些 ---------- */
/* 某品項各家的訂購量，例如「A 2,400、F 1,600」；run 是一次試算（last 或之前的） */
function allocText(run, alloc, partId) {
  var by = {};
  run.model.offers.forEach(function (o) { if (o.part === partId) { by[o.supplier] = (by[o.supplier] || 0) + (alloc[o.id] || 0); } });
  var parts = data.suppliers.filter(function (s) { return by[s.id] > 0; }).map(function (s) { return s.id + " " + nf(by[s.id]); });
  return parts.length ? parts.join("、") : "不買";
}
function idList(a) { return a.length ? a.join("、") : "無"; }
function activeList(alloc) {
  var by = sumBySupplier(alloc);
  return data.suppliers.filter(function (s) { return by[s.id] > 0; }).map(function (s) { return s.id; });
}
function limText(run) {
  var cfg = run.cfg, lim = [];
  if (Math.round(cfg.gamma * 100) !== DEF.gamma) { lim.push("單一來源上限 " + Math.round(cfg.gamma * 100) + "%"); }
  if (Math.round(cfg.local_min * 100) !== DEF.local_min) { lim.push("在地比例 " + Math.round(cfg.local_min * 100) + "%"); }
  if (cfg.max_suppliers !== DEF.max_suppliers) { lim.push("合作家數 " + cfg.max_suppliers + " 家"); }
  if (cfg.min_quality !== DEF.min_quality) { lim.push("品質門檻 " + cfg.min_quality + " 分"); }
  var dch = demChanged(run.data, run.scope);
  if (dch.length) { lim.push("自訂需求：" + dch.map(function (p) { return p.name + " " + (p.demand ? nf(p.demand) : "不買"); }).join("、")); }
  return cpText(run.cp, run.cpT) + " 元、" + (run.scope === "parts" ? "汽車零件" : "原物料") + "情境、" + (lim.length ? lim.join("、") : "限制都是預設值");
}
function runRed(run) { return (run.base.carbon_kg - run.opt.carbon_kg) / run.base.carbon_kg; }
/* 和使用者上一次問 AI 時的試算比較；差異由程式算好，AI 只要照著講 */
function cmpText(prev) {
  var L = [], o = last.opt, po = prev.opt;
  L.push("和上一次問 AI 時的試算相比（「上一次」是指上一次的試算結果，不是碳價 0 的基準；格式都是「上一次 → 這一次」）：");
  L.push("- 條件：" + limText(prev) + " → " + limText(last));
  L.push("- 排放：" + nf(po.carbon_kg / 1000, 2) + " t（比自己的基準少 " + nf(runRed(prev) * 100, 2) + "%）→ " + nf(o.carbon_kg / 1000, 2) + " t（比自己的基準少 " + nf(runRed(last) * 100, 2) + "%）");
  L.push("- 成本增幅（和各自碳價 0 的基準比）：純採購 " + pctSigned((po.purchase_cost - prev.base.purchase_cost) / prev.base.purchase_cost) + " → " + pctSigned((o.purchase_cost - last.base.purchase_cost) / last.base.purchase_cost) +
    "；含固定合作費 " + pctSigned((po.cost - prev.base.cost) / prev.base.cost) + " → " + pctSigned((o.cost - last.base.cost) / last.base.cost));
  L.push("- 合作供應商：" + idList(activeList(po.allocation)) + " → " + idList(activeList(o.allocation)));
  if (prev.scope !== last.scope) {
    L.push("- 兩次的情境不同（品項不一樣），只能比較整體，不能逐項比較。");
    return L;
  }
  var ch = partsInScope().filter(function (p) { return allocText(prev, po.allocation, p.id) !== allocText(last, o.allocation, p.id); });
  L.push("- 分配有變的品項：" + (ch.length ? "" : "無"));
  ch.forEach(function (p) { L.push("    " + p.id + " " + p.name + "：" + allocText(prev, po.allocation, p.id) + " → " + allocText(last, o.allocation, p.id)); });
  return L;
}
/* 某品項基準 → 目前各家增減，例如「A −2,400、G +2,400、F 不變」 */
function deltaText(partId) {
  var pb = perPart(last.base.allocation, partId), po = perPart(last.opt.allocation, partId), out = [], keep = [];
  data.suppliers.forEach(function (s) {
    var d = po[s.id] - pb[s.id];
    if (d) { out.push(s.id + " " + (d > 0 ? "+" : "−") + nf(Math.abs(d))); }
    else if (pb[s.id] > 0) { keep.push(s.id); }
  });
  return out.concat(keep.length ? [keep.join("、") + " 不變"] : []).join("、");
}
function offerLine(o, part) {
  var cp = last.cp, cpT = last.cpT, b = last.base.allocation[o.id] || 0, x = last.opt.allocation[o.id] || 0;
  var ub = Math.min(o.capacity, Math.floor(last.cfg.gamma * part.demand + 1e-9));
  return "    " + o.supplier + "：單價 " + nf(o.price, 1) + " 元、材料排放 " + nf(o.e, 3) + " kg、運輸排放 " + nf(o.t, 4) +
    " kg、含碳單價 " + nf(cpp(o, o.e, o.t, cp, cpT), 2) + " 元、MOQ " + nf(o.moq) + "、產能 " + nf(o.capacity) +
    "、可買上限 " + nf(ub) + (ub < o.capacity ? "（需求量的 " + Math.round(last.cfg.gamma * 100) + "%，不是產能上限）" : "（受產能限制）") +
    "；訂購量 基準 " + nf(b) + " → 目前 " + nf(x);
}
function aiContext(prev) {
  if (!last) { return null; }
  var b = last.base, o = last.opt, u = unitOf(last.scope), cfg = last.cfg;
  var red = (b.carbon_kg - o.carbon_kg) / b.carbon_kg;
  var L = [];
  L.push("情境：" + (last.scope === "parts" ? "汽車零件 13 種" : "原物料（鋼材、鋁材）") + "，單位：" + u + "。模擬資料（匿名供應商、模擬價格與路線），排放係數為 IPCC " + ((data.meta && data.meta.gwp_version) || "AR6") + " GWP100 的公開代理值（材料為國際 EPD／產業平均，運輸為 GLEC v3.1 預設值）。");
  L.push("模擬內部碳價（非環境部碳費）：材料碳 " + nf(last.cp) + " 元／t CO2e、運輸碳 " + nf(last.cpT) + " 元／t CO2e" + (last.cp === last.cpT ? "（兩者相同，是預設做法）" : "（使用者把兩者分開設定）") +
    "。含碳單價＝單價＋（材料碳價 × 材料排放＋運輸碳價 × 運輸排放）÷ 1000。比較基準：同一組限制、碳價 0。");
  var dch = demChanged(last.data, last.scope);
  if (dch.length) {
    L.push("採購需求已由使用者自訂：" + dch.map(function (p) { return p.name + " " + (p.demand ? nf(p.demand) + " " + u : "不買") + "（預設 " + nf(DEM0[p.id]) + "）"; }).join("；") + "。");
  }
  L.push("限制：同一品項向同一家最多買該品項需求量的 " + Math.round(cfg.gamma * 100) + "%，也不能超過那家的產能；每個品項向台灣在地供應商（" + localIds() + "）至少 " + Math.round(cfg.local_min * 100) +
    "%；合作家數最多 " + cfg.max_suppliers + " 家；品質低於 " + cfg.min_quality + " 分的報價不進模型；要嘛不買、要嘛至少買到 MOQ；啟用一家供應商要付一次固定合作費。");
  var locs = data.suppliers.filter(function (s) { return s.local; }).map(function (s) { return s.id; });
  var imps = data.suppliers.filter(function (s) { return !s.local; }).map(function (s) { return s.id; });
  L.push("供應商分兩類：台灣在地 " + idList(locs) + "；海運進口 " + idList(imps) + "。描述供應商在地或進口時，以這一行為準。");
  L.push("供應商：" + data.suppliers.map(function (s) {
    var sh = supShare(s.id);
    return s.id + "＝" + s.region + "（" + (s.local ? "台灣在地" : "非在地，海運進口，運輸鏈有 " + hubCount(s.id) + " 次轉運") + (sh === null ? "" : "，再生料 " + Math.round(sh * 100) + "%") +
      "，固定合作費 " + nf(s.fixed) + " 元，品質 " + s.quality + " 分）";
  }).join("；"));
  L.push("讀法：碳價 0 的基準分配就已經符合上面所有限制。目前的分配和基準不同，原因是碳價把排放算進了成本；限制只決定每家最多、最少能買多少（例如單一來源上限讓同一品項要分給兩家），不是換供應商的原因。");
  L.push("整體結果（基準 → 目前）：");
  L.push("- 材料＋運輸排放：" + nf(b.carbon_kg / 1000, 2) + " t → " + nf(o.carbon_kg / 1000, 2) + " t，減少 " + nf(red * 100, 2) + "%（" + nf((b.carbon_kg - o.carbon_kg) / 1000, 2) + " t）");
  L.push("- 其中運輸排放：" + nf(b.transport_kg / 1000, 2) + " t → " + nf(o.transport_kg / 1000, 2) + " t");
  L.push("- 純採購金額：" + wan(b.purchase_cost) + " 萬元 → " + wan(o.purchase_cost) + " 萬元（" + pctSigned((o.purchase_cost - b.purchase_cost) / b.purchase_cost) + "）");
  L.push("- 含固定合作費：" + wan(b.cost) + " 萬元 → " + wan(o.cost) + " 萬元（" + pctSigned((o.cost - b.cost) / b.cost) + "）");
  var actB = activeList(b.allocation), actO = activeList(o.allocation);
  L.push("- 其中固定合作費：" + wan(b.fixed_cost) + " 萬元（合作 " + idList(actB) + "）→ " + wan(o.fixed_cost) + " 萬元（合作 " + idList(actO) + "）；新啟用 " +
    idList(actO.filter(function (id) { return actB.indexOf(id) < 0; })) + "，不再合作 " + idList(actB.filter(function (id) { return actO.indexOf(id) < 0; })));
  L.push("- 內部碳成本：" + wan(o.carbon_cost) + " 萬元，其中材料 " + wan(o.material_carbon_cost) + " 萬元、運輸 " + wan(o.transport_carbon_cost) + " 萬元（只用來比較方案，不是實際要付的錢）");
  var bb = sumBySupplier(b.allocation), oo = sumBySupplier(o.allocation);
  L.push("- 各供應商訂購量合計：基準 " + data.suppliers.map(function (s) { return s.id + " " + nf(bb[s.id]); }).join("、") +
    " → 目前 " + data.suppliers.map(function (s) { return s.id + " " + nf(oo[s.id]); }).join("、"));
  var changed = [], same = [], sel = state.part[last.scope];
  partsInScope().forEach(function (p) {
    var pb = perPart(b.allocation, p.id), po = perPart(o.allocation, p.id);
    var ch = data.suppliers.some(function (s) { return pb[s.id] !== po[s.id]; });
    (ch ? changed : same).push(p);
  });
  function block(p, title) {
    L.push(title + p.id + " " + p.name + "（需求 " + nf(p.demand) + " " + u + "，排放變化 " + signed(carbonDelta(p.id), 0) + " kg）：");
    L.push("    分配（碳價 0 的基準 → 目前）：" + allocText(last, b.allocation, p.id) + " → " + allocText(last, o.allocation, p.id) + "；變化：" + deltaText(p.id));
    last.model.offers.filter(function (x) { return x.part === p.id; }).forEach(function (x) { L.push(offerLine(x, p)); });
    data.offers.filter(function (x) { return x.part === p.id && !last.model.offers.some(function (m) { return m.id === x.id; }); })
      .forEach(function (x) { L.push("    " + x.supplier + "：品質 " + x.quality + " 分，低於門檻，不進模型"); });
  }
  if (changed.length) { L.push("和碳價 0 的基準相比，換了供應商的品項："); changed.forEach(function (p) { block(p, "* "); }); }
  else { L.push("和碳價 0 的基準相比，換了供應商的品項：無（分配和基準相同）"); }
  if (same.length) { L.push("分配沒變的品項：" + same.map(function (p) { return p.id + " " + p.name; }).join("、")); }
  var sp = curParts().find(function (p) { return p.id === sel; });
  if (sp && changed.indexOf(sp) < 0 && sp.scope === last.scope) { block(sp, "使用者目前在看的品項："); }
  else if (sp) { L.push("使用者目前在看的品項：" + sp.id + " " + sp.name); }
  if (last.cp > 0 || last.cpT > 0) {
    L.push("模擬 KPI（挑預設碳價用的標準，不是模型限制）：減碳 ≥ 10% " + (red >= 0.1 ? "達到" : "未達") + "；純採購與含固定費增幅 ≤ 3% " +
      (((o.purchase_cost - b.purchase_cost) / b.purchase_cost <= 0.03 && (o.cost - b.cost) / b.cost <= 0.03) ? "達到" : "超過"));
  }
  if (prev && prev !== last) { L.push(""); cmpText(prev).forEach(function (x) { L.push(x); }); }
  return L.join("\n");
}

/* 預設碳價以計算組的 automotive.json 為準（config.default_cp），換版時不必改 HTML */
function applyDefaultCp() {
  var d = data && data.config && Number(data.config.default_cp);
  if (!d && d !== 0) { return; }
  state.cp = d;
  $("#cp").value = String(d);
  $("#cpOut").textContent = nf(d);
  var dt = Number(data.config.default_cp_transport);
  if (!dt && dt !== 0) { dt = d; }
  state.cpT = dt; state.link = dt === d;
  syncCpT();
  var btn = $("#cpDefaultBtn");
  if (btn) { btn.setAttribute("data-cp", String(d)); btn.textContent = nf(d) + "（預設）"; }
  var t = $("#cpDefaultTxt");
  if (t) { t.textContent = nf(d); }
}

/* ---------- 綁定控制項 ---------- */
function syncPresets() {
  $$(".dc-presets .btn").forEach(function (b) { b.classList.toggle("is-on", Number(b.getAttribute("data-cp")) === state.cp); });
}
function syncCpT() {
  var el = $("#cpT"); if (!el) { return; }
  if (state.link) { state.cpT = state.cp; }
  el.value = String(state.cpT);
  el.disabled = state.link;
  $("#cpTOut").textContent = nf(state.cpT);
  $("#cpLink").checked = state.link;
  $("#cpTNote").textContent = state.link ? "（跟上面的碳價相同）" : state.cpT === state.cp ? "（和材料碳價相同）" : "（材料碳價的 " + (state.cp ? nf(state.cpT / state.cp * 100) + "%" : "—") + "）";
}
function setCp(v) {
  state.cp = v;
  $("#cp").value = String(v);
  $("#cpOut").textContent = nf(v);
  syncCpT();
  syncPresets();
  schedule();
}
function bind() {
  $("#cp").addEventListener("input", function (e) { setCp(Number(e.target.value)); });
  $("#cpT").addEventListener("input", function (e) { state.cpT = Number(e.target.value); syncCpT(); schedule(); });
  $("#cpLink").addEventListener("change", function (e) { state.link = e.target.checked; if (!state.link) { state.cpT = state.cp; } syncCpT(); schedule(); });
  $$(".dc-presets .btn").forEach(function (b) { b.addEventListener("click", function () { setCp(Number(b.getAttribute("data-cp"))); }); });
  $$(".dc-scope .case-tab").forEach(function (b) {
    b.addEventListener("click", function () {
      state.scope = b.getAttribute("data-scope");
      $$(".dc-scope .case-tab").forEach(function (x) { var on = x === b; x.classList.toggle("is-on", on); x.setAttribute("aria-pressed", on ? "true" : "false"); });
      renderDemand();
      schedule();
    });
  });
  var adv = [["gamma", "gamma", "gammaOut"], ["localMin", "local_min", "localMinOut"], ["maxSup", "max_suppliers", "maxSupOut"], ["minQ", "min_quality", "minQOut"]];
  adv.forEach(function (a) {
    $("#" + a[0]).addEventListener("input", function (e) {
      state[a[1]] = Number(e.target.value);
      $("#" + a[2]).textContent = e.target.value;
      schedule();
    });
  });
  $("#resetAdv").addEventListener("click", function () {
    adv.forEach(function (a) { state[a[1]] = DEF[a[1]]; $("#" + a[0]).value = String(DEF[a[1]]); $("#" + a[2]).textContent = String(DEF[a[1]]); });
    schedule();
  });
  var tb = $("#dcTbody");
  tb.addEventListener("click", function (e) { var tr = e.target.closest("tr[data-part]"); if (tr) { selectPart(tr.getAttribute("data-part")); } });
  tb.addEventListener("keydown", function (e) {
    if (e.key !== "Enter" && e.key !== " ") { return; }
    var tr = e.target.closest("tr[data-part]"); if (!tr) { return; }
    e.preventDefault(); selectPart(tr.getAttribute("data-part"));
  });
  syncPresets();
}

async function init() {
  themeToggle();
  setStatus("正在載入試算資料與求解器…", "busy");
  try {
    var res = await fetch(new URL("./calc/automotive.json", import.meta.url));
    if (!res.ok) { throw new Error("HTTP " + res.status); }
    data = await res.json();
  } catch (e) {
    setStatus("讀不到試算資料（" + e.message + "）。請用網址開啟這一頁，例如 GitHub Pages。", "error");
    return;
  }
  renderFactors();
  applyDefaultCp();
  try {
    var mod = await import("./vendor/glpk/glpk.js");
    glpk = await mod.default();
  } catch (e) {
    console.error(e);
    setStatus("求解器載入失敗，試算台暫時無法使用；下方的算法與資料說明仍可閱讀。", "error");
    return;
  }
  bind();
  bindDemand();
  ai = initAI(aiContext, function () { return last; });
  run();
}

init();
