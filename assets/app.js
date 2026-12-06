/* =========================================================
   從 ISO 14064 到 ISO 14083 — 互動邏輯
   純原生 JS，無相依、無建置步驟。
   ========================================================= */
(function () {
  "use strict";

  /* ---------------------------------------------------------
     1. 術語資料
     定義依據：ISO 官方標準頁（標題／範圍）、
     CLECAT 譯自 Umweltbundesamt 之《Guide to ISO 14083》Glossary、
     NQA《An Introduction to ISO 14064-1》。
     plain／eg 欄位為本展以白話重述，非標準原文。
     --------------------------------------------------------- */
  var GLOSS = [
    {
      id: "tce", abbr: "TCE", en: "Transport Chain Element", zh: "運輸鏈元素",
      cat: "chain",
      def: "運輸鏈中的一個段落：貨物或旅客由同一運具在某一段移動，或在其中通過一個轉運節點。它取代舊標準 EN 16258 的「Leg（路段）」說法。",
      plain: "把一趟運輸切成可以單獨檢視的積木。一塊可能是「卡車跑的一段」，也可能是「在轉運站被搬上搬下的那一下」。",
      eg: "一批貨：卡車 50 km → 轉運站 A（卡車→火車）→ 貨列 500 km → 轉運站 B（火車→卡車） → 卡車 100 km，就是五個 TCE。",
      src: "Guide to ISO 14083（CLECAT／Umweltbundesamt）Glossary、§3.1"
    },
    {
      id: "tc", abbr: "TC", en: "Transport Chain", zh: "運輸鏈",
      cat: "chain",
      def: "貨物或旅客從一個起點到一個終點的運輸過程，由一連串 TCE 組成。",
      plain: "整趟旅程本身，從出貨到收貨。",
      eg: "上面那五個 TCE 加起來，就是一條完整的運輸鏈。",
      src: "Guide to ISO 14083 Glossary、§3.1"
    },
    {
      id: "hub", abbr: "HO / HOC", en: "Hub operation / Hub operation category", zh: "轉運作業／轉運作業類別",
      cat: "chain",
      def: "Hub operation 指貨物（如物流場站）或旅客（如客運站）的轉運、裝卸；性質相近的 hub operation 彙整成 Hub operation category（HOC）。Hub 本身也是一個 TCE。",
      plain: "貨物在中間被集中、分流、換運具的那個節點。轉運站不是「路過就沒事」，它會耗能、會排碳。",
      eg: "貨櫃在轉運站從卡車吊上貨列；機場把貨物從卡車轉上貨機。",
      src: "Guide to ISO 14083 Glossary、§3.2、Table 1"
    },
    {
      id: "hub-activity", abbr: "H", en: "Hub activity", zh: "轉運活動量",
      cat: "data",
      def: "描述一個 hub 處理了多少量的單位，通常以噸（t）或旅客人數（pax）表示。",
      plain: "這個轉運站經手了多少貨（或多少人），跟距離無關。",
      eg: "10 噸貨在轉運站卸櫃再裝櫃，hub activity 就是 10 t。",
      src: "Guide to ISO 14083 Glossary、§3.2"
    },
    {
      id: "transport-activity", abbr: "T", en: "Transport activity", zh: "運輸活動量",
      cat: "data",
      def: "描述運輸做了多少工作的量，貨運常用噸公里（tkm）、客運常用旅客公里（pkm）。",
      plain: "「搬多重」乘上「搬多遠」。這是排放計算裡的乘數。",
      eg: "10 噸貨運 500 km，運輸活動量 = 500 km × 10 t = 5,000 tkm。",
      src: "Guide to ISO 14083 Glossary、§3.2"
    },
    {
      id: "to-toc", abbr: "TO / TOC", en: "Transport operation / Transport operation category", zh: "運輸作業／運輸作業類別",
      cat: "chain",
      def: "Transport operation 指使用運具運送貨物或旅客；性質相近的 TO 在某段期間內彙整成 TOC。取代 EN 16258 的「vehicle operation system」。",
      plain: "「哪一種車、用什麼燃料、怎麼跑」的組合。同一批柴油連結卡車可以歸成同一類，一起算一個排放強度。",
      eg: "12 輛 Euro 6a-c 的柴油連結卡車歸成一個 TOC，一起算每噸公里排放。",
      src: "Guide to ISO 14083 Glossary、§3.2"
    },
    {
      id: "allocation", abbr: "Allocation", en: "Allocation", zh: "排放分配",
      cat: "data",
      def: "當一個運輸或轉運過程同時服務超過一種功能（例如同時載貨與載客），必須把溫室氣體活動或排放在不同貨物或旅客群體間分割。14083 規定以實際質量為基礎，也可使用標準附件提供的旅客當量等標準值。",
      plain: "一台車裝三批貨，不能把整趟排放都算給其中一批。要按「誰佔了多少」來分。",
      eg: "同一班貨列同時載貨車廂與客車廂，排放要依實際質量（含旅客行李）在貨與客之間分配。",
      src: "Guide to ISO 14083 §4.2.2、Table 5"
    },
    {
      id: "operation", abbr: "GVO / GHEO", en: "Operation GHG emissions", zh: "營運溫室氣體排放",
      cat: "ghg",
      def: "因運具或 hub 的運轉而產生的溫室氣體排放。取代 EN 16258 的 Tank-to-Wheel（TTW）。",
      plain: "運具與轉運站「實際運轉」當下排的碳：燃料燃燒、燃料洩漏、冷媒外洩，不只是排氣管。場站若用外購電力，發電的排放不在這層，算能源供應。",
      eg: "卡車引擎燒柴油從排氣管排出的 CO₂、冷藏車外洩的冷媒、轉運站堆高機燒的燃料。",
      src: "Guide to ISO 14083 Glossary、§1.2"
    },
    {
      id: "energy-provision", abbr: "GVEP / GHEEP", en: "Energy provision GHG emissions", zh: "能源供應溫室氣體排放",
      cat: "ghg",
      def: "能源載體（含電力）在生產、儲存、加工與配送過程中所產生的溫室氣體排放。取代 EN 16258 的 Well-to-Tank（WTT）。",
      plain: "燃料還沒進油箱之前就已經排過的碳：開採、煉製、運到加油站、發電。",
      eg: "柴油從油井到煉油廠再到加油站的過程排放；電動車用的電在發電端產生的排放。",
      src: "Guide to ISO 14083 Glossary、§1.2"
    },
    {
      id: "total-ghg", abbr: "G_T", en: "Total GHG emissions", zh: "總溫室氣體排放",
      cat: "ghg",
      def: "能源供應排放與營運排放的合計。取代 EN 16258 的 Well-to-Wheel（WTW）。",
      plain: "油井到車輪全部加起來，才是 14083 要報的數。",
      eg: "能源供應 22.56 g CO₂e/MJ ＋ 營運 75.26 g CO₂e/MJ（柴油，歐洲能源載體表）≈ 97.82 g CO₂e/MJ。",
      src: "Guide to ISO 14083 Glossary、Table 17"
    },
    {
      id: "ef", abbr: "ε", en: "GHG emission factor", zh: "溫室氣體排放因子",
      cat: "data",
      def: "把溫室氣體活動（能源消耗、甲烷洩漏、冷媒損失等）換算成溫室氣體排放的係數。",
      plain: "一個換算倍數：每燒一 MJ 的柴油，等於排多少 CO₂e。",
      eg: "柴油營運排放約 75.26 g CO₂e/MJ、含能源供應約 97.82 g CO₂e/MJ（歐洲數值，僅供示意）。",
      src: "Guide to ISO 14083 Glossary、§4.2.1、Table 17"
    },
    {
      id: "intensity", abbr: "g", en: "GHG emission intensity", zh: "溫室氣體排放強度",
      cat: "data",
      def: "與對應的運輸或轉運活動相關的溫室氣體排放，常用每噸公里或每噸表示。",
      plain: "「每搬一噸一公里，大概排多少」。用它乘活動量，就得到排放量。",
      eg: "公路 0.150 kg CO₂e/tkm、鐵路 0.014 kg CO₂e/tkm：同距離下鐵路低一個數量級。",
      src: "Guide to ISO 14083 Glossary、§4.2"
    },
    {
      id: "primary", abbr: "", en: "Primary data", zh: "一次資料",
      cat: "data",
      def: "來自直接量測，或可由直接量測值計算得到的資料。國內盤查指引與 iPAS 考試常稱「一級數據」（也有人說初級數據）。",
      plain: "自己量出來、或從自己量的數字算出來的，不是抄平均值。",
      eg: "車隊自己的油耗紀錄、場站自己的用電表讀數。",
      src: "Guide to ISO 14083 Glossary、§2.2、§4.2.3"
    },
    {
      id: "secondary", abbr: "", en: "Secondary data", zh: "二次資料",
      cat: "data",
      def: "不符合一次資料要求者，包含模型推估資料與預設值。國內盤查指引與 iPAS 考試常稱「二級數據」（也有人說次級數據）。",
      plain: "拿別人建好的模型或表裡的預設值來用。可以用，但要在報告裡說明。",
      eg: "查一張公開的「每噸公里平均排放」表來估算自己的運輸。",
      src: "Guide to ISO 14083 Glossary、§2.2、§4.2.3"
    },
    {
      id: "sfd", abbr: "SFD / GCD", en: "Shortest feasible distance / Great circle distance", zh: "最短可行距離／大圓距離",
      cat: "data",
      def: "SFD 是考量既有基礎設施與適用運具後，最合適的最短路線；GCD 是地球表面兩點間的最短距離。",
      plain: "SFD 是「這種車實際能走的最短路」，不是直線距離。空駛、繞路怎麼處理，標準另有調整因數。",
      eg: "卡車走公路網的 SFD 50 km；若油耗是以實際行駛距離量得，指南示範用 5% 的調整因數。",
      src: "Guide to ISO 14083 Glossary、§3.2.1、Table 3"
    },
    {
      id: "co2e", abbr: "CO₂e", en: "Carbon dioxide equivalent", zh: "二氧化碳當量",
      cat: "ghg",
      def: "以全球暖化潛勢把不同溫室氣體換算成相同單位的表達方式，讓 CO₂、CH₄、N₂O 等可以相加比較。",
      plain: "把各種溫室氣體都折算成「相當於多少 CO₂」，才能加總成一個數字。",
      eg: "甲烷的暖化效應比 CO₂ 強很多，所以 1 噸甲烷會換算成遠大於 1 噸的 CO₂e。",
      src: "通識性定義；換算值依適用標準與選用的評估報告而異，本展未採用特定數值"
    },
    {
      id: "ghg", abbr: "GHG", en: "Greenhouse gas", zh: "溫室氣體",
      cat: "ghg",
      def: "能吸收紅外輻射、增強溫室效應的氣體，慣用清單包含二氧化碳、甲烷、氧化亞氮、氟化氣體等。",
      plain: "讓地球保熱的氣體。碳盤查算的就是它們。",
      eg: "燒柴油排 CO₂、垃圾掩埋場排 CH₄、冷氣冷媒洩漏排氟化氣體。",
      src: "通識性定義；正式氣體清單依適用公約與標準"
    },
    {
      id: "iso14064", abbr: "ISO 14064", en: "ISO 14064 series", zh: "ISO 14064 系列",
      cat: "org",
      def: "溫室氣體標準系列。核心三份：-1 組織層級的量化與報告、-2 專案層級減量或移除增強的量化與監測、-3 溫室氣體聲明的查證與確證。另有兩份指引文件：ISO/TS 14064-4:2025（如何應用 14064-1，取代 ISO/TR 14069:2013）與 ISO 14064-5:2026（查證／確證哪些工作可遠端進行）。",
      plain: "一套「算公司、算專案、查別人」的規矩；-4 與 -5 不新增要求，只是教你前面那三份要怎麼用。",
      eg: "食品公司年報用 -1；換鍋爐的減量專案用 -2；第三方來查報告用 -3；要決定怎麼畫組織邊界看 -4；查核要不要跑現場看 -5。",
      src: "ISO 官方目錄頁（14064-1:2018／-2:2019／-3:2019／TS 14064-4:2025／14064-5:2026）；NQA《An Introduction to ISO 14064-1》（2024）"
    },
    {
      id: "ts", abbr: "TS / TR", en: "Technical Specification / Technical Report", zh: "技術規範／技術報告",
      cat: "org",
      def: "ISO 的一種文件類型：在尚未成熟到可直接成為國際標準、或屬於指引性質的主題上發布。編號寫成 ISO/TS xxxx。它不是「比較不重要的標準」，但性質上多為說明與建議，而非符合性要求。",
      plain: "標準家族裡的「說明書」。看到 ISO/TS 就知道這份主要在教你怎麼用別份標準。",
      eg: "ISO/TS 14064-4:2025 是「怎麼應用 ISO 14064-1」的指引，本身不另設一套盤查要求。",
      src: "ISO 官方目錄對文件類型的標示（ISO/TS 14064-4:2025 文件類型為 technical specification）"
    },
    {
      id: "org-level", abbr: "", en: "Organisation level", zh: "組織層級",
      cat: "org",
      def: "以一個組織（公司、集團、據點組合）為邊界的盤查範圍，14064-1 的核心視角。",
      plain: "先畫一個圈，把圈裡這家公司當成一個整體來算。",
      eg: "把總部與三座工廠圈成一個組織，三座的排放一起算成「公司總排放」。",
      src: "ISO 14064-1:2018 範圍（ISO 官方目錄頁）＋ NQA 介紹"
    },
    {
      id: "scope", abbr: "Scope 1/2/3", en: "Scopes (GHG Protocol)", zh: "溫室氣體範疇（慣稱）",
      cat: "org",
      def: "GHG Protocol 的分類慣稱：Scope 1 直接排放、Scope 2 外購能源的間接排放、Scope 3 其他間接排放（含 15 個子類別）。14064-1 本身以直接、外購能源、運輸、產品使用等類別表述，實務常借用 Scope 對照。",
      plain: "把公司的排放分成「自己排的」「買來的電排的」「上下游其他來源排的」三堆。注意同一件事落在哪一堆，取決於排放源是不是你的。",
      eg: "公司自有卡車是 Scope 1；公司付費請物流商進貨或出貨，是 Scope 3 類別 4（上游運輸）；客戶自己付運費載走，才是類別 9（下游運輸）。",
      src: "GHG Protocol Corporate Standard；Innovation Center for U.S. Dairy《Scope 3 GHG Inventory Guidance》（2019，產業實務範例）；NQA 介紹之對照"
    },
    {
      id: "verify", abbr: "", en: "Verification / Validation", zh: "查證／確證",
      cat: "org",
      def: "Verification 針對既存溫室氣體聲明（如組織盤查報告）；Validation 針對計畫中的專案設計。14064-3 提供執行與管理這些活動的原則與要求。",
      plain: "請可信的第三方來查：你講的這個數字站不站得住。",
      eg: "驗證機構查一家公司的年度盤查報告；確證則查一個尚未執行的減碳專案設計。",
      src: "NQA《An Introduction to ISO 14064-1》（2024）"
    },
    {
      id: "tkm", abbr: "tkm / pkm", en: "tonne-kilometre / passenger-kilometre", zh: "噸公里／旅客公里",
      cat: "data",
      def: "運輸活動量的單位：貨運為噸公里，客運為旅客公里。",
      plain: "一噸貨移動一公里就是一 tkm；一個人移動一公里就是一 pkm。",
      eg: "10 噸貨運 500 km = 5,000 tkm；150 人搭 100 km = 15,000 pkm。",
      src: "Guide to ISO 14083 Glossary、§3.2"
    }
  ];

  /* ---------------------------------------------------------
     2. 術語渲染 + 抽屜
     --------------------------------------------------------- */
  var glossList = document.getElementById("glossList");
  var glossCount = document.getElementById("glossCount");
  var searchBox = document.getElementById("glossSearch");
  var drawer = document.getElementById("drawer");
  var lastFocus = null;

  function findTerm(id) {
    for (var i = 0; i < GLOSS.length; i++) { if (GLOSS[i].id === id) { return GLOSS[i]; } }
    return null;
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  var activeFilter = "all";
  // 提案書列的 7 個核心術語：預設只顯示這些，避免第一眼像在讀字典
  var CORE_TERMS = ["tce", "transport-activity", "hub", "allocation", "energy-provision", "operation", "co2e"];
  var showAllTerms = false;

  function renderGloss() {
    var q = (searchBox.value || "").trim().toLowerCase();
    var items = GLOSS.filter(function (t) {
      if (activeFilter !== "all" && t.cat !== activeFilter) { return false; }
      if (!q) { return showAllTerms || activeFilter !== "all" || CORE_TERMS.indexOf(t.id) >= 0; }
      var hay = (t.abbr + " " + t.en + " " + t.zh + " " + t.plain + " " + t.eg).toLowerCase();
      return hay.indexOf(q) >= 0;
    });

    glossList.innerHTML = "";
    if (!items.length) {
      var li = document.createElement("li");
      li.className = "gloss-empty";
      li.textContent = "找不到符合的術語。試試看：allocation、轉運、tkm、能源。";
      glossList.appendChild(li);
    }
    items.forEach(function (t) {
      var row = document.createElement("li");
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "g-card";
      btn.setAttribute("data-term", t.id);
      btn.innerHTML =
        '<span><span class="g-abbr">' + esc(t.abbr || "—") + "</span>" +
        '<span class="g-en" lang="en">' + esc(t.en) + "</span></span>" +
        '<span><span class="g-plain"><strong>' + esc(t.zh) + "</strong>　" + esc(t.plain) + "</span>" +
        '<span class="g-tag">點我看完整四層說明</span></span>';
      row.appendChild(btn);
      glossList.appendChild(row);
    });
    var coreView = !q && activeFilter === "all" && !showAllTerms;
    glossCount.textContent = coreView
      ? "先看最常用的 " + items.length + " 個（全部共 " + GLOSS.length + " 個）"
      : "共 " + items.length + " 個術語" + (activeFilter === "all" ? "" : "（分類：" + filterLabel(activeFilter) + "）");
    if (coreView) {
      var moreLi = document.createElement("li");
      moreLi.className = "gloss-more";
      var moreBtn = document.createElement("button");
      moreBtn.type = "button";
      moreBtn.className = "btn";
      moreBtn.textContent = "看全部 " + GLOSS.length + " 個術語 ↓";
      moreBtn.addEventListener("click", function () { showAllTerms = true; renderGloss(); });
      moreLi.appendChild(moreBtn);
      glossList.appendChild(moreLi);
    }
  }

  function filterLabel(f) {
    return { chain: "運輸鏈結構", data: "資料與計算", ghg: "排放與氣體", org: "14064 相關" }[f] || f;
  }

  function openDrawer(id) {
    var t = findTerm(id);
    if (!t) { return; }
    lastFocus = document.activeElement;
    drawer.hidden = false;
    document.body.style.overflow = "hidden";
    drawer.querySelector("#drawerTitle").textContent = t.zh + (t.abbr ? "（" + t.abbr + "）" : "");
    drawer.querySelector(".drawer-body").innerHTML =
      "<div><dt>正式名稱</dt><dd lang=\"en\">" + esc(t.en) + "</dd></div>" +
      "<div><dt>中文說明</dt><dd>" + esc(t.def) + "</dd></div>" +
      "<div><dt>白話解釋</dt><dd>" + esc(t.plain) + "</dd></div>" +
      "<div><dt>實際情境</dt><dd>" + esc(t.eg) + "</dd></div>";
    drawer.querySelector(".drawer-src").textContent = "定義依據：" + t.src;
    drawer.querySelector("#drawerClose").focus();
  }

  function closeDrawer() {
    drawer.hidden = true;
    document.body.style.overflow = "";
    if (lastFocus && lastFocus.focus) { lastFocus.focus(); }
  }

  // 簡易焦點循環：抽屜開啟時 Tab 不跑到背後的內容
  document.addEventListener("keydown", function (e) {
    if (drawer.hidden || e.key !== "Tab") { return; }
    var f = drawer.querySelectorAll("button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])");
    if (!f.length) { return; }
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  document.addEventListener("click", function (e) {
    var t = e.target.closest ? e.target.closest("[data-term]") : null;
    if (t) { openDrawer(t.getAttribute("data-term")); return; }
    if (e.target === drawer || (e.target.closest && e.target.closest(".drawer-close"))) { closeDrawer(); }
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !drawer.hidden) { closeDrawer(); }
  });

  if (glossList) {
    document.querySelectorAll(".filters .chip").forEach(function (chip) {
      chip.addEventListener("click", function () {
        document.querySelectorAll(".filters .chip").forEach(function (c) { c.classList.remove("is-on"); });
        chip.classList.add("is-on");
        activeFilter = chip.getAttribute("data-filter");
        renderGloss();
      });
    });
    searchBox.addEventListener("input", renderGloss);
    renderGloss();
  }

  /* ---------------------------------------------------------
     3. 手風琴（步驟、測驗）
     --------------------------------------------------------- */
  function wireAccordion(rootSel, btnSel, panelClass) {
    var root = document.querySelector(rootSel);
    if (!root) { return; }
    root.querySelectorAll(btnSel).forEach(function (btn) {
      btn.addEventListener("click", function () {
        var open = btn.getAttribute("aria-expanded") === "true";
        var panel = btn.getAttribute("aria-controls")
          ? document.getElementById(btn.getAttribute("aria-controls"))
          : null;
        if (!panel) { panel = btn.nextElementSibling; }
        btn.setAttribute("aria-expanded", open ? "false" : "true");
        if (panel) { panel.classList.toggle("is-open", !open); }
      });
    });
  }
  wireAccordion("#invSteps", ".step-btn");
  wireAccordion("#quiz", ".quiz-btn");

  /* ---------------------------------------------------------
     3b. 測驗：把展開式問答升級成選擇題（無 JS 時保留原本的問答）
     --------------------------------------------------------- */
  var QUIZ = [
    { q: "ISO 14064-1 在處理什麼問題？",
      opts: ["一家公司（組織）整體排了多少溫室氣體", "一批貨的運輸鏈排了多少", "一個減碳專案到底少排了多少", "第三方怎麼檢查別人的排放報告"],
      a: 0, why: "14064-1 管的是「組織層級」：先畫一個圈把公司圈起來，再算圈裡圈外跟它有關的排放。減碳專案是 14064-2，查核是 14064-3。" },
    { q: "ISO 14083 又在處理什麼問題？",
      opts: ["一家公司全年總排放", "一條運輸鏈（貨運或客運）的排放怎麼量化與報告", "一個產品從搖籃到墳墓的碳足跡", "卡車工廠製造車輛時的排放"],
      a: 1, why: "14083 專門處理運輸鏈：拆成 TCE、每格收活動資料、算排放、再回報。產品碳足跡是 ISO 14067 的範圍。" },
    { q: "14064-1 和 14083 是什麼關係？",
      opts: ["14083 取代了 14064-1", "14064-1 取代了 14083", "互補：14064-1 說運輸要算，14083 說怎麼算，結果可以放回盤查", "兩者完全無關"],
      a: 2, why: "它們在不同層級工作。14083 算出的運輸數字，可以放回 14064-1 的盤查裡（運輸造成的間接排放，類別 3）。" },
    { q: "轉運站不產生任何「噸公里」，它的排放要算進運輸鏈嗎？",
      opts: ["不用，沒有距離就沒有排放", "要，轉運站本身也是一個 TCE，耗能就會排碳", "只有冷藏轉運站才要算", "算進公司盤查就好，不算運輸鏈"],
      a: 1, why: "轉運（hub operation）的照明、裝卸、冷暖都會耗能。案例 A 兩個轉運站共 21.4 kg CO₂e，約佔 7%，不大但不能漏。" },
    { q: "為什麼 100 km 的公路，排得比 500 km 的貨列還多？",
      opts: ["公路比較會塞車", "公路每噸公里的排放強度約是鐵路的 10 倍", "貨列完全不排放", "其實是計算錯誤"],
      a: 1, why: "公路 0.150、鐵路 0.014 kg CO₂e/tkm。1,000 tkm × 0.150 ＝ 150 kg，比 5,000 tkm 的貨列（約 70 kg）還多。距離短不代表排得少。" },
    { q: "如果只報告「車跑起來排了多少」，會發生什麼事？",
      opts: ["剛好就是 14083 要的總排放", "會少算燃料進油箱前的能源供應排放（案例 A 約 47%）", "會多算一倍", "差不到 1%，可以忽略"],
      a: 1, why: "14083 的總排放＝營運排放＋能源供應排放。柴油在開採、煉製、運輸的過程就已經排過一次碳。" },
    { q: "ISO 14064-1:2018 把組織的溫室氣體排放分成幾個類別？",
      opts: ["3 個範疇", "6 個類別", "15 個類別", "2 個：直接與間接"],
      a: 1, why: "類別 1 直接排放、類別 2 輸入能源、類別 3 運輸、類別 4 組織使用的產品、類別 5 使用組織的產品、類別 6 其他。常聽到的「範疇一、二、三」是 GHG Protocol 的分法。" },
    { q: "車廠向供應商採購的零件，生產時的排放在 ISO 14064-1 屬於哪一類？",
      opts: ["類別 1：直接排放", "類別 2：輸入能源的間接排放", "類別 3：運輸造成的間接排放", "類別 4：組織使用之產品的間接排放"],
      a: 3, why: "買進來的原料、零件屬於「組織使用之產品的間接排放」，也就是類別 4。" },
    { q: "零件由委外的貨運業者送進組裝廠，這段運輸排放屬於哪一類？",
      opts: ["類別 1：直接排放", "類別 3：運輸造成的間接排放", "類別 5：使用組織產品的間接排放", "不用算"],
      a: 1, why: "委外運輸屬類別 3；如果是公司自有車隊，燃料燃燒屬類別 1 直接排放。這段要怎麼算，可以用 ISO 14083。" },
    { q: "ISO 14083 裡的 TCE（運輸鏈要素）指的是什麼？",
      opts: ["一種碳權交易單位", "運輸鏈中由同一運具運送、或在同一轉運中心處理的一段", "運輸業者的環保認證", "一種卡車的排放係數"],
      a: 1, why: "把運輸鏈拆成一段一段的 TCE，每段各自收活動資料、算排放，最後加總成整條鏈的排放。" },
    { q: "10 公噸的貨物運送 50 公里，運輸活動量是多少？",
      opts: ["60 tkm", "5 tkm", "500 tkm", "0.2 tkm"],
      a: 2, why: "運輸活動量＝貨物質量 × 距離＝10 t × 50 km＝500 tkm。案例 A 的第一段公路就是這樣算的。" },
    { q: "某段公路的排放強度是 0.150 kg CO₂e/tkm，運輸活動量 1,000 tkm，這段排放多少？",
      opts: ["0.15 kg CO₂e", "15 kg CO₂e", "150 kg CO₂e", "1,500 kg CO₂e"],
      a: 2, why: "排放＝運輸活動量 × 排放強度＝1,000 × 0.150＝150 kg CO₂e，就是案例 A 最後一段公路。" },
    { q: "案例 A 如果不轉運、全程 650 km 都用卡車，整條運輸鏈的排放大約變成幾倍？",
      opts: ["差不多", "約 1.5 倍", "約 3 倍", "約 10 倍"],
      a: 2, why: "6,500 tkm × 0.150 ＝ 975.0 kg CO₂e，約是 318.3 的 3 倍。這是用指南的公路強度自己算的對照，不是指南裡的數字；展區 06 沙盒選「全程卡車」就能看到。" },
    { q: "如果所有上游運輸都用「重量 × 距離 × 一個貨車係數」估算，最大的問題是什麼？",
      opts: ["算起來太慢", "海運、鐵路也被當成卡車，改走低碳運具的效果看不出來", "會漏算貨物重量", "沒有問題，結果一樣"],
      a: 1, why: "單一係數反映不了不同運具的排放強度差異。供應商改走鐵路或海運，數字也不會變；各家的結果也無法公平比較。" },
    { q: "CO₂e（二氧化碳當量）是怎麼來的？",
      opts: ["只算二氧化碳，其他氣體忽略", "用全球暖化潛勢（GWP）把甲烷、氧化亞氮等換算成同一單位再加總", "把各種氣體的重量直接相加", "用排放的體積換算"],
      a: 1, why: "不同氣體的暖化效果不同，先乘上各自的 GWP 換成二氧化碳當量，才能相加比較。" },
    { q: "換算 CO₂e 用的 GWP，ISO 14064-1 要求採用哪一版？",
      opts: ["哪一版都可以", "IPCC 最新評估報告的 100 年 GWP（目前為 AR6）", "IPCC 第二次評估報告", "20 年的 GWP"],
      a: 1, why: "要用 IPCC 最新的 100 年 GWP。同一份盤查混用不同版本，數字就不能放在一起比較。" },
    { q: "同一班列車載了三批重量不同的貨，走同一段路，排放要怎麼分給各批貨？",
      opts: ["三批平分", "依各批貨的實際質量分配", "全部算給最重的那批", "不用分"],
      a: 1, why: "同一段路、距離相同時，依實際質量分配；如果各批貨走的距離不同，指南改用噸公里（距離 × 貨重）分配。平均分配會高估輕的貨、低估重的貨。可以到展區 06 的分配互動試試看。" },
    { q: "ISO 14067 處理的是什麼？",
      opts: ["組織的溫室氣體盤查", "產品碳足跡", "運輸鏈排放", "溫室氣體聲明的查證"],
      a: 1, why: "14067 算的是一個產品從原料到廢棄的碳足跡；組織盤查是 14064-1，運輸鏈是 14083，查證是 14064-3。" },
    { q: "ISO 14064-3 是給誰用的？",
      opts: ["要盤查自己全年排放的公司", "要量化某個減碳專案成效的人", "要查證或確證溫室氣體聲明是否可信的人", "要算產品碳足跡的人"],
      a: 2, why: "14064 家族分工：-1 算公司、-2 算減碳專案，-3 給查證與確證的人用，檢查公司或專案提出的溫室氣體聲明可不可信。產品碳足跡是 ISO 14067。" },
    { q: "2025 年發布的 ISO/TS 14064-4，和 14064-1 是什麼關係？",
      opts: ["它是 14064-1 的新版，取代了 14064-1", "它是指引，說明怎麼應用 14064-1，不新增要求", "它新增了一套運輸專用的盤查要求", "它專門規定碳權怎麼核發"],
      a: 1, why: "編號前的 TS 是技術規範（Technical Specification），屬於指引：說明怎麼畫組織邊界、決定哪些排放要算、怎麼講清楚不確定性，不新增盤查要求。它取代的是舊的 ISO/TR 14069:2013，不是 14064-1。" },
    { q: "ISO 14064-5:2026 說明的是哪件事？",
      opts: ["查證與確證有哪些工作可以遠端進行", "如何計算產品碳足跡", "運輸鏈怎麼拆成 TCE", "碳費要怎麼申報"],
      a: 0, why: "-5 是在 14064-3 的架構下寫的指引：查核時哪些工作可以用視訊訪談、文件詢問、重新計算等遠端方式完成，以及怎麼評估風險。它同樣不新增要求。" },
    { q: "把依 ISO 14083 算出的運輸排放，放進一個產品的碳足跡（ISO 14067）時，要注意什麼？",
      opts: ["14083 的數字不能用在產品碳足跡", "直接放進去，就是完整的運輸生命週期排放", "14083 只含營運與能源供應，車輛製造、道路與鐵道等基礎設施要另外補", "要先換成 14064-1 的類別才能用"],
      a: 2, why: "14083 的每噸公里排放強度可以當作 14067 的一次或二次資料，但它只算運輸營運與能源供應。要算完整生命週期，車輛製造與基礎設施得另外補上。" },
    { q: "依 ISO 14064-1 做組織盤查，第一步要做什麼？",
      opts: ["先買碳權抵銷", "直接把電費帳單換算成排放", "請第三方來查證", "畫圈：界定組織與盤查範圍"],
      a: 3, why: "14064-1 的做法大致四步：畫圈（界定組織與盤查範圍）、找排放來源、把活動資料量化成排放、再把方法與數字一起報告。圈沒畫清楚，後面就不知道哪些要算。" },
    { q: "同樣是運貨，公司「自有車隊」燒掉的柴油，在 ISO 14064-1 屬於哪一類？",
      opts: ["類別 1：直接排放", "類別 2：輸入能源的間接排放", "類別 3：運輸造成的間接排放", "不用算"],
      a: 0, why: "運輸落在哪一類，要看車是誰的。自有或長期租佃的車輛燒油，排放源在公司手上，屬於類別 1 直接排放（慣稱 Scope 1）；委託物流商運送才屬於類別 3。" },
    { q: "GHG Protocol 的「Scope 3 類別 4」和 ISO 14064-1 的「類別 4」，指的是同一件事嗎？",
      opts: ["是，兩者都是上游運輸", "是，兩者都是買來的產品", "不是：前者是上游運輸與配送，後者是組織使用之產品的間接排放", "不是：前者是員工通勤，後者是外購電力"],
      a: 2, why: "同名不同義。GHG Protocol 的 Scope 3 類別 4 是上游運輸與配送，在 14064-1 落在類別 3；14064-1 的類別 4 則是組織使用之產品的間接排放，例如買來的原料。" },
    { q: "一筆依 ISO 14083 算出的運輸排放，通常怎麼在公司之間傳遞？",
      opts: ["運輸業者算給貨主，貨主放進 14064-1 類別 3，再交給投資人、客戶或主管機關", "貨主自己估算，不必問運輸業者", "主管機關算好後發給每家運輸業者", "只有運輸業者自己用，不會外流"],
      a: 0, why: "運輸排放多半發生在別人的車上，所以數字會一手傳一手：運輸業者依 14083 算每批貨的排放，貨主放進自己的盤查，再交給投資人、客戶或主管機關。每一手都用同一套方法，數字才能加總、比較。" },
    { q: "依台灣環境部目前的規定，委外運輸（14064-1 類別 3）的排放要不要申報、繳碳費？",
      opts: ["要申報，也要繳碳費", "要申報，但不繳碳費", "不在環境部的申報與碳費範圍，但 IFRS 永續揭露與國際客戶仍可能要求", "只有海運要申報"],
      a: 2, why: "環境部的盤查登錄管直接排放與外購電力、蒸汽的能源間接排放，碳費也只對這兩塊收費。委外運輸目前不在範圍內；但金管會的 IFRS 永續揭露要揭露範疇三，國際客戶也會要運輸數字，這時就輪到 14083。" },
    { q: "台灣碳費的收費對象與一般費率，下列何者正確？",
      opts: ["所有企業，每公噸 300 元", "年排放 1 萬公噸以上的企業，每公噸 50 元", "年排放 2.5 萬公噸以上的運輸業，每公噸 100 元", "年排放 2.5 萬公噸 CO₂e 以上的電力、燃氣供應業及製造業，每公噸 300 元"],
      a: 3, why: "依《碳費收費辦法》，收費對象是直接排放與用電間接排放合計 2.5 萬公噸 CO₂e 以上的電力、燃氣供應業及製造業。一般費率每公噸 300 元；提出自主減量計畫並達標的，可適用 50 或 100 元的優惠費率。" },
    { q: "下列哪一項「不」屬於 ISO 14083 的營運排放？",
      opts: ["卡車引擎燃燒柴油", "冷藏車的冷媒外洩", "轉運站堆高機燃燒的柴油", "柴油在煉油廠煉製時排的碳"],
      a: 3, why: "營運排放是運具與場站實際運轉時排的：燃料燃燒、燃料洩漏、冷媒外洩。燃料進油箱前的開採、煉製、運送，以及外購電力的發電，屬於能源供應排放；兩層加起來才是總排放。" },
    { q: "轉運站 A 處理了 10 t 貨物，轉運的排放強度是 1.07 kg CO₂e/t，這個轉運站排放多少？",
      opts: ["1.07 kg CO₂e", "10.7 kg CO₂e", "107 kg CO₂e", "0 kg CO₂e，因為沒有距離"],
      a: 1, why: "轉運沒有距離，活動量用「處理了幾噸」：10 t × 1.07 kg CO₂e/t ＝ 10.7 kg CO₂e，就是案例 A 的 TCE 2。" },
    { q: "案例 A 的距離採用 SFD，SFD 指的是什麼？",
      opts: ["地球表面兩點的直線（大圓）距離", "司機實際開過的里程，含繞路", "考量既有路網與運具後，實際能走的最短可行距離", "起點到終點的海運距離"],
      a: 2, why: "SFD（Shortest Feasible Distance）是這種運具實際能走的最短路，公路與鐵路貨運常用；GCD 大圓距離才是地表兩點的最短距離。" },
    { q: "ISO 14083 的「運輸作業類別（TOC）」是用來做什麼的？",
      opts: ["把性質相近的運具與燃料歸成一組，算出一個每噸公里排放強度", "替運輸業者評等", "記錄貨物的種類", "計算轉運站的處理量"],
      a: 0, why: "例如把同型的柴油連結卡車歸成一個 TOC，一起算每噸公里的排放強度。轉運站對應的是轉運作業類別（HOC），強度以每噸計。" },
    { q: "案例 A 的 10 t 貨物裝在一只 2.25 t 的貨櫃裡，算運輸活動量時，貨物質量用多少？",
      opts: ["10 t", "12.25 t", "7.75 t", "2.25 t"],
      a: 0, why: "貨櫃皮重會影響能耗，但不算貨物質量。所以鐵路段是 500 km × 10 t ＝ 5,000 tkm。" },
    { q: "主線用排放強度只有 0.014 的貨列，整條鏈的平均強度卻約 0.049 kg CO₂e/tkm，主要原因是？",
      opts: ["貨列的強度其實算錯了", "主線前後還有公路接駁和轉運，這些段落的排放一起被平均進來", "距離越長，強度一定越高", "貨物太重"],
      a: 1, why: "鏈強度＝整條鏈總排放 ÷ 總運輸活動量（316.4 ÷ 6,500 ≈ 0.049）。前後兩段公路的強度高，兩個轉運站有排放卻沒有噸公里，所以主線再乾淨，整條鏈也不會等於主線的強度。" },
    { q: "案例 A 裡，鐵路主線扛了約 77% 的運輸活動量，它的排放約占整條鏈多少？",
      opts: ["約 77%", "約 50%", "約 23%", "約 3%"],
      a: 2, why: "鐵路 5,000 tkm 只排 71.9 kg，約 23%；最後 100 km 公路只占 15% 的活動量，排放卻接近一半（47%）。活動量占比和排放占比差很多，所以要分段算。" },
    { q: "一台車同時載了 2 t、4 t、6 t 三批貨走同一段路，整趟排放 120 kg CO₂e。依質量分配，2 t 那批分到多少？",
      opts: ["40 kg", "10 kg", "60 kg", "20 kg"],
      a: 3, why: "2 ÷（2＋4＋6）＝ 1/6，120 × 1/6 ＝ 20 kg CO₂e。若改成平均分配，每批都是 40 kg，輕的那批會被高估一倍。" },
    { q: "延伸展區「低碳採購試算」裡的內部碳價，指的是什麼？",
      opts: ["政府規定每家公司都要繳的碳費", "企業自己設定、把排放換算成成本來比較方案的價格，不是實際付出去的錢", "碳權市場的即時成交價", "供應商另外收的運費"],
      a: 1, why: "試算把每件零件的（材料碳＋運輸碳）乘上內部碳價，加進單價一起比，用來看訂單該怎麼分；這筆內部碳成本只用來比較方案，不是要繳的錢。法定碳費一般費率是每公噸 300 元，試算預設的內部碳價是 2,100 元。" }
  ];
  /* iPAS 淨零碳規劃管理師 115 年公告試題（經濟部產業發展署）：題目與選項為原文，只收錄和本展有關的題目；解析為本展撰寫 */
  var IPAS = [
    {"q": "關於組織型溫室氣體盤查中，企業使用「委外物流」運輸產品，但不具有物流車輛之控制權，則該運輸產生之溫室氣體排放應歸類為何？", "opts": ["固定排放", "能源間接排放", "製程排放", "其他間接排放"], "a": 3, "why": "委外物流的車不是你的，但排放是為了運你的貨才產生的，所以屬於「其他間接排放」，在 14064-1 就是類別 3（運輸造成的間接排放）。自有車隊燒的油才是直接排放。展區 02、03 有整理。", "src": "iPAS 淨零碳規劃管理師 115 年第一次初級・第二科 第 3 題"},
    {"q": "企業採購一台射出成型機（資本物品），由設備商負責從國外運送到工廠。試問：（1）射出成型機製造過程的排放、（2）射出成型機運送到工廠的排放，分別屬於ISO 14064-1：2018 的哪一類？", "opts": ["皆屬於類別 3", "（1）屬於類別 4；（2）屬於類別 3", "（1）屬於類別 2；（2）屬於類別 3", "皆屬於類別 4"], "a": 1, "why": "設備本身的製造排放，算在組織買來使用的產品（資本物品）上游，屬於類別 4；設備商把它運到工廠，是為了這筆採購產生的運輸，屬於類別 3。同一筆採購拆成「產品」和「運輸」兩塊，延伸展區的採購試算也是這樣分開算。", "src": "iPAS 淨零碳規劃管理師 115 年第一次初級・第二科 第 14 題"},
    {"q": "依據 ISO 14064-1：2018 對溫室氣體排放類別之定義，某事業使用緊急發電機所消耗柴油，其生命週期各階段碳排放如下：原油開採（C1）→煉製成柴油（C2）→柴油運送至加油站（C3）→柴油燃燒（C4）。下列敘述何者正確？", "opts": ["類別一+類別四為 C1+C2+C3+C4", "類別四為 C1+C2+C3", "類別四為 C1+C2", "類別一+類別四為 C3+C4"], "a": 2, "why": "官方答案：開採（C1）和煉製（C2）是買來的柴油這個「產品」的上游，屬於類別 4；運到加油站（C3）是運輸，屬於類別 3；自己的發電機燒掉（C4）是類別 1。對照展區 04：如果這桶柴油是給運輸車輛用的，14083 會把 C1～C3 一起算成「能源供應排放」、C4 算成「營運排放」。兩個標準的切法不同，不要混在一起。", "src": "iPAS 淨零碳規劃管理師 115 年第三次初級・第二科 第 14 題"},
    {"q": "某公司 2 位員工出差拜訪客戶。員工甲騎乘機車 4 公里至捷運站，員工乙駕駛自用車 4 公里至同一捷運站；兩人隨後共同搭乘捷運 15 公里，再轉乘公車 6 公里至目的地，最後步行至客戶公司（步行碳排放量不計）。依下表交通運具排放係數計算，請問此次兩位員工單趟出差共產生多少碳排放量？", "opts": ["2.9608kgCO₂e", "2.5006kgCO₂e", "2.3608kgCO₂e", "1.9006kgCO₂e"], "a": 0, "why": "延人公里就是客運版的噸公里：人數 × 公里。甲騎機車 4 × 0.0951 = 0.3804；乙開車 4 × 0.115 = 0.46；兩人一起搭捷運 2 × 15 × 0.04 = 1.2；兩人一起搭公車 2 × 6 × 0.0767 = 0.9204。合計 2.9608 kg CO₂e。共乘的段落要乘上人數。14083 同樣涵蓋客運，見展區 03「坐車、出差的人」。", "src": "iPAS 淨零碳規劃管理師 115 年第二次初級・第二科 第 15 題", "tbl": {"head": ["運具", "排放係數（kgCO₂e／延人公里）"], "rows": [["高鐵", "0.032"], ["火車", "0.054"], ["公車", "0.0767"], ["機車", "0.0951"], ["計程車", "0.133"], ["自用車", "0.115"], ["租用車", "0.115"], ["捷運", "0.04"]]}},
    {"q": "根據 ISO14064-1：2018 之規範，下列何者不屬於 GHG Protocol 的範疇三盤查邊界？", "opts": ["組織使用產品", "運輸", "輸入能源", "員工通勤"], "a": 2, "why": "輸入能源（外購電力、蒸氣）是 14064-1 的類別 2，對應的是 Scope 2，不在 Scope 3 裡。運輸、員工通勤、組織使用的產品都屬於 Scope 3。兩套名字的對照見展區 03。", "src": "iPAS 淨零碳規劃管理師 115 年第一次初級・第二科 第 22 題"},
    {"q": "供應商從臺灣 A 替換為東南亞 B，在範疇三報告中，此變動的排放增加量最可能同時影響哪兩個不同的範疇三類別？", "opts": ["類別 1（購買的商品和服務）和類別 3（燃料與能源相關活動）", "類別 1（購買的商品和服務）和類別 4（上游運輸與配送）", "類別 4（上游運輸與配送）和類別 9（下游運輸與配送）", "類別 11（售出產品的使用）和類別 12（售出產品的生命週期結束處理）"], "a": 1, "why": "改向東南亞供應商買，買的東西本身的排放可能改變（Scope 3 類別 1），貨也要運得更遠（Scope 3 類別 4：上游運輸與配送）。注意：GHG Protocol 的「Scope 3 類別 4」是上游運輸，跟 14064-1 的「類別 4」（組織使用的產品）不是同一個東西，名字很像，別搞混。", "src": "iPAS 淨零碳規劃管理師 115 年第一次中級・第二科 第 42 題"},
    {"q": "當半導體廠從使用供應商 A 的數據，轉為使用東南亞供應商 B 的數據進行範疇三類別 1（購買的商品和服務）的盤查時，在缺乏直接數據（Primary Data）的情況下，最可能影響其盤查結果數據品質的因素是？", "opts": ["臺灣供應鏈的資料透明度較低，導致數據品質提升", "東南亞國家電網的碳排放強度較高，但屬於範疇二的影響，與範疇三類別 1無關", "必須使用東南亞國家／區域平均排放係數或產業平均係數（次級數據），導致盤查結果的不確定性增加", "運輸距離增加導致的碳排變動，會自動被類別 1 的「花費基礎法」納入計算，提升精準度"], "a": 2, "why": "拿不到供應商的一級數據（直接數據），就只能用國家或產業的平均係數，也就是二級數據，結果的不確定性會變大。這也是 14083 鼓勵運輸業者提供實際數據的原因。術語區把它們叫做「一次資料／二次資料」。", "src": "iPAS 淨零碳規劃管理師 115 年第一次中級・第二科 第 41 題"},
    {"q": "關於產品「從搖籃到大門（Cradle-to-Gate）」的邊界範圍，下列敘述何者正確？", "opts": ["涵蓋原料開採、運輸至工廠、製程生產，直到產品離開工廠門口為止", "涵蓋產品在最終消費者手中使用的能源消耗階段", "涵蓋產品從製造到最終廢棄處理、回收之完整閉環循環", "涵蓋工廠內部行政辦公室的電力使用排放"], "a": 0, "why": "「搖籃到大門」從原料開採、原料運到工廠，一直算到產品離開工廠為止。產品碳足跡（ISO 14067）裡同樣有運輸段，可以用 14083 的方式拆開來算。", "src": "iPAS 淨零碳規劃管理師 115 年第三次初級・第二科 第 28 題"},
    {"q": "產品碳足跡（CFP）採用「搖籃到墳墓（Cradle to Grave）」系統邊界時，下列何者通常不納入碳足跡盤查範圍？", "opts": ["消費者往返零售通路購買產品所產生之交通排放", "原料自供應商運送至製造工廠之物流運輸排放", "製造產品所投入之原物料及相關製程排放", "產品使用階段所消耗之能源或其他資源排放"], "a": 0, "why": "「搖籃到墳墓」會算進原料運輸、製造、使用和廢棄；消費者自己去店裡買東西的交通，通常不算進產品碳足跡。", "src": "iPAS 淨零碳規劃管理師 115 年第二次初級・第二科 第 42 題"},
    {"q": "進行組織型溫室氣體盤查時，某企業使用外購電力，並另外自設鍋爐補充熱能。下列何種歸類方式最正確？", "opts": ["自設鍋爐屬能源間接排放，外購電力屬直接排放", "外購電力屬能源間接排放，自設鍋爐屬直接排放", "兩者皆屬能源間接排放", "兩者皆屬直接排放"], "a": 1, "why": "自己的鍋爐燒燃料，是直接排放（類別 1）；外購電力的排放發生在發電廠，是能源間接排放（類別 2）。", "src": "iPAS 淨零碳規劃管理師 115 年第一次初級・第二科 第 2 題"},
    {"q": "依據 ISO 14064-1：2018，B 公司向鄰近的 C 公司購買由天然氣鍋爐產生的蒸氣供製程使用，請問此蒸氣所產生的排放應屬於下列何種類別？", "opts": ["類別 1 直接溫室氣體排放", "類別 2 來自輸入能源之間接溫室氣體排放量", "類別 4 來自組織使用的產品之間接溫室氣體排放量", "類別 6 來自其他來源之間接溫室氣體排放量"], "a": 1, "why": "蒸氣是買來的能源，鍋爐也不是自己的，所以屬於類別 2：輸入能源的間接排放。跟外購電力同一類。", "src": "iPAS 淨零碳規劃管理師 115 年第三次初級・第二科 第 7 題"},
    {"q": "某企業使用 10,000 度的電力，每度電排放係數為 0.5kgCO2e，以及 1,000 公升柴油用於發電機，每公升柴油排放係數為 2.5kgCO2e。請問該企業上述情境下的類別一、類別二排放量分別為下列何者？", "opts": ["5tCO2e，2.5tCO2e", "25tCO2e，50tCO2e", "0.5tCO2e，0.25tCO2e", "2.5tCO2e，5tCO2e"], "a": 3, "why": "類別一是自己燒掉的柴油：1,000 L × 2.5 = 2,500 kg，也就是 2.5 t；類別二是外購電力：10,000 度 × 0.5 = 5,000 kg，也就是 5 t。", "src": "iPAS 淨零碳規劃管理師 115 年第一次初級・第二科 第 8 題"},
    {"q": "下列何者為排放係數法的公式？", "opts": ["排放量=活動數據×排放係數×全球暖化潛勢值", "排放量=燃料使用量÷排放係數", "排放量=濃度數據×流率×全球暖化潛勢值", "排放量=排放源數量÷活動數據"], "a": 0, "why": "活動數據（用了多少）乘上排放係數，得到各種氣體的量，再乘 GWP 換成 CO₂e。運輸也是同一個邏輯：運輸活動量（tkm）× 排放強度。", "src": "iPAS 淨零碳規劃管理師 115 年第一次初級・第二科 第 18 題"},
    {"q": "組織型溫室氣體盤查在排放量計算中，下列哪一項屬於「活動數據」？", "opts": ["全球暖化潛勢（GWP）", "碳排放量", "燃料使用量", "地區電力排放係數"], "a": 2, "why": "活動數據是「做了多少事」：燒了多少燃料、用了多少度電、跑了多少噸公里。GWP 和電力排放係數是係數，碳排放量則是算出來的結果。", "src": "iPAS 淨零碳規劃管理師 115 年第二次初級・第二科 第 2 題"},
    {"q": "某公司有員工 45 人，已知化糞池逸散 CH₄排放數為 3.825 公斤 CH₄ ／人年，本次盤查 GWP 採用 IPCC AR5 版本，CH₄之 GWP 為 28，請問某公司年度化糞池逸散量為多少公噸二氧化碳當量？", "opts": ["0.0041895", "4.8195", "481.95", "4819.5"], "a": 1, "why": "45 人 × 3.825 kg CH₄ = 172.125 kg CH₄，乘上 GWP 28 得 4,819.5 kg CO₂e，也就是 4.8195 t CO₂e。題目指定用 AR5 的 GWP，就照題目給的值算；最後記得把單位換成公噸。", "src": "iPAS 淨零碳規劃管理師 115 年第二次初級・第二科 第 16 題"},
    {"q": "某半導體廠將冰機使用的冷媒由 R-410A（全球暖化潛勢值 GWP＝2,088）更換為R-32（GWP＝675）。若更換前後每年冷媒洩漏量均為 5 kg，請問更換後每年可減少多少 kgCO₂e 的類別一排放量？", "opts": ["10,440", "3,375", "7,065", "13,815"], "a": 2, "why": "(2,088 − 675) × 5 kg = 7,065 kg CO₂e。洩漏量一樣時，GWP 越低的冷媒，造成的暖化效果越小。", "src": "iPAS 淨零碳規劃管理師 115 年第三次初級・第二科 第 20 題"},
    {"q": "關於產品碳足跡（Product Carbon Footprint, CFP）或部分 CFP 之生命週期衝擊評估（Life Cycle Impact Assessment, LCIA）中，計算產品系統的潛在氣候變遷衝擊時，應採用哪一種時間範圍的全球暖化潛勢？", "opts": ["20 年", "50 年", "100 年", "200 年"], "a": 2, "why": "產品碳足跡和組織盤查一樣，用 100 年的 GWP（GWP100）換算。", "src": "iPAS 淨零碳規劃管理師 115 年第一次初級・第二科 第 37 題"},
    {"q": "關於溫室氣體盤查中一級數據、二級數據及特定場所數據，下列敘述何者不正確？", "opts": ["一級數據可能包含溫室氣體排放係數或溫室氣體活動數據", "一級數據均屬於特定場所數據", "二級數據是指不符合一級數據要求的數據", "特定場所數據是指直接從特定場所取得的一級數據"], "a": 1, "why": "一級數據是直接量測或從特定流程取得的資料，不一定全部來自同一個場所；特定場所數據只是一級數據的一種。二級數據就是不符合一級數據要求的資料，例如資料庫的平均值。本展術語區把它們叫做「一次資料／二次資料」。", "src": "iPAS 淨零碳規劃管理師 115 年第三次初級・第二科 第 2 題"},
    {"q": "依據 ISO 14067：2018 標準要求，於進行數據量化時，排放源計算至標的產品之分配原則，其引用優先順序為何？", "opts": ["避免分配（Avoid Allocation）→物理分配法（Physical Allocation）→經濟分配法（Economic Allocation）", "物理分配法（Physical Allocation）→經濟分配法（Economic Allocation）→避免分配（Avoid Allocation）", "經濟分配法（Economic Allocation）→物理分配法（Physical Allocation）→避免分配（Avoid Allocation）", "避免分配（Avoid Allocation）經濟分配法（Economic Allocation）→物理分配法（Physical Allocation）"], "a": 0, "why": "能避免分配就避免（把系統再細分或擴大）；避不開才用物理關係（例如質量）分配；最後才用經濟價值。展區 06 依質量把運輸排放分給各批貨，就是物理分配。", "src": "iPAS 淨零碳規劃管理師 115 年第二次初級・第二科 第 30 題"},
    {"q": "企業推動供應鏈減碳措施，主要對應下列哪一種排放範疇？", "opts": ["範疇一", "範疇二", "範疇三", "非屬溫室氣體盤查範圍"], "a": 2, "why": "供應鏈的排放發生在供應商、物流商那裡，屬於範疇三（其他間接排放）。", "src": "iPAS 淨零碳規劃管理師 115 年第一次初級・第一科 第 45 題"},
    {"q": "關於科學基礎減量目標倡議（Science Based Targets initiative, SBTi）的企業科學基礎減量目標設定，其 Scope 1、Scope 2 及 Scope 3 溫室氣體排放量化主要依循下列何項溫室氣體會計與報告架構？", "opts": ["ISO 14064-1", "GHG Protocol", "GRI 準則", "IFRS S1 及 IFRS S2"], "a": 1, "why": "Scope 1／2／3 這套說法來自 GHG Protocol；ISO 14064-1 用的是類別 1～6。兩套名字的對照見展區 03。", "src": "iPAS 淨零碳規劃管理師 115 年第三次初級・第一科 第 21 題"},
    {"q": "關於核發減量額度（Carbon Credits，亦稱碳信用額度）之必要流程，下列何者不正確？", "opts": ["基礎情境比較", "繳交碳費", "計畫確證", "監測查證"], "a": 1, "why": "減量額度（例如依 ISO 14064-2 執行的減量專案）要經過：跟基線情境比較、計畫確證、監測與查證。繳碳費是另一套制度，不是核發額度的流程。確證和查證的差別見術語區。", "src": "iPAS 淨零碳規劃管理師 115 年第一次初級・第一科 第 41 題"},
    {"q": "根據溫室氣體盤查標準（GHG Protocol）之分類邏輯，下列哪一項活動產生的排放屬於「範疇二（Scope 2）：能源間接排放」？", "opts": ["鍋爐燃燒天然氣產生之排放", "組織購入電力使用所產生之排放", "委外處理之事業廢棄物焚化排放", "員工上下班通勤過程之交通排放"], "a": 1, "why": "Scope 2 是外購能源的間接排放，例如買來的電力。鍋爐燃燒是 Scope 1；委外焚化、員工通勤是 Scope 3。", "src": "iPAS 淨零碳規劃管理師 115 年第一次中級・第一科 第 2 題"}
  ];
  var ROUND = 8, quizMode = "site";
  function bank() { return quizMode === "ipas" ? IPAS : QUIZ; }
  function tblHTML(t) {
    return '<table class="mc-tbl"><thead><tr>' + t.head.map(function (h) { return '<th scope="col">' + esc(h) + '</th>'; }).join("") +
      '</tr></thead><tbody>' + t.rows.map(function (r) {
        return '<tr>' + r.map(function (c, k) { return k === 0 ? '<th scope="row">' + esc(c) + '</th>' : '<td>' + esc(c) + '</td>'; }).join("") + '</tr>';
      }).join("") + '</tbody></table>';
  }
  function pickRound() {
    var B = bank();
    var idx = B.map(function (_, i) { return i; });
    for (var i = idx.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)), t = idx[i]; idx[i] = idx[j]; idx[j] = t;
    }
    return idx.slice(0, Math.min(ROUND, B.length)).sort(function (x, y) { return x - y; });
  }
  var quizRoot = document.getElementById("quiz");
  if (quizRoot) {
    var quizDone = 0, quizScore = 0, cur = [], scoreEl = null;
    quizRoot.classList.add("quiz-mc");
    /* 題庫切換：本展自編題目／iPAS 公告試題 */
    var modes = document.createElement("div");
    modes.className = "quiz-modes";
    modes.innerHTML = '<div class="case-switch" role="group" aria-label="題庫選擇">' +
      '<button type="button" class="qm-tab is-on" data-mode="site" aria-pressed="true">本展題庫（' + QUIZ.length + ' 題）</button>' +
      '<button type="button" class="qm-tab" data-mode="ipas" aria-pressed="false">iPAS 公告試題（' + IPAS.length + ' 題）</button></div>' +
      '<p class="quiz-mode-note" id="quizModeNote"></p>';
    quizRoot.parentNode.insertBefore(modes, quizRoot);
    var modeNote = document.getElementById("quizModeNote");
    var NOTE = {
      site: "本展自編題目，答案都在前面的展區與延伸展區裡。",
      ipas: '題目與選項取自經濟部 iPAS 淨零碳規劃管理師 115 年公告試題（初級、中級），只收錄跟本展有關的題目：運輸、14064-1 的類別、GWP 與 ISO 14067；解析是本展寫的。' +
        '<a href="https://ipd.nat.gov.tw/ipas/certification/NZ/learning-resources" target="_blank" rel="noopener noreferrer">iPAS 官方學習資源</a>'
    };
    modeNote.innerHTML = NOTE.site;
    modes.addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest(".qm-tab") : null;
      if (!b || b.getAttribute("data-mode") === quizMode) { return; }
      quizMode = b.getAttribute("data-mode");
      modes.querySelectorAll(".qm-tab").forEach(function (x) {
        var on = x === b; x.classList.toggle("is-on", on); x.setAttribute("aria-pressed", on ? "true" : "false");
      });
      modeNote.innerHTML = NOTE[quizMode];
      renderRound();
    });
    function renderRound() {
      cur = pickRound(); quizDone = 0; quizScore = 0;
      quizRoot.innerHTML = cur.map(function (qi, i) {
        var it = bank()[qi];
        return '<li class="mc" data-i="' + qi + '"><p class="mc-q"><b>Q' + (i + 1) + '</b>' + esc(it.q) + '</p>' +
          (it.src ? '<p class="mc-src">出處：' + esc(it.src) + '</p>' : '') + (it.tbl ? tblHTML(it.tbl) : '') +
          '<div class="mc-opts" role="group" aria-label="第 ' + (i + 1) + ' 題選項">' +
          it.opts.map(function (o, k) {
            return '<button type="button" class="mc-opt" data-k="' + k + '"><span class="mc-key">' + "ABCD"[k] + '</span>' + esc(o) + '</button>';
          }).join("") + '</div><div class="mc-fb" aria-live="polite"></div></li>';
      }).join("") + '<li class="mc-score" id="mcScore" aria-live="polite"></li>';
      scoreEl = document.getElementById("mcScore");
      renderScore();
    }
    function renderScore() {
      var n = cur.length;
      if (quizDone < n) {
        scoreEl.innerHTML = '<span class="mc-prog">已作答 ' + quizDone + ' / ' + n + ' 題（題庫共 ' + bank().length + ' 題，每次隨機抽 ' + n + ' 題）</span>';
        return;
      }
      var msg = quizScore === n ? (quizMode === "ipas" ? "全對！這些都是 iPAS 考過的題目。" : "全對！你已經可以跟別人解釋 14064-1 和 14083 的差別了。")
        : quizScore >= Math.ceil(n * 0.7) ? "很不錯！答錯的題目可以回到對應展區再看一次。"
        : "沒關係，回到參觀路線再走一次，答案都在展區裡。";
      scoreEl.innerHTML = '<p class="mc-total"><b>' + quizScore + ' / ' + n + '</b> 題答對</p><p>' + msg +
        '</p><button type="button" class="btn" id="mcRetry">換一組題目再試</button>';
      document.getElementById("mcRetry").addEventListener("click", function () {
        renderRound();
        quizRoot.querySelector(".mc-opt").focus();
      });
    }
    quizRoot.addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest(".mc-opt") : null;
      if (!btn || btn.disabled) { return; }
      var li = btn.closest(".mc");
      var it = bank()[+li.getAttribute("data-i")];
      var k = +btn.getAttribute("data-k");
      var ok = k === it.a;
      li.querySelectorAll(".mc-opt").forEach(function (b) {
        b.disabled = true;
        if (+b.getAttribute("data-k") === it.a) { b.classList.add("is-ans"); }
      });
      btn.classList.add("is-pick");
      li.classList.add(ok ? "is-right" : "is-wrong");
      li.querySelector(".mc-fb").innerHTML = '<p><strong>' + (ok ? "答對了！" : "差一點，正確答案是 " + "ABCD"[it.a] + "。") + '</strong>' + esc(it.why) + '</p>';
      quizDone++; if (ok) { quizScore++; }
      renderScore();
    });
    renderRound();
  }

  /* ---------------------------------------------------------
     4. 運輸鏈節點
     --------------------------------------------------------- */
  var CHAIN_INFO = {
    "1": {
      title: "TCE 1｜公路運輸（pre-carriage，前段接駁）",
      text: "這是<strong>運輸活動</strong>：貨物由同一輛卡車在一段路上移動。需要的活動資料是<strong>距離</strong>與<strong>貨物質量</strong>——這裡用最短可行距離（SFD）50 km、貨物 10 t，所以運輸活動量是 50 × 10 = 500 tkm。14083 把它單獨切出來，是因為這段可能由不同的運具、不同的業者執行，排放強度也不同。"
    },
    "2": {
      title: "TCE 2｜轉運 A（Hub operation）",
      text: "這是<strong>轉運活動</strong>：貨櫃在場站從卡車吊上火車。它的活動資料<strong>不含距離</strong>，只有處理量 10 t。重點：轉運站不產生噸公里，但它的耗能與排放<strong>仍然計入整條運輸鏈</strong>——這是很多人第一次算會漏掉的地方。"
    },
    "3": {
      title: "TCE 3｜鐵路運輸（line haul，主線）",
      text: "這是<strong>運輸活動</strong>，由電力貨列執行。距離 500 km、貨物 10 t → 5,000 tkm。注意：貨櫃本身的皮重 2.25 t 會影響能耗，但<strong>不算貨物質量</strong>。鐵路的排放強度比公路低一個數量級，這正是「同一批貨換運具，數字差很多」的原因。"
    },
    "4": {
      title: "TCE 4｜轉運 B（Hub operation）",
      text: "第二個<strong>轉運活動</strong>：貨櫃從火車吊回卡車。活動量同樣是 10 t。兩個轉運站加起來只有 21.4 kg CO₂e，佔整條鏈約 7%——不大，但不能省。"
    },
    "5": {
      title: "TCE 5｜公路運輸（on-carriage，後段配送）",
      text: "最後一段<strong>運輸活動</strong>：SFD 100 km × 10 t = 1,000 tkm。它只有 100 km，卻貢獻整條鏈最大的單一排放（150 kg CO₂e）。<strong>短不代表小</strong>，公路的排放強度比鐵路高很多。"
    }
  };
  var chainDetailText = document.getElementById("chainDetailText");
  var chain = document.getElementById("chain");
  if (chain) {
    chain.querySelectorAll(".node").forEach(function (node) {
      node.addEventListener("click", function () {
        chain.querySelectorAll(".node").forEach(function (n) {
          n.setAttribute("aria-pressed", "false");
        });
        node.setAttribute("aria-pressed", "true");
        var info = CHAIN_INFO[node.getAttribute("data-tce")];
        if (info && chainDetailText) {
          chainDetailText.innerHTML = "<strong>" + info.title + "</strong><br>" + info.text;
        }
      });
    });

    function syncLayer(inputId, cls) {
      var el = document.getElementById(inputId);
      if (!el) { return; }
      var apply = function () { chain.classList.toggle(cls, !el.checked); };
      el.addEventListener("change", apply);
      apply();
    }
    syncLayer("layerActivity", "hide-activity");
    syncLayer("layerFactor", "hide-factor");
    syncLayer("layerResult", "hide-result");
  }

  /* ---------------------------------------------------------
     5. 案例播放器
     --------------------------------------------------------- */
  var CASES = {
    a: {
      metaTitle: "案例 A 的背景（取自 CLECAT／Umweltbundesamt 指南的實際範例）",
      viz: {
        from: "工廠", to: "客戶",
        take: "鐵路扛了約 77% 的運輸活動量，排放卻只佔約 23%；最後那 100 km 公路，活動量只佔 15%，排放卻接近一半。",
        tces: [
          { n: "TCE 1", mode: "road", name: "公路前段", km: 50, tkm: 500, kg: 75.0 },
          { n: "TCE 2", mode: "hub", name: "轉運 A", km: 0, tkm: 0, kg: 10.7 },
          { n: "TCE 3", mode: "rail", name: "鐵路主線", km: 500, tkm: 5000, kg: 71.9 },
          { n: "TCE 4", mode: "hub", name: "轉運 B", km: 0, tkm: 0, kg: 10.7 },
          { n: "TCE 5", mode: "road", name: "公路後段", km: 100, tkm: 1000, kg: 150.0 }
        ]
      },
      facts: [
        ["貨物", "10 t（貨櫃內貨物；貨櫃皮重 2.25 t 不計入貨物質量）"],
        ["運送方式", "公路 → 轉運 → 鐵路 → 轉運 → 公路（複合運輸）"],
        ["距離", "SFD 50 km／500 km／100 km"],
        ["排放強度", "公路 0.150、鐵路 0.014 kg CO₂e/tkm；轉運 1.07 kg CO₂e/t"],
        ["總排放", "318.3 kg CO₂e"],
        ["運輸活動量", "6,500 tkm（只計三段運輸）"]
      ],
      source: "數值與計算取自《Greenhouse gas emissions in the transport sector — Guide to ISO 14083》（CLECAT 譯自 Umweltbundesamt）案例 A。該指南是說明標準用法的公開出版品；這些數字示範的是「那趟範例運輸」，不是你公司或你貨物的實際排放。",
      steps: [
        {
          h: "步驟 1｜界定運輸鏈",
          p: "先說清楚這條鏈的起點與終點：一批 10 噸的貨，用貨櫃從發貨地送到收貨地，中間走公路、轉複合運輸的鐵路、再走公路。14083 的計算單位是「運輸鏈」，所以第一步是把這條鏈的邊界畫出來。",
          extra: "<p class='hint'>同時要決定：距離用最短可行距離（SFD）還是大圓距離（GCD）。本例用 SFD，這是公路與鐵路貨運常見的做法。</p>"
        },
        {
          h: "步驟 2｜拆成五個 TCE",
          p: "鏈子切成五段，每一段是一個可以獨立算的單位。轉運站也是 TCE。",
          extra: "<table><thead><tr><th>TCE</th><th>內容</th><th>類型</th></tr></thead><tbody>" +
            "<tr><td>TCE 1</td><td>公路前段接駁</td><td>運輸活動</td></tr>" +
            "<tr><td>TCE 2</td><td>轉運站 A（卡車 → 火車）</td><td>轉運活動</td></tr>" +
            "<tr><td>TCE 3</td><td>鐵路主線</td><td>運輸活動</td></tr>" +
            "<tr><td>TCE 4</td><td>轉運站 B（火車 → 卡車）</td><td>轉運活動</td></tr>" +
            "<tr><td>TCE 5</td><td>公路後段配送</td><td>運輸活動</td></tr></tbody></table>"
        },
        {
          h: "步驟 3｜算出每個 TCE 的活動量",
          p: "運輸活動量 = 距離 × 貨物質量；轉運活動量 = 處理的質量（不含距離）。",
          extra: "<table><thead><tr><th>TCE</th><th>算法</th><th class='num'>活動量</th></tr></thead><tbody>" +
            "<tr><td>TCE 1</td><td>50 km × 10 t</td><td class='num'>500 tkm</td></tr>" +
            "<tr><td>TCE 2</td><td>10 t 經手</td><td class='num'>10 t</td></tr>" +
            "<tr><td>TCE 3</td><td>500 km × 10 t</td><td class='num'>5,000 tkm</td></tr>" +
            "<tr><td>TCE 4</td><td>10 t 經手</td><td class='num'>10 t</td></tr>" +
            "<tr><td>TCE 5</td><td>100 km × 10 t</td><td class='num'>1,000 tkm</td></tr></tbody></table>" +
            "<div class='formula'>運輸活動量（tkm）＝ 距離（km） × 貨物質量（t）</div>" +
            "<p class='hint'>若油耗是以實際行駛距離量得、而距離用 SFD，指南示範用 5% 的距離調整因數（500 → 525 tkm）。本展為簡化未納入。</p>"
        },
        {
          h: "步驟 4｜選排放強度，並說明資料等級",
          p: "排放強度乘上活動量就得到排放。強度來自「運輸作業類別（TOC）」或「轉運作業類別（HOC）」，而它可能來自一次資料（自己量）或二次資料（模型／預設值）。用二次資料必須在報告中揭露。",
          extra: "<table><thead><tr><th>類別</th><th class='num'>排放強度</th><th>資料等級（指南說明）</th></tr></thead><tbody>" +
            "<tr><td>公路（柴油連結卡車，複合運輸）</td><td class='num'>0.150 kg CO₂e/tkm</td><td>依車隊油耗等資料建立</td></tr>" +
            "<tr><td>鐵路（電力貨列）</td><td class='num'>0.014 kg CO₂e/tkm</td><td>向鐵路公司取得</td></tr>" +
            "<tr><td>轉運（貨櫃場）</td><td class='num'>1.07 kg CO₂e/t</td><td>場站耗能資料換算</td></tr></tbody></table>" +
            "<p class='hint'>這些值是該指南範例所用的數值，會因運具、載重率、能源組合而大幅變動，不能當成通用排放因子。</p>"
        },
        {
          h: "步驟 5｜逐段相乘",
          p: "每個 TCE 的排放 = 排放強度 × 活動量。",
          extra: "<table><thead><tr><th>TCE</th><th>算式</th><th class='num'>kg CO₂e</th></tr></thead><tbody>" +
            "<tr><td>TCE 1 公路</td><td>0.150 × 500</td><td class='num'>75.0</td></tr>" +
            "<tr><td>TCE 2 轉運 A</td><td>1.07 × 10</td><td class='num'>10.7</td></tr>" +
            "<tr><td>TCE 3 鐵路</td><td>來源回報值（0.014 × 5,000 會得 70.0，見下方說明）</td><td class='num'>71.9</td></tr>" +
            "<tr><td>TCE 4 轉運 B</td><td>1.07 × 10</td><td class='num'>10.7</td></tr>" +
            "<tr><td>TCE 5 公路</td><td>0.150 × 1,000</td><td class='num'>150.0</td></tr>" +
            "<tr class='total'><td>合計</td><td>五段相加</td><td class='num'>318.3</td></tr></tbody></table>" +
            "<div class='formula'>TCE 排放（kg CO₂e）＝ 排放強度（kg CO₂e/tkm 或 /t） × 活動量（tkm 或 t）</div>" +
            "<p class='hint'><strong>注意 TCE 3 這一行：</strong>用表上的 0.014 去乘 5,000，你會得到 <strong>70.0</strong>，不是 71.9。" +
            "這不是本展算錯，而是<strong>來源文件前後兩個章節不一致</strong>：指南在說明章節把鐵路強度寫成 14 g CO₂e/tkm 並算出 70.0 kg CO₂e；" +
            "但在報告章節與結果摘要表（Table 14）寫的是 0.014 × 5,000 = 71.9 kg CO₂e，總計 318.3 kg CO₂e（該表其他欄位相減也確實得 71.9）。" +
            "<strong>來源本身沒有解釋這個落差，我們也無法從公開資料證實原因是什麼。</strong>常見的推測是計算用了比顯示值更多位數的強度，" +
            "但這只是推測，本展不把它當成結論。" +
            "本展照實呈現來源最終回報的 71.9 與 318.3，同時把這個落差標出來。實務上這也提醒我們：同一份文件裡的數字也要能回溯、要能核對。</p>"
        },
        {
          h: "步驟 6｜加總，並換算回運輸鏈的排放強度",
          p: "整條鏈的排放就是五段之和。要比較不同運輸鏈的效率，再把總排放除以運輸活動量合計（轉運不計入分母，但轉運的排放仍在分子裡）。",
          extra: "<div class='formula'>總排放 = 75.0 + 10.7 + 71.9 + 10.7 + 150.0 = 318.3 kg CO₂e<br>" +
            "運輸活動量 = 500 + 5,000 + 1,000 = 6,500 tkm<br>" +
            "運輸鏈排放強度 = 318.3 ÷ 6,500 = 0.049 kg CO₂e/tkm</div>" +
            "<p><strong>怎麼解讀：</strong>0.049 kg CO₂e/tkm 代表這批貨平均每噸每公里排約 49 公克 CO₂e。它比純公路（0.150）低很多，因為主線改走鐵路；但它比純鐵路（0.014）高，因為前後兩段公路與兩個轉運站都算進來了。這就是 14083 要讓你看見的結構。</p>" +
            "<p class='hint'>若把鐵路段改用顯示精度算出的 70.0 kg CO₂e，總排放會是 316.4 kg CO₂e、鏈強度約 0.0487 kg CO₂e/tkm——差異不到 1%，不影響「鐵路主線比全程公路乾淨得多」這個結論。</p>"
        }
      ]
    },
    b: {
      metaTitle: "案例 B 的背景（教學假設，非真實排放數據）",
      viz: {
        from: "台中工廠", to: "台北客戶",
        take: "全程公路，所以活動量占比和排放占比幾乎一樣；唯一多出來的，是轉運站那約 5% 的排放——它不產生任何噸公里。",
        tces: [
          { n: "TCE 1", mode: "road", name: "台中 → 桃園", km: 90, tkm: 90, kg: 13.50 },
          { n: "TCE 2", mode: "hub", name: "桃園轉運站", km: 0, tkm: 0, kg: 1.07 },
          { n: "TCE 3", mode: "road", name: "桃園 → 台北", km: 40, tkm: 40, kg: 6.00 }
        ]
      },
      facts: [
        ["貨物", "1,000 kg（1 t）"],
        ["路線", "台中工廠 → 桃園轉運站 → 台北客戶（全程公路）"],
        ["距離", "假設 90 km／40 km"],
        ["排放強度", "沿用案例 A 的示意值：公路 0.150 kg CO₂e/tkm、轉運 1.07 kg CO₂e/t"],
        ["總排放", "20.57 kg CO₂e（依上述假設算出）"],
        ["運輸活動量", "130 tkm"]
      ],
      source: "⚠ 本案例的距離與質量是「教學假設」，排放強度沿用案例 A 的示意值，只用於示範流程。這些不是真實排放因子，也不是依 ISO 14083 完成的正式計算。",
      steps: [
        {
          h: "步驟 1｜界定運輸鏈",
          p: "一批 1,000 kg 的貨從台中工廠送到台北客戶，中途在桃園物流中心轉運。先決定邊界：起點是工廠月台，終點是客戶收貨月台，轉運站算在鏈內。",
          extra: "<p class='hint'>邊界怎麼定，直接影響數字。同一批貨，如果轉運站不算在鏈內，你就會漏掉它的排放。</p>"
        },
        {
          h: "步驟 2｜拆成三個 TCE",
          p: "兩段公路加一個轉運節點。",
          extra: "<table><thead><tr><th>TCE</th><th>內容</th><th>類型</th></tr></thead><tbody>" +
            "<tr><td>TCE 1</td><td>台中 → 桃園（公路）</td><td>運輸活動</td></tr>" +
            "<tr><td>TCE 2</td><td>桃園轉運站分撥</td><td>轉運活動</td></tr>" +
            "<tr><td>TCE 3</td><td>桃園 → 台北（公路）</td><td>運輸活動</td></tr></tbody></table>"
        },
        {
          h: "步驟 3｜算活動量",
          p: "把假設的距離與質量乘起來。",
          extra: "<table><thead><tr><th>TCE</th><th>算法（假設值）</th><th class='num'>活動量</th></tr></thead><tbody>" +
            "<tr><td>TCE 1</td><td>90 km × 1 t</td><td class='num'>90 tkm</td></tr>" +
            "<tr><td>TCE 2</td><td>1 t 經手</td><td class='num'>1 t</td></tr>" +
            "<tr><td>TCE 3</td><td>40 km × 1 t</td><td class='num'>40 tkm</td></tr></tbody></table>" +
            "<p class='hint'>真實案例這裡會用一次資料（實際行駛距離、實際貨重）或標明來源的二次資料，而不是假設值。</p>"
        },
        {
          h: "步驟 4｜選排放強度",
          p: "這裡沿用案例 A 的公路與轉運示意值，為了讓兩個案例可以對照。實務上必須依運具、載重率、能源組合選取有來源依據的強度。",
          extra: "<table><thead><tr><th>類別</th><th class='num'>排放強度（示意）</th></tr></thead><tbody>" +
            "<tr><td>公路</td><td class='num'>0.150 kg CO₂e/tkm</td></tr>" +
            "<tr><td>轉運</td><td class='num'>1.07 kg CO₂e/t</td></tr></tbody></table>" +
            "<p class='hint'>注意：0.150 是案例 A 中「複合運輸的柴油連結卡車」的數值，直接套到任何卡車都不嚴謹。本展明確標示為示意值。</p>"
        },
        {
          h: "步驟 5｜逐段相乘",
          p: "同樣的公式，換成案例 B 的數字。",
          extra: "<table><thead><tr><th>TCE</th><th>算式</th><th class='num'>kg CO₂e</th></tr></thead><tbody>" +
            "<tr><td>TCE 1</td><td>0.150 × 90</td><td class='num'>13.50</td></tr>" +
            "<tr><td>TCE 2</td><td>1.07 × 1</td><td class='num'>1.07</td></tr>" +
            "<tr><td>TCE 3</td><td>0.150 × 40</td><td class='num'>6.00</td></tr>" +
            "<tr class='total'><td>合計</td><td>三段相加</td><td class='num'>20.57</td></tr></tbody></table>"
        },
        {
          h: "步驟 6｜加總與解讀",
          p: "把三段加起來，再除以運輸活動量，得到這條鏈的排放強度。",
          extra: "<div class='formula'>總排放 = 13.50 + 1.07 + 6.00 = 20.57 kg CO₂e<br>" +
            "運輸活動量 = 90 + 40 = 130 tkm<br>" +
            "運輸鏈排放強度 = 20.57 ÷ 130 = 0.158 kg CO₂e/tkm</div>" +
            "<p><strong>怎麼解讀：</strong>0.158 比案例 A 的 0.049 高很多，因為全程公路、沒有改走鐵路。轉運站只佔 1.07 kg（約 5%），但依然要算。把兩個案例放在一起看，你就會明白 14083 的價值不在「算出一個數」，而在<strong>讓你能看見數字從哪裡來、改哪個環節會變</strong>。</p>"
        }
      ]
    }
  };

  var curCase = "a";
  var curStep = 0;
  var panel = document.getElementById("playerPanel");
  var tabsWrap = document.querySelector(".player-tabs");

  function renderCaseMeta() {
    var c = CASES[curCase];
    document.getElementById("caseMetaTitle").textContent = c.metaTitle;
    document.getElementById("caseFacts").innerHTML = c.facts.map(function (f) {
      return "<div><dt>" + esc(f[0]) + "</dt><dd>" + esc(f[1]) + "</dd></div>";
    }).join("");
    document.getElementById("caseSource").textContent = c.source;
    renderCaseViz();
  }

  function renderCaseViz() {
    var box = document.getElementById("caseViz");
    var v = CASES[curCase].viz;
    if (!box || !v) { return; }
    var sumKm = 0, sumTkm = 0, sumKg = 0;
    v.tces.forEach(function (t) { sumKm += t.km; sumTkm += t.tkm; sumKg += t.kg; });
    function pct(x, tot) { return tot ? (x / tot * 100) : 0; }
    var route = v.tces.map(function (t) {
      if (t.mode === "hub") {
        return '<span class="rb-hub" title="' + esc(t.n + "｜" + t.name + "（轉運，不產生距離）") + '"></span>';
      }
      return '<span class="rb-seg vz-' + t.mode + '" style="flex:' + t.km + ' 1 0" title="' +
        esc(t.n + "｜" + t.name + "：" + t.km + " km") + '"></span>';
    }).join("");
    function bar(key, tot, unit) {
      return v.tces.filter(function (t) { return t[key] > 0; }).map(function (t) {
        var p = pct(t[key], tot);
        return '<span class="sb-seg vz-' + t.mode + '" style="width:' + p.toFixed(2) + '%" title="' +
          esc(t.n + "｜" + t.name + "：" + t[key].toLocaleString() + " " + unit + "（" + p.toFixed(1) + "%）") + '"></span>';
      }).join("");
    }
    var rows = v.tces.map(function (t) {
      return "<tr><td><i class='viz-sw vz-" + t.mode + "'></i>" + esc(t.n + " " + t.name) + "</td>" +
        "<td class='num'>" + (t.km ? t.km + " km" : "—") + "</td>" +
        "<td class='num'>" + (t.tkm ? pct(t.tkm, sumTkm).toFixed(1) + "%" : "0%") + "</td>" +
        "<td class='num'>" + pct(t.kg, sumKg).toFixed(1) + "%</td></tr>";
    }).join("");
    box.innerHTML =
      '<p class="viz-title">路線示意（長度依距離比例，共 ' + sumKm + ' km；斜線方塊＝轉運站）</p>' +
      '<div class="route-bar" role="img" aria-label="路線示意，詳見下方表格">' + route + '</div>' +
      '<div class="route-ends"><span>' + esc(v.from) + '</span><span>' + esc(v.to) + '</span></div>' +
      '<p class="viz-title">同一條鏈：活動量占比 vs 排放占比</p>' +
      '<div class="share-row"><span class="share-label">運輸活動量（tkm）</span><div class="share-bar" role="img" aria-label="運輸活動量占比，詳見下方表格">' + bar("tkm", sumTkm, "tkm") + '</div></div>' +
      '<div class="share-row"><span class="share-label">排放（kg CO₂e）</span><div class="share-bar" role="img" aria-label="排放占比，詳見下方表格">' + bar("kg", sumKg, "kg CO₂e") + '</div></div>' +
      '<table class="viz-table"><thead><tr><th>TCE</th><th class="num">距離</th><th class="num">活動量占比</th><th class="num">排放占比</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<p class="viz-take"><strong>看出什麼：</strong>' + esc(v.take) + '</p>';
  }

  function renderStep() {
    var c = CASES[curCase];
    var s = c.steps[curStep];
    panel.innerHTML = "<h4>" + esc(s.h) + "</h4><p>" + s.p + "</p>" + (s.extra || ""); // s.p 為站內寫死內容，允許 <strong>
    Array.prototype.forEach.call(tabsWrap.children, function (li, i) {
      li.setAttribute("aria-selected", i === curStep ? "true" : "false");
      li.setAttribute("tabindex", i === curStep ? "0" : "-1");
      if (i === curStep && li.id) panel.setAttribute("aria-labelledby", li.id);
    });
    document.getElementById("prevStep").disabled = curStep === 0;
    document.getElementById("nextStep").disabled = curStep === c.steps.length - 1;
  }

  if (panel) {
    renderCaseMeta();
    renderStep();

    document.querySelectorAll(".case-tab").forEach(function (tab) {
      tab.addEventListener("click", function () {
        document.querySelectorAll(".case-tab").forEach(function (t) {
          t.classList.remove("is-on"); t.setAttribute("aria-pressed", "false");
        });
        tab.classList.add("is-on"); tab.setAttribute("aria-pressed", "true");
        curCase = tab.getAttribute("data-case");
        curStep = 0;
        renderCaseMeta(); renderStep();
      });
    });

    tabsWrap.addEventListener("click", function (e) {
      var li = e.target.closest("li[data-step]");
      if (!li) { return; }
      curStep = parseInt(li.getAttribute("data-step"), 10);
      renderStep();
    });
    tabsWrap.addEventListener("keydown", function (e) {
      var li = e.target.closest("li[data-step]");
      if (!li) { return; }
      var i = parseInt(li.getAttribute("data-step"), 10);
      if (e.key === "ArrowRight" && i < CASES[curCase].steps.length - 1) { curStep = i + 1; renderStep(); tabsWrap.children[curStep].focus(); }
      if (e.key === "ArrowLeft" && i > 0) { curStep = i - 1; renderStep(); tabsWrap.children[curStep].focus(); }
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); curStep = i; renderStep(); }
    });
    document.getElementById("prevStep").addEventListener("click", function () {
      if (curStep > 0) { curStep--; renderStep(); }
    });
    document.getElementById("nextStep").addEventListener("click", function () {
      if (curStep < CASES[curCase].steps.length - 1) { curStep++; renderStep(); }
    });
  }

  /* ---------------------------------------------------------
     6. Allocation 互動
     --------------------------------------------------------- */
  var TRIP = 120; // 教學假設：這趟車總共排 120 kg CO₂e
  var allocKey = "mass";
  var allocOut = document.getElementById("allocOut");

  function renderAlloc() {
    if (!allocOut) { return; }
    var mA = +document.getElementById("mA").value;
    var mB = +document.getElementById("mB").value;
    var mC = +document.getElementById("mC").value;
    document.getElementById("oA").textContent = mA;
    document.getElementById("oB").textContent = mB;
    document.getElementById("oC").textContent = mC;
    var total = mA + mB + mC;
    var items = [
      { name: "貨件 A", m: mA },
      { name: "貨件 B", m: mB },
      { name: "貨件 C", m: mC }
    ];
    items.forEach(function (it) {
      it.share = allocKey === "mass" ? it.m / total : 1 / 3;
      it.kg = TRIP * it.share;
    });

    // 視覺化：方塊面積與質量成正比，色帶高度＝分配比例
    var vis = document.getElementById("allocVis");
    if (vis) {
      var maxM = Math.max(mA, mB, mC, 1);
      var MAX_SIDE = 104; // 最重那批貨的邊長（px）
      vis.innerHTML = items.map(function (it, i) {
        // 面積要與質量成正比，邊長必須取 sqrt(m/maxM)，且不能加任何基準偏移，
        // 否則面積比例會被壓縮、變成不嚴格的示意。
        var side = MAX_SIDE * Math.sqrt(it.m / maxM);
        var band = (it.share * 100).toFixed(1);
        var areaPct = (it.m / maxM * 100).toFixed(0);
        return '<div class="av-item av-' + "abc".charAt(i) + '" style="--side:' + side.toFixed(1) + 'px">' +
          '<span class="av-box" aria-hidden="true"><i style="height:' + band + '%"></i></span>' +
          '<span class="av-cap"><b>' + it.name + "</b>" + it.m + " t・面積 " + areaPct + "%・分到 " + it.kg.toFixed(1) + " kg</span></div>";
      }).join("") +
        '<p class="av-note">方塊的<strong>面積</strong>與質量成正比：最重的那批面積設為基準 100%，' +
        "其餘依「質量 ÷ 最重質量」的面積比例縮小（所以邊長取平方根比例）。" +
        "方塊內色帶的高度＝這批貨<strong>分到的排放比例</strong>，與方塊大小是兩件事。" +
        "這是示意圖，不是貨物的實際尺寸。</p>";
    }

    allocOut.innerHTML = items.map(function (it, i) {
      // 柱長 = 真正的百分比（0～100%），不是相對最大值，避免最長柱被誤讀成 100%
      var pct = it.share * 100;
      return '<div class="bar' + (i % 2 ? " alt" : "") + '">' +
        '<span class="bar-name">' + it.name + "（" + it.m + " t）</span>" +
        '<span class="bar-track"><span class="bar-fill" style="width:' + pct.toFixed(1) + '%"></span></span>' +
        '<span class="bar-val">' + pct.toFixed(1) + "% · " + it.kg.toFixed(1) + " kg</span></div>";
    }).join("") +
      '<div class="bar" aria-hidden="true"><span></span><span class="bar-axis"><i>0%</i><i>25%</i><i>50%</i><i>75%</i><i>100%</i></span><span></span></div>';
    document.getElementById("allocNote").textContent = allocKey === "mass"
      ? "依貨重比例：三批貨走同一段路，整趟 " + TRIP + " kg CO₂e（教學假設）按各貨件質量比例分配。各批貨距離不同時，要改用噸公里（距離 × 貨重）分配。" +
        "依指南對 14083 的說明，當一個程序同時服務多個對象時，分配要以實際質量為基礎；" +
        "指南也提到可以採用標準附錄提供的換算值（例如旅客當量），偏離時需說明理由。" +
        "此處示範的是同一路段的「按質量」情境，不代表所有情況都只用質量一個基準。"
      : "平均分配（對照用）：三批貨各得 " + (TRIP / 3).toFixed(1) + " kg CO₂e。當三批貨質量差很多時，這樣會嚴重高估輕的貨件、低估重的貨件，所以指南說明 14083 不採這種分法。";
  }
  if (allocOut) {
    ["mA", "mB", "mC"].forEach(function (id) {
      document.getElementById(id).addEventListener("input", renderAlloc);
    });
    document.querySelectorAll(".seg-btn").forEach(function (b) {
      b.addEventListener("click", function () {
        document.querySelectorAll(".seg-btn").forEach(function (x) {
          x.classList.remove("is-on"); x.setAttribute("aria-pressed", "false");
        });
        b.classList.add("is-on"); b.setAttribute("aria-pressed", "true");
        allocKey = b.getAttribute("data-key");
        renderAlloc();
      });
    });
    renderAlloc();
  }

  /* ---------------------------------------------------------
     7. 視覺互動：進場、視差、貨物行進、場景高亮、運具沙盒
     全部只用 transform／opacity，並尊重 prefers-reduced-motion。
     --------------------------------------------------------- */
  var motionQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  function reduced() { return !!(motionQuery && motionQuery.matches); }

  /* --- 7a. 捲動進場：由 JS 加上 class，無 JS 時內容本來就全部可見。
         刻意不用 IntersectionObserver：觀察器若未觸發會讓內容永遠停在 opacity:0，
         改用 scroll + getBoundingClientRect，失敗模式最壞也只是「沒有動畫」。--- */
  var revealSel = ".exhibit .body > p, .exhibit .body > h3, .exhibit .body > ul, .exhibit .body > ol, " +
    ".exhibit .body > div, .exhibit .body > figure, .diorama, .hook, .em-scene, .chain-run, .splitbar, .sandbox, .fam, .zoommap";
  var revealEls = Array.prototype.slice.call(document.querySelectorAll(revealSel));
  var pending = [];
  if (!reduced()) {
    revealEls.forEach(function (el) { el.classList.add("reveal"); pending.push(el); });
  }
  function sweepReveal() {
    if (!pending.length) { return; }
    var vh = window.innerHeight || document.documentElement.clientHeight;
    var still = [];
    for (var i = 0; i < pending.length; i++) {
      var el = pending[i];
      var r = el.getBoundingClientRect();
      if (r.top >= vh * 0.94) { still.push(el); }   // 還在下方，等捲動到再揭露
      else { el.classList.add("is-in"); }           // 已在視窗內或已捲過（例如直接跳錨點）
    }
    pending = still;
  }
  sweepReveal();

  /* 橫向插畫若超出可視寬度，加上提示（需要滑動才看得到全圖） */
  var svgPans = Array.prototype.slice.call(document.querySelectorAll(".svg-pan"));
  function markPannable() {
    svgPans.forEach(function (p) {
      var pan = p.scrollWidth > p.clientWidth + 8;
      p.classList.toggle("is-pannable", pan);
      // 可滑動的容器必須也能用鍵盤方向鍵操作（WCAG 2.1.1）
      if (pan) {
        p.setAttribute("tabindex", "0");
        p.setAttribute("role", "group");
        if (!p.getAttribute("aria-label")) { p.setAttribute("aria-label", "可左右滑動的插畫，用方向鍵查看完整內容"); }
      } else {
        p.removeAttribute("tabindex");
        p.removeAttribute("role");
        p.removeAttribute("aria-label");
      }
    });
  }
  markPannable();
  document.querySelectorAll("details.more").forEach(function (d) {
    d.addEventListener("toggle", function () { markPannable(); sweepReveal(); });
  });

  /* --- 7b. 場景視差（入口與展區 04 的剖面共用同一套深度語言） --- */
  var parallaxTargets = [];
  [["diorama", 46], ["chainRun", 30]].forEach(function (pair) {
    var fig = document.getElementById(pair[0]);
    if (!fig) { return; }
    parallaxTargets.push({
      fig: fig,
      amp: pair[1],
      layers: Array.prototype.slice.call(fig.querySelectorAll(".layer"))
    });
  });
  var parallaxQueued = false;
  function applyParallax() {
    parallaxQueued = false;
    if (reduced()) { return; }
    var vh = window.innerHeight || 0;
    for (var n = 0; n < parallaxTargets.length; n++) {
      var t = parallaxTargets[n];
      if (!t.layers.length) { continue; }
      var r = t.fig.getBoundingClientRect();
      if (r.bottom < -80 || r.top > vh + 80) { continue; }
      // 以場景中心相對視窗中心的位移作為驅動量，範圍約 ±1
      var drive = (vh / 2 - (r.top + r.height / 2)) / Math.max(vh || 1, 1);
      drive = Math.max(-1.2, Math.min(1.2, drive));
      t.layers.forEach(function (g) {
        var d = parseFloat(g.getAttribute("data-depth")) || 0;
        g.setAttribute("transform", "translate(0," + (drive * d * t.amp).toFixed(2) + ")");
      });
    }
  }

  /* --- 7c. 通用「貨物沿軌道行進」播放器 --- */
  function makeRunner(cfg) {
    var marker = document.getElementById(cfg.markerId);
    var playBtn = document.getElementById(cfg.playId);
    var resetBtn = document.getElementById(cfg.resetId);
    var readEl = document.getElementById(cfg.readId);
    var totalEl = document.getElementById(cfg.totalId);
    var dataEl = cfg.dataId ? document.getElementById(cfg.dataId) : null;
    var tkmEl = cfg.tkmId ? document.getElementById(cfg.tkmId) : null;
    var unitEl = cfg.unitId ? document.getElementById(cfg.unitId) : null;
    // 數字停在全程結果時標「全程總計」，走動中標「累計」
    function unit(done) { if (unitEl) { unitEl.textContent = done ? cfg.unitDone : cfg.unitRun; } }
    if (!marker || !playBtn) { return null; }

    var raf = 0, i = 0, running = false, scrubIdx = -1, scrubState = "idle", curBeat = 0;
    var fx = cfg.fx && cfg.fx.init ? cfg.fx.init(marker) : null;
    var durs = [], totalDur = 0;
    cfg.stops.forEach(function (st) { durs.push(st.dur); totalDur += st.dur; });

    function paint(idx, partial) {
      var st = cfg.stops[idx];
      var x = st.x0 + (st.x1 - st.x0) * partial;
      marker.setAttribute("transform", "translate(" + x.toFixed(1) + "," + st.y + ")");
      cfg.onStop && cfg.onStop(st);
      var acc = 0, tacc = 0;
      for (var k = 0; k < idx; k++) { acc += cfg.stops[k].kg; tacc += cfg.stops[k].tkm || 0; }
      acc += st.kg * partial;
      tacc += (st.tkm || 0) * partial;
      totalEl.textContent = acc.toFixed(1);
      unit(false);
      if (tkmEl) { tkmEl.textContent = Math.round(tacc).toLocaleString("en-US"); }
      curBeat = idx + partial;   // 目前節拍位置（時間播放與捲動擦洗都經過這裡）
      // 每條長條的比例一次算給 fx：往前捲、往回捲結果都一樣，不會殘留
      var ratios = [];
      for (var m = 0; m < cfg.stops.length; m++) {
        ratios[cfg.stops[m].seg] = m < idx ? 1 : (m === idx ? partial : 0);
      }
      if (fx && fx.frame) { fx.frame(st, x, partial, acc, tacc, ratios, idx); }
    }

    function step(idx) {
      var st = cfg.stops[idx];
      readEl.textContent = st.read;
      if (dataEl) { dataEl.textContent = st.data; }
      cfg.highlight && cfg.highlight(st.seg);
      if (fx && fx.enter) { fx.enter(st); }
      var t0 = 0;
      function frame(ts) {
        if (!running) { return; }
        if (!t0) { t0 = ts; }
        var p = Math.min(1, (ts - t0) / st.dur);
        paint(idx, p);
        if (p < 1) { raf = requestAnimationFrame(frame); }
        else {
          i++;
          if (i < cfg.stops.length) { step(i); }
          else { finish(); }
        }
      }
      raf = requestAnimationFrame(frame);
    }

    function finish() {
      running = false;
      scrubState = "idle";   // 播完後把時間軸交還給捲動，兩者不會互相搶
      playBtn.disabled = false;
      resetBtn && (resetBtn.disabled = false);
      readEl.textContent = cfg.doneRead;
      if (dataEl) { dataEl.textContent = cfg.doneData; }
      totalEl.textContent = cfg.total.toFixed(1); unit(true);
      if (tkmEl) { tkmEl.textContent = (cfg.tkmTotal || 0).toLocaleString("en-US"); }
      if (fx && fx.finish) { fx.finish(); }
      cfg.highlight && cfg.highlight("done");
    }

    function start() {
      if (reduced()) {
        // 不動畫：直接把所有段落與數字呈現出來，理解不依賴動畫
        cfg.highlight && cfg.highlight("done");
        totalEl.textContent = cfg.total.toFixed(1); unit(true);
        if (tkmEl) { tkmEl.textContent = (cfg.tkmTotal || 0).toLocaleString("en-US"); }
        if (fx && fx.settle) { fx.settle(); }
        readEl.textContent = cfg.doneRead;
        if (dataEl) { dataEl.textContent = cfg.doneData; }
        playBtn.disabled = true;
        resetBtn && (resetBtn.disabled = false);
        return;
      }
      i = 0; running = true;
      scrubState = "manual";   // 使用者自己按播放後，捲動不再搶走時間軸
      if (fx && fx.clear) { fx.clear(); }
      playBtn.disabled = true;
      resetBtn && (resetBtn.disabled = true);
      step(0);
    }

    function reset() {
      running = false;
      scrubIdx = -1;
      scrubState = "idle";
      cancelAnimationFrame(raf);
      i = 0;
      if (fx && fx.clear) { fx.clear(); }
      paint(0, 0);
      totalEl.textContent = "0.0";
      if (tkmEl) { tkmEl.textContent = "0"; }
      readEl.textContent = cfg.idleRead;
      if (dataEl) { dataEl.textContent = cfg.idleData; }
      cfg.highlight && cfg.highlight(null);
      playBtn.disabled = false;
      resetBtn && (resetBtn.disabled = true);
    }

    function setDone() {
      scrubIdx = -1;
      scrubState = "done";
      curBeat = cfg.stops.length;
      if (fx && fx.clear) { fx.clear(); }
      if (fx && fx.settle) { fx.settle(); }
      cfg.highlight && cfg.highlight("done");
      totalEl.textContent = cfg.total.toFixed(1); unit(true);
      if (tkmEl) { tkmEl.textContent = (cfg.tkmTotal || 0).toLocaleString("en-US"); }
      readEl.textContent = cfg.doneRead;
      if (dataEl) { dataEl.textContent = cfg.doneData; }
      playBtn.disabled = false;
      resetBtn && (resetBtn.disabled = false);
    }

    /* 捲動擦洗：p 是「節拍位置」（0..段數），整數就是第幾段、小數是該段走到幾％。
       每一段佔用等量的捲動距離，所以「正在讀的卡片」與「正在演的段落」永遠對齊。
       數值仍由 partial 直接驅動，所以不會跑偏。 */
    function seekBeat(p) {
      if (running) { return; }
      var n = cfg.stops.length;
      if (p <= 0) {
        // 捲回頂端：顯示完整結果（不捲動也能讀到全部資料）
        if (scrubState !== "idle") { restore(); }
        return;
      }
      if (p >= n) {
        if (scrubState !== "done") { setDone(); }
        return;
      }
      var idx = Math.floor(p);
      var partial = Math.max(0, Math.min(1, p - idx));
      if (idx !== scrubIdx) {
        scrubIdx = idx;
        if (fx && fx.clearParticles) { fx.clearParticles(); }
        stepEnter(idx);
      }
      scrubState = "live";
      paint(idx, partial);
    }

    function stepEnter(idx) {
      var st = cfg.stops[idx];
      readEl.textContent = st.read;
      if (dataEl) { dataEl.textContent = st.data; }
      cfg.highlight && cfg.highlight(st.seg);
      if (fx && fx.enter) { fx.enter(st); }
    }

    /* 回到「完整結果」的靜止狀態：載入時與捲回頂端時都用它，
       所以不捲動也能看到全部資料（理解不依賴動畫）。 */
    function restore() {
      running = false;
      scrubIdx = -1;
      scrubState = "idle";
      curBeat = 0;
      if (fx && fx.clear) { fx.clear(); }
      if (fx && fx.settle) { fx.settle(); }
      cfg.highlight && cfg.highlight("done");
      totalEl.textContent = cfg.total.toFixed(1); unit(true);
      if (tkmEl) { tkmEl.textContent = (cfg.tkmTotal || 0).toLocaleString("en-US"); }
      readEl.textContent = cfg.idleRead;
      if (dataEl) { dataEl.textContent = cfg.idleData; }
      playBtn.disabled = false;
      resetBtn && (resetBtn.disabled = true);
    }

    playBtn.addEventListener("click", start);
    if (resetBtn) { resetBtn.addEventListener("click", reset); }
    // 載入時先把長條與數值填到定位：資料先可見，捲動或按「走一趟」才重新累積
    if (cfg.settleOnInit) { restore(); } else { reset(); }
    return {
      reset: reset, start: start, seekBeat: seekBeat, restore: restore,
      state: function () { return scrubState; },
      beat: function () { return curBeat; },
      beats: cfg.stops.length,
      totalDur: totalDur, durs: durs
    };
  }

  /* --- 7d-1. 運鏡相機 ---
     場景原本是靜態剖面圖，這裡加上一層「鏡頭」，三段運鏡：
     1. 開場＝全局視野：整條運輸鏈與五根長條一次看進來（導覽圖）。
     2. 推近後跟著貨櫃走：貨櫃在畫面上幾乎停在同一處，
        路段、長條、城市、風機從它身後划過 —— 這就是跟拍鏡頭。
     3. 最後一段拉回全局，五根長條重新排在一起，可以比較高低。

     實作：在每個視差層「內側」包一個相機群組（外側 .layer 的 transform
     由捲動視差使用，兩層不能互相覆蓋）。三層共用同一個縮放，但平移量
     依各層的 data-cam 係數衰減：遠景只走 45%、中景 78%、近景 100%，
     這個差異就是景深，也是「背景相對移動」的來源。

     相機只由「實際播放進度」驅動：捲動擦洗與按「走一趟」都會經過
     makeHeroFx 的 frame()，所以兩種模式下的運鏡路徑完全一致；
     而且它是 (段, 進度, 貨櫃位置) 的純函數，往回捲也不會跑偏。 */
  function easeInOut(t) { return t * t * (3 - 2 * t); }
  function clamp01(t) { return t < 0 ? 0 : (t > 1 ? 1 : t); }

  /* 建立一台相機：cfg = { ax, ay, fy, zoom, padIn, padOut, sway, beats, vigId, vigMax }
     ax／ay 是焦點在「畫面（使用者空間）」上的位置，fy 是跟拍時要對準的場景高度。 */
  function makeCamera(svg, cfg) {
    var layers = [];
    if (svg) {
      var NS = "http://www.w3.org/2000/svg";
      var gs = svg.querySelectorAll("g.layer");
      for (var i = 0; i < gs.length; i++) {
        var g = document.createElementNS(NS, "g");
        g.setAttribute("class", "cam");
        while (gs[i].firstChild) { g.appendChild(gs[i].firstChild); }
        gs[i].appendChild(g);
        layers.push({ g: g, c: parseFloat(gs[i].getAttribute("data-cam")) || 1 });
      }
    }
    var vig = cfg.vigId ? document.getElementById(cfg.vigId) : null;
    var on = !reduced();   // 減少動態效果時完全不運鏡，恆為全局視野
    if (vig && !on) { vig.setAttribute("opacity", "0"); }
    var beats = cfg.beats || 5;

    function apply(s, f) {
      var u = (s - 1) / (cfg.zoom - 1);   // 推近程度 0..1（s=1 時為 0）
      for (var i = 0; i < layers.length; i++) {
        var L = layers[i];
        var sl = 1 + (s - 1) * L.c;
        var tx = (1 - sl) * cfg.ax - sl * L.c * (f - cfg.ax);
        var ty = (1 - sl) * cfg.ay - sl * (cfg.fy - cfg.ay) * u * L.c;
        L.g.setAttribute("transform",
          "translate(" + tx.toFixed(2) + " " + ty.toFixed(2) + ") scale(" + sl.toFixed(4) + ")");
      }
      if (vig) {
        vig.setAttribute("opacity", Math.max(0, Math.min(0.8, (s - 1) * (cfg.vigMax || 0))).toFixed(3));
      }
    }

    return {
      on: on,
      reset: function () { if (on && layers.length) { apply(1, cfg.ax); } },
      /* idx = 第幾段，x = 貨櫃目前位置，partial = 該段完成比例。
         焦點 f 以 x 為主，跨段時不會跳（每段的 x1 就是下一段的 x0）；
         再加一點擺動，鏡頭不會鎖得像釘書機一樣死。 */
      frame: function (idx, x, partial) {
        if (!on || !layers.length) { return; }
        var sway = (cfg.sway || 0) * Math.sin((idx + partial) * (Math.PI * 2 / beats));
        var s, f;
        if (idx === 0) {
          /* 第一段：從全局慢慢推近，焦點從畫面中心移到貨櫃 */
          var k = easeInOut(clamp01(partial / cfg.padIn));
          s = 1 + (cfg.zoom - 1) * k;
          f = cfg.ax + (x + sway - cfg.ax) * k;
        } else if (idx < beats - 1) {
          s = cfg.zoom;
          f = x + sway;
        } else {
          /* 最後一段：先跟拍，尾端 ease 拉回全局 */
          var q = 1 - cfg.padOut;
          if (partial < q) {
            s = cfg.zoom;
            f = x + sway;
          } else {
            var k2 = easeInOut(clamp01((partial - q) / cfg.padOut));
            s = cfg.zoom + (1 - cfg.zoom) * k2;
            f = (x + sway) * (1 - k2) + cfg.ax * k2;
          }
        }
        apply(s, f);
      }
    };
  }

  /* --- 7d-2. 排放粒子與場景動畫 --- */
  /* 排放粒子系統：排放從運具產生、沿弧線落進下方長條並累積成高度。
     粒子只是視覺強化，數值一律由 partial 直接驅動，所以數字永遠正確。
     同一套特效也給展區 04 的場景用，所以場景 id 與相機參數由 cfg 傳入。 */
  function makeSceneFx(marker, cfg) {
    var fig = document.getElementById(cfg.figId);
    var puffs = document.getElementById(cfg.puffsId);
    if (!fig || !puffs) { return null; }
    var cam = cfg.cam ? makeCamera(fig.querySelector("svg"), cfg.cam) : null;
    var NS = "http://www.w3.org/2000/svg";
    var TINT = {
      "#C89B57": "#F3CE86", "#4FA3A8": "#86DBDF", "#B07CD1": "#E0AEF5",
      // 展區 04 的長條用 CSS 變數，粒子要提亮才能對上深色場景
      "var(--road)": "#F3CE86", "var(--rail)": "#86DBDF", "var(--hub)": "#E0AEF5"
    };
    var veh = {
      road: fig.querySelector(".veh-road"),
      rail: fig.querySelector(".veh-rail"),
      hub: fig.querySelector(".veh-hub")
    };
    var bars = {};
    fig.querySelectorAll(".seg").forEach(function (g) {
      var bar = g.querySelector(".bar");
      if (!bar) { return; }
      var bx = parseFloat(bar.getAttribute("x"));
      var bw = parseFloat(bar.getAttribute("width"));
      var bh = parseFloat(bar.getAttribute("height"));
      var base = parseFloat(bar.getAttribute("y")) + bh;
      var fill = document.createElementNS(NS, "rect");
      fill.setAttribute("class", "bar-fill");
      fill.setAttribute("x", bx);
      fill.setAttribute("y", base);
      fill.setAttribute("width", bw);
      fill.setAttribute("height", 0);
      fill.setAttribute("fill", bar.getAttribute("fill"));
      bar.parentNode.insertBefore(fill, bar.nextSibling);
      bars[g.getAttribute("data-seg")] = {
        cx: bx + bw / 2, base: base, h: bh, fill: fill,
        dot: TINT[bar.getAttribute("fill")] || bar.getAttribute("fill")
      };
    });

    var pool = [], live = [], cur = null, emitAcc = 0, emitN = 20, lastPartial = 0, loopId = 0;

    function take() {
      var el = pool.pop();
      if (!el) {
        el = document.createElementNS(NS, "circle");
        el.setAttribute("r", "2.6");
        el.setAttribute("fill", "#E8B96A");
      }
      puffs.appendChild(el);
      return el;
    }
    function spawn(x0, y0, b) {
      if (live.length > 46) { return; }
      var el = take();
      el.setAttribute("cx", x0);
      el.setAttribute("cy", y0);
      el.setAttribute("r", "3.2");
      el.setAttribute("fill", b.dot);
      el.setAttribute("opacity", "0");
      var tx = b.cx + (Math.random() * 12 - 6);
      var dist = Math.abs(tx - x0);
      live.push({
        el: el, x0: x0, y0: y0,
        x1: tx, y1: b.base - 2,
        wob: Math.random() * 10 - 5,
        t0: performance.now(),
        dur: 480 + Math.min(820, dist * 1.1) + Math.random() * 180
      });
      startLoop();
    }
    /* 粒子自帶 rAF 迴圈：捲動擦洗時 frame() 會停，但已生成的粒子要能自己落完 */
    function startLoop() {
      if (loopId) { return; }
      loopId = requestAnimationFrame(tick);
    }
    function tick(now) {
      loopId = 0;
      drawParticles(now);
      if (live.length) { loopId = requestAnimationFrame(tick); }
    }
    function clearParticles() {
      while (live.length) { var p = live.pop(); puffs.removeChild(p.el); pool.push(p.el); }
      lastPartial = 0;
      emitAcc = 0;
    }
    function drawParticles(now) {
      for (var k = live.length - 1; k >= 0; k--) {
        var p = live[k];
        var q = (now - p.t0) / p.dur;
        if (q >= 1) {
          p.el.removeAttribute("opacity");
          p.el.setAttribute("opacity", "0");
          puffs.removeChild(p.el);
          pool.push(p.el);
          live.splice(k, 1);
          continue;
        }
        var g = q * q;                       // 越往下越快：重力感
        var s = q * q * (3 - 2 * q);         // 水平收攏用平滑曲線，看起來像被吸進長條
        // 先跟著運具走，再收攏進該 TCE 的長條：排放發生在路上、彙整成一段的總量
        var x = p.x0 + (p.x1 - p.x0) * s + Math.sin(q * Math.PI) * p.wob;
        var y = p.y0 + (p.y1 - p.y0) * g;
        var o = q < .18 ? q / .18 : (q > .78 ? (1 - q) / .22 : 1);
        p.el.setAttribute("cx", x.toFixed(1));
        p.el.setAttribute("cy", y.toFixed(1));
        p.el.setAttribute("opacity", (o * .85).toFixed(2));
      }
    }

    return {
      enter: function (st) {
        var kind = st.veh || "road";
        for (var key in veh) { if (veh[key]) { veh[key].classList.toggle("is-on", key === kind); } }
        cur = bars[String(st.seg)] || null;
        emitAcc = 0;
        lastPartial = 0;
        if (cur) {
          // 粒子數量與該段排放量成正比：排得多的段，視覺上就冒得比較密
          emitN = Math.max(6, Math.min(60, Math.round(st.kg / 2.5)));
        }
      },
      frame: function (st, x, partial, acc, tacc, ratios, idx) {
        // 運鏡：跟著這段實際進度走（捲動擦洗與按播放都經過同一條路徑）
        if (cam) { cam.frame(idx || 0, x, partial); }
        // 長條高度由 ratios 統一驅動（已完成段＝1、當前段＝partial、未走到的段＝0），
        // 所以往前捲或往回捲，畫面都跟當前進度一致，不會殘留。
        if (ratios) {
          for (var key in bars) {
            var b = bars[key];
            var r = ratios[key] || 0;
            var hh = b.h * r;
            b.fill.setAttribute("height", hh.toFixed(1));
            b.fill.setAttribute("y", (b.base - hh).toFixed(1));
          }
        }
        if (cur) {
          // 依「進度變化量」生成粒子：時間播放與捲動擦洗都適用，
          // 捲得快就一次多冒幾顆、捲得慢就少冒，總數恆等於該段應有的粒子數。
          if (partial > lastPartial && partial < 1) {
            emitAcc += (partial - lastPartial) * emitN;
            while (emitAcc >= 1) { emitAcc -= 1; spawn(x, st.y - 20, cur); }
          }
          lastPartial = partial;
        }
        drawParticles(performance.now());
      },
      finish: function () {
        if (cam) { cam.reset(); }
        for (var key in bars) {
          var b = bars[key];
          b.fill.setAttribute("height", b.h);
          b.fill.setAttribute("y", b.base - b.h);
        }
      },
      settle: function () {
        this.finish();
        clearParticles();
      },
      clear: function () {
        if (cam) { cam.reset(); }
        cur = null;
        lastPartial = 0;
        emitAcc = 0;
        for (var key in bars) { bars[key].fill.setAttribute("height", 0); bars[key].fill.setAttribute("y", bars[key].base); }
        clearParticles();
      },
      // 只清粒子、保留長條高度：捲動擦洗換段時用，避免把已完成的長條一起清空
      clearParticles: function () { clearParticles(); }
    };
  }

  var heroDataEl = document.getElementById("heroData");
  var heroBeatSync = null;   // 手動播放時，讓節拍卡高亮跟著動畫走
  /* 第 0 頁的場景特效設定：粒子、長條與運鏡參數都集中在這裡 */
  var HERO_FX = {
    figId: "diorama",
    puffsId: "heroPuffs",
    cam: {
      ax: 520,     // 跟拍時貨櫃停在畫面上的 x（約 43%，偏左一點比較像電影構圖）
      ay: 205,     // 鏡頭的垂直落點＝畫面垂直中心（410 的一半）
      fy: 285,     // 跟拍時的垂直焦點：落在兩排之間，上下排都留在畫面裡
      zoom: 1.75,  // 推近倍率：可見寬度約 686／1200，夠近也夠清楚
      padIn: 0.45, // 推近佔第一段行程的比例（約 720ms）
      padOut: 0.4, // 拉回佔最後一段行程的比例（約 760ms）
      sway: 18,    // 跟拍時鏡頭的輕微擺動，避免鎖死像釘書機
      beats: 5,
      vigId: "heroVig",
      vigMax: 0.62
    }
  };
  var heroRunner = makeRunner({
    markerId: "heroCargo", playId: "heroPlay", resetId: "heroReset",
    readId: "heroSeg", totalId: "heroTotal", dataId: "heroData",
    idleRead: "準備出發",
    doneRead: "抵達！五個 TCE 全部走完",
    doneData: "總排放 318.3 kg CO₂e・運輸活動量 6,500 tkm",
    idleData: "10 t 貨物・五個 TCE・三段運輸＋兩個轉運站",
    total: 318.3,
    tkmId: "heroTkm",
    unitId: "heroUnit", unitRun: "kg CO₂e（累計）", unitDone: "kg CO₂e（全程總計）",
    tkmTotal: 6500,
    settleOnInit: true,
    fx: { init: function (marker) { return makeSceneFx(marker, HERO_FX); } },
    stops: [
      { seg: 1, x0: 120, x1: 191, y: 236, dur: 1600, kg: 75.0, tkm: 500, veh: "road", read: "TCE 1｜卡車 50 km × 10 t ＝ 500 tkm", data: "活動資料：距離 50 km・質量 10 t" },
      { seg: 2, x0: 191, x1: 207, y: 236, dur: 900, kg: 10.7, tkm: 0, veh: "hub", read: "TCE 2｜轉運站 A：處理 10 t（沒有距離）", data: "活動資料：處理量 10 t（轉運不含距離）" },
      { seg: 3, x0: 207, x1: 921, y: 236, dur: 3000, kg: 71.9, tkm: 5000, veh: "rail", read: "TCE 3｜貨列 500 km × 10 t ＝ 5,000 tkm", data: "活動資料：距離 500 km・質量 10 t" },
      { seg: 4, x0: 921, x1: 937, y: 236, dur: 900, kg: 10.7, tkm: 0, veh: "hub", read: "TCE 4｜轉運站 B：處理 10 t", data: "活動資料：處理量 10 t" },
      { seg: 5, x0: 937, x1: 1077, y: 236, dur: 1900, kg: 150.0, tkm: 1000, veh: "road", read: "TCE 5｜卡車 100 km × 10 t ＝ 1,000 tkm", data: "活動資料：距離 100 km・質量 10 t" }
    ],
    highlight: function (seg) {
      var fig = document.getElementById("diorama");
      if (!fig) { return; }
      fig.querySelectorAll(".seg").forEach(function (g) {
        g.classList.toggle("is-lit", String(seg) === g.getAttribute("data-seg"));
      });
      if (seg === "done") {
        fig.querySelectorAll(".seg").forEach(function (g) { g.classList.add("is-lit"); });
      }
    },
    onStop: function (st) {
      if (heroDataEl) { heroDataEl.textContent = st.data; }
      // 手動播放時，讓節拍卡與進度條跟著動畫走（seekBeat 在 manual 狀態下不會介入）
      if (heroBeatSync) { heroBeatSync(); }
    }
  });

  /* --- 7e0. 入口捲動敘事：捲動進度＝貨櫃的行進時間軸 --- */
  var heroStage = document.getElementById("heroStage");
  var heroPin = document.querySelector(".hero-pin");
  var heroStepEls = Array.prototype.slice.call(document.querySelectorAll("#heroSteps .hero-step"));
  var heroStepsEl = document.getElementById("heroSteps");
  var heroFill = document.getElementById("heroProgressFill");
  var heroTicks = Array.prototype.slice.call(document.querySelectorAll(".hp-ticks i"));
  var heroScrubQueued = false;

  /* 手機捲動時網址列會伸縮，觸發 resize、innerHeight 也跟著變。
     節拍卡的停留高度若跟著重算，舞台下方整頁內容會一次位移好幾百 px，
     看起來就像頁面自己往上飄。所以只有寬度改變（轉向、視窗拉寬）才更新排版用的高度。 */
  var layoutVh = 0, layoutVw = 0;
  function stableVh() {
    var w = window.innerWidth || 0;
    if (!layoutVh || w !== layoutVw) {
      layoutVw = w;
      layoutVh = window.innerHeight || document.documentElement.clientHeight;
    }
    return layoutVh;
  }

  /* 行動版吸頂時舞台會收掉講讀文字而變矮。舞台在文件流裡，
     變矮會把下面所有內容往上拉（約 300 px）。把少掉的高度補在節拍卡上方的間距，
     畫面上舞台照樣變矮，但版面位置不動。
     （不補在舞台自己的 margin：那會縮短吸頂停留的距離，舞台會比總結卡先捲走。） */
  var pinLost = 0, pinnedH = 0;
  var stepsGap = heroStepsEl ? (parseFloat(getComputedStyle(heroStepsEl).marginTop) || 0) : 0;
  function applyPinned(on) {
    heroPin.classList.toggle("is-pinned", on);
    if (heroStepsEl) { heroStepsEl.style.marginTop = on && pinLost ? (stepsGap + pinLost) + "px" : ""; }
    markPannable();   /* 「可滑動」提示會改變插畫的內距，要在同一個畫格內更新，否則還會再跳一次 */
  }
  /* 量出吸頂前後的高度差（版面寬度改變時要重量） */
  function measurePin() {
    if (!heroPin) { return; }
    var was = heroPin.classList.contains("is-pinned");
    heroPin.classList.remove("is-pinned");
    markPannable();
    var full = heroPin.offsetHeight;
    heroPin.classList.add("is-pinned");
    markPannable();
    pinnedH = heroPin.offsetHeight;
    pinLost = Math.max(0, full - pinnedH);
    applyPinned(was);
  }
  function setPinned(on) {
    if (!heroPin || heroPin.classList.contains("is-pinned") === on) { return; }
    applyPinned(on);
  }

  /* 節拍卡採「吸頂堆疊」：卡片停在吸頂舞台正下方，下一張從下面推上來換代。
     停留的捲動距離＝該段動畫的行程，所以讀到哪張卡剛好等於演到哪一段；
     卡片全程完整可見，也不會出現空白等待區。 */
  var heroReadPad = 12;       /* 卡片頂與吸頂舞台下緣的留白 */
  var heroReadTop = 120;

  function heroPinHeight() {
   return heroPin ? pinnedH : 0;
  }

  function heroLayout() {
   if (!heroPin || !heroStepEls.length) { return; }
   var vh = stableVh();
   measurePin();
   var stickyTop = parseFloat(getComputedStyle(heroPin).top) || 0;
   heroReadTop = stickyTop + heroPinHeight() + heroReadPad;
   /* 每張卡停留的距離＝一屏閱讀區的高度，下一張卡才會剛好把它推走 */
   var stay = Math.max(220, vh - heroReadTop);
   var px = stay + "px";
   var lastIdx = heroStepEls.length - 1;
   heroStepEls.forEach(function (el, i) {
     /* 總結卡不需要停留空間：動畫此時已結束，讓它照正常排版出現、讀完再往下走。 */
     if (i === lastIdx) { el.classList.add("hs-last"); el.style.minHeight = ""; }
     else if (el.style.minHeight !== px) { el.style.minHeight = px; }
     if (el.style.top !== heroReadTop + "px") { el.style.top = heroReadTop + "px"; }
   });
   if (heroStepsEl) { heroStepsEl.style.paddingBottom = ""; }
   /* 總結卡也要吸頂，否則它會捲進高高的舞台後方。
      吸頂能停留的範圍是容器的 content box，所以用佔位元素補一段
      「剛好等於總結卡高度」的空間：讀完後，舞台與卡片一起捲走。 */
   var tail = heroStepsEl ? heroStepsEl.querySelector(".hero-steps-tail") : null;
   if (tail) {
     var lastEl = heroStepEls[lastIdx];
     var th = Math.round(stay + (lastEl ? lastEl.offsetHeight : 0) + 28) + "px";
     if (tail.style.height !== th) { tail.style.height = th; }
   }
  }

  function heroScrub() {
  heroScrubQueued = false;
  if (!heroRunner || !heroStage || !heroStepEls.length) { return; }
  var r = heroStage.getBoundingClientRect();
  var vh = window.innerHeight || document.documentElement.clientHeight;
  // 舞台完全離開視窗時不計算，避免無謂工作
  if (r.bottom < -40 || r.top > vh + 40) { return; }

  /* 吸頂與否決定吸頂區的高度（行動版吸頂時收掉講讀文字），
     用類別區分，頁面頂部才能看到完整舞台。 */
  if (heroPin) {
    var stuck = heroPin.getBoundingClientRect().top <= (parseFloat(getComputedStyle(heroPin).top) || 0) + 0.5;
    if (heroPin.classList.contains("is-pinned") !== stuck) { setPinned(stuck); }
    /* 講讀文字換行、或吸頂後收掉文字，都會改變吸頂區高度：
       閱讀線要跟著更新，否則卡片會被舞台蓋住一小條。 */
    var wantTop = (parseFloat(getComputedStyle(heroPin).top) || 0) + heroPin.offsetHeight + heroReadPad;
    if (Math.abs(wantTop - heroReadTop) > 2) {
      heroReadTop = wantTop;
      /* 總結卡也要一起更新：它的 top 若停在舊值，會一直卡在閱讀線下方，
         讓「正在讀的卡片」永遠停在最後一段，被容器邊界推進舞台後面。 */
      heroStepEls.forEach(function (el) {
        if (el.style.top !== heroReadTop + "px") {
          el.style.top = heroReadTop + "px";
        }
      });
    }
  }

  var beats = heroRunner.beats || 5;
  var tops = heroStepEls.map(function (el) { return el.getBoundingClientRect().top; });
  /* 吸頂堆疊下，已通過閱讀線的卡片都停在 heroReadTop；
     第一張還沒吸頂的卡片，它的前一張就是現在正在讀的那張。 */
  var active = tops.length - 1;
  for (var i = 0; i < tops.length; i++) {
    if (tops[i] > heroReadTop + 0.5) { active = i - 1; break; }
  }
  if (active < 0) { active = 0; }
  /* 進度＝下一張卡從螢幕下緣推到閱讀線的距離 */
  var f = 1;
  if (active + 1 < tops.length) {
    var travel = Math.max(1, vh - heroReadTop);
    f = (vh - tops[active + 1]) / travel;
    f = Math.max(0, Math.min(1, f));
  }
  var p = active <= 0 ? 0 : (active >= beats + 1 ? beats : (active - 1) + f);

    /* 收尾：總結卡被容器邊界往上推時，會半卡在吸頂舞台後面。
       在它開始被推上去之前的最後一段捲動裡慢慢淡出，
       剛好「完全透明」的那一刻才開始被遮，像落幕而不是被切一半。 */
    var lastEl = heroStepEls[heroStepEls.length - 1];
    if (lastEl && heroStepsEl) {
      var lead = 110;
      var pushed = (heroReadTop + lastEl.offsetHeight) - heroStepsEl.getBoundingClientRect().bottom;
      var fade = pushed >= 0 ? 0 : (pushed <= -lead ? 1 : 1 + pushed / lead);
      var card = lastEl.querySelector(".hs-card");
      if (card) { card.style.opacity = fade >= 0.999 ? "" : fade.toFixed(2); }
    }

    if (reduced()) {
      // 減少動態：不擦洗動畫，但卡片高亮仍跟隨捲動（那是導覽線索，不是動畫）
      heroStepEls.forEach(function (el, k) { el.classList.toggle("is-on", k === active); });
      return;
    }
    // 使用者自己按「走一趟」時，動畫歸按鈕管，捲動不搶時間軸
    if (heroRunner.state() !== "manual") { heroRunner.seekBeat(p); }
    heroStepEls.forEach(function (el, k) { el.classList.toggle("is-on", k === active); });
    heroProgress(Math.min(p, beats), beats);
  }

  function heroProgress(b, beats) {
    if (heroFill) { heroFill.style.width = (b / beats * 100).toFixed(1) + "%"; }
    var segNo = b <= 0 ? 0 : (b >= beats ? beats : Math.floor(b) + 1);
    heroTicks.forEach(function (t) { t.classList.toggle("is-on", parseInt(t.getAttribute("data-seg"), 10) <= segNo); });
  }

  /* 手動播放時，節拍卡高亮與進度跟著動畫走 */
  function heroChrome() {
    var beats = heroRunner.beats || 5;
    var b = heroRunner.beat();
    var card = b <= 0 ? 0 : (b >= beats ? heroStepEls.length - 1 : Math.floor(b) + 1);
    heroStepEls.forEach(function (el, k) { el.classList.toggle("is-on", k === card); });
    heroProgress(Math.min(b, beats), beats);
  }
  heroBeatSync = heroChrome;

  /* --- 7e. 展區 04 運輸鏈行進動畫（場景化：剖面插畫＋粒子＋輕量運鏡） --- */
  var crStops = [
    { seg: 1, x0: 120, x1: 270, y: 286, dur: 1900, kg: 75.0, veh: "road", read: "TCE 1｜公路 500 tkm × 0.150 ＝ 75.0 kg CO₂e" },
    { seg: 2, x0: 270, x1: 390, y: 286, dur: 850, kg: 10.7, veh: "hub", read: "TCE 2｜轉運 A：10 t × 1.07 ＝ 10.7 kg CO₂e（不產生 tkm）" },
    { seg: 3, x0: 390, x1: 750, y: 286, dur: 2100, kg: 71.9, veh: "rail", read: "TCE 3｜鐵路 5,000 tkm，來源回報 71.9 kg CO₂e（用表上 0.014 去乘會得 70.0，見案例步驟 5）" },
    { seg: 4, x0: 750, x1: 870, y: 286, dur: 850, kg: 10.7, veh: "hub", read: "TCE 4｜轉運 B：10 t × 1.07 ＝ 10.7 kg CO₂e" },
    { seg: 5, x0: 870, x1: 1080, y: 286, dur: 1600, kg: 150.0, veh: "road", read: "TCE 5｜公路 1,000 tkm × 0.150 ＝ 150.0 kg CO₂e" }
  ];
  /* 展區 04 的場景特效：同一套粒子與相機，但推近幅度較小，
     因為這裡的重點是「長條一根一根長出來」，鏡頭必須把長條留在畫面裡。 */
  var CR_FX = {
    figId: "chainRun",
    puffsId: "crPuffs",
    cam: {
      ax: 520, ay: 225, fy: 286, zoom: 1.6,
      padIn: 0.42, padOut: 0.4, sway: 14, beats: 5,
      vigId: "crVig", vigMax: 0.55
    }
  };
  var crRunner = makeRunner({
    markerId: "crCargo", playId: "crPlay", resetId: "crReset",
    readId: "crRead", totalId: "crTotal",
    idleRead: "尚未出發。點「讓貨物走一趟」，看排放怎麼一段一段加起來。",
    doneRead: "全程走完：318.3 kg CO₂e，其中兩段公路就佔 225 kg（71%）。",
    total: 318.3,
    stops: crStops,
    fx: { init: function (marker) { return makeSceneFx(marker, CR_FX); } },
    highlight: function (seg) {
      var fig = document.getElementById("chainRun");
      if (!fig) { return; }
      fig.querySelectorAll(".seg").forEach(function (g) {
        g.classList.toggle("is-lit", String(seg) === g.getAttribute("data-seg"));
      });
      if (seg === "done") { fig.querySelectorAll(".seg").forEach(function (g) { g.classList.add("is-lit"); }); }
    }
  });

  /* --- 7h. 展區 01 家族分工圖：把指引和它說明的標準連起來看 --- */
  var famMap = document.getElementById("famMap");
  if (famMap) {
    var PAIR = { "4": "1", "5": "3" };
    var famSvg = famMap.querySelector("svg");
    function famFocus(guideKey) {
      var coreKey = PAIR[guideKey];
      famMap.classList.toggle("is-focus", !!guideKey);
      famSvg.querySelectorAll(".fm-guide").forEach(function (g) {
        g.classList.toggle("is-lit", !!guideKey && g.getAttribute("data-guide") === guideKey);
      });
      famSvg.querySelectorAll(".fm-core").forEach(function (g) {
        g.classList.toggle("is-lit", !!guideKey && g.getAttribute("data-core") === coreKey);
      });
    }
    famSvg.querySelectorAll(".fm-guide").forEach(function (g) {
      var k = g.getAttribute("data-guide");
      g.setAttribute("tabindex", "0");
      if (!g.getAttribute("role")) { g.setAttribute("role", "group"); }
      if (!g.getAttribute("aria-label")) { g.setAttribute("aria-label", "指引 " + k + "：聚焦後會點亮它說明的標準"); }
      g.addEventListener("mouseenter", function () { famFocus(k); });
      g.addEventListener("mouseleave", function () { famFocus(null); });
      g.addEventListener("focus", function () { famFocus(k); });
      g.addEventListener("blur", function () { famFocus(null); });
    });
  }


  /* --- 7i. 展區 03 層級放大圖：聚焦「運輸」那一格，右側 14083 鏈被點亮 --- */
  var zoomMap = document.getElementById("zoomMap");
  if (zoomMap) {
    var zmCell = document.getElementById("zmTransport");
    function zmLit(on) { zoomMap.classList.toggle("is-lit", on); }
    zmCell.addEventListener("mouseenter", function () { zmLit(true); });
    zmCell.addEventListener("mouseleave", function () { zmLit(false); });
    zmCell.addEventListener("focus", function () { zmLit(true); });
    zmCell.addEventListener("blur", function () { zmLit(false); });
    zmCell.addEventListener("click", function () { zmLit(!zoomMap.classList.contains("is-lit")); });
    zmCell.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        zmLit(!zoomMap.classList.contains("is-lit"));
      }
    });
  }

  /* --- 7f. 展區 02 排放場景：圈層 ↔ 場景高亮 --- */
  var emScene = document.getElementById("emScene");
  var emRings = document.getElementById("emRings");
  var emNote = document.getElementById("emSceneNote");
  var EM_TEXT = {
    "1": "照亮的是<strong>這家公司自己擁有或控制</strong>的來源：自家煙囪、製程、以及公司自有車隊。注意那台卡車在左側——車是你的，油燒的碳就直接算你的。",
    "2": "照亮的是<strong>外部電廠</strong>與輸電線。排碳發生在發電端，但電是你用的，所以算你的（外購能源的間接排放）。",
    "3": "照亮的是<strong>上下游</strong>：供應商原料、委外物流商的卡車、通勤與出差。排放發生在別人的設備上，但由你的活動引起。右側那台委外卡車就是本展主角。",
    null: "點場景裡任一區、或點下方三個圈層按鈕，看排放發生在<strong>誰</strong>的設備上。三條箭頭同色對照圖例。"
  };
  function setEmZone(z) {
    if (!emScene) { return; }
    ["1", "2", "3"].forEach(function (k) {
      var g = emScene.querySelector('.emz[data-zone="' + k + '"]');
      var ring = emRings && emRings.querySelector('.ring[data-zone="' + k + '"]');
      var on = z === k;
      if (g) { g.classList.toggle("is-lit", on); g.classList.toggle("is-dim", z !== null && !on); }
      if (ring) { ring.setAttribute("aria-pressed", on ? "true" : "false"); ring.classList.toggle("is-lit", on); }
    });
    if (emNote) { emNote.innerHTML = EM_TEXT[z === null ? null : z] || EM_TEXT[null]; }
  }
  if (emRings) {
    emRings.querySelectorAll(".ring").forEach(function (r) {
      r.addEventListener("click", function () {
        var z = r.getAttribute("data-zone");
        setEmZone(emRings.querySelector('.ring[data-zone="' + z + '"]').getAttribute("aria-pressed") === "true" ? null : z);
      });
    });
  }
  if (emScene) {
    emScene.querySelectorAll(".emz").forEach(function (g) {
      var z = g.getAttribute("data-zone");
      g.addEventListener("click", function () { setEmZone(z); });
      /* 三個圈層是 tabindex="0" 的 SVG 群組，不是真正的 button，
         所以 Enter／空白鍵要自己接，鍵盤使用者才真的能操作。 */
      g.addEventListener("keydown", function (ev) {
        if (ev.key === "Enter" || ev.key === " " || ev.key === "Spacebar") {
          ev.preventDefault();
          setEmZone(z);
        }
      });
    });
  }

  /* --- 7g. 運具沙盒：換運具／換距離，看數字怎麼變 --- */
  var SB = {
    rail: { name: "貨列", g: 0.014, src: "來源數據", hub: true },
    road: { name: "全程卡車", g: 0.150, src: "來源數據", hub: false },
    sea: { name: "海運", g: 0.012, src: "教學假設", hub: true },
    air: { name: "空運", g: 0.600, src: "教學假設", hub: true }
  };
  var SB_HUB = 1.07;   // kg CO₂e / t（GLEC Framework v3 轉運預設值，取自指南案例 A）
  var SB_PRE = 50;     // km，前段接駁（指南案例 A 的 SFD）
  var SB_POST = 100;   // km，後段配送（指南案例 A 的 SFD）
  var sbMode = "rail";
  var sbDist = document.getElementById("sbDist");
  var sbMass = document.getElementById("sbMass");
  var sbChain = document.getElementById("sbChain");

  function renderSandbox() {
    if (!sbChain) { return; }
    var m = SB[sbMode];
    var dist = +sbDist.value;
    var mass = +sbMass.value;
    document.getElementById("sbDistOut").textContent = dist;
    document.getElementById("sbMassOut").textContent = mass;

    var legs = [];
    legs.push({ tag: "TCE 1", name: "公路接駁", act: SB_PRE + " km × " + mass + " t", g: 0.150, kg: 0.150 * SB_PRE * mass });
    if (m.hub) { legs.push({ tag: "TCE 2", name: "轉運進站", act: mass + " t", g: SB_HUB, kg: SB_HUB * mass }); }
    legs.push({ tag: m.hub ? "TCE 3" : "TCE 2", name: m.name + "主線", act: dist + " km × " + mass + " t", g: m.g, kg: m.g * dist * mass });
    if (m.hub) { legs.push({ tag: "TCE 4", name: "轉運出站", act: mass + " t", g: SB_HUB, kg: SB_HUB * mass }); }
    legs.push({ tag: m.hub ? "TCE 5" : "TCE 3", name: "公路配送", act: SB_POST + " km × " + mass + " t", g: 0.150, kg: 0.150 * SB_POST * mass });

    var total = 0, tkm = 0;
    legs.forEach(function (l) {
      total += l.kg;
      if (l.act.indexOf("km") > -1) { tkm += parseFloat(l.act.split(" km")[0].replace(/,/g, "")) * mass; }
    });

    var maxKg = Math.max.apply(null, legs.map(function (l) { return l.kg; }));
    sbChain.innerHTML = legs.map(function (l) {
      var share = total > 0 ? (l.kg / total * 100) : 0;
      return '<div class="sbc">' +
        '<span class="sbc-tag">' + l.tag + "</span>" +
        '<span class="sbc-name">' + l.name + "</span>" +
        '<span class="sbc-act">' + l.act + "・" + l.g.toFixed(3) + " kg CO₂e/" + (l.act.indexOf("km") > -1 ? "tkm" : "t") + "</span>" +
        '<span class="sbc-bar" title="' + share.toFixed(1) + '% of total"><i style="width:' + share.toFixed(1) + '%"></i></span>' +
        '<span class="sbc-kg">' + l.kg.toFixed(1) + " kg・" + share.toFixed(1) + "%</span></div>";
    }).join("");

    document.getElementById("sbTotal").textContent = total.toFixed(1);
    document.getElementById("sbInt").textContent = tkm > 0 ? (total / tkm).toFixed(3) : "—";
    document.getElementById("sbAct").textContent = "運輸活動量 " + tkm.toLocaleString() + " tkm・" + legs.length + " 個 TCE";
    document.getElementById("sbNote").innerHTML =
      "目前情境：<strong>" + m.name + "</strong>（強度 " + m.g.toFixed(3) + " kg CO₂e/tkm，" + m.src + "）。" +
      (m.hub
        ? "主線前後各加一段公路接駁與一次轉運，所以就算主線很乾淨，總強度也不會等於主線的強度——這正是 14083 要你看見的<strong>鏈結構</strong>。"
        : "全程公路不需要轉運站，TCE 從 5 個變 3 個，但三段都用同一個高強度，總排放因此最高。") +
      " 數字為教學示範，<strong>不是</strong>符合 ISO 14083 的正式盤查結果。";
  }
  if (sbChain) {
    document.querySelectorAll(".mode-btn").forEach(function (b) {
      b.addEventListener("click", function () {
        document.querySelectorAll(".mode-btn").forEach(function (x) {
          x.classList.remove("is-on"); x.setAttribute("aria-pressed", "false");
        });
        b.classList.add("is-on"); b.setAttribute("aria-pressed", "true");
        sbMode = b.getAttribute("data-mode");
        renderSandbox();
      });
    });
    sbDist.addEventListener("input", renderSandbox);
    sbMass.addEventListener("input", renderSandbox);
    renderSandbox();
  }

  /* ---------------------------------------------------------
     8. 導覽：閱讀進度與目前展區
     --------------------------------------------------------- */
  var bar = document.getElementById("progressBar");
  var railLinks = Array.prototype.slice.call(document.querySelectorAll(".rail-list a"));
  var sections = railLinks.map(function (a) {
    return document.querySelector(a.getAttribute("href"));
  });

  function onScroll() {
    var h = document.documentElement;
    var max = h.scrollHeight - h.clientHeight;
    if (bar) { bar.style.width = (max > 0 ? (h.scrollTop / max) * 100 : 0) + "%"; }
    var y = h.scrollTop + 140;
    var idx = -1;
    sections.forEach(function (s, i) { if (s && s.offsetTop <= y) { idx = i; } });
    railLinks.forEach(function (a, i) {
      a.classList.toggle("is-on", i === idx);
      // 讓螢幕閱讀器也知道現在停在哪個展區
      if (i === idx) { a.setAttribute("aria-current", "true"); }
      else { a.removeAttribute("aria-current"); }
    });
    sweepReveal();
    markPannable();
    if (!parallaxQueued && !reduced()) {
      parallaxQueued = true;
      requestAnimationFrame(applyParallax);
    }
    if (!heroScrubQueued) {
      heroScrubQueued = true;
      requestAnimationFrame(heroScrub);
    }
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", function () { heroLayout(); onScroll(); });
  heroLayout();
  onScroll();
  heroScrub();
  /* 字型與版面就緒後高度會變，重算一次卡片間距 */
  window.addEventListener("load", function () { heroLayout(); heroScrub(); });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () { heroLayout(); heroScrub(); });
  }

  /* 深色／淺色切換：沒手動選過就跟系統；按下去之後記住選擇 */
  (function () {
    var btn = document.getElementById("themeBtn");
    if (!btn) { return; }
    var html = document.documentElement;
    var sys = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    function isDark() {
      var t = html.getAttribute("data-theme");
      return t ? t === "dark" : !!(sys && sys.matches);
    }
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

  /* 給吉祥物的搜尋功能用：術語資料、開術語說明、跳到案例的某一步 */
  window.ISO_SITE = {
    gloss: GLOSS,
    cases: CASES,
    openTerm: openDrawer,
    showCaseStep: function (key, i) {
      if (!panel || !CASES[key]) { return null; }
      if (curCase !== key) {
        var tab = document.querySelector('.case-tab[data-case="' + key + '"]');
        if (tab) { tab.click(); }
      }
      curStep = Math.max(0, Math.min(CASES[key].steps.length - 1, i));
      renderStep();
      return panel;
    }
  };
})();
