// 견적 입력 상태 (화면과 분리된 순수 함수). 브라우저 전역 HoneState, Node module.exports.
(function (root) {
  var KEY = 'hone-quote-v1';
  var MAX_PANELS = 18;

  function clampInt(v, lo, hi) {
    var n = Math.floor(Number(v));
    if (!isFinite(n)) n = lo;
    return Math.max(lo, Math.min(hi, n));
  }
  function same(a, b) { return a.name === b.name && a.spec === b.spec; }
  function isBox(i) { return /BOX/i.test(i.name); }

  function newQuote() { return { panels: [] }; }

  function addPanel(q, p) {
    if (q.panels.length >= MAX_PANELS) return -1;
    q.panels.push({ name: String(p.name || '').trim() || ('판넬 ' + (q.panels.length + 1)), qty: clampInt(p.qty, 1, 99),
      items: [], boxChoice: 'auto' });
    return q.panels.length - 1;
  }

  function removePanel(q, idx) { q.panels.splice(idx, 1); }
  function setPanelQty(q, idx, qty) { q.panels[idx].qty = clampInt(qty, 1, 99); }
  function setPanelName(q, idx, name) { q.panels[idx].name = String(name || '').slice(0, 40); }
  function setBoxChoice(q, idx, choice) { q.panels[idx].boxChoice = choice; }

  function setItemQty(q, idx, key, qty) {
    var p = q.panels[idx];
    var n = clampInt(qty, 0, 99);
    var found = p.items.filter(function (i) { return same(i, key); })[0];
    if (n === 0) { p.items = p.items.filter(function (i) { return !same(i, key); }); }
    else if (found) { found.qty = n; }
    else { p.items.push({ name: key.name, spec: key.spec, qty: n }); }
    delete p.presetId;
  }

  function applyPreset(q, idx, preset) {
    var p = q.panels[idx];
    var box = preset.items.filter(isBox)[0];
    p.items = preset.items.filter(function (i) { return !isBox(i); })
      .map(function (i) { return { name: i.name, spec: i.spec, qty: i.qty }; });
    p.boxChoice = box ? box.spec : 'auto';
    p.presetId = preset.id;
    p.presetLabel = preset.label;
  }

  function replaceItem(q, idx, from, to) {
    q.panels[idx].items.forEach(function (i) { if (same(i, from)) { i.name = to.name; i.spec = to.spec; } });
  }

  function addSuggested(q, idx, items) {
    var p = q.panels[idx];
    items.forEach(function (s) {
      if (!p.items.some(function (i) { return same(i, s); })) p.items.push({ name: s.name, spec: s.spec, qty: s.qty });
    });
  }

  function toRequest(q) {
    return { panels: q.panels.map(function (p) {
      var o = { name: p.name, qty: p.qty, boxChoice: p.boxChoice,
        items: p.items.map(function (i) { return { name: i.name, spec: i.spec, qty: i.qty }; }) };
      if (p.presetId) o.presetId = p.presetId;
      return o;
    }) };
  }

  function save(q, store) {
    try { (store || root.localStorage).setItem(KEY, JSON.stringify(q)); } catch (e) {}
  }

  function load(store) {
    try {
      var raw = (store || root.localStorage).getItem(KEY);
      var q = raw ? JSON.parse(raw) : null;
      if (q && Array.isArray(q.panels)) return q;
    } catch (e) {}
    return newQuote();
  }

  var api = { newQuote: newQuote, addPanel: addPanel, removePanel: removePanel, setPanelQty: setPanelQty,
    setPanelName: setPanelName, setBoxChoice: setBoxChoice, setItemQty: setItemQty, applyPreset: applyPreset,
    addSuggested: addSuggested, replaceItem: replaceItem, toRequest: toRequest, save: save, load: load, MAX_PANELS: MAX_PANELS };
  if (typeof module !== 'undefined') module.exports = api; else root.HoneState = api;
})(typeof window !== 'undefined' ? window : globalThis);
