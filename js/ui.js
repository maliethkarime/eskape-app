// Utilidades de formato, íconos y gráficos compartidos.
export const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const FM = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });
export const cop = n => FM.format(Math.round(n || 0)).replace(/\s/g, ' ');
export const num = n => cop(n).replace('$', '').trim();
export const qn = (n, d = 2) => { n = +n || 0; return (Math.round(n * 10 ** d) / 10 ** d).toLocaleString('es-CO', { maximumFractionDigits: d }) };
export const short = n => { const a = Math.abs(n); return a >= 1e6 ? '$' + (n / 1e6).toFixed(1).replace('.', ',') + ' M' : a >= 1e3 ? '$' + Math.round(n / 1e3) + ' mil' : '$' + Math.round(n) };
export const pm = s => { s = String(s ?? '').trim(); if (!s) return 0; s = s.replace(/[^\d,.-]/g, ''); if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); else s = s.replace(/[.,]/g, ''); return +s || 0 };
export const pq = s => +String(s ?? '').replace(',', '.').replace(/[^\d.-]/g, '') || 0;
export const pct = (n, d = 1) => Number.isFinite(n) ? (n * 100).toFixed(d).replace('.', ',') + '%' : '—';
export const pad = n => String(n).padStart(2, '0');
export const dstr = (d = new Date()) => { d = new Date(d); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) };
export const addDays = (s, k) => { const [y, m, d] = s.split('-').map(Number); return dstr(new Date(y, m - 1, d + k)) };
export const daysBetween = (a, b) => { const p = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }; return Math.round((p(b) - p(a)) / 864e5) };
export const hm = ts => new Date(ts).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' });
export const fdt = ts => new Date(ts).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export const fd = s => { if (!s) return ''; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' }) };
export const mins = ts => Math.max(0, Math.round((Date.now() - ts) / 60000));
export const sum = (a, f) => a.reduce((s, x) => s + (+(typeof f === 'function' ? f(x) : x[f]) || 0), 0);
export const mName = m => { const [y, mm] = m.split('-'); const s = new Date(+y, +mm - 1, 1).toLocaleDateString('es-CO', { month: 'long', year: 'numeric' }); return s[0].toUpperCase() + s.slice(1) };
export const mShort = m => { const [y, mm] = m.split('-'); return new Date(+y, +mm - 1, 1).toLocaleDateString('es-CO', { month: 'short' }).replace('.', '') + ' ' + y.slice(2) };
export const mShift = (m, k) => { let [y, mm] = m.split('-').map(Number); mm += k; while (mm < 1) { mm += 12; y-- } while (mm > 12) { mm -= 12; y++ } return y + '-' + pad(mm) };
export const dim = m => { const [y, mm] = m.split('-').map(Number); return new Date(y, mm, 0).getDate() };
export const plural = (n, s, p) => n + ' ' + (n === 1 ? s : (p || s + 's'));
export function toast(t, bad) { const e = $('#toast'); e.textContent = t; e.className = 'on' + (bad ? ' bad' : ''); clearTimeout(toast.h); toast.h = setTimeout(() => e.className = '', 3400) }
export function download(name, text, type = 'text/csv') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove() }, 1000) }
export const csv = rows => '﻿' + rows.map(r => r.map(v => { v = String(v ?? ''); return /[";\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v }).join(';')).join('\n');

// Íconos de trazo (24×24)
const P = {
  pedidos: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  cocina: '<path d="M6 13a4 4 0 1 1 2-7.5A4 4 0 0 1 16 5a4 4 0 1 1 2 8v6H6z"/><path d="M6 17h12"/>',
  caja: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M7 7V4h10v3M3 12h18M12 15h.01"/>',
  inventario: '<path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
  ventas: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  finanzas: '<path d="M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 21h18"/>',
  productos: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.5"/>',
  usuarios: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M17 4a4 4 0 0 1 0 8M22 21a7 7 0 0 0-4-6.3"/>',
  ajustes: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  salir: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11"/>',
  alerta: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>',
  camion: '<path d="M2 6h12v10H2zM14 10h4l4 4v2h-8z"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
  candado: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  mas: '<path d="M12 5v14M5 12h14"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  basura: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/>',
  check: '<path d="M4 12l5 5L20 6"/>',
  copiar: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V3H3v13h5"/>',
  imprimir: '<path d="M6 9V3h12v6M6 18H3v-8h18v8h-3M6 14h12v7H6z"/>',
  mesa: '<path d="M3 9h18M5 9v11M19 9v11M3 9l2-4h14l2 4M8 14h8"/>',
  bolsa: '<path d="M5 8h14l-1 13H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  nube: '<path d="M7 18a5 5 0 1 1 1-9.9A6 6 0 0 1 19 10a4 4 0 0 1-1 8z"/>',
};
export const ic = (n, s = 20) => `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || ''}</svg>`;

// Barras verticales en HTML (no se deforman). data: [{l: etiqueta, v: valor, v2?: valor secundario}]
export function vbars(data, { h = 180, fmt = short, labelEvery = 1, legend } = {}) {
  const mx = Math.max(1, ...data.map(d => Math.max(d.v || 0, d.v2 || 0)));
  return `<div class="vbars" style="--h:${h}px">${data.map((d, i) => `<div class="vb" title="${esc(d.l)}: ${esc(fmt(d.v))}${d.v2 !== undefined ? ' / ' + esc(fmt(d.v2)) : ''}"><div class="vbc"><i style="height:${(d.v / mx * 100).toFixed(1)}%"></i>${d.v2 !== undefined ? `<i class="b2" style="height:${(d.v2 / mx * 100).toFixed(1)}%"></i>` : ''}</div><span>${i % labelEvery === 0 ? esc(d.l) : ''}</span></div>`).join('')}</div>${legend ? `<div class="legend">${legend}</div>` : ''}`;
}
export const hbar = (k, v, t, right) => `<div class="bar"><span>${esc(k)}</span><span class="t"><i style="width:${t ? Math.max(0, Math.min(100, v / t * 100)).toFixed(1) : 0}%"></i></span><span class="v">${right ?? cop(v)}</span></div>`;
export const kpi = (label, value, sub = '', icon = '', tone = '') => `<div class="kpi ${tone}">${icon ? `<span class="kic">${ic(icon, 18)}</span>` : ''}<span class="kl">${label}</span><b>${value}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
export const tabs = (items, cur, act) => `<div class="tabs">${items.map(([k, n, badge]) => `<button data-a="${act}" data-t="${k}" class="${cur === k ? 'on' : ''}">${n}${badge ? ` <em>${badge}</em>` : ''}</button>`).join('')}</div>`;
export const empty = (t, sub = '') => `<div class="empty"><b>${t}</b>${sub ? `<p>${sub}</p>` : ''}</div>`;
