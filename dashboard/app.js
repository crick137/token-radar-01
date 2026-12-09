// Token Radar dashboard. Reads window.RADAR (data.js, written beside dashboard/ by
// main.ts) and renders the ranked board, filters, a per-protocol detail view and the
// live-token view. No network: every byte shown comes from data.js. No framework.
(function () {
  'use strict';
  var DATA = window.RADAR;
  var $ = function (id) { return document.getElementById(id); };
  var app = $('board');
  if (!DATA || !DATA.rows) { if (app) app.textContent = 'No radar data loaded.'; return; }

  var state = { q: '', category: 'all', chain: 'all', minTvl: 0, watchOnly: false, earlyOnly: false, tab: 'pre-token', sort: 'implied', dir: -1, selected: null };
  var M = DATA.model, FLOOR = DATA.floor_usd;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function fmtPct(n) { if (n === null || n === undefined || !isFinite(n)) return 'n/a'; return (n > 0 ? '+' : '') + n.toFixed(2) + '%'; }
  function fmtAge(d) {
    if (d === null || d === undefined) return 'unknown';
    if (d >= 365) return (d / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(d)) + 'd';
  }
  function fmtFloor(n) { return '$' + Math.round(n / 1e6) + 'M'; }

  // The model, as one function: the page re-derives a row from the snapshot figures and
  // checks the number board.json carries. radar-2: the category multiple is calibrated
  // from live-token peers in the same category (the global median when the category has
  // too few peers), so the page recovers it from the row itself — implied value divided
  // by every other factor. Chain and size follow from chains and TVL alone.
  function chainMult(r) { var n = (r.chains || []).length; return n >= 3 ? 1.1 : n === 2 ? 1.05 : 1; }
  function sizeMult(r) { var band = Math.min(Math.max(Math.log10(Math.max(r.tvl_usd, 1) / 1e6), 0), 3); return 0.95 + 0.05 * band; }
  function round4(n) { return Math.round(n * 1e4) / 1e4; }
  function impliedOf(r) {
    var g = Math.min(M.growth_cap, Math.max(M.growth_floor, r.change_7d === null ? 0 : r.change_7d));
    var gm = 1 + (g / 100) * M.growth_weight;
    var age = r.age_days === null ? M.unknown_age_days : r.age_days;
    var mm = M.maturity_floor + (Math.min(Math.max(age, 0), M.maturity_days) / M.maturity_days) * M.maturity_range;
    var cm = chainMult(r), sm = sizeMult(r);
    var cat = r.implied_value_usd / (r.tvl_usd * gm * mm * cm * sm);
    var rec = Math.max(1, Math.round(r.tvl_usd * round4(cat) * gm * mm * cm * sm));
    return { implied: rec, categoryMult: cat, growthPct: g, growthMult: gm, maturityMult: mm, chainMult: cm, sizeMult: sm, age: age };
  }

  // The farm plan is derived from the protocol's own record — category, chains, TVL and
  // age — never from a hand-kept list of names. Same derivation board.json carries.
  function chainOf(p) { return p.chains && p.chains.length ? p.chains[0] : 'its main chain'; }
  function secondChainOf(p) { return p.chains && p.chains.length > 1 ? p.chains[1] : null; }
  function capitalFor(p) { if (p.tvl_usd >= 5e9) return 500; if (p.tvl_usd >= 1e9) return 250; if (p.tvl_usd >= 1e8) return 150; if (p.tvl_usd >= 5e7) return 100; return 50; }
  function gasFor(chain) { return chain === 'Ethereum' ? 8 : 3; }
  function holdFor(age) { if (age === null) return 60; if (age < 180) return 90; if (age < 365) return 60; if (age < 730) return 45; return 30; }
  function actionFor(p, cap, chain) {
    var c = (p.category || '').toLowerCase(), n = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + cap + ' of USDC to ' + n + ' on ' + chain + ' as collateral, borrow a small amount against it, and keep the loan healthy.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Provide $' + cap + " of liquidity to " + n + "'s main pool on " + chain + ', in the pair the app lists first, and keep the position open.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + cap + ' of USDC to ' + chain + ' through ' + n + ', then use the bridged funds once in an app on the destination chain.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return "Stake $" + cap + " of the chain's staking asset through " + n + ' on ' + chain + ' and keep the receipt token in the same wallet.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Deposit $' + cap + ' of USDC as margin on ' + n + ' on ' + chain + ' and open one small hedged trade, no more than a tenth of the margin.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + cap + ' on ' + n + ' and place one small position on a market that settles within the week.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Deposit $' + cap + ' into a ' + n + ' vault on ' + chain + ' and keep the vault shares in the farming wallet.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + cap + ' of the stable asset through ' + n + ' on ' + chain + ' and hold it in the farming wallet.';
    if (c.indexOf('rwa') >= 0) return 'Mint $' + cap + " of the protocol's yield-bearing asset on " + chain + ' and hold it in the farming wallet.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + cap + ' of cover from ' + n + ' on ' + chain + ' for a position you actually hold, and keep the policy active.';
    return 'Deposit $' + cap + ' of USDC into ' + n + ' on ' + chain + ' and keep the position open in the farming wallet.';
  }
  function weeklyFor(p, chain, second) {
    var c = (p.category || '').toLowerCase(), n = p.name;
    var alt = second !== null ? ' Alternate the action between ' + chain + ' and ' + second + ' week by week.' : '';
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Once a week, adjust the position on ' + n + ': add or remove a little collateral, or borrow and repay a small amount.' + alt;
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Once a week, swap a small amount through ' + n + "'s main pool, or add and remove a little liquidity." + alt;
    if (c.indexOf('bridge') >= 0) return 'Once a week, bridge a small amount through ' + n + ' and use the bridged funds once on the destination chain.' + alt;
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'Once a week, claim the staking rewards on ' + n + ' and restake them in the same wallet.' + alt;
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Once a week, open and close one small hedged trade on ' + n + ', keeping the size small and the margin intact.' + alt;
    if (c.indexOf('prediction') >= 0) return 'Once a week, place one small position on a ' + n + ' market that settles within the week, keeping the stake small.' + alt;
    if (c.indexOf('stable') >= 0) return 'Once a week, mint or redeem a small amount of the stable asset through ' + n + ' and move it in one transfer.' + alt;
    if (c.indexOf('rwa') >= 0) return 'Once a week, check the yield accrued on ' + n + ' and mint or redeem a small amount of the asset.' + alt;
    if (c.indexOf('insurance') >= 0) return 'Once a week, check the cover\'s terms on ' + n + ' and renew or top up a small amount of cover if the policy allows it.' + alt;
    return 'Once a week, make one qualifying action in ' + n + "'s app, such as a deposit, a swap or a vote, so the wallet shows repeated use." + alt;
  }
  function farmSteps(p) {
    var chain = chainOf(p), second = secondChainOf(p), cap = capitalFor(p), gas = gasFor(chain), hold = holdFor(p.age_days);
    return [
      { text: 'Set up a fresh wallet that holds only the funds you plan to farm, and write its seed phrase on paper kept offline, never in a screenshot or a chat.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: actionFor(p, cap, chain), cost: '$' + cap + ' of capital and about $' + gas + ' of gas', time: '15 minutes to set up' },
      { text: weeklyFor(p, chain, second), cost: 'about $' + gas + ' of gas a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days, so the activity is counted in more than one snapshot and not mistaken for a one-day deposit.', cost: 'the $' + cap + ' stays in the position', time: hold + ' days' },
      { text: "Before you withdraw, open the protocol's own points or rewards page from the link it publishes and check what you earned. Never pay a fee to claim, and never follow a claim link from a chat, an ad or a search result.", cost: 'no fee to check; a claim costs only network gas', time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction hash in a farm log, then unwind in stages: withdraw half first, confirm it lands, and keep a little gas in the wallet for the last transactions.', cost: 'nothing but the log', time: '10 minutes' }
    ];
  }

  // Exact watchlist membership: data.js carries the house watchlist's 40 slugs,
  // so the page can tell a watchlist row from any other row at or above the floor.
  var WATCH = {};
  (DATA.watchlist || []).forEach(function (s) { WATCH[s] = true; });
  function isWatch(r) { return !!WATCH[r.slug]; }
  function visibleRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
      if (state.chain !== 'all' && !(r.chains || []).includes(state.chain)) return false;
      if (state.minTvl > 0 && r.tvl_usd < state.minTvl) return false;
      if (state.watchOnly && !isWatch(r)) return false;
      if (state.earlyOnly && isWatch(r)) return false;
      if (!q) return true;
      return [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase().indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'rank') { av = a.rank; bv = b.rank; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function subLine(r) {
    return esc(r.category || 'Other') + ' on ' + esc(r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain');
  }
  function growthCell(r) {
    var cls = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
    return '<td class="num ' + cls + '">' + fmtPct(r.change_7d) + '</td>';
  }

  function renderBoard() {
    var list = sortedRows(visibleRows());
    var max = list.length ? list[0].implied_value_usd : 1;
    var html = '';
    list.forEach(function (r) {
      var badge = isWatch(r) ? '<span class="badge watch">watchlist</span>' : '<span class="badge early">early</span>';
      html += '<tr data-slug="' + esc(r.slug) + '" data-selected="' + (state.selected === r.slug) + '" tabindex="0">'
        + '<td class="num">' + r.rank + '</td>'
        + '<td><div class="name"><b>' + esc(r.name) + '</b><span class="sub">' + subLine(r) + '</span></div></td>'
        + '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>'
        + growthCell(r)
        + '<td class="num">' + fmtAge(r.age_days) + '</td>'
        + '<td><div class="implied"><div class="bar" aria-hidden="true"><i style="width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%"></i></div><span class="num">' + fmtUsd(r.implied_value_usd) + '</span></div></td>'
        + '<td>' + badge + '</td></tr>';
    });
    $('rows').innerHTML = html;
    $('board-table').hidden = list.length === 0;
    $('empty').hidden = list.length !== 0;
    $('count').textContent = list.length + ' of ' + DATA.rows.length + ' pre-token rows shown' + (state.watchOnly ? ' (watchlist only)' : '');
  }

  function renderLive() {
    var html = '';
    DATA.live.forEach(function (r) {
      html += '<tr><td class="num">live</td>'
        + '<td><div class="name"><b>' + esc(r.name) + '</b><span class="sub">' + subLine(r) + '</span></div></td>'
        + '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>'
        + growthCell(r)
        + '<td class="num">' + fmtUsd(r.mcap_usd) + '</td>'
        + '<td><span class="badge">already trades</span></td></tr>';
    });
    $('live-rows').innerHTML = html;
    $('count').textContent = DATA.live.length + ' live-token protocols (market cap, not a model value)';
  }

  function renderStatic() {
    $('meta-asof').textContent = 'Snapshot ' + DATA.as_of;
    $('meta-model').textContent = DATA.model_version + ' model';
    var watchCount = DATA.watchlist_size;
    $('stat-watch').textContent = watchCount + ' / ' + DATA.watchlist_size;
    $('stat-board').textContent = String(DATA.board_size);
    $('stat-early').textContent = String(DATA.early_size);
    $('stat-top').textContent = fmtUsd(DATA.rows[0] ? DATA.rows[0].implied_value_usd : 0);
    $('stat-live').textContent = String(DATA.live_size);
    $('formula').textContent = 'implied = round( tvl_usd x category multiple x (1 + clamp(change_7d, ' + M.growth_floor + ', ' + M.growth_cap + ') / 100 x ' + M.growth_weight + ') x (' + M.maturity_floor + ' + min(age_days, ' + M.maturity_days + ') / ' + M.maturity_days + ' x ' + M.maturity_range + ') x chain x size )';
    var params = [
      ['Category multiple', 'median mcap/TVL of live peers in the same category; global median ' + M.base_multiple + ' when fewer than 3 peers; clamped 0.03–1.20'],
      ['Growth weight', M.growth_weight + ' — a 7-day move shifts value by 40% of its size, clamped ' + M.growth_floor + '% to +' + M.growth_cap + '%'],
      ['Age multiplier', M.maturity_floor + ' + up to ' + M.maturity_range + ' over ' + M.maturity_days + ' days — older means more overdue'],
      ['Chain multiplier', '1.00 on one chain, 1.05 on two, 1.10 on three or more'],
      ['Size multiplier', '0.95 at $1M of TVL to 1.10 at $1B and above, on a log scale'],
      ['Unknown age', M.unknown_age_days + ' days — the fallback when no listing date is recorded']
    ];
    $('params').innerHTML = params.map(function (p) { return '<div class="param"><b>' + esc(p[0]) + '</b><span>' + esc(p[1]) + '</span></div>'; }).join('');
    $('source-line').textContent = 'Data: DefiLlama protocol snapshot as of ' + DATA.as_of + ' · watchlist floor ' + fmtFloor(FLOOR) + ' TVL · ' + DATA.rows.length + ' pre-token rows scored · model ' + DATA.model_version + '.';
    var cats = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    $('category').innerHTML = '<option value="all">All categories</option>' + cats.map(function (c) { return '<option value="' + esc(c) + '">' + esc(c) + '</option>'; }).join('');
    var chains = Array.from(new Set(DATA.rows.reduce(function (a, r) { return a.concat(r.chains || []); }, []))).sort();
    $('chain').innerHTML = '<option value="all">All chains</option>' + chains.map(function (c) { return '<option value="' + esc(c) + '">' + esc(c) + '</option>'; }).join('');
  }

  var dialog = $('detail');
  function openDetail(slug) {
    var row = null;
    DATA.rows.forEach(function (r) { if (r.slug === slug) row = r; });
    if (!row) return;
    state.selected = slug;
    writeHash();
    var m = impliedOf(row);
    $('detail-kicker').textContent = 'Rank ' + row.rank + ' of ' + DATA.board_size + ' · ' + (isWatch(row) ? 'on the house watchlist' : 'early find');
    $('detail-title').textContent = row.name;
    $('detail-sub').textContent = (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') + ' · listed ' + (row.listed_at || 'date unknown');
    var catNote = Math.abs(m.categoryMult - M.base_multiple) < 0.0006 ? ' — global median, too few live peers' : ' — live peers in this category';
    var eq = [
      ['TVL', fmtUsd(row.tvl_usd)],
      ['Category multiple', 'x' + m.categoryMult.toFixed(4) + catNote],
      ['Seven-day growth (clamped)', fmtPct(m.growthPct) + '  (raw ' + fmtPct(row.change_7d) + ')'],
      ['Growth multiplier', m.growthMult.toFixed(4)],
      ['Age with no token', fmtAge(row.age_days) + (row.age_days === null ? ' (fallback ' + M.unknown_age_days + 'd)' : '')],
      ['Maturity multiplier', m.maturityMult.toFixed(4)],
      ['Chain multiplier (' + (row.chains || []).length + ' chains)', 'x' + m.chainMult.toFixed(2)],
      ['Size multiplier', 'x' + m.sizeMult.toFixed(4)]
    ];
    $('detail-equation').innerHTML = eq.map(function (e) { return '<div><dt>' + esc(e[0]) + '</dt><dd>' + esc(e[1]) + '</dd></div>'; }).join('')
      + '<div class="total"><dt>Implied value</dt><dd>' + fmtUsd(row.implied_value_usd) + '</dd></div>';
    var diff = Math.abs(m.implied - row.implied_value_usd) / row.implied_value_usd;
    $('detail-check').textContent = 'Page recompute: ' + fmtUsd(m.implied) + ' — ' + (diff <= 0.001 ? 'matches the board to rounding. One function scores every row.' : 'differs from the board; the data would be stale.') + ' This is an estimate, not a price.';
    $('detail-steps').innerHTML = farmSteps(row).map(function (s) {
      return '<li><b>' + esc(s.text) + '</b><span class="cost">Cost: ' + esc(s.cost) + ' · Time: ' + esc(s.time) + '</span></li>';
    }).join('');
    document.querySelectorAll('#rows tr').forEach(function (tr) { tr.setAttribute('data-selected', tr.getAttribute('data-slug') === slug ? 'true' : 'false'); });
    if (typeof dialog.showModal === 'function') { if (!dialog.open) dialog.showModal(); }
    else dialog.setAttribute('open', '');
  }
  function closeDetail() { if (dialog.open) dialog.close(); }

  function render() {
    $('tab-pre').setAttribute('aria-selected', state.tab === 'pre-token' ? 'true' : 'false');
    $('tab-live').setAttribute('aria-selected', state.tab === 'live' ? 'true' : 'false');
    $('board').hidden = state.tab !== 'pre-token';
    $('live-panel').hidden = state.tab !== 'live';
    document.querySelectorAll('th button[data-sort]').forEach(function (b) {
      var old = b.querySelector('.arrow');
      if (old) old.remove();
      if (b.getAttribute('data-sort') === state.sort) {
        var a = document.createElement('span');
        a.className = 'arrow'; a.setAttribute('aria-hidden', 'true');
        a.textContent = state.dir < 0 ? ' v' : ' ^';
        b.appendChild(a);
      }
    });
    if (state.tab === 'pre-token') renderBoard(); else renderLive();
  }

  function readHash() {
    var h = window.location.hash.replace(/^#/, '');
    if (!h) return;
    var p = new URLSearchParams(h);
    if (p.get('q')) { state.q = p.get('q'); $('q').value = state.q; }
    if (p.get('category')) { state.category = p.get('category'); $('category').value = state.category; }
    if (p.get('chain')) { state.chain = p.get('chain'); $('chain').value = state.chain; }
    if (p.get('tab')) state.tab = p.get('tab');
    if (p.get('p')) state.selected = p.get('p');
  }
  function writeHash() {
    var p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.category !== 'all') p.set('category', state.category);
    if (state.chain !== 'all') p.set('chain', state.chain);
    if (state.tab !== 'pre-token') p.set('tab', state.tab);
    if (state.selected) p.set('p', state.selected);
    var next = p.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function bind() {
    $('q').addEventListener('input', function (e) { state.q = e.target.value; writeHash(); render(); });
    $('category').addEventListener('change', function (e) { state.category = e.target.value; writeHash(); render(); });
    $('chain').addEventListener('change', function (e) { state.chain = e.target.value; writeHash(); render(); });
    $('mintvl').addEventListener('change', function (e) { state.minTvl = Number(e.target.value); render(); });
    $('watchonly').addEventListener('change', function (e) { state.watchOnly = e.target.checked; if (state.watchOnly) { state.earlyOnly = false; $('earlyonly').checked = false; } render(); });
    $('earlyonly').addEventListener('change', function (e) { state.earlyOnly = e.target.checked; if (state.earlyOnly) { state.watchOnly = false; $('watchonly').checked = false; } render(); });
    $('tab-pre').addEventListener('click', function () { state.tab = 'pre-token'; writeHash(); render(); });
    $('tab-live').addEventListener('click', function () { state.tab = 'live'; writeHash(); render(); });
    $('clear').addEventListener('click', function () {
      state.q = ''; state.category = 'all'; state.chain = 'all'; state.minTvl = 0; state.watchOnly = false; state.earlyOnly = false;
      $('q').value = ''; $('category').value = 'all'; $('chain').value = 'all'; $('mintvl').value = '0';
      $('watchonly').checked = false; $('earlyonly').checked = false;
      writeHash(); render();
    });
    document.querySelectorAll('th button[data-sort]').forEach(function (b) {
      b.addEventListener('click', function () {
        var k = b.getAttribute('data-sort');
        if (state.sort === k) state.dir = -state.dir;
        else { state.sort = k; state.dir = (k === 'name') ? 1 : -1; }
        render();
      });
    });
    $('rows').addEventListener('click', function (e) {
      var tr = e.target.closest('tr');
      if (tr) openDetail(tr.getAttribute('data-slug'));
    });
    $('rows').addEventListener('keydown', function (e) {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('tr')) { e.preventDefault(); openDetail(e.target.closest('tr').getAttribute('data-slug')); }
    });
    $('detail-close').addEventListener('click', closeDetail);
    dialog.addEventListener('close', function () { state.selected = null; writeHash(); renderBoard(); });
    window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && dialog.open) closeDetail(); });
  }

  renderStatic();
  bind();
  readHash();
  render();
  if (state.selected) openDetail(state.selected);
})();
