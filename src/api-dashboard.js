import {
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
} from 'chart.js';

Chart.register(
  BarController,
  BarElement,
  CategoryScale,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
);

const PERIODS = {
  today: 'Hoje',
  yesterday: 'Ontem',
  last7d: 'Últimos 7 dias',
  last30d: 'Últimos 30 dias',
};

const escapeHtml = (value = '') => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}[character]));

const numberValue = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

const formatNumber = (value) => {
  const number = numberValue(value);
  return number === null ? '—' : new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(number);
};

const periodData = (metrics, query, period) => metrics?.[query]?.periods?.[period] ?? null;
const periodSummary = (metrics, query, period) => periodData(metrics, query, period)?.summary ?? {};

function metricValue(summary, keys) {
  for (const key of keys) {
    const value = numberValue(summary?.[key]);
    if (value !== null) return value;
  }
  return null;
}

function metricCard({ title, value, details, query, loading }) {
  const detailMarkup = details.map(([label, count]) => `
    <div class="api-kpi-detail"><span>${escapeHtml(label)}</span><strong>${typeof count === 'number' ? formatNumber(count) : escapeHtml(count)}</strong></div>
  `).join('');
  const displayValue = loading && value === null ? '…' : formatNumber(value);
  return `
    <article class="api-kpi-card">
      <div class="api-kpi-top"><span>${escapeHtml(title)}</span><code>${escapeHtml(query)}</code></div>
      <strong class="api-kpi-value">${displayValue}</strong>
      <div class="api-kpi-details">${detailMarkup}</div>
    </article>
  `;
}

function rowsFor(metrics, query, period) {
  const rows = periodData(metrics, query, period)?.rows;
  return Array.isArray(rows) ? rows : [];
}

function dailyTotals(rows, field) {
  const totals = new Map();
  for (const row of rows) {
    const date = String(row?.date ?? '').slice(0, 10);
    const value = numberValue(row?.[field]);
    if (!date || value === null) continue;
    totals.set(date, (totals.get(date) ?? 0) + value);
  }
  return totals;
}

function activityChartData(metrics, period) {
  const accounts = dailyTotals(rowsFor(metrics, 'accounts_created_per_day', period), 'total');
  const recruitment = dailyTotals(rowsFor(metrics, 'recruitment_per_day', period), 'hired');
  const whitelists = dailyTotals(rowsFor(metrics, 'whitelists_per_day', period), 'whitelists');
  const bans = dailyTotals(rowsFor(metrics, 'bans_per_day_by_tag', period), 'total');
  const dates = [...new Set([...accounts.keys(), ...recruitment.keys(), ...whitelists.keys(), ...bans.keys()])].sort();
  const dateFormatter = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' });
  const labels = dates.map((date) => {
    const parsed = new Date(`${date}T12:00:00`);
    return Number.isNaN(parsed.getTime()) ? date : dateFormatter.format(parsed).replace('.', '');
  });
  const dataset = (label, values, color) => ({
    label,
    data: dates.map((date) => values.get(date) ?? 0),
    borderColor: color,
    backgroundColor: color,
    pointBackgroundColor: color,
    pointBorderColor: '#111113',
    pointBorderWidth: 2,
    pointRadius: dates.length > 20 ? 0 : 2,
    pointHoverRadius: 4,
    borderWidth: 2,
    tension: 0.32,
    fill: false,
  });
  return {
    labels,
    datasets: [
      dataset('Contas', accounts, '#ef4444'),
      dataset('Banimentos', bans, '#f4f4f5'),
      dataset('Recrutamento', recruitment, '#4ade80'),
      dataset('Whitelists', whitelists, '#85858f'),
    ],
  };
}

function tagBreakdown(metrics, period) {
  const rows = rowsFor(metrics, 'bans_per_day_by_tag', period);
  const totals = new Map();
  for (const row of rows) {
    const tag = String(row?.tag ?? row?.name ?? '').trim();
    const value = numberValue(row?.total ?? row?.count);
    if (!tag || value === null) continue;
    totals.set(tag, (totals.get(tag) ?? 0) + value);
  }
  if (!totals.size) {
    const byTag = periodSummary(metrics, 'bans_per_day_by_tag', period)?.by_tag;
    const entries = Array.isArray(byTag)
      ? byTag.map((item) => [item?.tag ?? item?.name ?? 'Sem tag', item?.total ?? item?.count])
      : Object.entries(byTag ?? {});
    for (const [tag, rawValue] of entries) {
      const value = numberValue(rawValue?.total ?? rawValue?.count ?? rawValue);
      if (value !== null) totals.set(String(tag), value);
    }
  }
  return [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
}

function statusText(value, fallback) {
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (typeof value === 'boolean') return value ? 'Ativo' : 'Indisponível';
  if (value && typeof value === 'object') return String(value.status ?? value.state ?? value.message ?? fallback);
  return fallback;
}

function latestCacheDate(cache) {
  const dates = (Array.isArray(cache?.entries) ? cache.entries : [])
    .map((entry) => Date.parse(entry?.computed_at ?? ''))
    .filter(Number.isFinite);
  return dates.length ? new Date(Math.max(...dates)).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'Sem horário informado';
}

function chartEmptyMessage(loading, errors) {
  if (loading) return 'Carregando séries da API…';
  if (Object.keys(errors).length) return 'Sem dados suficientes para desenhar as séries.';
  return 'A API ainda não retornou registros para este período.';
}

export function renderApiDashboard(dashboard = {}) {
  const metrics = dashboard.metrics ?? {};
  const errors = dashboard.errors ?? {};
  const period = PERIODS[dashboard.range] ? dashboard.range : 'last7d';
  const loadedCount = Object.keys(metrics).length;
  const failedCount = Object.keys(errors).length;
  const connectionLabel = dashboard.loading
    ? 'Sincronizando APIs'
    : dashboard.loadedAt && failedCount === 0
      ? 'Todas as APIs online'
      : dashboard.loadedAt
        ? `${loadedCount} de 7 fontes disponíveis`
        : 'Aguardando sincronização';
  const accounts = periodSummary(metrics, 'accounts_created_per_day', period);
  const bans = periodSummary(metrics, 'bans_per_day_by_tag', period);
  const recruitment = periodSummary(metrics, 'recruitment_per_day', period);
  const whitelists = periodSummary(metrics, 'whitelists_per_day', period);
  const chartData = activityChartData(metrics, period);
  const tags = tagBreakdown(metrics, period);
  const health = metrics.health;
  const cache = metrics['cache/status'];
  const catalog = metrics.queries;
  const healthStatus = statusText(health?.status, health ? 'Respondendo' : 'Sem resposta');
  const redisStatus = statusText(health?.redis, 'Não informado');
  const cacheCount = cache?.count ?? cache?.entries?.length;
  const queryList = Array.isArray(catalog?.queries) ? catalog.queries : [];
  const updatedAt = dashboard.loadedAt
    ? new Date(dashboard.loadedAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
    : 'Ainda não atualizado';
  const errorsMarkup = failedCount
    ? `<div class="api-errors" role="status"><strong>Algumas fontes não responderam.</strong><ul>${Object.entries(errors).map(([query, message]) => `<li><code>${escapeHtml(query)}</code><span>${escapeHtml(message)}</span></li>`).join('')}</ul></div>`
    : '';
  const chartStatus = chartData.labels.length ? '' : `<div class="api-chart-empty" role="status">${chartEmptyMessage(dashboard.loading, errors)}</div>`;
  const tagStatus = tags.length ? '' : `<div class="api-chart-empty" role="status">${chartEmptyMessage(dashboard.loading, errors)}</div>`;

  return `
    <section class="api-dashboard" aria-labelledby="apiDashboardTitle">
      <header class="api-dashboard-header">
        <div>
          <div class="eyebrow">SANTA GROUP · MALTA</div>
          <h1 id="apiDashboardTitle">Indicadores operacionais</h1>
          <p class="muted">Acompanhe contas, moderação, recrutamento e whitelists em um só lugar.</p>
        </div>
        <div class="api-dashboard-controls">
          <span class="api-connection ${dashboard.loading ? 'is-loading' : failedCount ? 'has-errors' : 'is-online'}" role="status"><i aria-hidden="true"></i>${escapeHtml(connectionLabel)}</span>
          <label class="sr-only" for="apiPeriod">Período dos indicadores</label>
          <select id="apiPeriod" data-api-period aria-label="Período dos indicadores">${Object.entries(PERIODS).map(([key, label]) => `<option value="${key}" ${period === key ? 'selected' : ''}>${label}</option>`).join('')}</select>
          <button class="btn ghost tiny api-refresh" type="button" data-api-refresh ${dashboard.loading ? 'disabled' : ''}>${dashboard.loading ? 'Atualizando…' : 'Atualizar'}</button>
        </div>
      </header>
      <div class="api-period-caption"><span>PERÍODO SELECIONADO</span><strong>${PERIODS[period]}</strong><span class="api-updated">Atualizado ${escapeHtml(updatedAt)}</span></div>
      ${errorsMarkup}
      <div class="api-kpi-grid">
        ${metricCard({ title: 'Contas criadas', value: metricValue(accounts, ['total']), query: 'accounts_created_per_day', details: [['Registradas', metricValue(accounts, ['registered'])], ['Discord vinculado', metricValue(accounts, ['discord_linked'])]], loading: dashboard.loading })}
        ${metricCard({ title: 'Banimentos', value: metricValue(bans, ['total']), query: 'bans_per_day_by_tag', details: [['Administrativos', metricValue(bans, ['admin'])], ['Não administrativos', metricValue(bans, ['non_admin'])]], loading: dashboard.loading })}
        ${metricCard({ title: 'Recrutamento', value: metricValue(recruitment, ['hired']), query: 'recruitment_per_day', details: [['Status', metrics.recruitment_per_day ? 'Dados atualizados' : 'Aguardando API']], loading: dashboard.loading })}
        ${metricCard({ title: 'Whitelists', value: metricValue(whitelists, ['whitelists']), query: 'whitelists_per_day', details: [['Status', metrics.whitelists_per_day ? 'Dados atualizados' : 'Aguardando API']], loading: dashboard.loading })}
      </div>
      <div class="api-chart-grid">
        <section class="api-panel api-activity-panel" aria-labelledby="activityTitle">
          <div class="api-panel-heading"><div><span class="api-panel-kicker">TENDÊNCIA</span><h2 id="activityTitle">Atividade diária</h2></div><span class="api-panel-period">${PERIODS[period]}</span></div>
          <div class="api-chart-wrap"><canvas id="apiActivityChart" role="img" aria-label="Gráfico de contas, banimentos, recrutamento e whitelists por dia"></canvas>${chartStatus}</div>
        </section>
        <section class="api-panel api-tags-panel" aria-labelledby="tagTitle">
          <div class="api-panel-heading"><div><span class="api-panel-kicker">MODERAÇÃO</span><h2 id="tagTitle">Banimentos por tag</h2></div><span class="api-panel-period">Top ${tags.length}</span></div>
          <div class="api-chart-wrap api-tags-chart-wrap"><canvas id="apiTagsChart" role="img" aria-label="Gráfico das tags com mais banimentos"></canvas>${tagStatus}</div>
        </section>
      </div>
      <div class="api-status-grid">
        <section class="api-panel api-status-panel" aria-labelledby="healthTitle"><div class="api-panel-heading"><div><span class="api-panel-kicker">SERVIÇO</span><h2 id="healthTitle">Saúde da API</h2></div><span class="api-status-dot ${health ? 'is-online' : 'is-offline'}"></span></div><dl><div><dt>API</dt><dd>${escapeHtml(healthStatus)}</dd></div><div><dt>Redis</dt><dd>${escapeHtml(redisStatus)}</dd></div><div><dt>Cidades</dt><dd>${formatNumber(Array.isArray(health?.cities) ? health.cities.length : null)}</dd></div></dl></section>
        <section class="api-panel api-status-panel" aria-labelledby="cacheTitle"><div class="api-panel-heading"><div><span class="api-panel-kicker">ARMAZENAMENTO</span><h2 id="cacheTitle">Cache</h2></div><span class="api-panel-period">${cache ? 'Respondendo' : 'Sem resposta'}</span></div><dl><div><dt>Entradas</dt><dd>${formatNumber(cacheCount)}</dd></div><div><dt>Última atualização</dt><dd>${escapeHtml(latestCacheDate(cache))}</dd></div></dl></section>
        <section class="api-panel api-catalog-panel" aria-labelledby="catalogTitle"><div class="api-panel-heading"><div><span class="api-panel-kicker">CONSULTAS</span><h2 id="catalogTitle">Catálogo da API</h2></div><span class="api-panel-period">${formatNumber(queryList.length)} disponíveis</span></div><ul class="api-query-list">${queryList.length ? queryList.map((query) => `<li><strong>${escapeHtml(query?.name ?? 'Consulta')}</strong><span>${escapeHtml(query?.description ?? '')}</span></li>`).join('') : '<li class="api-catalog-empty">Catálogo indisponível no momento.</li>'}</ul></section>
      </div>
      <p class="api-dashboard-footnote">Dados consultados ao vivo pela API da Santa Group. O token de acesso permanece no servidor.</p>
    </section>
  `;
}

function createActivityChart(canvas, metrics, period) {
  const data = activityChartData(metrics, period);
  if (!canvas || !data.labels.length) return null;
  return new Chart(canvas, {
    type: 'line',
    data,
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { intersect: false, mode: 'index' },
      plugins: {
        legend: { position: 'bottom', labels: { color: '#85858f', usePointStyle: true, boxWidth: 7, boxHeight: 7, padding: 18, font: { family: 'DM Mono', size: 10 } } },
        tooltip: { callbacks: { label: (context) => `${context.dataset.label}: ${formatNumber(context.parsed.y)}` } },
      },
      scales: {
        x: { grid: { display: false }, border: { display: false }, ticks: { color: '#85858f', maxRotation: 0, autoSkip: true, maxTicksLimit: 10, font: { family: 'DM Mono', size: 10 } } },
        y: { beginAtZero: true, border: { display: false }, grid: { color: 'rgba(244,244,245,.08)' }, ticks: { color: '#85858f', precision: 0, font: { family: 'DM Mono', size: 10 } } },
      },
    },
  });
}

function createTagsChart(canvas, metrics, period) {
  const tags = tagBreakdown(metrics, period);
  if (!canvas || !tags.length) return null;
  return new Chart(canvas, {
    type: 'bar',
    data: {
      labels: tags.map(([tag]) => tag),
      datasets: [{ label: 'Banimentos', data: tags.map(([, total]) => total), backgroundColor: '#ef4444', borderRadius: 4, maxBarThickness: 18 }],
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: (context) => ` ${formatNumber(context.parsed.x)} banimento(s)` } },
      },
      scales: {
        x: { beginAtZero: true, border: { display: false }, grid: { color: 'rgba(244,244,245,.08)' }, ticks: { color: '#85858f', precision: 0, font: { family: 'DM Mono', size: 10 } } },
        y: { border: { display: false }, grid: { display: false }, ticks: { color: '#f4f4f5', font: { family: 'DM Mono', size: 10 } } },
      },
    },
  });
}

let activityChart;
let tagsChart;

export function bindApiDashboard(dashboard, onPeriodChange, onRefresh) {
  destroyApiCharts();
  document.querySelector('[data-api-period]')?.addEventListener('change', (event) => onPeriodChange(event.target.value));
  document.querySelector('[data-api-refresh]')?.addEventListener('click', onRefresh);
  activityChart = createActivityChart(document.querySelector('#apiActivityChart'), dashboard.metrics ?? {}, dashboard.range ?? 'last7d');
  tagsChart = createTagsChart(document.querySelector('#apiTagsChart'), dashboard.metrics ?? {}, dashboard.range ?? 'last7d');
}

export function destroyApiCharts() {
  activityChart?.destroy();
  tagsChart?.destroy();
  activityChart = null;
  tagsChart = null;
}
