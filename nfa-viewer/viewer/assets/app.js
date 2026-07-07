/* ===========================================================================
   Nature-friendly Actions — atlas viewer (vanilla JS, no build step)
   Loads assets/data.json (produced by src/build.py) and renders three linked
   spaces: the action classification tree, the data-type catalogue, and the
   targets/timing reference. Navigation is bidirectional and hash-routed.
   =========================================================================== */

(() => {
  "use strict";

  const S = {
    data: null,
    actionsById: new Map(),   // id -> node
    parentById: new Map(),    // id -> parent node
    dataByCode: new Map(),    // code -> item (+ category info)
    searchIndex: [],
    section: "actions",
  };

  const $ = (sel, el = document) => el.querySelector(sel);
  const el = (tag, cls, txt) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt != null) n.textContent = txt;
    return n;
  };
  const CHEV = '<svg viewBox="0 0 10 10" fill="none"><path d="M3 1l4 4-4 4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const ARROW = '<svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M3 7h8M8 4l3 3-3 3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  /* -------------------------------------------------------------- load --- */

  async function init() {
    try {
      const res = await fetch("assets/data.json", { cache: "no-cache" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      S.data = await res.json();
    } catch (err) {
      showLoadError(err);
      return;
    }
    indexData();
    applyMeta();
    bindUI();
    $("#loading").classList.add("hidden");
    route(); // initial render from hash
  }

  function showLoadError(err) {
    const box = el("div", "error-box");
    box.innerHTML =
      `<h2>Could not load data.json</h2>
       <p>The viewer reads <code>assets/data.json</code>, which the browser cannot
       fetch from a <code>file://</code> path. Serve the folder over a local
       server instead, for example from the project root:</p>
       <p><code>python -m http.server -d viewer 8000</code></p>
       <p>then open <code>http://localhost:8000/</code>.</p>
       <p style="margin-top:14px;color:#a2604f">Detail: ${err.message}</p>`;
    const d = $("#detail");
    d.innerHTML = "";
    d.appendChild(box);
    $("#loading").classList.add("hidden");
  }

  /* ------------------------------------------------------------- index --- */

  function indexData() {
    const walk = (node, parent) => {
      S.actionsById.set(node.id, node);
      if (parent) S.parentById.set(node.id, parent);
      (node.children || []).forEach((c) => walk(c, node));
    };
    (S.data.actions || []).forEach((r) => walk(r, null));

    (S.data.dataTypes || []).forEach((cat) =>
      cat.items.forEach((it) => S.dataByCode.set(it.code, it))
    );

    // flat search index
    S.data.actions && S.actionsById.forEach((n) => {
      if (n.id === "0") return; // skip root wrapper
      S.searchIndex.push({
        kind: "action", id: n.id, code: n.id,
        title: n.name, sub: n.type || "",
        hay: [n.name, n.type, n.shortDescription, n.detailedDescription]
          .filter(Boolean).join(" ").toLowerCase(),
      });
    });
    S.dataByCode.forEach((it) => {
      S.searchIndex.push({
        kind: "data", id: it.code, code: it.code,
        title: it.item, sub: it.dataType || it.categoryTitle || "",
        hay: [it.item, it.dataType, it.explanation, it.usage]
          .filter(Boolean).join(" ").toLowerCase(),
      });
    });
  }

  function applyMeta() {
    const m = S.data.meta || {};
    if (m.title) { $("#brand-title").textContent = m.title; document.title = m.title + " — atlas"; }
    if (m.subtitle) $("#brand-sub").textContent = m.subtitle;
    document.documentElement.lang = m.language || "en";
  }

  /* ------------------------------------------------------- section tabs -- */

  function setSection(sec, { render = true } = {}) {
    S.section = sec;
    document.body.dataset.section = sec;
    document.querySelectorAll(".section-tab").forEach((t) => {
      const on = t.dataset.section === sec;
      t.setAttribute("aria-selected", on ? "true" : "false");
    });
    if (render) renderSidebar();
  }

  /* ---------------------------------------------------------- sidebar --- */

  function renderSidebar() {
    const host = $("#nav-tree");
    host.innerHTML = "";
    if (S.section === "actions") renderActionTree(host);
    else if (S.section === "data") renderDataList(host);
  }

  function renderActionTree(host) {
    // top level = children of the single root wrapper "0"
    const root = S.actionsById.get("0");
    const tops = root ? root.children : (S.data.actions || []);
    tops.forEach((n) => host.appendChild(buildTreeNode(n)));
  }

  function buildTreeNode(node) {
    const wrap = el("div", "nav-node");
    wrap.dataset.id = node.id;
    const row = el("div", "nav-row");
    row.dataset.id = node.id;

    const hasKids = node.children && node.children.length;
    const toggle = el("button", "nav-toggle" + (hasKids ? "" : " leaf"));
    toggle.innerHTML = CHEV;
    toggle.setAttribute("aria-label", hasKids ? "Expand" : "");
    row.appendChild(toggle);

    const code = el("span", "nav-code", node.id);
    row.appendChild(code);
    const name = el("span", "nav-name", node.name);
    row.appendChild(name);
    wrap.appendChild(row);

    let kids = null;
    if (hasKids) {
      kids = el("div", "nav-children");
      node.children.forEach((c) => kids.appendChild(buildTreeNode(c)));
      wrap.appendChild(kids);
      toggle.addEventListener("click", (e) => {
        e.stopPropagation();
        const open = kids.classList.toggle("open");
        toggle.classList.toggle("open", open);
      });
    }
    row.addEventListener("click", () => go(`action/${node.id}`));
    return wrap;
  }

  function renderDataList(host) {
    (S.data.dataTypes || []).forEach((cat) => {
      const label = el("div", "nav-cat", `${cat.num}) ${cat.title}`);
      host.appendChild(label);
      cat.items.forEach((it) => {
        const wrap = el("div", "nav-node");
        const row = el("div", "nav-row");
        row.dataset.code = it.code;
        const spacer = el("span", "nav-toggle leaf");
        row.appendChild(spacer);
        row.appendChild(el("span", "nav-code", it.code));
        row.appendChild(el("span", "nav-name", it.item));
        row.addEventListener("click", () => go(`data/${it.code}`));
        wrap.appendChild(row);
        host.appendChild(wrap);
      });
    });
  }

  function markSelected(kind, id) {
    document.querySelectorAll(".nav-row.selected").forEach((r) =>
      r.classList.remove("selected"));
    const attr = kind === "data" ? "code" : "id";
    const row = document.querySelector(`.nav-row[data-${attr}="${cssEsc(id)}"]`);
    if (row) {
      row.classList.add("selected");
      // walk up the tree, opening every enclosing group and its toggle
      let group = row.parentElement.closest(".nav-children");
      while (group) {
        group.classList.add("open");
        const parentNode = group.parentElement; // the .nav-node that owns this group
        const toggle = parentNode.querySelector(":scope > .nav-row > .nav-toggle");
        if (toggle) toggle.classList.add("open");
        group = parentNode.parentElement
          ? parentNode.parentElement.closest(".nav-children")
          : null;
      }
      row.scrollIntoView({ block: "nearest" });
    }
  }
  const cssEsc = (s) => (window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/"/g, '\\"'));

  /* ---------------------------------------------------- detail: actions -- */

  function renderAction(id) {
    const node = S.actionsById.get(id) || S.actionsById.get("0");
    if (!node) return renderActionOverview();
    if (node.id === "0") return renderActionOverview();

    const inner = el("div", "detail-inner");
    inner.appendChild(buildBreadcrumb(node));

    const head = el("div", "detail-head");
    const eyebrow = el("div", "eyebrow");
    eyebrow.appendChild(mono("code", node.id));
    if (node.type) eyebrow.appendChild(el("span", "badge", node.type));
    head.appendChild(eyebrow);
    head.appendChild(el("h2", "detail-title", node.name));
    if (node.shortDescription) head.appendChild(el("p", "lead", node.shortDescription));
    inner.appendChild(head);

    if (node.detailedDescription)
      inner.appendChild(block("Mechanism & description", proseEl(node.detailedDescription)));

    if (node.keyPoints)
      inner.appendChild(block("Key points for implementation", proseEl(node.keyPoints)));

    if (node.infoNeeds)
      inner.appendChild(block("Information needs", buildNeeds(node.infoNeeds)));

    if (node.children && node.children.length)
      inner.appendChild(block("Sub-actions", buildChildCards(node.children)));

    if (node.references && node.references.length)
      inner.appendChild(block("Illustrative references", buildRefs(node.references)));

    mount(inner);
    markSelected("action", node.id);
  }

  function renderActionOverview() {
    const m = S.data.meta || {}; const c = m.counts || {};
    const inner = el("div", "detail-inner");
    const hero = el("div", "overview-hero");
    hero.appendChild(el("h2", null, m.title || "Nature-friendly Actions"));
    hero.appendChild(el("p", null,
      "A classification of actions that benefit nature — from information and " +
      "policy work to on-the-ground implementation — with the mechanism behind " +
      "each action and the data needed to plan and evaluate it. Pick a class in " +
      "the tree to drill down."));
    const stats = el("div", "stat-row");
    stats.appendChild(stat(c.actionNodes, "action classes"));
    stats.appendChild(stat(c.dataTypeItems, "data types"));
    stats.appendChild(stat(c.targets, "biological targets"));
    hero.appendChild(stats);
    inner.appendChild(hero);

    const hints = el("ul", "hint-list");
    [
      "Expand the tree on the left; deeper levels are more specific actions.",
      "Inside an action, click a data-type chip to see what information it needs.",
      "Inside a data type, jump back to every action that relies on it.",
      "Search (press /) spans action names, descriptions and data types.",
    ].forEach((t) => hints.appendChild(el("li", null, t)));
    inner.appendChild(block("How to read this atlas", hints));
    mount(inner);
    document.querySelectorAll(".nav-row.selected").forEach((r) => r.classList.remove("selected"));
  }

  function buildBreadcrumb(node) {
    const bc = el("nav", "breadcrumb");
    const chain = [];
    let cur = node;
    while (cur) { chain.unshift(cur); cur = S.parentById.get(cur.id); }
    chain.forEach((n, i) => {
      if (i > 0) bc.appendChild(el("span", "sep", "/"));
      if (n === node) {
        const s = el("span", null, n.id === "0" ? n.name : n.name);
        s.style.color = "var(--muted)";
        bc.appendChild(s);
      } else {
        const b = el("button", null, n.id === "0" ? "Overview" : n.name);
        b.addEventListener("click", () => go(`action/${n.id}`));
        bc.appendChild(b);
      }
    });
    return bc;
  }

  function buildChildCards(children) {
    const wrap = el("div", "cards");
    children.forEach((ch) => {
      const card = el("button", "card");
      card.appendChild(mono("card-code", ch.id));
      const body = el("div", "card-body");
      body.appendChild(el("div", "card-name", ch.name));
      if (ch.shortDescription) body.appendChild(el("div", "card-sub", ch.shortDescription));
      card.appendChild(body);
      const arr = el("span", "card-arrow"); arr.innerHTML = ARROW; card.appendChild(arr);
      card.addEventListener("click", () => go(`action/${ch.id}`));
      wrap.appendChild(card);
    });
    return wrap;
  }

  function buildNeeds(info) {
    const wrap = el("div");
    if (info.groups && info.groups.length) {
      info.groups.forEach((g) => {
        const grp = el("div", "needs-group");
        if (g.label) {
          const lab = el("div", "needs-label " + g.label.toLowerCase());
          lab.appendChild(el("span", "dot"));
          lab.appendChild(document.createTextNode(g.label));
          grp.appendChild(lab);
        }
        if (g.codes && g.codes.length) grp.appendChild(buildChips(g.codes));
        if (g.text) grp.appendChild(el("div", "needs-note", g.text));
        wrap.appendChild(grp);
      });
    }
    if (info.note) wrap.appendChild(el("div", "needs-note", info.note));
    if (!wrap.childNodes.length) wrap.appendChild(el("div", "prose muted", "Not applicable."));
    return wrap;
  }

  function buildChips(codes) {
    const box = el("div", "chips");
    codes.forEach((code) => {
      const it = S.dataByCode.get(code);
      const chip = el("button", "chip" + (it ? "" : " unknown"));
      chip.appendChild(mono("chip-code", code));
      chip.appendChild(document.createTextNode(it ? it.item : code));
      if (it) chip.addEventListener("click", () => go(`data/${code}`));
      else chip.disabled = true;
      box.appendChild(chip);
    });
    return box;
  }

  function buildRefs(refs) {
    const ul = el("ul", "refs");
    refs.forEach((r) => ul.appendChild(el("li", null, r)));
    return ul;
  }

  /* ------------------------------------------------------ detail: data --- */

  function renderData(code) {
    const it = S.dataByCode.get(code);
    if (!it) return renderActionOverview();

    const inner = el("div", "detail-inner");
    const bc = el("nav", "breadcrumb");
    const home = el("button", null, "Data types");
    home.addEventListener("click", () => { setSection("data"); go("data"); });
    bc.appendChild(home);
    bc.appendChild(el("span", "sep", "/"));
    bc.appendChild(el("span", null, `${it.categoryNum}) ${it.categoryTitle}`)).style.color = "var(--muted)";
    inner.appendChild(bc);

    const head = el("div", "detail-head");
    const eyebrow = el("div", "eyebrow");
    eyebrow.appendChild(mono("code", it.code));
    if (it.dataType) eyebrow.appendChild(el("span", "badge", it.dataType));
    head.appendChild(eyebrow);
    head.appendChild(el("h2", "detail-title", it.item));
    inner.appendChild(head);

    if (it.explanation) inner.appendChild(block("What it is", proseEl(it.explanation)));
    if (it.usage) inner.appendChild(block("How it is used", proseEl(it.usage)));

    inner.appendChild(block(
      `Used by actions${it.usedBy.length ? ` (${it.usedBy.length})` : ""}`,
      buildUsedBy(it.usedBy)
    ));

    mount(inner);
    markSelected("data", it.code);
  }

  function buildUsedBy(usedBy) {
    if (!usedBy || !usedBy.length)
      return el("div", "prose muted", "No actions reference this data type directly.");
    // group by Primary / Secondary / Supplementary / unlabeled
    const order = ["Primary", "Secondary", "Supplementary", null];
    const wrap = el("div");
    order.forEach((lab) => {
      const items = usedBy.filter((u) => (u.group || null) === lab);
      if (!items.length) return;
      if (lab) {
        const l = el("div", "needs-label " + lab.toLowerCase());
        l.appendChild(el("span", "dot")); l.appendChild(document.createTextNode(lab + " need"));
        l.style.marginTop = "14px";
        wrap.appendChild(l);
      }
      const cards = el("div", "cards"); cards.style.marginTop = "8px";
      items.forEach((u) => {
        const card = el("button", "card");
        card.appendChild(mono("card-code", u.id));
        const body = el("div", "card-body");
        body.appendChild(el("div", "card-name", u.name));
        card.appendChild(body);
        const arr = el("span", "card-arrow"); arr.innerHTML = ARROW; card.appendChild(arr);
        card.addEventListener("click", () => go(`action/${u.id}`));
        cards.appendChild(card);
      });
      wrap.appendChild(cards);
    });
    return wrap;
  }

  /* --------------------------------------------------- detail: targets --- */

  function renderTargets() {
    const inner = el("div", "targets-wrap");
    inner.appendChild(el("h2", null, "Alternative biological targets"));
    inner.appendChild(el("p", "section-note",
      "What an action is ultimately aimed at, and the side effects that follow."));
    const grid = el("div", "target-grid");
    (S.data.targets || []).forEach((t) => grid.appendChild(targetCard(t, "tc-id")));
    inner.appendChild(grid);

    inner.appendChild(el("h2", null, "Temporal perspective"));
    inner.appendChild(el("p", "section-note",
      "Whether planning reacts to observed change or anticipates it."));
    const grid2 = el("div", "target-grid");
    (S.data.temporal || []).forEach((t) => grid2.appendChild(temporalCard(t)));
    inner.appendChild(grid2);

    mount(inner);
  }

  function targetCard(t) {
    const card = el("div", "target-card");
    const head = el("div", "tc-head");
    head.appendChild(el("span", "tc-id", t.id));
    head.appendChild(el("span", "tc-label", t.label));
    card.appendChild(head);
    const dl = el("dl");
    addDef(dl, "Primary objective", t.primaryObjective);
    addDef(dl, "Secondary effects", t.secondaryEffects);
    addDef(dl, "Typical actions", t.typicalActions);
    card.appendChild(dl);
    return card;
  }
  function temporalCard(t) {
    const card = el("div", "target-card");
    const head = el("div", "tc-head");
    head.appendChild(el("span", "tc-id", t.id));
    head.appendChild(el("span", "tc-label", t.label));
    card.appendChild(head);
    const dl = el("dl");
    addDef(dl, "Primary perspective", t.primaryPerspective);
    addDef(dl, "Side effects", t.sideEffects);
    card.appendChild(dl);
    return card;
  }
  function addDef(dl, term, val) {
    if (!val) return;
    dl.appendChild(el("dt", null, term));
    dl.appendChild(el("dd", null, val));
  }

  /* -------------------------------------------------------- primitives --- */

  function mono(cls, txt) { return el("span", cls, txt); }
  function proseEl(txt) { return el("div", "prose", txt); }
  function block(title, contentEl) {
    const b = el("div", "block");
    b.appendChild(el("h3", "block-title", title));
    b.appendChild(contentEl);
    return b;
  }
  function stat(n, label) {
    const s = el("div", "stat");
    s.appendChild(el("b", null, n != null ? String(n) : "—"));
    s.appendChild(el("span", null, label));
    return s;
  }
  function mount(node) {
    const d = $("#detail");
    d.innerHTML = "";
    d.appendChild(node);
    d.scrollTop = 0;
    d.focus({ preventScroll: true });
  }

  /* ------------------------------------------------------------ search --- */

  let searchActive = -1;
  function runSearch(q) {
    const box = $("#search-results");
    const query = q.trim().toLowerCase();
    if (!query) { box.hidden = true; box.innerHTML = ""; return; }
    const terms = query.split(/\s+/);
    const hits = S.searchIndex
      .map((r) => ({ r, score: scoreHit(r, terms, query) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 24)
      .map((x) => x.r);

    box.innerHTML = "";
    if (!hits.length) {
      box.appendChild(el("div", "search-empty", `No matches for “${q}”.`));
      box.hidden = false; return;
    }
    const groups = { action: [], data: [] };
    hits.forEach((h) => groups[h.kind].push(h));
    const labels = { action: "Actions", data: "Data types" };
    ["action", "data"].forEach((k) => {
      if (!groups[k].length) return;
      box.appendChild(el("div", "search-group-label", labels[k]));
      groups[k].forEach((h) => box.appendChild(searchRow(h, query)));
    });
    searchActive = -1;
    box.hidden = false;
  }

  function scoreHit(r, terms, full) {
    if (!terms.every((t) => r.hay.includes(t))) return 0;
    let s = 1;
    if (r.title.toLowerCase().includes(full)) s += 5;
    if (r.title.toLowerCase().startsWith(full)) s += 4;
    if (r.code.toLowerCase() === full) s += 8;
    return s;
  }

  function searchRow(h, query) {
    const row = el("div", "search-item");
    row.appendChild(mono("code", h.code));
    row.appendChild(highlight(h.title, query, "s-name"));
    if (h.sub) row.appendChild(el("span", "s-sub", h.sub));
    row.addEventListener("mousedown", (e) => {
      e.preventDefault();
      go(h.kind === "data" ? `data/${h.id}` : `action/${h.id}`);
      closeSearch();
    });
    return row;
  }

  function highlight(text, query, cls) {
    const span = el("span", cls);
    const i = text.toLowerCase().indexOf(query);
    if (i < 0) { span.textContent = text; return span; }
    span.appendChild(document.createTextNode(text.slice(0, i)));
    const m = el("mark", null, text.slice(i, i + query.length));
    span.appendChild(m);
    span.appendChild(document.createTextNode(text.slice(i + query.length)));
    return span;
  }

  function closeSearch() {
    const box = $("#search-results");
    box.hidden = true; box.innerHTML = "";
    $("#search-input").value = "";
  }

  function moveSearch(dir) {
    const rows = [...document.querySelectorAll(".search-item")];
    if (!rows.length) return;
    rows.forEach((r) => r.classList.remove("active"));
    searchActive = (searchActive + dir + rows.length) % rows.length;
    rows[searchActive].classList.add("active");
    rows[searchActive].scrollIntoView({ block: "nearest" });
  }
  function chooseSearch() {
    const rows = [...document.querySelectorAll(".search-item")];
    (rows[searchActive] || rows[0])?.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true }));
  }

  /* ------------------------------------------------------------ routing -- */

  function go(hash) { window.location.hash = hash; }

  function route() {
    const raw = decodeURIComponent(window.location.hash.replace(/^#/, ""));
    const [kind, id] = raw.split("/");

    if (kind === "data") {
      if (S.section !== "data") setSection("data");
      id ? renderData(id) : renderDataOverview();
    } else if (kind === "targets") {
      if (S.section !== "targets") setSection("targets");
      renderTargets();
    } else {
      if (S.section !== "actions") setSection("actions");
      renderAction(id || "0");
    }
  }

  function renderDataOverview() {
    const inner = el("div", "detail-inner");
    const hero = el("div", "overview-hero");
    hero.appendChild(el("h2", null, "Data types"));
    hero.appendChild(el("p", null,
      "The information an action draws on, from species distributions and habitat " +
      "maps to costs and land-use restrictions. Pick an item on the left to see what " +
      "it is, how it is used, and which actions depend on it."));
    inner.appendChild(hero);
    mount(inner);
  }

  /* ----------------------------------------------------------------- UI -- */

  function bindUI() {
    document.querySelectorAll(".section-tab").forEach((t) =>
      t.addEventListener("click", () => {
        const sec = t.dataset.section;
        setSection(sec);
        go(sec === "actions" ? "action/0" : sec === "data" ? "data" : "targets");
      }));

    const input = $("#search-input");
    let deb;
    input.addEventListener("input", () => {
      clearTimeout(deb); deb = setTimeout(() => runSearch(input.value), 90);
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") { e.preventDefault(); moveSearch(1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); moveSearch(-1); }
      else if (e.key === "Enter") { e.preventDefault(); chooseSearch(); }
      else if (e.key === "Escape") { input.blur(); $("#search-results").hidden = true; }
    });
    document.addEventListener("click", (e) => {
      if (!e.target.closest(".search")) $("#search-results").hidden = true;
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "/" && document.activeElement !== input &&
          !/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) {
        e.preventDefault(); input.focus();
      }
    });

    window.addEventListener("hashchange", route);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
