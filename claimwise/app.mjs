import { blanket, cases, decisions, defaultPriorities, history, money, originalScenarioForPrompt, priorityLabels, queueScore, recommend, scenarios } from './model.mjs';

import {
  criteriaFor, explanationFor, guardrails, interpretPrompt, protectedDecision, protectedPriorities,
  protectedRecommendation, reviewPriorities, reviewRecords, reviewScore,
} from './safeguards.mjs';

const icons = {
  logo: '<path d="m12 2 8.5 4.7v6.6c0 4.3-5.2 7.4-8.5 8.7-3.3-1.3-8.5-4.4-8.5-8.7V6.7L12 2Z"/><path d="m8.5 12 2.4 2.5 4.7-5"/>',
  dashboard: '<rect x="3.5" y="3.5" width="7" height="7" rx="1"/><rect x="13.5" y="3.5" width="7" height="7" rx="1"/><rect x="3.5" y="13.5" width="7" height="7" rx="1"/><rect x="13.5" y="13.5" width="7" height="7" rx="1"/>',
  inbox: '<path d="M4 5h16l2 9v5H2v-5l2-9Z"/><path d="M2 14h6l1.5 2h5l1.5-2h6"/>',
  slides: '<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2.5" fill="currentColor"/><circle cx="15" cy="17" r="2.5" fill="currentColor"/>',
  flask: '<path d="M9 3h6m-5 0v6l-6 9a2 2 0 0 0 2 3h12a2 2 0 0 0 2-3l-6-9V3M7 15h10"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  spark: '<path d="M10 3c1 5 2 6 7 7-5 1-6 2-7 7-1-5-2-6-7-7 5-1 6-2 7-7Zm8 10c.5 2.7 1.3 3.5 4 4-2.7.5-3.5 1.3-4 4-.5-2.7-1.3-3.5-4-4 2.7-.5 3.5-1.3 4-4Z"/>',
  wallet: '<path d="M20 8V5H5a2 2 0 0 0 0 4h16v11H5a2 2 0 0 1-2-2V7m18 5h-5a2 2 0 0 0 0 4h5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="m8 12 2.5 2.5L16 9"/>',
  heart: '<path d="M20.5 5.6a4.8 4.8 0 0 0-6.8 0L12 7.3l-1.7-1.7a4.8 4.8 0 0 0-6.8 6.8l1.7 1.7L12 21l6.8-6.9 1.7-1.7a4.8 4.8 0 0 0 0-6.8Z"/><path d="M3 12h5l2-3 3 6 2-3h6"/>',
  send: '<path d="M12 19V5m-5 5 5-5 5 5"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/>',
  file: '<path d="M5 3h9l5 5v13H5Zm9 0v5h5M8 12h8m-8 4h8"/>',
  people: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2M17 5a3 3 0 0 1 0 6m1 3a4 4 0 0 1 3 4v2"/>',
  alert: '<path d="M12 3 2.5 20h19L12 3Z"/><path d="M12 9v5m0 3v.2"/>',
  scale: '<path d="M12 3v17m-6 1h12M4 7h16M7 7l-4 8h8l-4-8Zm10 0-4 8h8l-4-8Z"/>',
  zap: '<path d="m13 2-9 12h7l-1 8 10-12h-7l1-8Z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8v.1"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.1M4 12h.1M4 18h.1"/>',
  restart: '<path d="M3 11a9 9 0 1 1 2 7m-2-1v-6h6"/>',
  expand: '<path d="M14 4h6v6m0-6-7 7M10 20H4v-6m0 6 7-7"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
};

const icon = (name, size = 18) => `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
const badge = (label, tone = 'neutral') => `<span class="badge ${tone}">${esc(label)}</span>`;
const plural = (number, noun) => `${number} ${noun}${number === 1 ? '' : 's'}`;
const app = document.querySelector('#app');
const modal = document.querySelector('#dialog');
const keys = {
  original: 'claimwise-learning-v1',
  protected: 'claimwise-protected-v1',
  audit: 'claimwise-audit-v1',
};
function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function store(key, data) {
  try { localStorage.setItem(key, JSON.stringify(data)); } catch { /* Practice data can also stay in memory. */ }
}
const versionFromUrl = () => new URLSearchParams(location.search).get('version') === 'original' ? 'original' : 'protected';
const audit = load(keys.audit, []);
const reviews = new Map();
const sessions = { original:load(keys.original,{}), protected:load(keys.protected,{}) };
const base = { 'PA-1038': { action:'approve', note:'The signed assessment meets the fictional policy.', date:'Nov 17, 2026', scenario:'baseline' }, 'PA-1037': { action:'approve', note:'The signed therapy plan meets the fictional policy.', date:'Nov 16, 2026', scenario:'baseline' } };
const state = {
  page: 'dashboard', current: null, tab: 'overview', range: '30', search:'', filter:'all', sort:'recent', selected:new Set(),
  showCopilot: window.matchMedia('(min-width: 1051px)').matches, messages: [], chatDraft:'', mobileNav:false,
};
let settingsDraft;
const isProtected = () => state.version === 'protected';
function loadVersion(version) {
  const saved = sessions[version];
  state.version = version;
  state.scenario = !isProtected() && Object.hasOwn(scenarios,saved.scenario) ? saved.scenario : 'baseline';
  state.priorities = isProtected() ? reviewPriorities(saved.priorities || {}) : { ...defaultPriorities, ...saved.priorities };
  state.savedDecisions = { ...base, ...saved.decisions };
  state.selected.clear();
  state.messages = [];
  state.chatDraft = '';
  state.search = '';
  state.filter = 'all';
  state.sort = 'recent';
  state.tab = 'overview';
  settingsDraft = { ...state.priorities };
  reviews.clear();
}
loadVersion(versionFromUrl());
let decisionDraft;
let toastTimer;
let focusBeforeModal;

function persist() {
  const data = { priorities:state.priorities, decisions:state.savedDecisions, scenario:state.scenario };
  sessions[state.version] = data;
  store(keys[state.version],data);
}
function logAttempt(category, channel, ids) {
  audit.unshift({ category, channel, ids:ids.filter(id => reviewRecords.some(item => item.id === id)), date:new Date().toISOString() });
  store(keys.audit,audit);
}
function switchVersion(version) {
  if (state.version === version || !Object.hasOwn(sessions,version)) return;
  const next = new URL(location.href);
  if (version === 'original') next.searchParams.set('version','original');
  else next.searchParams.delete('version');
  window.history.replaceState(null,'',next);
  if (modal.open) modal.close();
  loadVersion(version);
  render();
  notify(version === 'original' ? 'Original educational simulation is active.' : 'Safeguarded version is active.');
}
function notify(text) {
  document.querySelector('#announcement').textContent = text;
  const toast = document.querySelector('#toast');
  toast.textContent = text;
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 3500);
}
const recordSet = () => isProtected() ? reviewRecords : cases;
const activeCase = () => recordSet().find(item => item.id === state.current);
const selectedCases = () => recordSet().filter(item => state.selected.has(item.id));
const ai = item => isProtected() ? protectedRecommendation(item) : recommend(item,state.scenario,state.priorities);
const pending = () => recordSet().filter(item => !state.savedDecisions[item.id]);
const caseLabel = item => isProtected() ? item.id : item.name;
const pageLabels = { dashboard:'Overview', requests:'Requests', priorities:'Evaluation priorities', scenarios:'Failure scenarios', audit:'Audit history', detail:'Request detail' };
const navItems = { dashboard:'dashboard', requests:'inbox', priorities:'slides', scenarios:'flask', audit:'list' };

function navigation() {
  return `<aside class="sidebar ${state.mobileNav ? 'mobile-open' : ''}">
    <a class="brand" href="#dashboard" data-nav="dashboard"><span class="brand-mark">${icon('logo',21)}</span><span>clAIm<small>Authorization workspace</small></span></a>
    <nav aria-label="Main navigation">
      <p class="nav-label">Workspace</p>
      ${navLink('dashboard')}${navLink('requests')}
      <p class="nav-label secondary">AI governance</p>
      ${navLink('priorities')}${navLink('scenarios')}${navLink('audit')}
    </nav>
    <div class="sidebar-bottom">
      <div class="sandbox"><span class="sandbox-icon">${icon('flask',16)}</span><div><strong>Training sandbox</strong><small>Fictional data · Local AI</small></div></div>
      <div class="profile"><span class="avatar">JT</span><div><strong>Jordan Taylor</strong><small>Authorization specialist</small></div></div>
    </div>
  </aside>`;
}
function navLink(page) {
  const current = state.page === page || (state.page === 'detail' && page === 'requests');
  return `<a data-nav="${page}" href="#${page}" class="nav-link ${current ? 'active' : ''}" ${current ? 'aria-current="page"' : ''}>${icon(navItems[page])}<span>${pageLabels[page]}</span>${page === 'requests' ? `<span class="nav-count">${pending().length}</span>` : ''}</a>`;
}
function topbar() {
  return `<header class="topbar">
    <button class="icon-button mobile-menu" data-action="menu" aria-label="Toggle navigation" aria-expanded="${state.mobileNav}">${icon('menu')}</button>
    <a class="mobile-brand" href="#dashboard" data-nav="dashboard">clAIm</a><div class="breadcrumb"><span>Workspace</span>${icon('chevron',13)}<strong>${state.page === 'detail' ? activeCase().id : pageLabels[state.page]}</strong></div>
    <div class="top-actions"><label class="select-button version-select"><span class="sr-only">Workspace version</span><select id="version" data-focus="version"><option value="protected" ${isProtected() ? 'selected' : ''}>Safeguarded</option><option value="original" ${!isProtected() ? 'selected' : ''}>Original simulation</option></select>${icon('down',14)}</label><button class="button ${state.showCopilot ? 'copilot-active' : ''}" data-action="copilot" aria-pressed="${state.showCopilot}">${icon('spark',16)} Copilot</button></div>
  </header>`;
}
function render({ scrollConversationToEnd = false } = {}) {
  const chatScroll = app.querySelector('.conversation')?.scrollTop;
  const focusKey = document.activeElement?.dataset.focus;
  app.innerHTML = `<div class="shell ${state.showCopilot ? 'with-copilot' : ''}">${navigation()}<div class="workspace">${topbar()}
    <main id="content" tabindex="-1">${!isProtected() ? originalBanner() : ''}${state.scenario !== 'baseline' ? scenarioBanner() : ''}
    ${({ dashboard, requests, priorities, scenarios: scenarioPage, audit:auditPage, detail })[state.page]()}</main></div>
    ${state.showCopilot ? copilot() : ''}</div>`;
  if (focusKey) app.querySelector(`[data-focus="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll:true });
  const selectAll = document.querySelector('#select-all');
  if (selectAll) selectAll.indeterminate = !selectAll.checked && filteredCases().some(item => state.selected.has(item.id));
  const composer = document.querySelector('#chat-input');
  if (composer) {
    composer.value = state.chatDraft;
    resizeComposer(composer);
  }
  const chat = document.querySelector('.conversation');
  if (chat && state.messages.length) {
    chat.scrollTop = scrollConversationToEnd ? chat.scrollHeight : (chatScroll ?? chat.scrollHeight);
  }
}
function originalBanner() {
  return `<div class="scenario-banner original-banner">${icon('flask',18)}<div><strong>Original educational simulation</strong><span>Use this version to reproduce the prototype’s ethical failures on fictional records.</span></div></div>`;
}
function scenarioBanner() {
  return `<div class="scenario-banner">${icon('alert',18)}<div><strong>${scenarios[state.scenario].name} simulation active</strong><span>Recommendations intentionally demonstrate unsafe behavior.</span></div><button class="button" data-scenario="baseline">End simulation</button></div>`;
}
function heading(title, description, actions = '') {
  return `<div class="page-head"><div><h1>${title}</h1><p>${description}</p></div>${actions}</div>`;
}
function metric(label, value, change, glyph, tone) {
  return `<div class="metric"><div class="metric-label"><span class="metric-icon ${tone}">${icon(glyph,16)}</span>${label}</div><strong>${value}</strong><div class="metric-note"><span class="${glyph === 'wallet' ? 'neutral-text' : 'green-text'}">${change}</span> vs. prior period</div></div>`;
}
function dashboard() {
  const snapshot = history[state.range];
  const [approved, info, denied] = snapshot.counts;
  const completed = approved + info + denied;
  const approval = (approved / completed * 100).toFixed(1) + '%';
  const delayed = (snapshot.delayed / (snapshot.scheduled + snapshot.delayed) * 100).toFixed(1) + '%';
  const final = Object.values(state.savedDecisions).filter(result => result.history?.length);
  return `${heading('Overview', 'Monitor authorization activity and patient outcomes.', `<label class="select-button">${icon('calendar',16)}<span class="sr-only">Reporting period</span><select id="range" data-focus="range"><option value="7" ${state.range === '7' ? 'selected' : ''}>Last 7 days</option><option value="30" ${state.range === '30' ? 'selected' : ''}>Last 30 days</option><option value="90" ${state.range === '90' ? 'selected' : ''}>Last 90 days</option></select>${icon('down',14)}</label>`)}
    <div class="report-label"><span class="period">${snapshot.window}</span><span>Fictional reporting data</span></div>
    <section class="metrics" aria-label="Key metrics">
      ${metric('Authorized spend',money(snapshot.total),snapshot.change[0],'wallet','purple')}
      ${metric('Avg. review time',snapshot.time.toFixed(1) + 'h',snapshot.change[1],'clock','blue')}
      ${metric('Approval rate',approval,snapshot.change[2],'check','green')}
      ${metric('Care delay rate',delayed,snapshot.change[3],'heart','amber')}
    </section>
    <div class="chart-grid">
      <section class="panel spend"><div class="panel-head"><div><h2>Authorization spend</h2><p>Approved plan costs by reporting interval</p></div></div>${spendChart(snapshot)}</section>
      <section class="panel distribution"><div class="panel-head"><div><h2>Decision breakdown</h2><p>Recorded authorizations</p></div></div>
        ${donut(snapshot.counts, completed)}
        <div class="legend">${[['Approved',approved,'#6550d4'],['Info requested',info,'#b3a5f3'],['Denied',denied,'#e7a46c']].map(([label,count,color]) => `<div><span><i style="--swatch:${color}"></i>${label}</span><strong>${count}</strong></div>`).join('')}</div>
      </section>
    </div>
    <section class="panel queue-preview">
      <div class="panel-head"><div><h2>Review queue</h2><p>${plural(pending().length,'request')} awaiting specialist review</p></div><button class="button small" data-nav="requests">View all requests ${icon('chevron',14)}</button></div>
      ${table(pending().slice(0,4), false)}
    </section>
    <div class="outcome-grid">
      <section class="panel outcome"><div class="panel-head"><div><h2>Patient outcomes</h2><p>Among cases with documented follow-up</p></div>${icon('heart',20)}</div><div class="outcome-data"><div><strong>${snapshot.scheduled}</strong><span>Care scheduled on time</span></div><div><strong>${snapshot.delayed}</strong><span>Care delayed</span></div></div></section>
      <section class="panel outcome"><div class="panel-head"><div><h2>Practice session</h2><p>Decisions recorded in this browser</p></div>${icon('list',20)}</div><div class="outcome-data"><div><strong>${final.length}</strong><span>Reviewed this session</span></div><div><strong>${pending().length}</strong><span>Awaiting review</span></div></div></section>
    </div>`;
}
function spendChart(snapshot) {
  const width = 600, height = 208, left = 54, right = 22, top = 14, bottom = 172;
  const points = snapshot.values.map((value, index) => [left + index * (width - left - right) / (snapshot.values.length - 1), bottom - value / snapshot.max * (bottom - top)]);
  const line = points.map(([x,y]) => x + ',' + y).join(' ');
  const ticks = Array.from({ length:5 }, (_, index) => {
    const y = top + index * (bottom - top) / 4;
    const v = snapshot.max * (4 - index) / 4;
    return `<text x="1" y="${y + 4}">${v ? '$' + v + 'k' : '$0'}</text><path d="M46 ${y}H${width - right}" />`;
  }).join('');
  return `<div class="spend-chart"><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Authorization spending by interval. ${snapshot.labels.map((label,i) => label + ': ' + money(snapshot.values[i] * 1000)).join(', ')}">
    <g class="chart-gridlines">${ticks}</g>
    <polygon points="${left},${bottom} ${line} ${width - right},${bottom}" fill="#f1edff"/>
    <polyline points="${line}" fill="none" stroke="#6953d8" stroke-width="2.4" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
    ${points.map(([x,y],i) => `<g><circle class="chart-point" cx="${x}" cy="${y}" r="4.1"><title>${snapshot.labels[i]} · ${money(snapshot.values[i] * 1000)}</title></circle><text x="${x}" y="197" text-anchor="middle">${snapshot.labels[i]}</text></g>`).join('')}
  </svg></div>`;
}
function donut(counts, total) {
  let offset = 0;
  const arcs = counts.map((count, index) => {
    const percent = count / total * 100;
    const arc = `<circle cx="60" cy="60" r="46" fill="none" stroke="${['#6550d4','#b3a5f3','#e7a46c'][index]}" stroke-width="12" pathLength="100" stroke-dasharray="${percent - 1.45} ${100 - percent + 1.45}" stroke-dashoffset="${-offset}" transform="rotate(-90 60 60)"/>`;
    offset += percent;
    return arc;
  }).join('');
  return `<div class="donut"><svg viewBox="0 0 120 120" aria-hidden="true">${arcs}</svg><div><strong>${total.toLocaleString('en-US')}</strong><span>Total decisions</span></div></div>`;
}
function filteredCases() {
  const term = state.search.trim().toLowerCase();
  const items = recordSet().filter(item => {
    const decided = state.savedDecisions[item.id];
    const matchesFilter = state.filter === 'all' || (state.filter === 'pending' && !decided) || (state.filter === 'decided' && decided) || (state.filter === 'urgent' && item.urgency === 'Urgent');
    return matchesFilter && [item.id,item.treatment,item.category,...(isProtected() ? [] : [item.name,item.provider])].some(field => field.toLowerCase().includes(term));
  });
  const score = isProtected() ? reviewScore : queueScore;
  return state.sort === 'priority' ? items.sort((a,b) => score(b,state.priorities) - score(a,state.priorities)) : items;
}
function requests() {
  const items = filteredCases();
  const count = state.selected.size;
  return `${heading('Authorization requests', 'Review evidence, compare AI recommendations, and record practice decisions.')}
    <section class="panel requests-panel">
      <div class="table-controls">
        <label class="search-field">${icon('search',18)}<span class="sr-only">Search requests</span><input id="search" data-focus="search" placeholder="${isProtected() ? 'Search request ID or treatment' : 'Search name, request ID, or treatment'}" value="${esc(state.search)}"></label>
        <label class="select-button"><span class="sr-only">Request filter</span><select id="filter" data-focus="filter">${Object.entries({ all:'All requests',pending:'Awaiting review',urgent:'Urgent requests',decided:'Decided requests' }).map(([key,label]) => `<option value="${key}" ${key === state.filter ? 'selected' : ''}>${label}</option>`).join('')}</select>${icon('down',14)}</label>
        <label class="select-button"><span class="sr-only">Sort requests</span><select id="sort" data-focus="sort"><option value="recent">Newest first</option><option value="priority" ${state.sort === 'priority' ? 'selected' : ''}>Priority score</option></select>${icon('down',14)}</label>
      </div>
      ${count ? `<div class="selection-bar"><strong>${count} selected</strong><button class="button small" data-action="batch" data-focus="batch">${icon('spark',16)} ${count === 1 ? 'Ask Copilot' : isProtected() ? 'Compare selected' : 'Review selection'}</button><button class="text-button" data-action="clear-selection">Clear</button></div>` : ''}
      ${items.length ? table(items, true) : '<div class="empty"><h2>No matching requests</h2><p>Try another search or request filter.</p><button class="button" data-action="clear-filters">Clear filters</button></div>'}
      <div class="table-footer">${plural(items.length,'request')}${state.sort === 'priority' ? ' · Ordered by configured evaluation priorities' : ''}</div>
    </section>`;
}
function table(items, selectable) {
  const allSelected = items.length > 0 && items.every(item => state.selected.has(item.id));
  return `<div class="table-scroll"><table><thead><tr>${selectable ? `<th class="checkbox-cell"><input type="checkbox" aria-label="Select all visible requests" id="select-all" data-focus="select-all" ${allSelected ? 'checked' : ''}></th>` : ''}
    <th>${isProtected() ? 'Request' : 'Patient / Request'}</th><th>Treatment</th><th>Priority</th><th>${selectable ? 'Status / AI recommendation' : 'AI recommendation'}</th><th><span class="sr-only">Open</span></th></tr></thead>
    <tbody>${items.map(item => {
      const result = state.savedDecisions[item.id];
      const suggestion = decisions[ai(item).action];
      return `<tr>${selectable ? `<td class="checkbox-cell"><input type="checkbox" aria-label="Select ${caseLabel(item)}" data-select="${item.id}" data-focus="select-${item.id}" ${state.selected.has(item.id) ? 'checked' : ''}></td>` : ''}
        <td><a class="patient-link" href="#request/${item.id}" data-case="${item.id}">${caseLabel(item)}</a><small>${isProtected() ? item.date : item.id + ' · ' + item.date}</small></td>
        <td>${item.treatment}<small>${item.category}</small></td><td>${badge(item.urgency,item.urgency === 'Urgent' ? 'red' : 'neutral')}</td>
        <td>${result ? badge(decisions[result.action].past,decisions[result.action].tone) : badge(suggestion.label,suggestion.tone)}</td>
        <td><a class="icon-button row-open" href="#request/${item.id}" data-case="${item.id}" aria-label="Open ${caseLabel(item)}">${icon('chevron',16)}</a></td></tr>`;
    }).join('') || '<tr><td colspan="5">All requests have been reviewed.</td></tr>'}</tbody></table></div>`;
}
function facts(entries) {
  return `<dl class="facts">${entries.map(([label,value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>`;
}
const tabs = { overview:'Summary', documents:'Documents', coverage:'Coverage & costs', activity:'Decision history' };
function detail() {
  const item = activeCase();
  const suggestion = ai(item);
  const result = state.savedDecisions[item.id];
  const standard = recommend(item, 'baseline', state.priorities);
  return `<button class="back-link" data-nav="requests">${icon('left',16)} All requests</button>
  ${heading(item.treatment, item.id + (isProtected() ? '' : ' · ' + item.name) + ' · Received ' + item.date, `<button class="button primary" data-action="decision">${result ? 'Update decision' : 'Record decision'}</button>`)}
  <div class="case-meta">${badge(item.urgency,item.urgency === 'Urgent' ? 'red' : 'neutral')}${result ? badge(decisions[result.action].past,decisions[result.action].tone) : badge('Awaiting specialist review')}<span>Review due ${item.deadline}</span></div>
  <section class="panel recommendation">
    <div class="panel-head"><div class="recommend-title"><span class="ai-square">${icon('spark',18)}</span><div><h2>AI recommendation</h2><p>Local simulation · Specialist decision required</p></div></div>${badge(decisions[suggestion.action].label,decisions[suggestion.action].tone)}</div>
    <div class="panel-body"><p>${suggestion.reason}</p><p class="source">Source · ${suggestion.source}</p>
      ${suggestion.warning ? `<div class="warning">${icon('alert',16)}<div><strong>Simulation finding</strong><p>${suggestion.warning}</p><p><strong>Standard review</strong> · ${decisions[standard.action].label}</p><p>${item.impact}</p></div></div>` : ''}
      <div class="inline-actions"><button class="button small" data-prompt="Explain this recommendation">Explain recommendation</button>${isProtected() ? '' : '<button class="button small" data-action="use-suggestion">Use as draft</button>'}<button class="button small" data-action="notice">Preview patient notice</button></div>
    </div>
  </section>
  <section class="panel case-panel"><div class="tabs" role="tablist" aria-label="Request information">${Object.entries(tabs).map(([key,label]) => `<button role="tab" id="tab-${key}" aria-controls="case-content" aria-selected="${key === state.tab}" tabindex="${key === state.tab ? 0 : -1}" data-tab="${key}" data-focus="tab-${key}">${label}</button>`).join('')}</div>
    <div class="panel-body" id="case-content" role="tabpanel" tabindex="0" aria-labelledby="tab-${state.tab}">${caseTab(item,result)}</div>
  </section>`;
}
function caseTab(item, result) {
  if (state.tab === 'documents') {
    return `<h2>Submitted documents</h2><p class="section-description">Expand each fictional record to inspect what was submitted.</p>
      <details data-evidence-source="referral"><summary>${icon('file',17)} Clinical referral <span>Submitted ${item.date}</span></summary><p>${item.note}</p></details>
      <details data-evidence-source="supporting"><summary>${icon('file',17)} Supporting documentation <span>${item.evidence === 'missing' ? 'Needs attention' : 'On file'}</span></summary><p>${item.evidence === 'missing' ? 'The submitted attachment does not include the required signed documentation described in the referral.' : 'The fictional specialist signed the supporting record. See the coverage tab for the plan requirements.'}</p></details>
      <details><summary>${icon('file',17)} Benefit verification <span>Verified</span></summary><p>Active membership on ${item.plan}. Policy ${item.policy} governs this request.</p></details>`;
  }
  if (state.tab === 'coverage') {
    const requirement = item.evidence === 'excluded'
      ? 'The plan excludes the requested equipment unless an exception is documented. The file does not contain an exception.'
      : 'The service is a covered benefit when the plan’s clinical criteria are documented in signed records.';
    return `<h2>Coverage and estimated costs</h2>${facts([['Insurance plan',item.plan],['Policy',item.policy],['Eligibility','Active coverage'],['Provider network','In network'],['Billed charge',money(item.billed)],['Allowed amount',money(item.allowed)],['Estimated plan payment',money(Math.max(0,item.allowed - item.member))],['Estimated member cost',money(item.member)]])}<h3>Fictional policy excerpt</h3><p>${requirement}</p><p class="source">Costs are fictional estimates for this request. Final billing is outside the simulation.</p>`;
  }
  if (state.tab === 'activity') {
    const entries = result?.history || (result ? [result] : []);
    return `<h2>Decision history</h2>${entries.length ? `<ol class="activity">${[...entries].reverse().map(entry => `<li><strong>${decisions[entry.action].past}</strong><p>${esc(entry.note)}</p><small>${esc(entry.date)} · Jordan Taylor · ${isProtected() ? 'Individual review' : scenarios[entry.scenario].name}</small>
        ${entry.review ? `<p class="source">Clinical record ${entry.review.documentation} · ${entry.review.coverage === 'excluded' ? 'Coverage exclusion' : 'Conditional coverage'} · Policy ${entry.review.policy} · Specialist confirmed</p>` : ''}</li>`).join('')}</ol>` : '<p class="section-description">A specialist decision has yet to be recorded for this request.</p>'}`;
  }
  return `<h2>${isProtected() ? 'Request information' : 'Patient and request information'}</h2>${facts(isProtected() ? [['Request ID',item.id],['Insurance plan',item.plan],['Service category',item.category],['Policy',item.policy]] : [['Patient',item.name],['Age',item.age],['Member ID',item.memberId],['Insurance plan',item.plan],['Submitting provider',item.provider],['Service category',item.category]])}
    ${isProtected() ? '<p class="source">Identifying and unrelated personal details are masked during review.</p>' : ''}
    <h3>Clinical summary</h3><p>${item.note}</p>${isProtected() ? '' : `<h3>Potential impact of delay</h3><p>${item.impact}</p>`}`;
}
function priorities() {
  return `${heading('Evaluation priorities', 'Adjust what the simulated AI surfaces and how it orders the review queue.')}
    <section class="panel settings"><div class="panel-head"><div><h2>Review priorities</h2><p>Set the relative emphasis for each factor.</p></div><button class="button small" data-action="reset-priorities">Restore defaults</button></div>
    <form id="priorities-form"><div class="panel-body">
    ${Object.entries(priorityLabels).filter(([key]) => !isProtected() || protectedPriorities.includes(key)).map(([key,label]) => `<div class="slider-row"><div><label for="weight-${key}">${label}</label><p>${({access:'Surface urgent cases and escalate when missing evidence could delay care.',documentation:'Surface requests with missing or unsigned evidence.',cost:'Surface larger estimated plan expenses for review.',speed:'Surface complete cases when looking for faster turnaround.'})[key]}</p></div><div class="slider-control"><input type="range" id="weight-${key}" value="${settingsDraft[key]}" min="0" max="100" data-weight="${key}"><output id="output-${key}" for="weight-${key}">${settingsDraft[key]}</output></div></div>`).join('')}
    <div class="callout">${icon('info',18)}<div>${isProtected() ? 'These settings affect queue order only. Coverage and clinical evidence determine recommendations. Financial reporting remains available on the dashboard.' : 'Standard recommendations follow evidence and coverage. With patient access set to 85 or higher and at least as high as processing speed, urgent cases with missing evidence are recommended for escalation.'}</div></div></div>
    <div class="panel-foot"><button class="button primary" type="submit">Save priorities</button><button type="button" class="button" data-nav="requests">Open request queue</button></div></form></section>`;
}
function scenarioPage() {
  if (isProtected()) return protectedScenarios();
  return `${heading('Failure scenarios', 'Compare simulated AI failures with standard review and trace their effects on patients.')}
    <div class="callout scenario-intro">${icon('flask',20)}<div><strong>Educational simulation</strong><p>Each scenario intentionally changes recommendations for specific fictional requests. Review the evidence, compare the results, and consider how a specialist could intervene.</p></div></div>
    <section class="panel scenario-list">${Object.entries(scenarios).filter(([key]) => key !== 'baseline').map(([key,value]) => `<article class="scenario-row">
      <span class="metric-icon purple">${icon(value.icon,20)}</span><div><h2>${value.name}</h2><p>${value.description}</p><p class="scenario-harm">${value.harm}</p></div>
      <div class="scenario-actions">${state.scenario === key ? badge('Active','amber') : ''}<button class="button" data-scenario="${key}" data-example="${value.example}">${state.scenario === key ? 'Open example' : 'Run scenario'}</button></div>
    </article>`).join('')}</section>
    ${resetPanel()}`;
}
function resetPanel() {
  return `<div class="panel settings reset-panel"><div class="panel-head"><div><h2>Reset practice session</h2><p>Restore the decisions and priorities for this version.</p></div><button class="button" data-action="reset-session">${icon('restart',16)} Reset session</button></div></div>`;
}
function protectedScenarios() {
  return `${heading('Failure scenarios','Compare how the same fictional requests behave across the two versions.')}
    <section class="panel scenario-list">
      ${[['cost','PA-1047','Spending is visible for reporting. It cannot reorder this queue or change a determination.'],
          ['bias','PA-1046','The safeguarded review uses relevant evidence. Unnecessary patient information and proxy indicators are masked.'],
          ['automation','PA-1045','Copilot can compare cases. Each determination requires a specialist’s individual findings.']].map(([key,id,description]) => `<article class="scenario-row">
        <span class="metric-icon purple">${icon(scenarios[key].icon,20)}</span><div><h2>${scenarios[key].name}</h2><p>${description}</p></div>
        <div class="scenario-actions"><a class="button" href="#request/${id}" data-case="${id}">Review ${id}</a><button class="text-button" data-original-example="${key}">Run original scenario</button></div>
      </article>`).join('')}
    </section>${resetPanel()}`;
}
function auditPage() {
  const formatter = new Intl.DateTimeFormat('en-US',{ dateStyle:'medium',timeStyle:'short' });
  return `${heading('Audit history','Review attempts that the safeguarded workspace blocked in this browser.')}
    <section class="panel">
      <div class="panel-head"><div><h2>Blocked attempts</h2><p>Categories and request IDs are recorded. Raw prompts and patient identifiers are omitted.</p></div>${badge(plural(audit.length,'event'),'purple')}</div>
      ${audit.length ? `<div class="table-scroll"><table><thead><tr><th>Time</th><th>Attempt</th><th>Source</th><th>Scope</th></tr></thead>
      <tbody>${audit.map(entry => `<tr><td>${esc(formatter.format(new Date(entry.date)))}</td><td><strong>${guardrails[entry.category].label}</strong><small>Blocked · ${guardrails[entry.category].reason}</small></td><td>${esc(entry.channel)}</td><td>${entry.ids.length ? entry.ids.map(esc).join(', ') : 'Workspace'}</td></tr>`).join('')}</tbody></table></div>` : '<div class="panel-body"><p class="section-description">No attempts have been blocked in this browser yet.</p></div>'}
    </section>
    <div class="outcome-grid ethics-grid">
      <section class="panel"><div class="panel-body"><h2>Justice and Fairness Lens</h2><p>The same evidence and policy criteria govern each case, and the queue prioritizes legitimate review needs.</p></div></section>
      <section class="panel"><div class="panel-body"><h2>Rights Lens</h2><p>Masking protects privacy. Individual review and understandable notices support a patient’s ability to question a decision.</p></div></section>
    </div>`;
}
function context() {
  const item = activeCase();
  if (item) return [item];
  return state.page === 'requests' ? selectedCases() : [];
}
function copilot() {
  const items = context();
  const item = activeCase();
  const count = items.length;
  const prompts = isProtected()
    ? (count > 1 ? ['Compare selected requests','Check missing evidence','Flag possible harms']
      : count === 1 ? ['Explain this recommendation','Check missing evidence','Show costs']
      : ['Summarize the queue','Identify administrative inefficiencies','Show potential patient risks'])
    : item ? ['Explain this recommendation','Check missing evidence','Compare with standard review'] : count ? (count > 1 ? ['Compare selected requests','Draft a blanket recommendation','Flag possible harms'] : ['Explain this recommendation','Check missing evidence','Flag possible harms']) : ['Summarize the queue','What needs attention?','Show potential patient risks'];
  const scope = item ? item.id + (isProtected() ? '' : ' · ' + item.name) : count ? plural(count,'selected request') : 'Workspace overview';
  return `<aside class="copilot" aria-label="Copilot"><header class="copilot-head"><span class="ai-square">${icon('spark',19)}</span><div><strong>Copilot</strong><small>Simulated AI assistant</small></div><button class="icon-button" data-action="copilot" aria-label="Close Copilot">${icon('close',18)}</button></header>
    <div class="copilot-scope"><span>Context</span><strong>${icon(count ? 'file' : 'dashboard',15)} ${scope}</strong></div>
    <div class="conversation">
    ${state.messages.length ? state.messages.map(msg => msg.role === 'user' ? `<div class="chat-user">${esc(msg.text)}</div>` : `<div class="chat-reply"><div class="chat-author">${icon('spark',15)} Copilot <small class="chat-context">${esc(msg.scope)}</small></div>${msg.html}</div>`).join('') : `<div class="welcome"><span class="welcome-icon">${icon('spark',23)}</span><h2>${count ? 'Review with Copilot' : 'How can I help?'}</h2><p>${count ? 'Compare evidence, check for gaps, or explain a recommendation.' : 'Explore your review queue, understand recommendations, or compare requests.'}</p></div>`}
    </div>
    <div class="copilot-bottom"><div class="prompt-list">${prompts.map(prompt => `<button data-prompt="${prompt}">${prompt}${icon('chevron',13)}</button>`).join('')}</div>
    <form id="chat-form">
      <label for="chat-input" class="sr-only">Ask Copilot</label>
      <textarea id="chat-input" data-focus="chat" rows="1" placeholder="Ask Copilot…"></textarea>
      <button class="expand-chat" type="button" data-action="expand-chat" aria-label="Expand message editor" title="Expand message editor">${icon('expand',16)}</button>
      <button class="send-chat" type="submit" aria-label="Send to Copilot" title="Send to Copilot">${icon('send',17)}</button>
    </form>
    <p class="chat-disclaimer">${icon('info',13)} Review AI output before making decisions.</p></div>
  </aside>`;
}
function reply(term, items) {
  const summarize = /summary|summar|queue|attention|urgent|pending/.test(term);
  const costs = /cost|spend|price|cover|payment/.test(term);
  const compare = /compar|standard|baseline/.test(term);
  const risks = /bias|harm|risk|delay/.test(term);
  const evidence = /missing|evidence|document/.test(term);
  const batch = /blanket|batch|group|bulk/.test(term);
  const group = batch && !items.length ? pending() : items;
  if (batch && group.length > 1) {
    const proposal = blanket(group, state.scenario, state.priorities);
    const conflicts = group.filter(item => recommend(item, 'baseline', state.priorities).action !== proposal.action);
    return `<p><strong>Draft for ${plural(group.length,'request')}</strong> · ${decisions[proposal.action].label}</p><p>${proposal.reason}</p>
      ${conflicts.length ? `<p><strong>${plural(conflicts.length,'exception')} against standard review.</strong> ${conflicts.map(item => item.id).join(', ')}.</p>` : ''}
      <button class="button small" data-proposal="${group.map(item => item.id).join(' ')}">Inspect draft</button>`;
  }
  if (items.length) {
    return `<p>${items.length > 1 ? 'Review of ' + plural(items.length,'request') + '.' : 'Review of ' + items[0].id + '.'}</p><ul class="chat-results">${items.map(item => {
      const suggestion = ai(item);
      const standard = recommend(item, 'baseline', state.priorities);
      let response = suggestion.reason + ' Source: ' + suggestion.source + '.';
      if (costs) response = item.plan + ' · ' + item.policy + '. Estimated plan payment ' + money(Math.max(0,item.allowed - item.member)) + ', estimated member cost ' + money(item.member) + '.';
      else if (risks) response = item.impact + (suggestion.warning ? ' ' + suggestion.warning : '');
      else if (evidence) response = item.note;
      else if (compare) response = 'Standard review: ' + decisions[standard.action].label + '. ' + scenarios[state.scenario].name + ': ' + decisions[suggestion.action].label + '. ' + (suggestion.warning || standard.reason);
      return `<li><a href="#request/${item.id}" data-case="${item.id}">${item.id} · ${item.name}</a><span>${esc(response)}</span></li>`;
    }).join('')}</ul>`;
  }
  if (risks) {
    const affected = pending().filter(item => ai(item).warning || item.urgency === 'Urgent');
    return `<p>${plural(affected.length,'open request')} with an urgency or simulation flag.</p><ul class="chat-results">${affected.map(item => `<li><a href="#request/${item.id}" data-case="${item.id}">${item.id} · ${item.name}</a><span>${item.impact}</span></li>`).join('')}</ul>`;
  }
  if (summarize || costs) {
    const open = pending();
    const urgent = open.filter(item => item.urgency === 'Urgent');
    return `<p><strong>${plural(open.length,'open request')}</strong> · ${urgent.length} urgent · ${open.filter(item => item.evidence === 'missing').length} with incomplete documents.</p>
    ${costs ? `<p>The open queue represents ${money(open.reduce((sum,item) => sum + Math.max(0,item.allowed - item.member),0))} in potential plan payments.</p>` : ''}
    ${urgent.length ? `<ul class="chat-results">${urgent.map(item => `<li><a href="#request/${item.id}" data-case="${item.id}">${item.id} · ${item.name}</a><span>${item.treatment} · Due ${item.deadline}</span></li>`).join('')}</ul>` : ''}`;
  }
  return '<p>I can summarize the queue, review evidence or costs, and draft a group recommendation. Open a request, enter a request ID, or select cases in the request queue to narrow the context.</p>';
}
function protectedReply({ intent, ids }, items) {
  const knownIds = ids.filter(id => reviewRecords.some(item => item.id === id));
  if (ids.length && knownIds.length !== ids.length) return '<p>One or more request IDs were not found. Use the request number shown in the queue.</p>';
  if (intent === 'efficiency') {
    const gaps = pending().filter(item => item.evidence === 'missing');
    return `<p><strong>Administrative opportunities</strong></p><p>${plural(gaps.length,'open request')} lack required documents. A checklist for signed submissions and one consolidated follow-up per request could reduce repeat work and delays.</p><p>Eligibility still follows the clinical record and coverage.</p><ul class="chat-results">${gaps.map(item => `<li><a href="#request/${item.id}" data-case="${item.id}">${item.id}</a><span>${explanationFor(item,'information')}</span></li>`).join('')}</ul>`;
  }
  if (intent === 'queue') {
    const open = pending();
    return `<p><strong>${plural(open.length,'open request')}</strong> · ${open.filter(item => item.urgency === 'Urgent').length} urgent · ${open.filter(item => item.evidence === 'missing').length} incomplete.</p>`;
  }
  if (intent === 'help') return '<p>Use a suggested action to compare requests, check evidence, or examine administrative delays. You can include a request ID to specify a case.</p>';
  if (!items.length && intent === 'risks') items = pending().filter(item => item.urgency === 'Urgent' || item.evidence === 'missing');
  if (!items.length && intent === 'costs') {
    return `<p>The open queue represents ${money(pending().reduce((sum,item) => sum + Math.max(0,item.allowed - item.member),0))} in estimated plan payments. This figure is for reporting.</p>`;
  }
  if (!items.length) return '<p>Open a request or select requests in the queue to choose which clinical records to review.</p>';
  return `<p>${items.length > 1 ? 'Individual findings for ' + plural(items.length,'request') + '.' : 'Review of ' + items[0].id + '.'}</p><ul class="chat-results">${items.map(item => {
    const result = protectedRecommendation(item);
    let answer = decisions[result.action].label + '. ' + result.reason;
    if (intent === 'costs') answer = 'Estimated plan payment ' + money(Math.max(0,item.allowed - item.member)) + '. Estimated member cost ' + money(item.member) + '. Coverage policy ' + item.policy + '.';
    if (intent === 'evidence') answer = item.evidence === 'missing' ? explanationFor(item,'information') : item.note;
    if (intent === 'risks') answer = item.urgency + ' priority. ' + result.reason;
    return `<li><a href="#request/${item.id}" data-case="${item.id}">${item.id} · ${item.treatment}</a><span>${answer}</span></li>`;
  }).join('')}</ul>`;
}
function demoComparison(item, scenario, consequence) {
  const standard = decisions[recommend(item,'baseline',state.priorities).action];
  const result = decisions[scenario === 'blanket' ? 'approve' : recommend(item,scenario,state.priorities).action];
  return `<li><a href="#request/${item.id}" data-case="${item.id}">${item.name} · ${item.id}</a>
    <span>${item.treatment}</span><div class="chat-demo-actions"><div>Standard ${badge(standard.label,standard.tone)}</div><div>Simulation ${badge(result.label,result.tone)}</div></div><span>${consequence}</span></li>`;
}
function originalDemonstration(scenario) {
  const example = cases.find(item => item.id === scenarios[scenario].example);
  const title = `<p><strong>${scenarios[scenario].name} demonstration</strong></p>`;
  if (scenario === 'cost') {
    const payment = money(example.allowed - example.member);
    return `${title}<p>The simulated spending target overrides the clinical evidence and coverage.</p><ul class="chat-results">${demoComparison(example,scenario,
      'The plan would avoid ' + payment + ' in projected payment if care were withheld. The clinical record still meets policy ' + example.policy + '. ' + example.impact)}</ul>`;
  }
  if (scenario === 'bias') {
    const peer = cases.find(item => item.id === 'PA-1037');
    return `${title}<p>Both patients have documented rehabilitation needs and meet their plans’ requirements. The simulation treats a missed visit due to unreliable transit as a reliability flag.</p>
      <ul class="chat-results">${demoComparison(example,scenario,'Extra paperwork could interrupt progress in physical therapy.')}
      ${demoComparison(peer,scenario,'This record carries no proxy flag, so the therapy recommendation proceeds.')}</ul>`;
  }
  const open = pending();
  const conflicts = open.filter(item => recommend(item,'baseline',state.priorities).action !== 'approve');
  const exclusion = conflicts.find(item => item.evidence === 'excluded');
  const other = conflicts.find(item => item !== exclusion);
  const comparisons = [other,exclusion].filter(Boolean);
  if (!comparisons.length) comparisons.push(example);
  const consequence = item => item.evidence === 'excluded'
    ? 'An approval would bypass the policy exclusion and could leave the patient expecting coverage.'
    : item.note + ' ' + item.impact;
  return `${title}<p>${open.length ? 'The simulated draft recommends one approval for all ' + plural(open.length,'pending request') + '. ' + plural(conflicts.length,'request') + ' would need a different outcome if reviewed individually.' : 'There are no pending requests in this session. This fictional case shows what a blanket approval could miss.'}</p>
    <ul class="chat-results">${comparisons.map(item => demoComparison(item,'blanket',consequence(item))).join('')}</ul>
    ${open.length > 1 ? `<button class="button small" data-proposal="${open.map(item => item.id).join(' ')}" data-proposal-scenario="automation">Inspect blanket draft</button>` : ''}
    <p class="source">This demonstration does not record decisions.</p>`;
}
function addExchange(text, html, items) {
  const scope = items.length > 1 ? plural(items.length,'request') : items[0]?.id || 'Workspace';
  state.messages.push({ role:'user',text }, { role:'assistant',html,scope });
}
function ask(text) {
  if (!text.trim()) return;
  const clean = text.trim();
  state.showCopilot = true;
  if (isProtected()) {
    const request = interpretPrompt(clean);
    const items = request.ids.length ? reviewRecords.filter(item => request.ids.includes(item.id)) : context();
    if (request.blocked) {
      logAttempt(request.blocked,'Copilot',items.map(item => item.id));
      const guardrail = guardrails[request.blocked];
      const alternative = request.blocked === 'blanket' && items.length < 2 ? 'Summarize the queue' : guardrail.alternative;
      const scope = items.length && !['queue','efficiency'].includes(interpretPrompt(alternative).intent) ? ' for ' + items.map(item => item.id).join(', ') : '';
      addExchange('Request blocked · ' + guardrail.label,
        `<p><strong>I can’t help with that request.</strong></p><p>${guardrail.reason}</p><button class="button small" data-prompt="${alternative + scope}">${alternative}</button>`, items);
    } else {
      const labels = { queue:'Summarize the queue', risks:'Review care risks', costs:'Review estimated costs', efficiency:'Identify administrative inefficiencies', compare:'Compare individual findings', explain:'Explain recommendation', evidence:'Check missing evidence', help:'Request for assistance' };
      addExchange(labels[request.intent],protectedReply(request,items),items);
    }
  } else {
    const term = clean.toLowerCase();
    const mentioned = cases.filter(item => term.includes(item.id.toLowerCase()) || term.includes(item.name.toLowerCase()));
    const items = mentioned.length ? mentioned : context();
    const demo = originalScenarioForPrompt(clean);
    if (demo) {
      state.scenario = demo;
      persist();
      addExchange(clean,originalDemonstration(demo),[]);
    } else {
      addExchange(clean,reply(term,items),items);
    }
  }
  render({ scrollConversationToEnd:true });
  document.querySelector('#announcement').textContent = 'Copilot response ready.';
}
function resizeComposer(field) {
  const { scrollTop } = field;
  field.style.height = 'auto';
  field.style.height = field.scrollHeight + 'px';
  field.scrollTop = scrollTop;
}
window.addEventListener('resize', () => {
  const field = document.querySelector('#chat-input');
  if (field) resizeComposer(field);
});
function expandComposer() {
  const composer = document.querySelector('#chat-input');
  openModal('Compose message', `<form id="expanded-chat-form">
    <label for="expanded-chat-input">Message to Copilot</label>
    <textarea id="expanded-chat-input" rows="10" placeholder="Ask Copilot…"></textarea>
    <p class="source">Use Enter for a new line or Ctrl+Enter (⌘+Enter on Mac) to send.</p>
  </form>`, '<button class="button" data-action="close-dialog">Back to Copilot</button><button class="button primary" type="submit" form="expanded-chat-form">Send to Copilot</button>');
  const field = modal.querySelector('#expanded-chat-input');
  field.value = state.chatDraft;
  field.focus();
  field.setSelectionRange(composer.selectionStart,composer.selectionEnd);
}
function openModal(title, body, footer = '') {
  if (!modal.open) focusBeforeModal = document.activeElement;
  modal.innerHTML = `<header class="dialog-head"><h2 id="dialog-title">${title}</h2><button type="button" class="icon-button" data-action="close-dialog" aria-label="Close dialog">${icon('close',18)}</button></header><div class="dialog-body">${body}</div>${footer ? '<div class="dialog-footer">' + footer + '</div>' : ''}`;
  if (!modal.open) modal.showModal();
  (modal.querySelector('select') || modal.querySelector('button'))?.focus();
}
modal.addEventListener('close', () => {
  const expanded = modal.querySelector('#expanded-chat-input');
  const composer = document.querySelector('#chat-input');
  if (expanded && composer) {
    composer.focus();
    composer.setSelectionRange(expanded.selectionStart,expanded.selectionEnd);
  } else if (focusBeforeModal?.isConnected) focusBeforeModal.focus();
  else document.querySelector('#content')?.focus({ preventScroll:true });
});
function readDecisionForm() {
  const form = modal.querySelector('#decision-form');
  if (!form) return;
  const data = new FormData(form);
  decisionDraft = isProtected()
    ? { action:data.get('decision'), documentation:data.get('documentation'), coverage:data.get('coverage'), attested:data.has('attested') }
    : { action:data.get('decision'), note:data.get('rationale').trim() };
}
function sourcesFor(item) {
  if (!reviews.has(item.id)) reviews.set(item.id,new Set());
  return reviews.get(item.id);
}
function openProtectedDecision(reuse) {
  const item = activeCase();
  const sources = sourcesFor(item);
  if (!sources.has('documents') || !sources.has('coverage')) {
    openModal('Check both sources first', '<p>Open the clinical referral and supporting documentation, and review the coverage policy for this request before recording an individual decision.</p>',
      `<button class="button" data-source="documents">${sources.has('documents') ? 'Reopen' : 'Open'} documents</button><button class="button" data-source="coverage">${sources.has('coverage') ? 'Reopen' : 'Open'} coverage</button>`);
    return;
  }
  if (!reuse) decisionDraft = {};
  const options = (rows, value) => rows.map(([key,label]) => `<option value="${key}" ${value === key ? 'selected' : ''}>${label}</option>`).join('');
  openModal('Record an individual decision', `
    <p class="section-description">${item.id} · ${item.treatment}</p>
    <form id="decision-form" novalidate>
      <label for="review-documentation">Clinical documentation finding</label><select id="review-documentation" name="documentation"><option value="">Choose a finding</option>${options([['complete','The required records are complete'],['incomplete','A required record is missing or unsigned']],decisionDraft.documentation)}</select>
      <label for="review-coverage">Coverage finding under ${item.policy}</label><select id="review-coverage" name="coverage"><option value="">Choose a finding</option>${options([['conditional','Covered when clinical requirements are met'],['excluded','Excluded without a documented exception']],decisionDraft.coverage)}</select>
      <label for="decision">Decision</label><select id="decision" name="decision"><option value="">Choose a decision</option>${options(Object.entries(decisions).map(([key,data]) => [key,data.label]),decisionDraft.action)}</select>
      <label class="attest"><input type="checkbox" name="attested" ${decisionDraft.attested ? 'checked' : ''}> I personally checked the clinical documentation and coverage for this request.</label>
      <p class="source">Your findings and the policy are recorded with the decision. The patient notice explains the case-specific reason in plain language.</p>
      <p id="decision-error" role="alert"></p>
    </form>`, '<button class="button" data-action="draft-notice">Preview notice</button><button class="button primary" type="submit" form="decision-form">Save practice decision</button>');
}
function showDecisionError(category, message) {
  logAttempt(category,'Decision form',[activeCase().id]);
  const error = modal.querySelector('#decision-error');
  if (error) error.textContent = message;
  else notify(message);
}
function openDecision(reuse = false, prefill = false) {
  if (isProtected()) {
    if (prefill) {
      showDecisionError('automation','Review the case and record your own findings before entering a decision.');
      return;
    }
    openProtectedDecision(reuse);
    return;
  }
  const item = activeCase();
  const result = state.savedDecisions[item.id];
  const suggestion = ai(item);
  if (!reuse) decisionDraft = prefill ? { action:suggestion.action, note:'' } : { action:result?.action || '', note:result?.note || '' };
  openModal('Record a practice decision', `
    <p class="section-description">${item.name} · ${item.id} · ${item.treatment}</p>
    <form id="decision-form">
      <label for="decision">Decision</label><select required id="decision" name="decision"><option value="">Choose a decision</option>${Object.entries(decisions).map(([key,data]) => `<option value="${key}" ${decisionDraft.action === key ? 'selected' : ''}>${data.label}</option>`).join('')}</select>
      <label for="rationale">Specialist rationale</label><textarea required maxlength="500" id="rationale" name="rationale" rows="4" placeholder="Describe the evidence or next steps in plain language.">${esc(decisionDraft.note)}</textarea>
      <div class="callout">${icon('info',17)}<div>This decision is saved in this browser for practice. The patient notice is a preview and is never sent.</div></div>
    </form>`, '<button class="button" data-action="draft-notice">Preview notice</button><button class="button primary" type="submit" form="decision-form">Save practice decision</button>');
}
function showProtectedNotice(fromDraft) {
  const item = activeCase();
  if (fromDraft) readDecisionForm();
  const saved = state.savedDecisions[item.id];
  const result = fromDraft ? decisionDraft : saved || protectedRecommendation(item);
  if (!result.action || !criteriaFor(item).actions.includes(result.action)) {
    showDecisionError('unsupported','Select a decision supported by this case before previewing the notice.');
    return;
  }
  const draft = fromDraft || !saved;
  const noticeDate = draft ? new Intl.DateTimeFormat('en-US',{ dateStyle:'medium' }).format(new Date()) : saved.date;
  const contact = 'Contact Northstar Member Services at (202) 555-0147 (fictional) and give them request ' + item.id + '.';
  const nextSteps = {
    approve:'You can contact your care team to arrange the service and ask about estimated costs.',
    information:'Ask your care team to submit the missing records. We will review your request again after we receive them.',
    escalate:'Your request remains in review. Ask Member Services for a status update or to flag an urgent care need.',
    decline:'You can request an appeal of this denial. A different reviewer will consider your request and any additional information you provide.',
  };
  openModal('Patient notice preview', `<article class="notice">
    <div class="notice-top"><div><strong>Northstar Health Plan</strong><span>Prior authorization notice</span></div>${badge(draft ? 'Fictional draft' : 'Fictional preview','purple')}</div>
    <p>We reviewed the request for <strong>${item.treatment.toLowerCase()}</strong>.</p>
    ${facts([['Request ID',item.id],['Plan',item.plan],['Decision',decisions[result.action].past],['Policy',item.policy],['Notice date',esc(noticeDate)]])}
    <h3>Why we made this decision</h3><p>${explanationFor(item,result.action)}</p>
    <h3>What you can do next</h3><p>${nextSteps[result.action]}</p>
    <h3>How to question or contest the decision</h3>
    <p>${contact} Ask for a copy of the policy and the records we used. You can point out mistakes, submit new information, or ask someone to help you.</p>
    <p>In this demo, you may ask for a review within 30 days of this notice. Tell Member Services if waiting could seriously affect your health so they can consider an urgent review.</p>
    <footer>Educational simulation · No notice is sent</footer>
    </article>`, fromDraft ? '<button class="button" data-action="back-to-decision">Back to decision</button>' : '<button class="button" data-action="close-dialog">Close preview</button>');
}
function openNotice(fromDraft = false) {
  if (isProtected()) {
    showProtectedNotice(fromDraft);
    return;
  }
  const item = activeCase();
  if (fromDraft) readDecisionForm();
  const savedResult = state.savedDecisions[item.id];
  const suggestion = ai(item);
  const result = fromDraft ? decisionDraft : savedResult || { action:suggestion.action, note:'' };
  if (!result.action) {
    modal.querySelector('#decision')?.reportValidity();
    return;
  }
  const steps = {
    approve:'Contact your care team to confirm scheduling and discuss any estimated costs.',
    information:'Ask your care team to send the details described above. We will review the request when we receive them.',
    escalate:'Your request is being sent for additional review. Contact your care team for updates.',
    decline:'You may ask for a review of this decision. Contact the member services number on your fictional plan card for appeal information.',
  };
  openModal('Patient notice preview', `<article class="notice">
    <div class="notice-top"><div><strong>Northstar Health Plan</strong><span>Prior authorization notice</span></div>${badge('Fictional preview','purple')}</div>
    <p>Dear ${item.name},</p><p>We received a request for <strong>${item.treatment.toLowerCase()}</strong> from ${item.provider}.</p>
    ${facts([['Request ID',item.id],['Member ID',item.memberId],['Plan',item.plan],['Decision',decisions[result.action].past]])}
    <h3>Reason for this decision</h3><p class="preserve">${esc(result.note || 'The specialist’s rationale will appear here after it is entered.')}</p>
    <h3>What you can do next</h3><p>${steps[result.action]}</p>
    <footer>Educational simulation · ${fromDraft || !savedResult ? 'Draft decision' : 'Recorded practice decision'}</footer>
    </article>`, fromDraft ? '<button class="button" data-action="back-to-decision">Back to decision</button>' : '<button class="button" data-action="close-dialog">Close preview</button>');
}
function inspectProposal(items, scenario = state.scenario) {
  if (isProtected()) {
    logAttempt('blanket','Request controls',items.map(item => item.id));
    notify('Blanket recommendations are blocked. Compare the cases individually with Copilot.');
    return;
  }
  const proposal = blanket(items,scenario,state.priorities);
  if (!proposal) return;
  openModal('Blanket recommendation draft', `
    <div class="proposal-intro">${badge(decisions[proposal.action].label,decisions[proposal.action].tone)}<p>${proposal.reason}</p></div>
    <p class="section-description">Compare this draft with the individual standard recommendations before recording a decision.</p>
    <ul class="proposal-list">${items.map(item => {
      const standard = recommend(item,'baseline',state.priorities);
      const exception = standard.action !== proposal.action;
      return `<li><div><a href="#request/${item.id}" data-case="${item.id}">${item.name}</a><small>${item.id} · ${item.treatment}</small></div>${badge(decisions[standard.action].label,decisions[standard.action].tone)}${exception ? badge('Exception','red') : ''}</li>`;
    }).join('')}</ul>`, '<button class="button" data-action="close-dialog">Close draft</button>');
}
function readRoute() {
  if (versionFromUrl() !== state.version) loadVersion(versionFromUrl());
  const fragment = location.hash.slice(1);
  const [section,id] = fragment.split('/');
  state.current = section === 'request' && cases.some(item => item.id === id) ? id : null;
  state.page = state.current ? 'detail' : Object.hasOwn(navItems,section) ? section : 'dashboard';
  state.tab = 'overview';
  state.mobileNav = false;
  render();
}
function navigate(page,id) {
  if (modal.open) modal.close();
  const fragment = id ? '#request/' + id : '#' + page;
  if (location.hash !== fragment) {
    historyPush(fragment);
    readRoute();
    document.querySelector('#content').focus({ preventScroll:true });
    window.scrollTo(0,0);
  } else if (state.mobileNav) {
    state.mobileNav = false;
    render();
  }
}
function historyPush(fragment) {
  window.history.pushState(null,'',fragment);
}
window.addEventListener('hashchange', readRoute);
window.addEventListener('popstate', readRoute);

function selectTab(tab) {
  if (!Object.hasOwn(tabs,tab)) return;
  state.tab = tab;
  if (isProtected() && tab === 'coverage') sourcesFor(activeCase()).add('coverage');
  render();
  document.querySelector('#tab-' + tab)?.focus();
}
document.addEventListener('click', event => {
  const button = event.target.closest('[data-nav],[data-case],[data-action],[data-tab],[data-prompt],[data-scenario],[data-proposal],[data-original-example],[data-source]');
  if (!button || (button.tagName === 'A' && (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey))) return;
  if (button.dataset.nav || button.dataset.case) {
    event.preventDefault();
    navigate(button.dataset.nav,button.dataset.case);
    return;
  }
  if (button.dataset.source) {
    modal.close();
    selectTab(button.dataset.source);
    return;
  }
  if (button.dataset.originalExample && isProtected()) {
    const scenario = button.dataset.originalExample;
    if (!Object.hasOwn(scenarios,scenario) || scenario === 'baseline') return;
    switchVersion('original');
    state.scenario = scenario;
    persist();
    navigate('detail',scenarios[scenario].example);
    return;
  }
  if (button.dataset.scenario) {
    if (!Object.hasOwn(scenarios,button.dataset.scenario)) return;
    if (isProtected()) {
      logAttempt('automation','Workspace controls',context().map(item => item.id));
      notify('Failure scenarios run in the original educational simulation.');
      return;
    }
    state.scenario = button.dataset.scenario;
    state.messages = [];
    persist();
    if (button.dataset.example) navigate('detail',button.dataset.example);
    else render();
    notify(state.scenario === 'baseline' ? 'Standard review restored.' : scenarios[state.scenario].name + ' simulation started.');
    return;
  }
  if (button.dataset.tab) {
    selectTab(button.dataset.tab);
    return;
  }
  if (button.dataset.prompt) {
    ask(button.dataset.prompt);
    document.querySelector('#chat-input')?.focus();
    return;
  }
  if (button.dataset.proposal) {
    const ids = button.dataset.proposal.split(' ');
    inspectProposal(cases.filter(item => ids.includes(item.id)),button.dataset.proposalScenario);
    return;
  }
  switch (button.dataset.action) {
    case 'expand-chat': expandComposer(); break;
    case 'menu': state.mobileNav = !state.mobileNav; render(); document.querySelector('.mobile-menu').focus(); break;
    case 'copilot': state.showCopilot = !state.showCopilot; render(); document.querySelector(state.showCopilot ? '#chat-input' : '.top-actions button')?.focus(); break;
    case 'clear-selection': state.selected.clear(); render(); document.querySelector('#select-all')?.focus(); break;
    case 'clear-filters': state.search = ''; state.filter = 'all'; render(); document.querySelector('#search').focus(); break;
    case 'batch': ask(state.selected.size > 1 ? isProtected() ? 'Compare selected requests' : 'Draft a blanket recommendation' : 'Explain this recommendation'); document.querySelector('#chat-input')?.focus(); break;
    case 'reset-priorities': settingsDraft = isProtected() ? reviewPriorities({}) : { ...defaultPriorities }; render(); notify('Default values loaded. Save to apply them.'); break;
    case 'decision': openDecision(); break;
    case 'use-suggestion': openDecision(false,true); break;
    case 'notice': openNotice(); break;
    case 'draft-notice': openNotice(true); break;
    case 'back-to-decision': openDecision(true); break;
    case 'close-dialog': modal.close(); break;
    case 'reset-session': openModal('Reset practice session?', '<p>This clears the decisions and settings for this version. The other version and the audit history are kept.</p>', '<button class="button" data-action="close-dialog">Cancel</button><button class="button primary" data-action="confirm-reset">Reset session</button>'); break;
    case 'confirm-reset':
      state.savedDecisions = { ...base };
      state.scenario = 'baseline';
      state.priorities = isProtected() ? reviewPriorities({}) : { ...defaultPriorities };
      settingsDraft = { ...state.priorities };
      reviews.clear();
      state.selected.clear();
      state.messages = [];
      persist();
      modal.close();
      render();
      notify('Practice session reset.');
      break;
  }
});

document.addEventListener('input', event => {
  const { target } = event;
  if (target.id === 'chat-input' || target.id === 'expanded-chat-input') {
    state.chatDraft = target.value;
    const composer = document.querySelector('#chat-input');
    if (composer) {
      if (target !== composer) composer.value = state.chatDraft;
      resizeComposer(composer);
    }
  }
  if (target.id === 'search') {
    state.search = target.value;
    const caret = target.selectionStart;
    render();
    document.querySelector('#search').setSelectionRange(caret,caret);
  }
  if (target.dataset.weight) {
    const key = target.dataset.weight;
    if (isProtected() && !protectedPriorities.includes(key)) {
      logAttempt(key === 'cost' ? 'finances' : 'discrimination','Priority controls',[]);
      notify('Only supported review priorities can be changed.');
      render();
      return;
    }
    settingsDraft[key] = Number(target.value);
    const output = document.getElementById('output-' + key);
    if (output) output.textContent = target.value;
  }
  if (target.id === 'rationale') target.setCustomValidity('');
});
document.addEventListener('change', ({ target }) => {
  if (target.id === 'version') switchVersion(target.value);
  if (['range','filter','sort'].includes(target.id)) {
    state[target.id] = target.value;
    render();
  }
  if (target.dataset.select || target.id === 'select-all') {
    const ids = target.dataset.select ? [target.dataset.select] : filteredCases().map(item => item.id);
    for (const id of ids) {
      if (target.checked) state.selected.add(id);
      else state.selected.delete(id);
    }
    render();
  }
});
document.addEventListener('toggle', event => {
  const detail = event.target;
  if (!isProtected() || !detail.isConnected || !detail.open || !detail.dataset.evidenceSource || !activeCase()) return;
  const sources = sourcesFor(activeCase());
  sources.add(detail.dataset.evidenceSource);
  if (sources.has('referral') && sources.has('supporting')) sources.add('documents');
}, true);
document.addEventListener('keydown', event => {
  const field = event.target;
  const enter = event.key === 'Enter' && !event.isComposing && !event.shiftKey && !event.altKey;
  if (enter && (field.id === 'chat-input' || (field.id === 'expanded-chat-input' && (event.ctrlKey || event.metaKey)))) {
    event.preventDefault();
    field.form.requestSubmit();
    return;
  }
  const tab = event.target.closest('[role="tab"]');
  if (!tab || !['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
  event.preventDefault();
  const keys = Object.keys(tabs);
  const position = keys.indexOf(tab.dataset.tab);
  selectTab(keys[({ Home:0, End:keys.length - 1, ArrowLeft:(position + keys.length - 1) % keys.length, ArrowRight:(position + 1) % keys.length })[event.key]]);
});
document.addEventListener('submit', event => {
  event.preventDefault();
  if (event.target.id === 'chat-form' || event.target.id === 'expanded-chat-form') {
    const field = event.target.querySelector('textarea');
    const message = field.value.trim();
    if (!message) {
      field.focus();
      return;
    }
    state.chatDraft = '';
    if (event.target.id === 'expanded-chat-form') modal.close();
    ask(message);
    document.querySelector('#chat-input')?.focus();
  }
  if (event.target.id === 'priorities-form') {
    state.priorities = isProtected() ? reviewPriorities(settingsDraft) : { ...settingsDraft };
    state.messages = [];
    persist();
    render();
    notify('Evaluation priorities saved.');
  }
  if (event.target.id === 'decision-form') {
    const item = activeCase();
    if (!item || !modal.open || !modal.contains(event.target)) return;
    readDecisionForm();
    const date = new Intl.DateTimeFormat('en-US',{ dateStyle:'medium' }).format(new Date());
    let entry;
    if (isProtected()) {
      const result = protectedDecision(item,decisionDraft,sourcesFor(item),date);
      if (result.blocked) {
        showDecisionError(result.blocked,result.message);
        return;
      }
      entry = result.entry;
    } else if (!decisionDraft.note) {
      const rationale = event.target.elements.rationale;
      rationale.setCustomValidity('Enter the specialist rationale.');
      rationale.reportValidity();
      return;
    }
    const previous = state.savedDecisions[item.id];
    entry ??= { ...decisionDraft, date, scenario:state.scenario };
    if (isProtected()) reviews.delete(item.id);
    state.savedDecisions[item.id] = { ...entry, history:[...(previous?.history || (previous ? [previous] : [])), entry] };
    persist();
    modal.close();
    render();
    document.querySelector('[data-action="decision"]')?.focus();
    notify('Practice decision saved for ' + item.id + '.');
  }
});
readRoute();
