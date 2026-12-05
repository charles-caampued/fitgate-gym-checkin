/**
 * Analytics charts from server-rendered JSON (no extra API calls, CSP-safe).
 * Every chart also has a data table under "Show as a table"; if Chart.js is
 * not available the tables open instead, so the numbers are never hidden.
 */
const VOLT = '#dfff00';
const OFF = '#f5f5f0';
const STEEL = '#888888';
const GRID = 'rgba(245, 245, 240, 0.08)';

export function initCharts() {
  const source = document.getElementById('chart-data');
  if (!source) return;
  const data = JSON.parse(source.textContent);
  const Chart = window.Chart;
  if (!Chart) {
    document.querySelectorAll('.chart-table').forEach((d) => {
      d.open = true;
    });
    document.querySelectorAll('[data-chart]').forEach((c) => {
      c.hidden = true;
    });
    return;
  }
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  Chart.defaults.color = '#b4b4ae';
  Chart.defaults.font.family = "'Archivo Variable', Arial, sans-serif";
  Chart.defaults.borderColor = GRID;
  if (reduced) Chart.defaults.animation = false;

  const canvas = (name) => document.querySelector(`[data-chart="${name}"] canvas`);
  const shortDate = (iso) => new Date(`${iso}T00:00:00+08:00`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', timeZone: 'Asia/Manila' });
  const peso = (v) => `₱${Number(v).toLocaleString('en-PH')}`;
  const base = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { labels: { boxWidth: 12, boxHeight: 12 } } },
    scales: { x: { grid: { display: false } }, y: { beginAtZero: true, ticks: { precision: 0 } } },
  };

  if (canvas('hours')) {
    const max = Math.max(...data.hours.map((h) => h.value));
    new Chart(canvas('hours'), {
      type: 'bar',
      data: {
        labels: data.hours.map((h) => h.label),
        datasets: [{ label: 'Check-ins', data: data.hours.map((h) => h.value), backgroundColor: data.hours.map((h) => (h.value === max && max > 0 ? VOLT : STEEL)), borderRadius: 3 }],
      },
      options: { ...base, plugins: { legend: { display: false } } },
    });
  }

  if (canvas('days')) {
    new Chart(canvas('days'), {
      type: 'line',
      data: {
        labels: data.days.map((d) => shortDate(d.label)),
        datasets: [
          { label: 'Visits', data: data.days.map((d) => d.visits), borderColor: VOLT, backgroundColor: VOLT, tension: 0.25, pointRadius: 2 },
          { label: 'Different members', data: data.days.map((d) => d.visitors), borderColor: OFF, backgroundColor: OFF, borderDash: [4, 4], tension: 0.25, pointRadius: 0 },
        ],
      },
      options: base,
    });
  }

  if (canvas('revenue')) {
    new Chart(canvas('revenue'), {
      type: 'bar',
      data: {
        labels: data.revenue.map((d) => shortDate(d.label)),
        datasets: [
          { label: 'Cash', data: data.revenue.map((d) => d.cash), backgroundColor: OFF, stack: 'r', borderRadius: 2 },
          { label: 'GCash', data: data.revenue.map((d) => d.gcash), backgroundColor: VOLT, stack: 'r', borderRadius: 2 },
        ],
      },
      options: {
        ...base,
        plugins: { ...base.plugins, tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${peso(c.parsed.y)}` } } },
        scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, beginAtZero: true, ticks: { callback: (v) => peso(v) } } },
      },
    });
  }
}
