/* 延伸展區：AI 白話解說（選用）
   - 連的是使用者自己設定的模型伺服器（OpenAI 相容 API）：本機（例如 Strata 預設 http://127.0.0.1:8080/v1），
     或另一台電腦用 Tailscale 分享的 https 網址。只填主機時自動補上 /v1。
   - 只有使用者按下「連線」才會碰本機位址；一般訪客打開網頁不會自動連線。
   - 數字全部由最佳化模型算出，AI 只解釋；系統提示要求它只能引用試算結果裡的數字。
   - 設定（端點、模型、API key）只存在這個瀏覽器的 localStorage，不會送到任何其他地方。 */

var KEY = { ep: "dcAi.endpoint", model: "dcAi.model", key: "dcAi.key", on: "dcAi.enabled" };
var DEFAULT_EP = "http://127.0.0.1:8080/v1";

var SYSTEM = [
  "你是「碳路領航」低碳採購試算的解說助理，對象是採購人員與第一次接觸碳管理的人。",
  "規則：",
  "1. 只能引用使用者訊息裡「試算結果」提供的數字，不可以自己算新數字、估計或編造數據；需要的數字資料裡沒有，就直說沒有。",
  "2. 訂單分配是混合整數規劃（MILP）求出的最佳解。你只解釋為什麼會這樣分，不要說是 AI 做的決定，也不要提出不同的數字。",
  "3. 用繁體中文（台灣用語），白話、精簡：先講結論，再講原因；預設 250 字以內，可以條列。",
  "4. 這是模擬資料（匿名供應商、模擬價格與路線、公開代理係數），需要時用一句話提醒即可。",
  "5. 問題跟這次試算無關時，簡短回答後拉回試算。"
].join("\n");

var $ = function (s) { return document.querySelector(s); };
function load(k, d) { try { var v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } }
function save(k, v) { try { if (v === null) { localStorage.removeItem(k); } else { localStorage.setItem(k, v); } } catch (e) {} }
function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

/* 模型回覆是 Markdown；只轉粗體、條列與換行，其餘一律當純文字 */
function md(s) {
  var out = [], list = false;
  esc(s).split(/\n/).forEach(function (line) {
    var m = line.match(/^\s*(?:[-*•]|\d+[.)、])\s+(.*)$/);
    var t = (m ? m[1] : line).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/^#{1,4}\s*/, "");
    if (m) { if (!list) { out.push("<ul>"); list = true; } out.push("<li>" + t + "</li>"); return; }
    if (list) { out.push("</ul>"); list = false; }
    if (t.trim()) { out.push("<p>" + t + "</p>"); }
  });
  if (list) { out.push("</ul>"); }
  return out.join("");
}
/* 推理型模型可能把思考過程包在 <think>…</think> 裡，畫面上不顯示 */
function stripThink(s) {
  s = s.replace(/<think>[\s\S]*?<\/think>/g, "");
  var i = s.indexOf("<think>");
  return i >= 0 ? s.slice(0, i) : s;
}

export function initAI(getContext) {
  var root = $("#dcAi");
  if (!root) { return { update: function () {} }; }
  var ep = $("#aiEndpoint"), modelSel = $("#aiModel"), keyIn = $("#aiKey"), remember = $("#aiRemember");
  var state = $("#aiState"), log = $("#aiLog"), btnExplain = $("#aiExplain"), btnStop = $("#aiStop");
  var form = $("#aiAskForm"), ask = $("#aiAsk"), btnConnect = $("#aiConnect"), corsHint = $("#aiCors");
  var connected = false, ctrl = null, history = [], ctxVersion = 0, histVersion = -1;

  ep.value = load(KEY.ep, DEFAULT_EP);
  var savedKey = load(KEY.key, "");
  if (savedKey) { keyIn.value = savedKey; remember.checked = true; }
  if (corsHint) { corsHint.textContent = '"cors_origins": ["' + location.origin + '"]'; }

  function base() {
    var u = ep.value.trim().replace(/\/+$/, "");
    return /^https?:\/\/[^\/]+$/i.test(u) ? u + "/v1" : u;
  }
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
    if (res && (res.status === 401 || res.status === 403)) { return "模型伺服器拒絕存取（HTTP " + res.status + "）：請在「連線設定」填入 API key。"; }
    if (res) { return "模型伺服器回應錯誤（HTTP " + res.status + "）。端點通常要以 /v1 結尾。"; }
    if (e && e.name === "AbortError") { return "已停止。"; }
    return "連不到 " + base() + "。請確認：① 服務正在執行，網址正確（本機以外要用 https；用 Tailscale 網址時，這台裝置也要登入同一個 tailnet）；② 直接連 Strata 時，它的 cors_origins 要加入 " + location.origin + "（經 New API 則不用）；③ 瀏覽器詢問是否允許存取本機或私人網路時按允許。";
  }

  async function connect() {
    setState("連線中…", "busy");
    save(KEY.ep, base());
    if (remember.checked && keyIn.value.trim()) { save(KEY.key, keyIn.value.trim()); } else { save(KEY.key, null); }
    var res;
    try {
      res = await fetch(base() + "/models", { headers: headers() });
      if (!res.ok) { throw new Error("http"); }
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

  async function send(userText, display) {
    if (!connected) { return; }
    var ctx = getContext();
    if (!ctx) { note("先等試算完成，再請 AI 解釋。", "err"); return; }
    if (histVersion !== ctxVersion) { history = []; histVersion = ctxVersion; }
    var first = history.length === 0;
    var msg = first ? "【試算結果】\n" + ctx + "\n\n【問題】\n" + userText : userText;
    history.push({ role: "user", content: msg });
    bubble("user", esc(display || userText));
    var out = bubble("ai", '<p class="dc-ai-wait">思考中…</p>');
    setBusy(true);
    ctrl = new AbortController();
    var res, text = "";
    try {
      res = await fetch(base() + "/chat/completions", {
        method: "POST", headers: headers(), signal: ctrl.signal,
        body: JSON.stringify({ model: modelSel.value, stream: true, temperature: 0.3, max_tokens: 900,
          messages: [{ role: "system", content: SYSTEM }].concat(history) })
      });
      if (!res.ok) { throw new Error("http"); }
      var ct = res.headers.get("content-type") || "";
      if (ct.indexOf("text/event-stream") < 0 || !res.body) {
        var j = await res.json();
        text = (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || "";
        out.innerHTML = md(stripThink(text)) || "<p>（模型沒有回覆內容）</p>";
      } else {
        var reader = res.body.getReader(), dec = new TextDecoder(), buf = "", done = false;
        while (!done) {
          var r = await reader.read();
          if (r.done) { break; }
          buf += dec.decode(r.value, { stream: true });
          var lines = buf.split(/\r?\n/);
          buf = lines.pop();
          for (var i = 0; i < lines.length; i++) {
            var L = lines[i].trim();
            if (L.indexOf("data:") !== 0) { continue; }
            var data = L.slice(5).trim();
            if (data === "[DONE]") { done = true; break; }
            try {
              var c = JSON.parse(data).choices;
              var delta = c && c[0] && (c[0].delta || c[0].message) || {};
              if (typeof delta.content === "string") { text += delta.content; }
            } catch (e) {}
          }
          var shown = stripThink(text);
          if (shown.trim()) { out.innerHTML = md(shown); }
        }
        if (!stripThink(text).trim()) { out.innerHTML = "<p>（模型沒有回覆內容）</p>"; }
      }
      history.push({ role: "assistant", content: stripThink(text) });
    } catch (e) {
      history.pop();
      if (text && stripThink(text).trim()) { out.insertAdjacentHTML("beforeend", '<p class="dc-ai-cut">（回覆中斷）</p>'); }
      else { out.remove(); }
      note(explainError(e, res && !res.ok ? res : null), e && e.name === "AbortError" ? "" : "err");
      if (!(e && e.name === "AbortError") && !(res && res.ok)) { if (!res) { connected = false; setState("未連線", "error"); } }
    } finally {
      ctrl = null;
      setBusy(false);
    }
  }

  btnConnect.addEventListener("click", connect);
  modelSel.addEventListener("change", function () { save(KEY.model, modelSel.value); if (connected) { setState("已連線：" + modelSel.value, "ok"); } });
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
  $("#aiClear").addEventListener("click", function () { history = []; log.innerHTML = ""; log.hidden = true; });
  remember.addEventListener("change", function () { if (!remember.checked) { save(KEY.key, null); } });

  setBusy(false);
  // 之前在這個瀏覽器連過，才自動重連；第一次來的訪客不會去碰本機位址
  if (load(KEY.on, "") === "1") { connect(); }

  return {
    update: function () {
      ctxVersion++;
      if (history.length) { note("試算條件改了，下一次提問會用新的結果重新開始。"); history = []; }
    }
  };
}
