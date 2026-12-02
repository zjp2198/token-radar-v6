// token-radar v6 dashboard. Reads window.BOARD / window.EXCLUDED /
// window.META / window.VALIDATION from zdata.js. No network: everything is
// local. Sorting, filtering and the detail view run in the page.
(function () {
  var BOARD = window.BOARD || [];
  var EXCLUDED = window.EXCLUDED || [];
  var META = window.META || {};
  var VALIDATION = window.VALIDATION || {};

  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return '—';
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    if (n >= 1) return '$' + n.toFixed(2);
    if (n > 0) return '$' + n.toFixed(4);
    return '$0';
  }
  function fmtPct(x) { return (x * 100).toFixed(0) + '%'; }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // --- header meta ---
  var metaBox = document.getElementById('metaBox');
  if (metaBox) {
    metaBox.innerHTML =
      'Snapshot <b>' + esc(META.as_of || '') + '</b> &middot; ' + (META.protocols || 0) + ' protocols<br>' +
      '<b>' + (META.board_rows || 0) + '</b> on the board &middot; <b>' + (META.excluded_rows || 0) + '</b> excluded<br>' +
      'Watchlist <b>' + (META.watchlist_on_board || 0) + '/' + (META.watchlist_total || 0) + '</b> covered';
  }

  // --- validation strip ---
  var vText = document.getElementById('validationText');
  if (vText) {
    var wf = VALIDATION.odds_brier_walk_forward || {};
    var loo = VALIDATION.odds_brier_leave_one_out || {};
    var looIss = VALIDATION.odds_brier_loo_issuable_subset || {};
    vText.textContent =
      'Token odds (logistic, category + age): Brier walk-forward ' + wf.model + ' vs baseline ' + wf.baseline +
      '; leave-one-out ' + loo.model + ' vs baseline ' + loo.baseline +
      '. On the issuable subset the leave-one-out Brier is ' + looIss.model + ' vs baseline ' + looIss.baseline +
      ' — the filter does not degrade the odds model. ' + (VALIDATION.note || '');
  }

  // --- category filter options ---
  var cats = [];
  BOARD.forEach(function (r) { if (cats.indexOf(r.category) === -1) cats.push(r.category); });
  cats.sort();
  var catSel = document.getElementById('catFilter');
  cats.forEach(function (c) {
    var o = document.createElement('option');
    o.value = c; o.textContent = c;
    catSel.appendChild(o);
  });

  var sortKey = 'rank';
  var sortDir = 1;
  var selectedSlug = null;

  function filteredRows() {
    var q = (document.getElementById('search').value || '').toLowerCase();
    var cat = catSel.value;
    var watchOnly = document.getElementById('watchOnly').checked;
    var rows = BOARD.filter(function (r) {
      if (q && r.name.toLowerCase().indexOf(q) === -1 && r.slug.toLowerCase().indexOf(q) === -1) return false;
      if (cat && r.category !== cat) return false;
      if (watchOnly && !r.watchlist) return false;
      return true;
    });
    rows.sort(function (a, b) {
      var av = a[sortKey], bv = b[sortKey];
      if (typeof av === 'string') return sortDir * (av < bv ? -1 : av > bv ? 1 : 0);
      return sortDir * (av - bv);
    });
    return rows;
  }

  function renderBoard() {
    var rows = filteredRows();
    var body = document.getElementById('boardBody');
    var html = '';
    rows.forEach(function (r) {
      html += '<tr data-slug="' + esc(r.slug) + '"' + (r.slug === selectedSlug ? ' class="selected"' : '') + '>' +
        '<td class="num">' + r.rank + '</td>' +
        '<td>' + esc(r.name) + (r.watchlist ? '<span class="badge">watchlist</span>' : '') + '<br><span style="color:#6b675c;font-size:12px">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.category) + '</td>' +
        '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
        '<td class="num">' + fmtPct(r.odds) + '</td>' +
        '<td class="num"><b>' + fmtUsd(r.implied_usd) + '</b></td>' +
        '<td class="num">' + fmtUsd(r.low_usd) + ' – ' + fmtUsd(r.high_usd) + '</td>' +
        '<td><button data-detail="' + esc(r.slug) + '">detail</button></td>' +
        '</tr>';
    });
    body.innerHTML = html;
    document.getElementById('rowCount').textContent = rows.length + ' of ' + BOARD.length + ' rows';
    body.querySelectorAll('button[data-detail]').forEach(function (btn) {
      btn.addEventListener('click', function () { showDetail(btn.getAttribute('data-detail')); });
    });
    body.querySelectorAll('tr[data-slug]').forEach(function (tr) {
      tr.addEventListener('click', function (ev) {
        if (ev.target.tagName === 'BUTTON') return;
        showDetail(tr.getAttribute('data-slug'));
      });
    });
  }

  function showDetail(slug) {
    var r = null;
    BOARD.forEach(function (x) { if (x.slug === slug) r = x; });
    if (!r) return;
    selectedSlug = slug;
    var sec = document.getElementById('detail');
    document.getElementById('detailTitle').textContent = '#' + r.rank + ' ' + r.name + ' (' + r.category + ')';
    var calc =
      '<div class="calc">' +
      '<div class="calc-line"><span>TVL</span><span>' + fmtUsd(r.tvl_usd) + '</span></div>' +
      '<div class="calc-line"><span>&times; category multiple (median mcap/TVL, ' + r.multiple_n + ' tokened peers)</span><span>' + r.multiple + '</span></div>' +
      '<div class="calc-line"><span>&times; token odds (logistic, category + age' + (r.age_years === null ? ', age unknown' : ', age ' + r.age_years + 'y') + ')</span><span>' + fmtPct(r.odds) + '</span></div>' +
      '<div class="calc-line"><span>&times; growth factor (7d change, weight 0.1, capped &plusmn;3%)</span><span>' + r.growth.toFixed(3) + '</span></div>' +
      '<div class="calc-line"><span>= implied value</span><span>' + fmtUsd(r.implied_usd) + '</span></div>' +
      '<div class="calc-line"><span>honest interval (category p25–p75 multiple)</span><span>' + fmtUsd(r.low_usd) + ' – ' + fmtUsd(r.high_usd) + '</span></div>' +
      '<div class="calc-line"><span>chains</span><span>' + esc(r.chains.join(', ')) + '</span></div>' +
      '</div>';
    var farm = '<h3>How to farm it</h3><ol class="farm">' +
      r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>';
    document.getElementById('detailBody').innerHTML = calc + farm;
    sec.hidden = false;
    sec.scrollIntoView({ behavior: 'auto', block: 'nearest' });
    renderBoard();
  }

  // --- excluded table ---
  var exBody = document.getElementById('excludedBody');
  var exHtml = '';
  EXCLUDED.forEach(function (e) {
    exHtml += '<tr><td>' + esc(e.name) + '<br><span style="color:#6b675c;font-size:12px">' + esc(e.slug) + '</span></td>' +
      '<td>' + esc(e.category) + '</td>' +
      '<td class="num">' + fmtUsd(e.tvl_usd) + '</td>' +
      '<td class="reason">' + esc(e.reasons.join('; ')) + '</td></tr>';
  });
  exBody.innerHTML = exHtml;
  document.getElementById('excludedCount').textContent = '(' + EXCLUDED.length + ')';

  // --- deep links (for screenshots and sharing): #detail=<slug> opens a
  // protocol's detail view; #excluded scrolls to the excluded section. ---
  function applyHash() {
    var h = window.location.hash || '';
    if (h.indexOf('#detail=') === 0) {
      var slug = decodeURIComponent(h.slice('#detail='.length));
      showDetail(slug);
    } else if (h === '#excluded') {
      var ex = document.querySelector('.excluded');
      if (ex) ex.scrollIntoView();
    }
  }

  // --- events ---
  document.getElementById('search').addEventListener('input', renderBoard);
  catSel.addEventListener('change', renderBoard);
  document.getElementById('watchOnly').addEventListener('change', renderBoard);
  document.querySelectorAll('#boardTable thead th[data-sort]').forEach(function (th) {
    th.addEventListener('click', function () {
      var k = th.getAttribute('data-sort');
      if (sortKey === k) sortDir = -sortDir; else { sortKey = k; sortDir = 1; }
      renderBoard();
    });
  });

  renderBoard();
  applyHash();
  window.addEventListener('hashchange', applyHash);
})();
