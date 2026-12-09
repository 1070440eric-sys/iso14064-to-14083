/* 延伸展區：AI 白話解說（選用）
   - 連的是使用者自己設定的模型伺服器（OpenAI 相容 API）：本機（例如 Strata 預設 http://127.0.0.1:8080/v1），
     或另一台電腦用 Tailscale 分享的 https 網址。只填主機時自動補上 /v1；
     貼成完整的 …/v1/chat/completions、多打了斜線，也會自動整理成 …/v1。
   - 只有使用者按下「連線」才會碰本機位址；一般訪客打開網頁不會自動連線。
   - 數字全部由最佳化模型算出，AI 只解釋；系統提示要求它只能引用試算結果裡的數字。
   - 解釋不需要模型先「思考」，請求預設帶 chat_template_kwargs.enable_thinking=false（llama.cpp、vLLM、Strata
     都認得，New API 會照轉）；伺服器回 400/422 就改回不帶。思考內容不論放在 reasoning_content / reasoning 欄位，
     或夾在回覆裡（<think>…</think>、Gemma 4 的 <|channel>thought…<channel|>），都不當成答案顯示。
   - 設定（端點、模型、API key）只存在這個瀏覽器的 localStorage，不會送到任何其他地方。 */

var KEY = { ep: "dcAi.endpoint", model: "dcAi.model", key: "dcAi.key", on: "dcAi.enabled" };
var DEFAULT_EP = "http://127.0.0.1:8080/v1";

var SYSTEM = [
  "你是「碳路領航」低碳採購試算的解說助理，對象是採購人員與第一次接觸碳管理的人。",
  "規則：",
  "1. 只能引用使用者訊息裡「試算結果」提供的數字，不可以自己算新數字、估計或編造數據；需要的數字資料裡沒有，就直說沒有。",
  "2. 訂單分配是混合整數規劃（MILP）求出的最佳解。你只解釋為什麼會這樣分，不要說是 AI 做的決定，也不要提出不同的數字。",
  "3. 用繁體中文（台灣用語），白話、精簡：先講結論，再講原因；預設 250 字以內，可以條列。只用一般文字和 Markdown 粗體、條列，不要用 LaTeX 或 $…$ 數學語法，箭頭直接寫 →。",
  "4. 這是模擬資料（匿名供應商、模擬價格與路線、公開代理係數），需要時用一句話提醒即可。",
  "5. 問題跟這次試算無關時，簡短回答後拉回試算。",
  "6. 解釋原因時，以「碳價把排放算進成本」為主：比較各家的含碳單價（材料碳和運輸碳可能用不同碳價，照資料裡寫的算）。限制條件只用來說明為什麼要分給兩家、為什麼買不到更多，不要說成換供應商的原因。",
  "7. 供應商是台灣在地還是海運進口，照資料裡的「供應商分兩類」寫。各品項怎麼分，照「分配（碳價 0 的基準 → 目前）」那行寫：箭頭左邊是碳價 0 的基準，右邊是目前；「變化」寫的「不變」就是兩邊一樣。不要自己推。",
  "8. 資料裡有「和上一次問 AI 時的試算相比」那一段時，使用者問差別就照那一段寫；那裡的「上一次」是上一次的試算結果，不是碳價 0 的基準。沒有那一段，就直說你只看得到這一次的結果。"
].join("\n");

var $ = function (s) { return document.querySelector(s); };
function load(k, d) { try { var v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } }
function save(k, v) { try { if (v === null) { localStorage.removeItem(k); } else { localStorage.setItem(k, v); } } catch (e) {} }
function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

/* 模型有時會用 LaTeX 寫箭頭、乘號或下標（$\rightarrow$、CO$_2$），換成一般字元。
   只處理看起來像 LaTeX 的 $…$（裡面有反斜線指令或下標），NT$2,100 這類金額不會被動到 */
var TEX = { rightarrow: "→", to: "→", longrightarrow: "→", Rightarrow: "⇒", implies: "⇒", leftarrow: "←", leftrightarrow: "↔",
  uparrow: "↑", downarrow: "↓", times: "×", cdot: "·", le: "≤", leq: "≤", ge: "≥", geq: "≥", approx: "≈", ne: "≠", neq: "≠",
  pm: "±", sim: "～", "%": "%" };
function sub(d) { return d.replace(/\d/g, function (c) { return "₀₁₂₃₄₅₆₇₈₉".charAt(+c); }); }
function sup(d) { return d.replace(/\d/g, function (c) { return "⁰¹²³⁴⁵⁶⁷⁸⁹".charAt(+c); }); }
function tex(s) {
  function conv(t) {
    return t.replace(/\\(?:text|textrm|textbf|mathrm|mathbf)\{([^{}]*)\}/g, "$1")
      .replace(/\\([A-Za-z]+|%)/g, function (m, k) { return TEX.hasOwnProperty(k) ? TEX[k] : m; })
      .replace(/_\{?(\d+)\}?/g, function (m, d) { return sub(d); })
      .replace(/\^\{?(\d+)\}?/g, function (m, d) { return sup(d); })
      .replace(/\\[,;! ]/g, " ").replace(/[{}]/g, "");
  }
  s = s.replace(/\$\$?([^$\n]{1,120}?)\$\$?/g, function (all, inner) {
    if (!/\\[A-Za-z%]|[_^]\{?\d/.test(inner)) { return all; }
    var t = conv(inner);
    return /\\[A-Za-z]/.test(t) ? all : t.trim();
  });
  return s.replace(/\\(rightarrow|Rightarrow|leftarrow|times|leq?|geq?|approx|neq?|pm|cdot)(?![A-Za-z])/g, function (m, k) { return TEX[k]; })
    .replace(/\\%/g, "%");
}

/* 模型回覆是 Markdown；只轉粗體、斜體、條列與換行，其餘一律當純文字 */
function md(s) {
  var out = [], list = false;
  esc(tex(s)).split(/\n/).forEach(function (line) {
    var m = line.match(/^\s*(?:[-*•]|\d+[.)、])\s+(.*)$/);
    var t = (m ? m[1] : line).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^*\w])\*(?!\s)([^*]+?)\*(?![*\w])/g, "$1<em>$2</em>").replace(/^#{1,4}\s*/, "");
    if (m) { if (!list) { out.push("<ul>"); list = true; } out.push("<li>" + t + "</li>"); return; }
    if (list) { out.push("</ul>"); list = false; }
    if (t.trim()) { out.push("<p>" + t + "</p>"); }
  });
  if (list) { out.push("</ul>"); }
  return out.join("");
}
/* 推理型模型可能把思考過程夾在回覆裡：<think>…</think>，或 Gemma 4 的 <|channel>thought…<channel|>。
   回傳 [答案, 思考]；還沒收尾的思考也算思考 */
function splitThink(s) {
  var th = [];
  s = s.replace(/<think>([\s\S]*?)<\/think>/g, function (_, t) { th.push(t); return ""; })
       .replace(/<\|channel>(?:thought)?([\s\S]*?)<channel\|>/g, function (_, t) { th.push(t); return ""; });
  ["<think>", "<|channel>"].forEach(function (tag) {
    var i = s.indexOf(tag);
    if (i >= 0) { th.push(s.slice(i + tag.length)); s = s.slice(0, i); }
  });
  return [s, th.join("\n").trim()];
}
/* content 可能是字串，也可能是 [{type:"text", text:"…"}] */
function txt(v) {
  if (typeof v === "string") { return v; }
  if (Array.isArray(v)) { return v.map(function (p) { return typeof p === "string" ? p : (p && typeof p.text === "string" ? p.text : ""); }).join(""); }
  return "";
}
/* 端點整理：補 http(s)://、合併重複斜線、去掉貼進來的 /chat/completions 或 /models、只有主機時補 /v1 */
function norm(raw) {
  var u = String(raw || "").trim();
  if (!u) { return DEFAULT_EP; }
  if (!/^https?:\/\//i.test(u)) { u = (/^(localhost|127\.|\[::1\])/i.test(u) ? "http://" : "https://") + u; }
  var m = u.match(/^(https?:\/\/[^\/?#]+)([^?#]*)/i);
  if (!m) { return u; }
  var path = m[2].replace(/\/{2,}/g, "/").replace(/\/+$/, "")
    .replace(/\/(chat\/completions|completions|models)$/i, "").replace(/\/+$/, "");
  return m[1] + (path || "/v1");
}

export function initAI(getContext, getRun) {
  var root = $("#dcAi");
  if (!root) { return { update: function () {} }; }
  var ep = $("#aiEndpoint"), modelSel = $("#aiModel"), keyIn = $("#aiKey"), remember = $("#aiRemember");
  var state = $("#aiState"), log = $("#aiLog"), btnExplain = $("#aiExplain"), btnStop = $("#aiStop");
  var form = $("#aiAskForm"), ask = $("#aiAsk"), btnConnect = $("#aiConnect"), corsHint = $("#aiCors");
  var connected = false, ctrl = null, history = [], ctxVersion = 0, histVersion = -1;
  var usedRun = null, prevRun = null;   // 上一段對話用的試算：條件改了以後，讓 AI 能比較兩次
  var thinkOff = true;   // 請伺服器關掉思考；伺服器不接受這個參數就改成 false

  ep.value = norm(load(KEY.ep, DEFAULT_EP));
  var savedKey = load(KEY.key, "");
  if (savedKey) { keyIn.value = savedKey; remember.checked = true; }
  if (corsHint) { corsHint.textContent = '"cors_origins": ["' + location.origin + '"]'; }

  function base() { return norm(ep.value); }
  function headers() {
    var h = { "Content-Type": "application/json" };
    if (keyIn.value.trim()) { h.Authorization = "Bearer " + keyIn.value.trim(); }
    return h;
  }
  function setState(txt, kind) { state.textContent = txt; state.className = "dc-ai-state" + (kind ? " is-" + kind : ""); }
  function setBusy(b) {
    btnExplain.disabled = b || !connected;
    ask.disabled = b || !connected;
    form.querySelector("button").disabled = b || !connected;
    btnStop.hidden = !b;
  }
  function explainError(e, res) {
    var said = e && e.detail ? "伺服器說：" + String(e.detail).slice(0, 200) : "";
    if (res && (res.status === 401 || res.status === 403)) { return "模型伺服器拒絕存取（HTTP " + res.status + "）：請確認「連線設定」的 API key。" + said; }
    if (res && res.status === 404) { return "模型伺服器回應錯誤（HTTP 404）：端點通常是 …/v1，目前是 " + base() + "。" + said; }
    if (res) { return "模型伺服器回應錯誤（HTTP " + res.status + "）。" + said; }
    if (e && e.name === "AbortError") { return "已停止。"; }
    return "連不到 " + base() + "。請確認：① 服務正在執行，網址正確（本機以外要用 https；私人網路的網址，這台裝置也要連得到那個網路）；② 模型服務的 CORS 要允許 " + location.origin + "；③ 瀏覽器詢問是否允許存取本機或私人網路時按允許。";
  }

  /* 錯誤訊息屬於當時的連線狀態：重新連線時先清掉，連上後就不會留著舊的錯誤 */
  function clearErrors() {
    Array.prototype.forEach.call(log.querySelectorAll(".dc-ai-msg.info.err"), function (n) { n.remove(); });
    if (!log.children.length) { log.hidden = true; }
  }
  async function httpError(res) {
    var e = new Error("http");
    try {
      var j = await res.json();
      e.detail = (j.error && (j.error.message || (typeof j.error === "string" ? j.error : ""))) || j.message || j.detail || "";
    } catch (_) {}
    return e;
  }

  async function connect() {
    setState("連線中…", "busy");
    clearErrors();
    thinkOff = true;
    ep.value = base();
    save(KEY.ep, base());
    if (remember.checked && keyIn.value.trim()) { save(KEY.key, keyIn.value.trim()); } else { save(KEY.key, null); }
    var res;
    try {
      res = await fetch(base() + "/models", { headers: headers() });
      if (!res.ok) { throw await httpError(res); }
      var j = await res.json();
      var ids = (j.data || j.models || []).map(function (m) { return m.id || m.name; }).filter(Boolean);
      var want = load(KEY.model, ids[0] || "");
      modelSel.innerHTML = (ids.length ? ids : [want || "default"]).map(function (id) {
        return '<option value="' + esc(id) + '"' + (id === want ? " selected" : "") + ">" + esc(id) + "</option>";
      }).join("");
      connected = true;
      save(KEY.on, "1");
      setState("已連線：" + modelSel.value, "ok");
      setBusy(false);
    } catch (e) {
      connected = false;
      setState("未連線", "error");
      note(explainError(e, res && !res.ok ? res : null), "err");
      setBusy(false);
    }
  }

  function bubble(role, html) {
    var d = document.createElement("div");
    d.className = "dc-ai-msg " + role;
    d.innerHTML = html;
    log.appendChild(d);
    log.hidden = false;
    d.scrollIntoView({ block: "nearest", behavior: "smooth" });
    return d;
  }
  function note(txt, kind) { bubble("info" + (kind ? " " + kind : ""), esc(txt)); }

  async function post(msgs) {
    function body(off) {
      var b = { model: modelSel.value, stream: true, temperature: 0.3, max_tokens: 2048, messages: msgs };
      if (off) { b.chat_template_kwargs = { enable_thinking: false }; }
      return JSON.stringify(b);
    }
    function go(off) { return fetch(base() + "/chat/completions", { method: "POST", headers: headers(), signal: ctrl.signal, body: body(off) }); }
    var r = await go(thinkOff);
    if (thinkOff && (r.status === 400 || r.status === 422)) {   // 伺服器不收 chat_template_kwargs：不帶再送一次
      var r2 = await go(false);
      if (r2.ok) { thinkOff = false; }
      return r2;
    }
    return r;
  }

  /* 收尾：有答案就顯示答案；只有思考、或什麼都沒有，就說清楚發生什麼事，思考內容收在可展開的區塊 */
  function settle(out, text, reasoning, why, srvErr) {
    var parts = splitThink(text), ans = parts[0].trim(), th = (reasoning + "\n" + parts[1]).trim();
    if (ans) {
      out.innerHTML = md(ans);
      if (why === "length") { out.insertAdjacentHTML("beforeend", '<p class="dc-ai-cut">（到了字數上限，回覆可能沒講完）</p>'); }
      return ans;
    }
    var msg;
    if (srvErr) { msg = "模型服務回報錯誤：" + String(srvErr).slice(0, 200); }
    else if (th) {
      msg = "模型這次只輸出思考過程，沒有寫出答案" + (why === "length" ? "（思考就用完了字數上限）" : "") +
        "。這個模型服務沒有照「關閉思考」的設定走；可以在模型服務端關掉這個模型的思考模式（thinking / reasoning），或換一個模型。";
    } else { msg = "模型沒有回覆內容" + (why ? "（結束原因：" + why + "）" : "") + "。可以再試一次，或換一個模型。"; }
    out.innerHTML = '<p class="dc-ai-cut">' + esc(msg) + "</p>" +
      (th ? '<details class="dc-ai-think"><summary>看模型的思考過程（' + th.length + " 字）</summary><pre>" + esc(th) + "</pre></details>" : "");
    return "";
  }

  async function send(userText, display) {
    if (!connected) { return; }
    var run = getRun ? getRun() : null;
    if (histVersion !== ctxVersion) { history = []; histVersion = ctxVersion; }
    var first = history.length === 0;
    if (first) { prevRun = (usedRun && run && usedRun !== run) ? usedRun : null; }
    var ctx = getContext(prevRun);
    if (!ctx) { note("先等試算完成，再請 AI 解釋。", "err"); return; }
    if (run) { usedRun = run; }
    var msg = first ? "【試算結果】\n" + ctx + "\n\n【問題】\n" + userText : userText;
    history.push({ role: "user", content: msg });
    bubble("user", esc(display || userText));
    var out = bubble("ai", '<p class="dc-ai-wait">思考中…</p>');
    setBusy(true);
    ctrl = new AbortController();
    var res, text = "", reasoning = "", why = "", srvErr = "";
    function eat(o) {
      if (!o) { return; }
      if (o.error) { srvErr = typeof o.error === "string" ? o.error : (o.error.message || JSON.stringify(o.error)); return; }
      var c = o.choices && o.choices[0];
      if (!c) { return; }
      var d = c.delta || c.message || {};
      text += txt(d.content) || (typeof c.text === "string" ? c.text : "");
      var r = d.reasoning_content || d.reasoning;
      if (typeof r === "string") { reasoning += r; }
      if (c.finish_reason) { why = c.finish_reason; }
    }
    function line(L) {   // 回傳 true 表示串流結束
      L = L.trim();
      if (L.indexOf("data:") !== 0) { return false; }
      var data = L.slice(5).trim();
      if (data === "[DONE]") { return true; }
      try { eat(JSON.parse(data)); } catch (e) {}
      return false;
    }
    function paint() {
      var p = splitThink(text);
      if (p[0].trim()) { out.innerHTML = md(p[0]); }
      else if (reasoning || p[1]) { out.innerHTML = '<p class="dc-ai-wait">思考中…（已想 ' + (reasoning.length + p[1].length) + " 字）</p>"; }
    }
    try {
      res = await post([{ role: "system", content: SYSTEM }].concat(history));
      if (!res.ok) { throw await httpError(res); }
      var ct = res.headers.get("content-type") || "";
      if (ct.indexOf("text/event-stream") >= 0 && res.body) {
        var reader = res.body.getReader(), dec = new TextDecoder(), buf = "", done = false;
        while (!done) {
          var r = await reader.read();
          if (r.done) { line(buf); break; }
          buf += dec.decode(r.value, { stream: true });
          var lines = buf.split(/\r?\n/);
          buf = lines.pop();
          for (var i = 0; i < lines.length; i++) { if (line(lines[i])) { done = true; break; } }
          paint();
        }
        if (done) { reader.cancel().catch(function () {}); }
      } else {
        var raw = await res.text();
        if (/^\s*data:/m.test(raw)) { raw.split(/\r?\n/).some(line); } else { eat(JSON.parse(raw)); }
      }
      var ans = settle(out, text, reasoning, why, srvErr);
      if (ans) { history.push({ role: "assistant", content: ans }); }
      else { history.pop(); }   // 沒答案的一輪不留在對話紀錄裡
    } catch (e) {
      history.pop();
      var aborted = e && e.name === "AbortError", part = splitThink(text)[0];
      if (part.trim()) { out.innerHTML = md(part); out.insertAdjacentHTML("beforeend", '<p class="dc-ai-cut">（回覆中斷）</p>'); }
      else { out.remove(); }
      if (res && res.ok && !aborted) { note("模型服務回了看不懂的格式（" + ((e && e.message) || e) + "）。", "err"); }
      else { note(explainError(e, res && !res.ok ? res : null), aborted ? "" : "err"); }
      if (!aborted && !res) { connected = false; setState("未連線", "error"); }
    } finally {
      ctrl = null;
      setBusy(false);
    }
  }

  btnConnect.addEventListener("click", connect);
  modelSel.addEventListener("change", function () { save(KEY.model, modelSel.value); thinkOff = true; if (connected) { setState("已連線：" + modelSel.value, "ok"); } });
  /* 公開網站沒有模型連線：提供一份預設條件的解說範例（團隊用本地模型產生、人工核對後整理），讓訪客知道 AI 會講什麼 */
  var SAMPLE = [
    "**解說範例**（預設條件：內部碳價 1,900 元、汽車零件、預設限制；由團隊的本地模型產生，人工核對後整理）",
    "【結論】把碳成本算進來後，13 個品項裡只有 2 個換了供應商：總排放從 763.20 t 降到 556.28 t（−27.11%），採購加固定合作費多 0.97%，在 3% 以內。",
    "【換了哪些】",
    "- P01 電池模組鋁外殼：600 件從 A（中國華東）改向 E（荷蘭），F 保留 400 件",
    "- P06 鋁合金輪圈：2,400 件從 A 改向 E，F 保留 1,600 件",
    "【為什麼】E 的單價最高，但再生鋁 90%，材料碳少很多；算進碳成本後，每件輪圈 E 是 2,738.7 元，比 A 的 2,765.3 元便宜。台灣的 G 只貴 1.4 元，運輸碳價調高約 11% 就會換回 G。",
    "【限制】同一家最多買 60%，每個品項在地至少 40%，所以台灣的 F 保留四成訂單。"
  ].join("\n");
  $("#aiSample").addEventListener("click", function () {
    var run = getRun ? getRun() : null;
    var red = run && run.base && run.opt ? (run.base.carbon_kg - run.opt.carbon_kg) / run.base.carbon_kg : null;
    var isDefault = run && run.scope === "parts" && run.cp === 1900 && run.cpT === 1900 && red !== null && Math.abs(red - 0.2711) < 0.0005;
    if (!isDefault) { note("這是預設條件的範例；你目前調過條件，數字會和上面的表格不同。按「恢復預設」再看會對得上。"); }
    bubble("ai", md(SAMPLE));
  });

  btnExplain.addEventListener("click", function () {
    send("請用白話解釋這次試算：碳價帶來什麼改變、哪些品項換了供應商、為什麼，以及成本代價。", "請 AI 解釋這次試算");
  });
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var q = ask.value.trim();
    if (!q) { return; }
    ask.value = "";
    send(q);
  });
  btnStop.addEventListener("click", function () { if (ctrl) { ctrl.abort(); } });
  $("#aiClear").addEventListener("click", function () { history = []; usedRun = null; prevRun = null; log.innerHTML = ""; log.hidden = true; });
  remember.addEventListener("change", function () { if (!remember.checked) { save(KEY.key, null); } });

  setBusy(false);
  // 之前在這個瀏覽器連過，才自動重連；第一次來的訪客不會去碰本機位址
  if (load(KEY.on, "") === "1") { connect(); }

  return {
    update: function () {
      ctxVersion++;
      if (history.length) { note("試算條件改了，下一次提問會用新的結果重新開始；AI 也會拿到上一次的重點，可以問兩次差在哪。"); history = []; }
    }
  };
}
