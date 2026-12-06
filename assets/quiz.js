/* 測驗卷頁（quiz.html）：A／B 卷各 30 題
   - 題庫在 quiz-bank.js，和展區 07 的隨機 8 題共用；每題的 p 欄位決定收在哪一張卷。
   - 交卷前可以改答案；交卷後看分數和每題解析，再換另一張卷。
   - 作答進度只存在這個分頁（sessionStorage），關掉分頁就清掉。 */
(function () {
  "use strict";

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function $(s) { return document.querySelector(s); }

  /* 深色／淺色：和首頁同一套邏輯、同一個 localStorage 鍵 */
  (function themeToggle() {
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
  })();

  var QB = window.QUIZ_BANK, root = $("#paper"), tabs = $("#qpTabs");
  if (!QB || !root || !tabs) {
    if (root) { root.innerHTML = '<p class="qp-msg">題庫沒有載入，請重新整理頁面。</p>'; }
    return;
  }

  var PAPERS = ["A", "B"], KEYS = "ABCD";
  function items(p) {
    return QB.site.filter(function (q) { return q.p === p; }).map(function (q) { return { it: q, kind: "site" }; })
      .concat(QB.ipas.filter(function (q) { return q.p === p; }).map(function (q) { return { it: q, kind: "ipas" }; }));
  }
  var LIST = { A: items("A"), B: items("B") };

  /* 進度：{ cur, A: { ans: {題號: 選項}, done }, B: … }；題庫改過（題數不同）就重來 */
  var SKEY = "quizPaper.v1", SIG = LIST.A.length + "/" + LIST.B.length;
  function fresh() { return { ans: {}, done: false }; }
  var state = (function () {
    try {
      var s = JSON.parse(sessionStorage.getItem(SKEY) || "null");
      if (s && s.sig === SIG && s.A && s.B) { return s; }
    } catch (e) {}
    return { sig: SIG, cur: "A", A: fresh(), B: fresh() };
  })();
  function save() { try { sessionStorage.setItem(SKEY, JSON.stringify(state)); } catch (e) {} }
  var h = (location.hash || "").replace("#", "").toUpperCase();
  if (h === "A" || h === "B") { state.cur = h; }

  var confirming = false;

  function answered(p) { return Object.keys(state[p].ans).length; }
  function score(p) {
    var n = 0;
    LIST[p].forEach(function (x, i) { if (state[p].ans[i] === x.it.a) { n++; } });
    return n;
  }
  function other(p) { return p === "A" ? "B" : "A"; }

  function tblHTML(t) {
    return '<table class="mc-tbl"><thead><tr>' + t.head.map(function (c) { return '<th scope="col">' + esc(c) + "</th>"; }).join("") +
      "</tr></thead><tbody>" + t.rows.map(function (r) {
        return "<tr>" + r.map(function (c, k) { return k === 0 ? '<th scope="row">' + esc(c) + "</th>" : "<td>" + esc(c) + "</td>"; }).join("") + "</tr>";
      }).join("") + "</tbody></table>";
  }

  function renderTabs() {
    tabs.innerHTML = PAPERS.map(function (p) {
      var st = state[p], n = LIST[p].length, a = answered(p);
      var sub = st.done ? "已交卷・" + score(p) + " / " + n + " 題答對" : a ? "作答中・" + a + " / " + n : "未開始・" + n + " 題";
      return '<button type="button" class="qp-tab' + (p === state.cur ? " is-on" : "") + (st.done ? " is-done" : "") +
        '" data-p="' + p + '" aria-pressed="' + (p === state.cur ? "true" : "false") + '"><b>' + p + " 卷</b><span>" + sub + "</span></button>";
    }).join("");
  }

  function qHTML(x, i, done, pick) {
    var it = x.it, cls = "mc";
    if (done) { cls += pick === it.a ? " is-right" : " is-wrong"; }
    var fb = "";
    if (done) {
      var head = pick === it.a ? "答對了！" : pick === undefined ? "沒有作答，正確答案是 " + KEYS[it.a] + "。" : "差一點，正確答案是 " + KEYS[it.a] + "。";
      fb = "<p><strong>" + head + "</strong>" + esc(it.why) + "</p>";
    }
    return '<li class="' + cls + '" data-i="' + i + '" id="q' + (i + 1) + '"><p class="mc-q"><b>Q' + (i + 1) + "</b>" + esc(it.q) + "</p>" +
      (it.src ? '<p class="mc-src">出處：' + esc(it.src) + "</p>" : "") + (it.tbl ? tblHTML(it.tbl) : "") +
      '<div class="mc-opts" role="group" aria-label="第 ' + (i + 1) + ' 題選項">' +
      it.opts.map(function (o, k) {
        var c = "mc-opt";
        if (done) { if (k === it.a) { c += " is-ans"; } if (k === pick) { c += " is-pick"; } }
        else if (k === pick) { c += " is-sel"; }
        return '<button type="button" class="' + c + '" data-k="' + k + '"' + (done ? " disabled" : ' aria-pressed="' + (k === pick ? "true" : "false") + '"') +
          '><span class="mc-key">' + KEYS[k] + "</span>" + esc(o) + "</button>";
      }).join("") + '</div><div class="mc-fb" aria-live="polite">' + fb + "</div></li>";
  }

  function resultHTML(p) {
    var n = LIST[p].length, s = score(p), o = other(p), od = state[o].done;
    var msg = s === n ? "全對！兩個標準的分工、運輸鏈的算法都很熟了。"
      : s >= Math.ceil(n * 0.8) ? "很穩！把答錯的題目和解析看一遍就好。"
      : s >= Math.ceil(n * 0.6) ? "及格了。把答錯的題目看一遍，再回對應的展區補一下。"
      : "沒關係，回到參觀路線再走一次，答案都在展區裡。";
    return '<p class="mc-total"><b>' + s + " / " + n + "</b> 題答對（" + p + " 卷）</p><p>" + msg + "</p>" +
      '<div class="qp-actions">' +
      '<button type="button" class="btn primary" data-act="switch">' + (od ? "看 " + o + " 卷的結果" : "換寫 " + o + " 卷 →") + "</button>" +
      '<button type="button" class="btn" data-act="retry">重寫 ' + p + " 卷</button>" +
      (s < n ? '<label class="qp-only"><input type="checkbox" id="qpOnly"> 只看答錯的題目</label>' : "") +
      "</div>";
  }

  function render() {
    var p = state.cur, st = state[p], L = LIST[p], done = st.done;
    var nSite = L.filter(function (x) { return x.kind === "site"; }).length, nIpas = L.length - nSite;
    var html = '<div class="qp-head"><h2 id="paperTitle">' + p + " 卷</h2><p>" + L.length + " 題：本展題目 " + nSite + " 題、iPAS 公告試題 " + nIpas +
      " 題。" + (done ? "已交卷，下面每一題都有解析。" : "每題選一個答案，交卷前都可以改；全部選完再按最下面的「交卷」。") + "</p></div>";
    if (done) { html += '<div class="qp-result" id="qpResult" aria-live="polite">' + resultHTML(p) + "</div>"; }
    html += '<div class="qp-body" id="qpBody">';
    html += '<h3 class="qp-sec">一、本展題目 <small>答案都在前面的展區</small></h3><ol class="quiz quiz-mc qp-list">';
    L.forEach(function (x, i) { if (x.kind === "site") { html += qHTML(x, i, done, st.ans[i]); } });
    html += "</ol>";
    if (nIpas) {
      html += '<h3 class="qp-sec">二、iPAS 公告試題 <small>題目與選項取自經濟部 iPAS 淨零碳規劃管理師 115 年公告試題；解析是本展寫的</small></h3><ol class="quiz quiz-mc qp-list">';
      L.forEach(function (x, i) { if (x.kind === "ipas") { html += qHTML(x, i, done, st.ans[i]); } });
      html += "</ol>";
    }
    html += "</div>";
    html += '<div class="qp-bar" id="qpBar">' + (done
      ? '<span class="qp-prog">' + p + " 卷：" + score(p) + " / " + L.length + ' 題答對</span><span class="qp-msg"></span>' +
        '<button type="button" class="btn primary" data-act="switch">' + (state[other(p)].done ? "看 " + other(p) + " 卷的結果" : "換寫 " + other(p) + " 卷 →") + "</button>"
      : '<span class="qp-prog" id="qpProg"></span><span class="qp-msg" id="qpMsg" aria-live="polite"></span>' +
        '<button type="button" class="btn primary" data-act="submit">交卷</button>') + "</div>";
    root.innerHTML = html;
    renderTabs();
    prog();
  }

  function prog() {
    var el = $("#qpProg");
    if (el) { el.textContent = "已作答 " + answered(state.cur) + " / " + LIST[state.cur].length; }
  }
  function firstBlank(p) {
    for (var i = 0; i < LIST[p].length; i++) { if (state[p].ans[i] === undefined) { return i; } }
    return -1;
  }
  function scrollToEl(el) { if (el) { el.scrollIntoView({ behavior: "smooth", block: "start" }); } }

  function submit() {
    var p = state.cur, left = LIST[p].length - answered(p), msg = $("#qpMsg");
    if (left > 0 && !confirming) {
      confirming = true;
      var fb = firstBlank(p);
      msg.innerHTML = "還有 " + left + ' 題沒作答，沒作答的算錯。再按一次「交卷」確定，或<a href="#q' + (fb + 1) + '" data-act="jump" data-i="' + fb + '">跳到第 ' + (fb + 1) + " 題</a>。";
      return;
    }
    confirming = false;
    state[p].done = true;
    save();
    render();
    scrollToEl($("#qpResult"));
  }

  function go(p) {
    confirming = false;
    state.cur = p;
    save();
    render();
    try { history.replaceState(null, "", "#" + p); } catch (e) {}
    scrollToEl($("#qpTabs"));
  }

  tabs.addEventListener("click", function (e) {
    var b = e.target.closest ? e.target.closest(".qp-tab") : null;
    if (b && b.getAttribute("data-p") !== state.cur) { go(b.getAttribute("data-p")); }
  });

  root.addEventListener("click", function (e) {
    var t = e.target.closest ? e.target.closest("[data-act], .mc-opt") : null;
    if (!t) { return; }
    var act = t.getAttribute("data-act"), p = state.cur;
    if (act === "submit") { submit(); return; }
    if (act === "switch") { go(other(p)); return; }
    if (act === "retry") { confirming = false; state[p] = fresh(); save(); render(); scrollToEl($("#qpTabs")); return; }
    if (act === "jump") { e.preventDefault(); scrollToEl(document.getElementById("q" + (+t.getAttribute("data-i") + 1))); return; }
    if (t.classList.contains("mc-opt") && !t.disabled && !state[p].done) {
      var li = t.closest(".mc"), i = +li.getAttribute("data-i"), k = +t.getAttribute("data-k");
      state[p].ans[i] = k;
      confirming = false;
      var m = $("#qpMsg"); if (m) { m.textContent = ""; }
      li.querySelectorAll(".mc-opt").forEach(function (b) {
        var on = +b.getAttribute("data-k") === k;
        b.classList.toggle("is-sel", on);
        b.setAttribute("aria-pressed", on ? "true" : "false");
      });
      save();
      prog();
      renderTabs();
    }
  });

  root.addEventListener("change", function (e) {
    if (!e.target || e.target.id !== "qpOnly") { return; }
    var on = e.target.checked, body = $("#qpBody");
    body.classList.toggle("only-wrong", on);
    // 整段都答對的區塊（含標題）一起收起來
    body.querySelectorAll(".qp-list").forEach(function (ol) {
      var hide = on && !ol.querySelector(".mc.is-wrong");
      ol.hidden = hide;
      if (ol.previousElementSibling) { ol.previousElementSibling.hidden = hide; }
    });
  });

  render();
})();
