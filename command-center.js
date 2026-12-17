(() => {
  const coins = [
    ['BTC', 'Bitcoin', 'BTCUSDT', '₿'], ['ETH', 'Ethereum', 'ETHUSDT', 'Ξ'],
    ['SOL', 'Solana', 'SOLUSDT', '◎'], ['BNB', 'BNB Chain', 'BNBUSDT', '◆'],
    ['XRP', 'XRP', 'XRPUSDT', '✕'], ['ADA', 'Cardano', 'ADAUSDT', '₳']
  ];
  const state = { currency: 'INR', fx: null, spot: {}, funding: {}, busy: false, events: [] };
  const indiaTaxEvents = [
    { date: '2027-01-07', asset: 'India · TDS/TCS', category: 'Macro/Tax Deadline', title: 'Deposit TDS/TCS for December 2026 (where applicable)', url: 'https://taxguru.in/income-tax/income-tax-compliance-calendar-fy-2026-27.html', sourceLabel: 'TaxGuru summary' },
    { date: '2027-01-31', asset: 'India · TDS', category: 'Macro/Tax Deadline', title: 'Quarterly TDS return filing for October–December 2026 (where applicable)', url: 'https://taxguru.in/income-tax/income-tax-compliance-calendar-fy-2026-27.html', sourceLabel: 'TaxGuru summary' },
    { date: '2027-02-07', asset: 'India · TDS/TCS', category: 'Macro/Tax Deadline', title: 'Deposit TDS/TCS for January 2027 (where applicable)', url: 'https://taxguru.in/income-tax/income-tax-compliance-calendar-fy-2026-27.html', sourceLabel: 'TaxGuru summary' },
    { date: '2027-02-15', asset: 'India · TDS', category: 'Macro/Tax Deadline', title: 'Form 16A issuance for Q3 TDS (where applicable)', url: 'https://taxguru.in/income-tax/income-tax-compliance-calendar-fy-2026-27.html', sourceLabel: 'TaxGuru summary' },
    { date: '2027-03-07', asset: 'India · TDS/TCS', category: 'Macro/Tax Deadline', title: 'Deposit TDS/TCS for February 2027 (where applicable)', url: 'https://taxguru.in/income-tax/income-tax-compliance-calendar-fy-2026-27.html', sourceLabel: 'TaxGuru summary' },
    { date: '2027-03-15', asset: 'India · Advance tax', category: 'Macro/Tax Deadline', title: 'Fourth advance-tax instalment for Tax Year 2026–27 (if applicable)', url: 'https://taxguru.in/income-tax/income-tax-compliance-calendar-fy-2026-27.html', sourceLabel: 'TaxGuru summary' },
    { date: '2027-04-30', asset: 'India · TDS', category: 'Macro/Tax Deadline', title: 'March 2027 TDS deposit deadline (where applicable)', url: 'https://taxguru.in/income-tax/income-tax-compliance-calendar-fy-2026-27.html', sourceLabel: 'TaxGuru summary' },
    { date: '2027-05-31', asset: 'India · TDS', category: 'Macro/Tax Deadline', title: 'Quarterly TDS returns for January–March 2027 (where applicable)', url: 'https://taxguru.in/income-tax/income-tax-compliance-calendar-fy-2026-27.html', sourceLabel: 'TaxGuru summary' }
  ];
  const $ = id => document.getElementById(id);
  const money = value => {
    if (!Number.isFinite(value)) return 'Unavailable';
    if (state.currency === 'INR' && !Number.isFinite(state.fx)) return 'FX unavailable';
    const n = state.currency === 'INR' ? value * state.fx : value;
    return (state.currency === 'INR' ? '₹' : '$') + n.toLocaleString(state.currency === 'INR' ? 'en-IN' : 'en-US', { maximumFractionDigits: n < 10 ? 4 : 2 });
  };
  const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  async function refresh() {
    if (state.busy) return;
    state.busy = true;
    $('feed-state').textContent = 'Refreshing Binance public market data';
    $('feed-dot').classList.remove('is-live');
    try {
      const symbols = encodeURIComponent(JSON.stringify(coins.map(c => c[2])));
      const [spotRes, futuresRes] = await Promise.all([
        fetch(`https://api.binance.com/api/v3/ticker/24hr?symbols=${symbols}`, { cache: 'no-store' }),
        fetch('https://fapi.binance.com/fapi/v1/premiumIndex', { cache: 'no-store' })
      ]);
      if (!spotRes.ok || !futuresRes.ok) throw new Error('Market endpoint unavailable');
      const [spotData, futuresData] = await Promise.all([spotRes.json(), futuresRes.json()]);
      state.spot = Object.fromEntries(spotData.map(x => [x.symbol, x]));
      const tracked = new Set(coins.map(c => c[2]));
      state.funding = Object.fromEntries(futuresData.filter(x => tracked.has(x.symbol)).map(x => [x.symbol, x]));
      $('feed-state').textContent = 'Binance live market data';
      $('feed-dot').classList.add('is-live');
      $('feed-updated').textContent = `Updated ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;
      evaluateAlerts();
    } catch {
      $('feed-state').textContent = 'Live feed unavailable · retrying automatically';
      $('feed-updated').textContent = '';
    } finally {
      state.busy = false;
      render();
    }
  }

  async function refreshFx() {
    try {
      const response = await fetch('https://open.er-api.com/v6/latest/USD', { cache: 'no-store' });
      if (!response.ok) throw new Error('FX endpoint unavailable');
      const data = await response.json();
      const rate = Number(data.rates?.INR);
      if (data.result !== 'success' || !Number.isFinite(rate) || rate <= 0) throw new Error('Invalid FX response');
      state.fx = rate;
      $('fx-input').value = rate.toFixed(4);
      $('fx-rate').textContent = `₹${rate.toFixed(4)}`;
      $('fx-source').textContent = `ExchangeRate-API · ${data.time_last_update_utc || 'latest available'}`;
      render();
    } catch {
      $('fx-rate').textContent = 'Unavailable';
      $('fx-source').textContent = 'Live conversion rate could not be loaded';
      render();
    }
  }

  async function loadEvents() {
    try {
      const response = await fetch('https://api.coingecko.com/api/v3/events?upcoming_events_only=true&per_page=100', { cache: 'no-store' });
      if (!response.ok) throw new Error('No events feed');
      const data = await response.json();
      const feedEvents = (data.data || []).map(event => ({
        date: event.start_date || event.date || '',
        asset: event.coin_title || 'Crypto market',
        category: normalizeEventCategory(event.type || event.category || ''),
        title: event.title || '',
        url: event.website || event.proof || '',
        source: event.website || event.proof || ''
      })).filter(event => event.date && event.title && event.url);
      state.events = [...feedEvents, ...indiaTaxEvents];
    } catch {
      state.events = indiaTaxEvents;
    }
    renderEvents();
  }

  function normalizeEventCategory(value) {
    const type = String(value).toLowerCase();
    if (type.includes('unlock') || type.includes('vesting')) return 'Token Unlock';
    if (type.includes('upgrade') || type.includes('fork') || type.includes('mainnet')) return 'Network Upgrade';
    if (type.includes('tax') || type.includes('macro') || type.includes('policy')) return 'Macro/Tax Deadline';
    return 'Industry event';
  }

  function renderEvents() {
    const filter = $('event-filter')?.value || 'ALL';
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const events = state.events.filter(event => (filter === 'ALL' || event.category === filter) && new Date(`${event.date}T00:00:00`) >= today).sort((a, b) => a.date.localeCompare(b.date));
    $('event-rows').innerHTML = events.length ? events.map(event => `<tr><td>${esc(new Date(`${event.date}T00:00:00`).toLocaleDateString())}</td><td>${esc(event.asset)}</td><td>${esc(event.category)}</td><td>${esc(event.title)}</td><td><a href="${esc(event.url)}" target="_blank" rel="noopener noreferrer">${esc(event.sourceLabel || 'Source')}</a></td><td>${event.sourceLabel ? 'Secondary schedule · verify with CBDT' : 'Feed listing · verify date'}</td></tr>`).join('') : '<tr><td colspan="6" class="command-empty">No upcoming sourced dates in this category. Check the official references below.</td></tr>';
  }

  function renderWebhook() {
    const payload = {
      pair: $('webhook-pair').value.trim().toUpperCase(),
      action: $('webhook-action').value,
      position_inr: Number($('webhook-size').value) || 0,
      secret: $('webhook-secret').value || 'REPLACE_WITH_YOUR_SECRET'
    };
    $('webhook-preview').textContent = JSON.stringify(payload, null, 2);
  }

  function fifoSummary() {
    const trades = readStore('tcn-command-trades').filter(t => t && t.asset && Number.isFinite(Number(t.quantity)) && Number.isFinite(Number(t.price))).slice().sort((a, b) => a.date.localeCompare(b.date));
    const byAsset = new Map();
    for (const trade of trades) {
      const asset = trade.asset.toUpperCase();
      if (!byAsset.has(asset)) byAsset.set(asset, { lots: [], remaining: 0, sold: 0, cost: 0, pnl: 0, tds: 0 });
      const row = byAsset.get(asset);
      if (trade.side === 'BUY') {
        row.lots.push({ quantity: trade.quantity, price: trade.price });
        row.remaining += trade.quantity;
      } else {
        let left = trade.quantity;
        let basis = 0;
        while (left > 1e-10 && row.lots.length) {
          const lot = row.lots[0];
          const used = Math.min(left, lot.quantity);
          basis += used * lot.price;
          left -= used;
          lot.quantity -= used;
          if (lot.quantity <= 1e-10) row.lots.shift();
        }
        const matchedQuantity = trade.quantity - left;
        const proceeds = matchedQuantity * trade.price;
        row.sold += proceeds;
        row.cost += basis;
        row.pnl += proceeds - basis;
        row.remaining = Math.max(0, row.remaining - matchedQuantity);
        row.tds += proceeds * 0.01;
      }
    }
    return [...byAsset.entries()].map(([asset, value]) => ({ asset, ...value, taxable: Math.max(value.pnl, 0), tax: Math.max(value.pnl, 0) * 0.312 }));
  }

  function renderLedger() {
    const summary = fifoSummary();
    const inr = n => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
    $('ledger-rows').innerHTML = summary.length ? summary.map(r => `<tr><td>${esc(r.asset)}</td><td>${r.remaining.toLocaleString('en-IN')}</td><td>${inr(r.cost)}</td><td>${inr(r.sold)}</td><td class="${r.pnl >= 0 ? 'positive' : 'negative'}">${inr(r.pnl)}</td><td>${inr(r.taxable)}</td><td>${inr(r.tax)}</td><td>${inr(r.tds)}</td></tr>`).join('') : '<tr><td colspan="8" class="command-empty">No trade data recorded.</td></tr>';
    const totals = summary.reduce((a, r) => ({ pnl: a.pnl + r.pnl, taxable: a.taxable + r.taxable, tax: a.tax + r.tax, tds: a.tds + r.tds }), { pnl: 0, taxable: 0, tax: 0, tds: 0 });
    $('ledger-net').textContent = inr(totals.pnl); $('ledger-taxable').textContent = inr(totals.taxable); $('ledger-tax').textContent = inr(totals.tax); $('ledger-tds').textContent = inr(totals.tds); $('ledger-balance').textContent = `Estimated balance after recorded TDS: ${inr(Math.max(0, totals.tax - totals.tds))}`;
    const trades = readStore('tcn-command-trades').slice().sort((a, b) => b.date.localeCompare(a.date));
    $('trade-count').textContent = `${trades.length} ${trades.length === 1 ? 'entry' : 'entries'}`;
    $('trade-history').innerHTML = trades.length ? trades.map((t, i) => `<tr><td>${esc(t.date)}</td><td>${esc(t.asset)}</td><td class="${t.side === 'BUY' ? 'positive' : 'negative'}">${esc(t.side)}</td><td>${Number(t.quantity).toLocaleString('en-IN')}</td><td>${inr(Number(t.price))}</td><td>${inr(Number(t.quantity) * Number(t.price))}</td><td>${inr(Number(t.fee) || 0)}</td><td><button type="button" class="command-danger" data-trade-remove="${i}">Remove</button></td></tr>`).join('') : '<tr><td colspan="8" class="command-empty">Ledger is empty. Add a trade or import a CSV file.</td></tr>';
    document.querySelectorAll('[data-trade-remove]').forEach(button => button.addEventListener('click', () => { const all = readStore('tcn-command-trades').slice().sort((a, b) => b.date.localeCompare(a.date)); all.splice(Number(button.dataset.tradeRemove), 1); saveStore('tcn-command-trades', all); renderLedger(); }));
  }

  function renderDailyBrief() {
    $('brief-date').textContent = new Date().toLocaleDateString('en-IN', { dateStyle: 'full' });
    const rows = coins.map(([symbol, name, pair]) => ({ symbol, name, pair, data: state.spot[pair], funding: state.funding[pair] })).filter(row => row.data);
    const container = $('daily-brief-list');
    if (!rows.length) {
      $('brief-intro').textContent = 'Live market data is not available right now. The brief will populate when the public market feed responds.';
      container.innerHTML = '<article class="command-brief-item"><h3>Market feed unavailable</h3><p>Refresh the Markets tab later. No prices or market conclusions are being filled in from stale or sample values.</p></article>';
      return;
    }
    const sorted = rows.slice().sort((a, b) => Number(b.data.priceChangePercent) - Number(a.data.priceChangePercent));
    const top = sorted[0], bottom = sorted[sorted.length - 1];
    const volumeLeader = rows.slice().sort((a, b) => Number(b.data.quoteVolume) - Number(a.data.quoteVolume))[0];
    $('brief-intro').textContent = `A live snapshot of ${rows.length} tracked USDT markets. Prices and percentage moves reflect the exchange's rolling 24-hour ticker, not a forecast.`;
    const pct = row => `${Number(row.data.priceChangePercent) > 0 ? '+' : ''}${Number(row.data.priceChangePercent).toFixed(2)}%`;
    const funding = rows.filter(row => row.funding && Number.isFinite(Number(row.funding.lastFundingRate))).sort((a, b) => Number(b.funding.lastFundingRate) - Number(a.funding.lastFundingRate));
    const briefs = [
      ['Breadth', `${top.name} leads the tracked group at ${pct(top)}; ${bottom.name} is weakest at ${pct(bottom)}. This compares only the six markets displayed here.`],
      ['Liquidity', `${volumeLeader.name} has the largest 24-hour quote volume among these pairs at ${money(Number(volumeLeader.data.quoteVolume))}. Volume is reported by the exchange and can change throughout the day.`],
      ['Perpetual positioning', funding.length ? `${funding[0].symbol} currently has the highest positive funding rate in the tracked set at ${(Number(funding[0].funding.lastFundingRate) * 100).toFixed(4)}% per 8 hours. Funding is a derivatives metric, not a reliable measure of spot-market investor sentiment.` : 'Perpetual funding data is unavailable for the tracked markets.'],
      ['India tax desk', 'Keep exchange statements, transaction dates, INR values and TDS records reconciled. This page stores ledger entries in this browser only; verify tax treatment and filing requirements with an Indian tax professional.']
    ];
    container.innerHTML = briefs.map(([title, body]) => `<article class="command-brief-item"><h3>${esc(title)}</h3><p>${esc(body)}</p></article>`).join('');
  }

  function evaluateAlerts() {
    const alerts = readStore('tcn-command-alerts');
    let changed = false;
    for (const alert of alerts) {
      if (alert.fired) continue;
      const price = Number(state.spot[alert.pair]?.lastPrice);
      const ratePct = Number(state.funding[alert.pair]?.lastFundingRate) * 100;
      const hit = alert.condition === 'above' ? Number.isFinite(price) && price >= alert.target
        : alert.condition === 'below' ? Number.isFinite(price) && price <= alert.target
        : alert.condition === 'funding' && Number.isFinite(ratePct) && ratePct >= alert.target;
      if (!hit) continue;
      alert.fired = true;
      changed = true;
      const noticeText = `${alert.pair} ${alert.condition} ${alert.target}`;
      if ('Notification' in window && Notification.permission === 'granted') new Notification('Crypto alert', { body: noticeText });
      else $('feed-state').textContent = `Alert triggered: ${noticeText}`;
    }
    if (changed) saveStore('tcn-command-alerts', alerts);
    renderAlerts();
  }

  function render() {
    const tbody = $('ticker-rows');
    tbody.innerHTML = coins.map(([symbol, name, pair, icon]) => {
      const ticker = state.spot[pair];
      const perp = state.funding[pair];
      const change = ticker ? Number(ticker.priceChangePercent) : NaN;
      const rate = perp ? Number(perp.lastFundingRate) : NaN;
      const apr = rate * 3 * 365 * 100;
      return `<tr><td><span class="ticker-asset"><span class="ticker-symbol">${icon}</span><span><strong>${symbol}</strong><small>${name} / USDT</small></span></span></td><td>${ticker ? money(Number(ticker.lastPrice)) : '—'}</td><td class="${change >= 0 ? 'positive' : 'negative'}">${Number.isFinite(change) ? `${change > 0 ? '+' : ''}${change.toFixed(2)}%` : '—'}</td><td>${ticker ? money(Number(ticker.quoteVolume)) : '—'}</td><td>${perp ? money(Number(perp.markPrice)) : '—'}</td><td>${Number.isFinite(rate) ? `${(rate * 100).toFixed(4)}% <small class="funding-apr">${apr > 0 ? '+' : ''}${apr.toFixed(2)}% APR</small>` : '—'}</td></tr>`;
    }).join('');
    const volumes = coins.map(c => Number(state.spot[c[2]]?.quoteVolume)).filter(Number.isFinite);
    $('total-volume').textContent = volumes.length ? money(volumes.reduce((a, b) => a + b, 0)) : 'Unavailable';
    const rates = coins.map(c => Number(state.funding[c[2]]?.lastFundingRate)).filter(Number.isFinite);
    $('average-funding').textContent = rates.length ? `${((rates.reduce((a, b) => a + b, 0) / rates.length) * 3 * 365 * 100).toFixed(2)}%` : 'Unavailable';
    renderAlerts();
    renderDailyBrief();
  }

  const readStore = key => { try { const value = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(value) ? value : []; } catch { return []; } };
  const saveStore = (key, value) => localStorage.setItem(key, JSON.stringify(value));
  function renderAlerts() {
    const alerts = readStore('tcn-command-alerts');
    $('alert-list').innerHTML = alerts.length ? alerts.map((a, i) => `<div class="command-list-row"><span>${esc(a.pair)} · ${esc(a.condition)} ${esc(a.target)}${a.fired ? ' · triggered' : ''}</span><button type="button" data-alert-remove="${i}" aria-label="Remove alert">×</button></div>`).join('') : '<p>No alerts set.</p>';
    document.querySelectorAll('[data-alert-remove]').forEach(b => b.onclick = () => { const list = readStore('tcn-command-alerts'); list.splice(Number(b.dataset.alertRemove), 1); saveStore('tcn-command-alerts', list); renderAlerts(); });
  }
  document.querySelectorAll('[data-currency]').forEach(button => button.addEventListener('click', () => {
    state.currency = button.dataset.currency;
    document.querySelectorAll('[data-currency]').forEach(b => b.classList.toggle('is-active', b === button));
    render();
  }));
  $('fx-input').addEventListener('input', e => { const v = Number(e.target.value); if (v > 0) { state.fx = v; $('fx-rate').textContent = `₹${v.toFixed(4)}`; $('fx-source').textContent = 'Manual override'; render(); } });
  $('market-refresh').addEventListener('click', refresh);
  $('alert-form').addEventListener('submit', e => {
    e.preventDefault();
    const pair = $('alert-pair').value;
    const price = Number($('alert-price').value);
    const condition = $('alert-condition').value;
    const current = Number(state.spot[pair]?.lastPrice);
    if (!Number.isFinite(price)) return;
    const alerts = readStore('tcn-command-alerts'); alerts.push({ pair, target: price, condition, fired: false }); saveStore('tcn-command-alerts', alerts); e.target.reset(); renderAlerts();
  });
  $('alert-form').addEventListener('submit', async () => {
    if ('Notification' in window && Notification.permission === 'default') await Notification.requestPermission();
  });
  document.querySelectorAll('[data-module]').forEach(button => button.addEventListener('click', () => {
    document.querySelectorAll('[data-module]').forEach(b => b.classList.toggle('is-active', b === button));
    document.querySelectorAll('.command-module').forEach(section => { section.hidden = section.id !== `module-${button.dataset.module}`; });
  }));
  $('event-filter').addEventListener('change', renderEvents);
  ['webhook-pair', 'webhook-action', 'webhook-size', 'webhook-secret'].forEach(id => $(id).addEventListener('input', renderWebhook));
  $('copy-webhook').addEventListener('click', async () => { await navigator.clipboard.writeText($('webhook-preview').textContent); $('copy-webhook').textContent = 'Copied'; setTimeout(() => $('copy-webhook').textContent = 'Copy payload', 1400); });
  $('ledger-form').addEventListener('submit', e => {
    e.preventDefault(); const trades = readStore('tcn-command-trades');
    trades.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, date: $('ledger-date').value, asset: $('ledger-asset').value.trim().toUpperCase(), side: $('ledger-side').value, quantity: Number($('ledger-quantity').value), price: Number($('ledger-price').value), fee: Number($('ledger-fee').value) || 0 });
    saveStore('tcn-command-trades', trades); e.target.reset(); renderLedger();
  });
  function importCsv(raw) {
    const rows = raw.split(/\r?\n/).map(line => line.trim()).filter(Boolean).filter(line => !/^date\s*,/i.test(line));
    const trades = readStore('tcn-command-trades');
    for (const line of rows) {
      const [date, asset, side, quantity, price, fee] = line.split(',').map(value => value.trim());
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !asset || !['BUY', 'SELL'].includes(side?.toUpperCase()) || !(Number(quantity) > 0) || !(Number(price) >= 0)) continue;
      trades.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, date, asset: asset.toUpperCase(), side: side.toUpperCase(), quantity: Number(quantity), price: Number(price), fee: Number(fee) || 0 });
    }
    saveStore('tcn-command-trades', trades); renderLedger();
  }
  $('import-csv').addEventListener('click', () => { importCsv($('ledger-csv').value); $('ledger-csv').value = ''; });
  $('csv-file').addEventListener('change', async e => { const file = e.target.files[0]; if (file) importCsv(await file.text()); e.target.value = ''; });
  $('load-sample').addEventListener('click', () => {
    if (!confirm('Replace the current local ledger with demonstration trades?')) return;
    saveStore('tcn-command-trades', [
      { id: 'sample-btc-buy', date: '2026-06-10', asset: 'BTC', side: 'BUY', quantity: 0.1, price: 6000000, fee: 600 },
      { id: 'sample-btc-sell', date: '2026-07-10', asset: 'BTC', side: 'SELL', quantity: 0.1, price: 7200000, fee: 720 },
      { id: 'sample-eth-buy', date: '2026-06-15', asset: 'ETH', side: 'BUY', quantity: 1, price: 300000, fee: 300 },
      { id: 'sample-eth-sell', date: '2026-07-15', asset: 'ETH', side: 'SELL', quantity: 1, price: 250000, fee: 250 }
    ]);
    renderLedger();
  });
  $('export-tax').addEventListener('click', () => {
    const rows = fifoSummary();
    if (!rows.length) return;
    const header = ['Asset', 'Remaining_Quantity', 'Cost_of_Sold_INR', 'Sale_Consideration_INR', 'Realized_PnL_INR', 'Taxable_Gain_Estimate_INR', 'Illustrative_Tax_INR', 'Recorded_TDS_INR'];
    const csv = [header, ...rows.map(r => [r.asset, r.remaining, r.cost, r.sold, r.pnl, r.taxable, r.tax, r.tds])].map(row => row.join(',')).join('\r\n');
    const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); link.download = `vda-ledger-summary-${new Date().toISOString().slice(0, 10)}.csv`; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });
  $('clear-ledger').addEventListener('click', () => { saveStore('tcn-command-trades', []); renderLedger(); });
  $('ledger-date').value = new Date().toISOString().slice(0, 10);
  render(); renderLedger(); renderEvents(); renderWebhook(); refresh(); refreshFx(); loadEvents();
  setInterval(refresh, 30000); setInterval(refreshFx, 60 * 60 * 1000);
})();
