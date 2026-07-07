/* ===========================================================================
   Corporate biodiversity actions — index viewer (vanilla JS, no build step)
   Loads assets/actions.json (produced by src/build.py). Lists concrete company
   actions by category, lets you search them, and — the point of the tool — for
   each action shows a "one-cushion" bridge note explaining how it maps to the
   Nature-friendly Actions atlas, then a link to jump into that atlas node.
   State is hash-routed (#action/CA-001, #cat/<slug>) so links are shareable.
   =========================================================================== */

(() => {
  "use strict";

  // earthy category palette; index matches meta.categories order (10 hues)
  const CAT_COLORS = [
    "#1f6f4f", "#4c8f5a", "#8a9b3d", "#c1932f", "#b06a2a",
    "#a85b3e", "#8a5a86", "#3f7d8f", "#2f8f7a", "#6a7f8f",
  ];

  const S = {
    data: null,
    byId: new Map(),        // action id -> action
    catColor: new Map(),    // category -> hex
    catCount: new Map(),    // category -> n
    searchIndex: [],
    filter: null,           // category slug, or null = all
  };

  const $ = (s, el = document) => el.querySelector(s);
  const el = (tag, cls, txt) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt != null) n.textContent = txt;
    return n;
  };
  const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const cssEsc = (s) => (window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/"/g, '\\"'));

  const GO = '<svg viewBox="0 0 14 14" fill="none"><path d="M3 7h7M7 4l3 3-3 3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const EXT = '<svg viewBox="0 0 14 14" fill="none"><path d="M4 10 L10 4 M5.5 4 H10 V8.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const LINKICON = '<svg viewBox="0 0 16 16" fill="none"><path d="M6.5 9.5a2.5 2.5 0 0 0 3.5 0l2-2a2.5 2.5 0 0 0-3.5-3.5l-1 1M9.5 6.5a2.5 2.5 0 0 0-3.5 0l-2 2a2.5 2.5 0 0 0 3.5 3.5l1-1" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  /* ----------------------------------------------------------------- load - */
  async function init() {
    try {
      const res = await fetch("assets/actions.json", { cache: "no-cache" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      S.data = await res.json();
    } catch (err) {
      showLoadError(err);
      return;
    }
    indexData();
    applyMeta();
    bindUI();
    renderCatRail();
    $("#loading").classList.add("hidden");
    route();
  }

  function showLoadError(err) {
    const d = $("#detail");
    const box = el("div", "error-box");
    box.innerHTML =
      `<h2>Can't load actions.json</h2>
       <p>The viewer reads <code>assets/actions.json</code>, which a browser can't
       fetch over a <code>file://</code> path. Serve the workspace over a local
       server instead — from the folder that contains both this project and
       <code>nfa-viewer</code>:</p>
       <p><code>python -m http.server 8000</code></p>
       <p>then open
       <code>http://localhost:8000/corporate-biodiversity-actions/viewer/</code>.
       Serving from that shared parent is also what makes the “open in atlas”
       links resolve.</p>
       <p style="margin-top:14px;color:#a2604f">Detail: ${err.message}</p>`;
    d.innerHTML = ""; d.appendChild(box);
    $("#loading").classList.add("hidden");
  }

  function indexData() {
    (S.data.categories || []).forEach((c, i) => S.catColor.set(c, CAT_COLORS[i % CAT_COLORS.length]));
    (S.data.actions || []).forEach((a) => {
      S.byId.set(a.id, a);
      S.catCount.set(a.category, (S.catCount.get(a.category) || 0) + 1);
      const linkText = (a.links || []).map((l) => `${l.id} ${l.name || ""} ${l.short || ""}`).join(" ");
      S.searchIndex.push({
        id: a.id, title: a.action, sub: a.category,
        hay: [a.id, a.action, a.description, a.bridge, a.sources, a.tags, a.category, linkText]
          .filter(Boolean).join(" ").toLowerCase(),
      });
    });
  }

  function applyMeta() {
    const m = S.data.meta || {};
    if (m.title) { $("#brand-title").textContent = m.title; document.title = m.title + " — index"; }
    if (m.subtitle) $("#brand-sub").textContent = m.subtitle;
    document.documentElement.lang = m.language || "en";
    const base = m.nfaBase || "../../nfa-viewer/viewer/";
    $("#atlas-link").setAttribute("href", base);
  }

  /* ----------------------------------------------------------- cat rail --- */
  function renderCatRail() {
    const host = $("#cat-rail");
    host.innerHTML = "";
    host.appendChild(catItem(null, "All actions", S.data.actions.length, true));
    (S.data.categories || []).forEach((c) =>
      host.appendChild(catItem(c, c, S.catCount.get(c) || 0, false)));
  }

  function catItem(cat, label, count, isAll) {
    const b = el("button", "cat-item" + (isAll ? " all" : ""));
    b.dataset.slug = cat ? slug(cat) : "";
    const dot = el("span", "cat-dot");
    if (!isAll) dot.style.background = S.catColor.get(cat) || "var(--accent)";
    b.appendChild(dot);
    b.appendChild(el("span", "cat-label", label));
    b.appendChild(el("span", "cat-count", String(count)));
    b.addEventListener("click", () => go(cat ? `cat/${slug(cat)}` : ""));
    return b;
  }

  function markCatSelected() {
    document.querySelectorAll(".cat-item").forEach((it) =>
      it.classList.toggle("selected", (it.dataset.slug || "") === (S.filter || "")));
  }

  /* --------------------------------------------------------------- list --- */
  function currentActions() {
    if (!S.filter) return S.data.actions;
    return S.data.actions.filter((a) => slug(a.category) === S.filter);
  }

  function renderList() {
    const host = $("#list");
    host.innerHTML = "";
    const head = el("div", "list-head");
    const activeCat = S.filter
      ? (S.data.categories.find((c) => slug(c) === S.filter) || "")
      : null;
    head.appendChild(el("h2", "list-title", activeCat || "All actions"));
    const n = currentActions().length;
    head.appendChild(el("p", "list-sub",
      `${n} action${n === 1 ? "" : "s"}${activeCat ? "" : ` across ${S.data.categories.length} categories`}`));
    host.appendChild(head);

    const body = el("div", "list-body");
    const acts = currentActions();
    if (!acts.length) { body.appendChild(el("div", "list-empty", "No actions here.")); }

    if (S.filter) {
      acts.forEach((a) => body.appendChild(actCard(a)));
    } else {
      // grouped by category, in declared order
      (S.data.categories || []).forEach((c) => {
        const items = acts.filter((a) => a.category === c);
        if (!items.length) return;
        const lab = el("div", "cat-group-label");
        const dot = el("span", "cat-dot"); dot.style.background = S.catColor.get(c);
        lab.appendChild(dot); lab.appendChild(document.createTextNode(c));
        body.appendChild(lab);
        items.forEach((a) => body.appendChild(actCard(a)));
      });
    }
    host.appendChild(body);
  }

  function actCard(a) {
    const card = el("button", "act-card");
    card.dataset.id = a.id;
    card.style.borderLeftColor = S.catColor.get(a.category) || "var(--accent)";

    const eye = el("div", "act-eyebrow");
    eye.appendChild(el("span", "act-id", a.id));
    const primary = (a.links || []).find((l) => l.role === "primary") || (a.links || [])[0];
    if (primary) {
      const maps = el("span", "act-maps");
      maps.innerHTML = LINKICON;
      maps.appendChild(document.createTextNode(primary.id));
      eye.appendChild(maps);
    }
    card.appendChild(eye);
    card.appendChild(el("p", "act-name", a.action));
    if (a.description) card.appendChild(el("p", "act-desc", a.description));
    card.addEventListener("click", () => go(`action/${a.id}`));
    return card;
  }

  function markSelected(id) {
    document.querySelectorAll(".act-card.selected").forEach((c) => c.classList.remove("selected"));
    const card = document.querySelector(`.act-card[data-id="${cssEsc(id)}"]`);
    if (card) { card.classList.add("selected"); card.scrollIntoView?.({ block: "nearest" }); }
  }

  /* ------------------------------------------------------------- detail --- */
  function renderAction(id) {
    const a = S.byId.get(id);
    if (!a) return renderOverview();

    const inner = el("div", "detail-inner");

    const eye = el("div", "detail-eyebrow");
    eye.appendChild(el("span", "d-id", a.id));
    const cat = el("span", "d-cat");
    const dot = el("span", "cat-dot"); dot.style.background = S.catColor.get(a.category);
    cat.appendChild(dot); cat.appendChild(document.createTextNode(a.category));
    eye.appendChild(cat);
    inner.appendChild(eye);

    inner.appendChild(el("h2", "detail-title", a.action));
    if (a.description) inner.appendChild(el("p", "detail-lead", a.description));

    if (a.sources) {
      const b = el("div", "block");
      b.appendChild(el("h3", "block-title", "Where you'd see it / evidence"));
      b.appendChild(el("div", "prose sources", a.sources));
      inner.appendChild(b);
    }

    // the signature bridge block
    const bridge = el("div", "bridge");
    const be = el("div", "bridge-eyebrow");
    be.innerHTML = LINKICON;
    be.appendChild(document.createTextNode("How this maps to the atlas"));
    bridge.appendChild(be);
    if (a.bridge) bridge.appendChild(el("p", "bridge-note", a.bridge));

    const jw = el("div", "jump-wrap");
    (a.links || []).forEach((l) => jw.appendChild(jumpLink(l)));
    bridge.appendChild(jw);
    inner.appendChild(bridge);

    if (a.tags) {
      const row = el("div", "tag-row");
      a.tags.split(/\s+/).filter(Boolean).forEach((t) => row.appendChild(el("span", "tag", t)));
      inner.appendChild(row);
    }

    mount(inner);
    markSelected(a.id);
  }

  function jumpLink(l) {
    const a = el("a", "jump" + (l.role === "primary" ? " primary" : ""));
    a.href = l.url; a.target = "_blank"; a.rel = "noopener";
    a.appendChild(Object.assign(el("span", "jump-code", l.id), {}));
    const body = el("div", "jump-body");
    body.appendChild(el("div", "jump-role", l.role === "primary" ? "Primary mapping" : "Also relates to"));
    body.appendChild(el("div", "jump-name", l.name || `Atlas node ${l.id}`));
    if (l.short) body.appendChild(el("div", "jump-short", l.short));
    a.appendChild(body);
    const go = el("span", "jump-go");
    go.appendChild(document.createTextNode("Open in atlas"));
    const svg = el("span"); svg.innerHTML = EXT; go.appendChild(svg.firstChild);
    a.appendChild(go);
    return a;
  }

  function renderOverview() {
    document.querySelectorAll(".act-card.selected").forEach((c) => c.classList.remove("selected"));
    const m = S.data.meta || {}; const c = m.counts || {};
    const inner = el("div", "overview");
    inner.appendChild(el("div", "ov-kicker", "corporate actions  →  nature-friendly actions"));
    inner.appendChild(el("h2", "ov-title", "Find what your company already does — then see the science behind it."));
    inner.appendChild(el("p", "ov-text",
      "This is an index of concrete things companies do for biodiversity, from managing a " +
      "company forest to registering an OECM, cutting effluent, or de-risking a supply chain. " +
      "Each one is mapped to a node in the Nature-friendly Actions atlas, with a short bridge " +
      "note so the connection is clear before you follow the link."));

    const stats = el("div", "ov-stats");
    const mk = (n, lab) => { const s = el("div", "ov-stat"); s.appendChild(el("b", null, String(n))); s.appendChild(el("span", null, lab)); return s; };
    stats.appendChild(mk(c.actions ?? S.data.actions.length, "corporate actions"));
    stats.appendChild(mk(c.categories ?? S.data.categories.length, "categories"));
    stats.appendChild(mk(c.nfaNodesReferenced ?? "—", "atlas nodes linked"));
    inner.appendChild(stats);

    const steps = el("div", "ov-steps");
    [
      "Pick a category on the left, or search across every action and atlas term.",
      "Open an action to read what it looks like in practice and where it's evidenced.",
      "Read the bridge note — the one-cushion explanation of the mechanism.",
      "Follow the link to the matching atlas node for the full description and data needs.",
    ].forEach((t, i) => {
      const step = el("div", "ov-step");
      step.appendChild(el("span", "n", String(i + 1)));
      step.appendChild(el("span", null, t));
      steps.appendChild(step);
    });
    inner.appendChild(steps);

    if (!m.nfaLinked) {
      inner.appendChild(el("div", "ov-note",
        "Note: the atlas' data.json wasn't found at build time, so link titles show the id only. " +
        "Build from the shared workspace root to resolve names."));
    }
    mount(inner);
  }

  function mount(node) {
    const d = $("#detail");
    d.innerHTML = ""; d.appendChild(node); d.scrollTop = 0;
    d.focus({ preventScroll: true });
    document.body.classList.remove("show-list");
  }

  /* ------------------------------------------------------------- search --- */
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
      .slice(0, 24).map((x) => x.r);

    box.innerHTML = "";
    if (!hits.length) {
      box.appendChild(el("div", "search-empty", `No matches for “${q}”.`));
      box.hidden = false; return;
    }
    box.appendChild(el("div", "search-group-label", "Actions"));
    hits.forEach((h) => box.appendChild(searchRow(h, query)));
    searchActive = -1; box.hidden = false;
  }
  function scoreHit(r, terms, full) {
    if (!terms.every((t) => r.hay.includes(t))) return 0;
    let s = 1;
    if (r.title.toLowerCase().includes(full)) s += 5;
    if (r.title.toLowerCase().startsWith(full)) s += 4;
    if (r.id.toLowerCase() === full) s += 8;
    return s;
  }
  function searchRow(h, query) {
    const row = el("div", "search-item");
    row.appendChild(Object.assign(el("span", "code"), { textContent: h.id }));
    row.appendChild(highlight(h.title, query, "s-name"));
    if (h.sub) row.appendChild(el("span", "s-sub", h.sub));
    row.addEventListener("mousedown", (e) => { e.preventDefault(); go(`action/${h.id}`); closeSearch(); });
    return row;
  }
  function highlight(text, query, cls) {
    const span = el("span", cls);
    const i = text.toLowerCase().indexOf(query);
    if (i < 0) { span.textContent = text; return span; }
    span.appendChild(document.createTextNode(text.slice(0, i)));
    span.appendChild(el("mark", null, text.slice(i, i + query.length)));
    span.appendChild(document.createTextNode(text.slice(i + query.length)));
    return span;
  }
  function closeSearch() { const box = $("#search-results"); box.hidden = true; box.innerHTML = ""; $("#search-input").value = ""; }
  function moveSearch(dir) {
    const rows = [...document.querySelectorAll(".search-item")];
    if (!rows.length) return;
    rows.forEach((r) => r.classList.remove("active"));
    searchActive = (searchActive + dir + rows.length) % rows.length;
    rows[searchActive].classList.add("active");
    rows[searchActive].scrollIntoView?.({ block: "nearest" });
  }
  function chooseSearch() {
    const rows = [...document.querySelectorAll(".search-item")];
    (rows[searchActive] || rows[0])?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  }

  /* ------------------------------------------------------------ routing --- */
  function go(hash) { window.location.hash = hash; }

  function route() {
    const raw = decodeURIComponent(window.location.hash.replace(/^#/, ""));
    const [kind, ...rest] = raw.split("/");
    const arg = rest.join("/");

    if (kind === "action" && arg) {
      // keep filter as-is; make sure list is drawn at least once
      if (!$("#list").children.length) renderList();
      renderAction(arg);
      markCatSelected();
      return;
    }
    if (kind === "cat" && arg) {
      S.filter = arg;
    } else {
      S.filter = null;
    }
    markCatSelected();
    renderList();
    renderOverview();
  }

  /* ----------------------------------------------------------------- UI --- */
  function bindUI() {
    const input = $("#search-input");
    let deb;
    input.addEventListener("input", () => { clearTimeout(deb); deb = setTimeout(() => runSearch(input.value), 90); });
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") { e.preventDefault(); moveSearch(1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); moveSearch(-1); }
      else if (e.key === "Enter") { e.preventDefault(); chooseSearch(); }
      else if (e.key === "Escape") { input.blur(); $("#search-results").hidden = true; }
    });
    document.addEventListener("click", (e) => { if (!e.target.closest(".search")) $("#search-results").hidden = true; });
    document.addEventListener("keydown", (e) => {
      if (e.key === "/" && document.activeElement !== input &&
          !/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) { e.preventDefault(); input.focus(); }
    });
    window.addEventListener("hashchange", route);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
