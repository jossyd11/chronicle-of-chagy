(function () {
  var data = JSON.parse(document.getElementById('card-data').textContent);
  var by = Object.create(null); data.cards.forEach(function (c) { by[c.id] = c; });
  var items = Array.prototype.slice.call(document.querySelectorAll('.grid li'));
  var dlg = document.getElementById('viewer');
  var state = { rarity: 'all', type: 'all', q: '' };
  var cur = null;
  var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function apply() {
    var n = 0;
    items.forEach(function (li) {
      var c = by[li.dataset.id];
      var ok = (state.rarity === 'all' || c.rarity === state.rarity) && (state.type === 'all' || c.type === state.type) &&
        (!state.q || c.name.toLowerCase().indexOf(state.q) >= 0);
      li.hidden = !ok; if (ok) n++;
    });
    document.getElementById('shown').textContent = 'Showing ' + n + ' of ' + items.length + ' cards';
  }
  Array.prototype.forEach.call(document.querySelectorAll('.chip'), function (b) {
    b.addEventListener('click', function () {
      state[b.dataset.group] = b.dataset.value;
      Array.prototype.forEach.call(document.querySelectorAll('.chip[data-group="' + b.dataset.group + '"]'), function (o) { o.setAttribute('aria-pressed', String(o === b)); });
      apply();
    });
  });
  document.getElementById('q').addEventListener('input', function (e) { state.q = e.target.value.trim().toLowerCase(); apply(); });

  items.forEach(function (li) {
    var btn = li.querySelector('.card'), tilt = li.querySelector('.tilt');
    btn.addEventListener('click', function () { show(li.dataset.id, true); });
    if (still) return;
    btn.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch') return;
      var r = tilt.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      tilt.style.setProperty('--ry', ((x - 0.5) * 14).toFixed(1) + 'deg'); tilt.style.setProperty('--rx', ((0.5 - y) * 14).toFixed(1) + 'deg');
      tilt.style.setProperty('--gx', (x * 100).toFixed(0) + '%'); tilt.style.setProperty('--gy', (y * 100).toFixed(0) + '%');
    });
    btn.addEventListener('pointerleave', function () { tilt.style.setProperty('--rx', '0deg'); tilt.style.setProperty('--ry', '0deg'); });
  });

  function visibleIds() { return items.filter(function (li) { return !li.hidden; }).map(function (li) { return li.dataset.id; }); }
  function el(id) { return document.getElementById(id); }
  function show(id, open) {
    var c = by[id]; if (!c) return; cur = id;
    var rc = getComputedStyle(document.querySelector('[data-id="' + id + '"]')).getPropertyValue('--rc');
    dlg.style.setProperty('--rc', rc);
    el('v-front').src = c.images.w800; el('v-front').alt = c.alt;
    el('v-back').src = data.back.w800; el('v-back').alt = 'Back of every card: the YAWA ZONE rift emblem.';
    el('flip').classList.remove('back'); el('flipbtn').textContent = 'Show back';
    el('v-name').textContent = c.name; el('v-sub').textContent = c.subtitle || '';
    el('v-rarity').textContent = c.rarityLabel; el('v-type').textContent = c.typeLabel; el('v-mark').textContent = c.mark;
    el('v-stats').innerHTML = ''; c.stats.forEach(function (s) {
      var li = document.createElement('li'), a = document.createElement('span'), b = document.createElement('b');
      a.textContent = s.label; b.textContent = s.value; li.appendChild(a); li.appendChild(b); el('v-stats').appendChild(li);
    });
    el('v-quote').textContent = c.flavour ? '\u201C' + c.flavour + '\u201D' : ''; el('v-quote').hidden = !c.flavour;
    if (open && !dlg.open) { dlg.showModal(); el('flipbtn').focus({ preventScroll: true }); dlg.scrollTop = 0; }
    history.replaceState(null, '', '#' + id);
  }
  function step(d) {
    var ids = visibleIds(), i = ids.indexOf(cur);
    if (!ids.length) return;
    // the open card may be hidden by a filter: start from the first or last visible one
    show(i < 0 ? ids[d > 0 ? 0 : ids.length - 1] : ids[(i + d + ids.length) % ids.length], false);
  }
  el('prev').addEventListener('click', function () { step(-1); });
  el('next').addEventListener('click', function () { step(1); });
  el('close').addEventListener('click', function () { dlg.close(); });
  el('flipbtn').addEventListener('click', function () { var f = el('flip'); f.classList.toggle('back'); el('flipbtn').textContent = f.classList.contains('back') ? 'Show front' : 'Show back'; });
  el('copy').addEventListener('click', function () {
    var url = location.href.split('#')[0] + '#' + cur, b = el('copy');
    var done = function (t) { b.textContent = t; setTimeout(function () { b.textContent = 'Copy link'; }, 1800); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(function () { done('Link copied'); }, function () { done('Copy from the address bar'); });
    else done('Copy from the address bar');
  });
  dlg.addEventListener('close', function () { history.replaceState(null, '', location.pathname + location.search); });
  dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('keydown', function (e) { if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'ArrowRight') step(1); });
  // deep links, and the browser's back and forward buttons
  function fromHash() {
    var id = decodeURIComponent(location.hash.slice(1));
    if (id && by[id]) show(id, true); else if (dlg.open) dlg.close();
  }
  window.addEventListener('hashchange', fromHash);
  if (location.hash.length > 1) fromHash();
})();
