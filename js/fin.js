// Ventas (dashboard comercial) y Finanzas: movimientos, cuentas por pagar, flujo de caja,
// estado de resultados y punto de equilibrio.
import * as S from './store.js';
import { X } from './ctx.js';
import { $, esc, cop, num, qn, pm, pq, pct, dstr, addDays, daysBetween, fd, hm, sum, ic, toast, plural, kpi, tabs, empty, hbar, vbars, short, csv, download, mName, mShort, mShift, dim, pad } from './ui.js';

const paid = (from, to) => X.orders().filter(o => o.estado === 'pagada' && o.c && dstr(o.c) >= from && dstr(o.c) <= to);
const span = (from, to) => { const r = []; for (let d = from; d <= to; d = addDays(d, 1)) r.push(d); return r };
const dlt = (a, b) => b ? `<span class="${a >= b ? 'up' : 'down'}">${a >= b ? '▲' : '▼'} ${pct(Math.abs(a / b - 1), 0)}</span> vs. periodo anterior` : '';
const DOW = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const dow = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).getDay() };

/* ================= VENTAS ================= */
let rg = 'hoy', rf = '', rt = '';
function range() {
  const t = dstr(), m0 = t.slice(0, 7) + '-01';
  if (rg === 'ayer') return [addDays(t, -1), addDays(t, -1)];
  if (rg === '7d') return [addDays(t, -6), t];
  if (rg === '30d') return [addDays(t, -29), t];
  if (rg === 'mes') return [m0, t];
  if (rg === 'mesant') { const p = mShift(t.slice(0, 7), -1); return [p + '-01', p + '-' + pad(dim(p))] }
  if (rg === 'rango') return [rf || m0, rt || t].sort();
  return [t, t];
}
function sumO(O) {
  const t = O.map(X.tot);
  return { n: O.length, ventas: sum(t, 'base'), inc: sum(t, 'inc'), prop: sum(t, 'prop'), desc: sum(t, 'desc'), total: sum(t, 'total') };
}
X.views.ventas = () => {
  const [from, to] = range(), n = daysBetween(from, to) + 1, O = paid(from, to), s = sumO(O), P = sumO(paid(addDays(from, -n), addDays(from, -1)));
  const anul = X.orders().filter(o => o.estado === 'anulada' && o.c && dstr(o.c) >= from && dstr(o.c) <= to);
  const ic_ = X.invCost ? X.invCost(from, to) : { venta: 0 }, netas = s.ventas - s.inc, fc = netas ? ic_.venta / netas : NaN, fo = (+X.cfg().foodObj || 32) / 100;
  const R = [['hoy', 'Hoy'], ['ayer', 'Ayer'], ['7d', '7 días'], ['30d', '30 días'], ['mes', 'Este mes'], ['mesant', 'Mes anterior'], ['rango', 'Rango']];
  const byDay = {}, byH = {}, byDow = {}, byT = {}, byM = {}, byU = {}, byP = {};
  for (const o of O) {
    const t = X.tot(o), d = dstr(o.c), h = new Date(o.c).getHours();
    byDay[d] = (byDay[d] || 0) + t.base; byH[h] = (byH[h] || 0) + t.base; byDow[dow(d)] = (byDow[dow(d)] || 0) + t.base;
    const tp = o.tipo === 'mesa' ? 'Mesa' : o.tipo === 'llevar' ? 'Para llevar' : 'Domicilio' + (o.canal ? ' · ' + o.canal : ''); byT[tp] = (byT[tp] || 0) + t.base;
    for (const p of o.pagos || []) byM[p.m] = (byM[p.m] || 0) + p.v;
    const u = o.un || '—'; byU[u] = byU[u] || { v: 0, n: 0, p: 0 }; byU[u].v += t.base; byU[u].n++; byU[u].p += +o.prop || 0;
    const f = t.sub ? t.base / t.sub : 1;
    for (const l of o.items || []) { const k = l.pid || l.n; byP[k] = byP[k] || { n: l.n, q: 0, v: 0, c: 0 }; byP[k].q += l.q; byP[k].v += l.p * l.q * f; const pr = S.get('prods', l.pid); byP[k].c += (pr && X.recipeCost ? X.recipeCost(pr.receta) : 0) * l.q }
  }
  const hrs = Object.keys(byH).map(Number), h0 = Math.min(11, ...hrs), h1 = Math.max(22, ...hrs);
  const hData = []; for (let h = h0; h <= h1; h++) hData.push({ l: (h % 12 || 12) + (h < 12 ? 'a' : 'p'), v: byH[h] || 0 });
  const dData = span(from, to).map(d => ({ l: n > 31 ? fd(d) : d.slice(8), v: byDay[d] || 0 }));
  const top = Object.values(byP).sort((a, b) => b.v - a.v), mx = o => Math.max(1, ...Object.values(o).map(x => x.v ?? x));
  const inc = 1 + (+X.cfg().inc || 0) / 100;
  return X.head('Ventas', `${fd(from)}${from !== to ? ' – ' + fd(to) : ''} · ${plural(s.n, 'pedido')} cobrado${s.n === 1 ? '' : 's'}`, `<button class="ghost" data-a="vCsvO">Exportar pedidos</button><button class="ghost" data-a="vCsvP">Exportar productos</button>`)
  + `<div class="chips rg">${R.map(([k, l]) => `<button data-a="rg" data-r="${k}" class="${rg === k ? 'on' : ''}">${l}</button>`).join('')}${rg === 'rango' ? `<input type="date" data-a2="rf" value="${from}" aria-label="Desde"><input type="date" data-a2="rt" value="${to}" aria-label="Hasta">` : ''}</div>
  <div class="kpis">${kpi('Ventas', cop(s.ventas), dlt(s.ventas, P.ventas), 'ventas', 'hl')}${kpi('Pedidos', String(s.n), dlt(s.n, P.n), 'pedidos')}${kpi('Ticket promedio', s.n ? cop(s.ventas / s.n) : '—', P.n ? 'Antes ' + cop(P.ventas / P.n) : '', 'caja')}
    ${kpi('Food cost', pct(fc), `Costo insumos ${cop(ic_.venta)} · objetivo ${pct(fo, 0)}`, 'inventario', fc > fo ? 'warn' : '')}${kpi('Propinas', cop(s.prop), 'Son del personal', 'usuarios')}${kpi('Descuentos y anulados', cop(s.desc), `${plural(anul.length, 'pedido anulado', 'pedidos anulados')}${anul.length ? ' · ' + cop(sum(anul, o => X.tot(o).base)) : ''}`, 'alerta', anul.length ? 'warn' : '')}</div>
  <div class="card"><h3>${n === 1 ? 'Ventas por hora' : 'Ventas por día'}</h3>${s.n ? vbars(n === 1 ? hData : dData, { labelEvery: n > 31 ? Math.ceil(n / 10) : n > 16 ? 2 : 1 }) : empty('Sin ventas en este periodo')}</div>
  <div class="cols">${n > 1 ? `<div class="card"><h3>Horas de más venta</h3>${s.n ? vbars(hData, { h: 140 }) : ''}</div>` : ''}
    ${n >= 7 ? `<div class="card"><h3>Por día de la semana</h3>${vbars([1, 2, 3, 4, 5, 6, 0].map(d => ({ l: DOW[d], v: byDow[d] || 0 })), { h: 140 })}</div>` : ''}
    <div class="card"><h3>Por tipo de pedido</h3>${Object.entries(byT).sort((a, b) => b[1] - a[1]).map(([k, v]) => hbar(k, v, mx(byT), `${cop(v)} · ${pct(v / s.ventas, 0)}`)).join('') || '<p class="mut">—</p>'}</div>
    <div class="card"><h3>Por medio de pago</h3>${Object.entries(byM).sort((a, b) => b[1] - a[1]).map(([k, v]) => hbar(k, v, mx(byM))).join('') || '<p class="mut">—</p>'}<p class="hint">Incluye propinas cobradas por cada medio.</p></div>
    <div class="card"><h3>Por mesero</h3>${Object.entries(byU).sort((a, b) => b[1].v - a[1].v).map(([k, v]) => hbar(k, v.v, mx(byU), `${cop(v.v)} · ${plural(v.n, 'pedido')}`)).join('') || '<p class="mut">—</p>'}</div></div>
  <div class="card mt"><h3>Productos más vendidos</h3><div class="scroll"><table><thead><tr><th>Producto</th><th class="n">Cantidad</th><th class="n">Ventas</th><th class="n">Participación</th><th class="n">Costo insumos</th><th class="n">Margen</th><th class="n">Food cost</th></tr></thead><tbody>${top.slice(0, 25).map(p => { const net = p.v / inc; return `<tr><td><b>${esc(p.n)}</b></td><td class="n">${qn(p.q)}</td><td class="n">${cop(p.v)}</td><td class="n">${pct(p.v / s.ventas)}</td><td class="n">${p.c ? cop(p.c) : '<span class="mut">Sin receta</span>'}</td><td class="n">${p.c ? cop(net - p.c) : ''}</td><td class="n ${p.c / net > fo ? 'bad' : ''}">${p.c ? pct(p.c / net) : ''}</td></tr>` }).join('') || `<tr><td colspan="7"><p class="mut">Sin ventas.</p></td></tr>`}</tbody></table></div></div>`;
};

/* ================= FINANZAS ================= */
let ft = 'resumen', fm = dstr().slice(0, 7), mvT = 'egreso', debt = null;
const mR = m => [m + '-01', m + '-' + pad(dim(m))];
const isFinIn = m => /aporte|pr[eé]stamo|socio|cr[eé]dito/i.test(m.cat || '');
const gOf = m => m.tipo === 'ingreso' ? (isFinIn(m) ? 'financ' : 'otros') : ((X.cfg().cats.find(c => c.n === m.cat) || {}).g || 'var');
const movsIn = (from, to) => S.list('movs').filter(m => m.f >= from && m.f <= to);
function er(from, to) {
  const O = paid(from, to), s = sumO(O), netas = s.ventas - s.inc, com = sum(O, X.commOf), ic_ = X.invCost ? X.invCost(from, to) : { venta: 0, merma: 0, ajuste: 0 };
  const mv = movsIn(from, to), eg = g => sum(mv.filter(m => m.tipo === 'egreso' && gOf(m) === g), 'monto');
  const r = { n: O.length, bruto: s.ventas, inc: s.inc, netas, prop: s.prop, com, cInv: ic_.venta, cOtros: eg('costo'), perd: ic_.merma + ic_.ajuste, nom: eg('nomina'), fijo: eg('fijo'), vari: eg('var'), fin: eg('fin'), capex: eg('capex'), otros: sum(mv.filter(m => m.tipo === 'ingreso' && gOf(m) === 'otros'), 'monto'), financ: sum(mv.filter(m => m.tipo === 'ingreso' && gOf(m) === 'financ'), 'monto') };
  r.cv = r.cInv + r.cOtros; r.ub = netas - r.cv - r.perd; r.gop = r.nom + r.fijo + r.vari + r.com; r.uop = r.ub - r.gop; r.un = r.uop - r.fin + r.otros;
  r.egresos = r.cv + r.perd + r.gop + r.fin;
  return r;
}
function debts() {
  const t = dstr();
  const a = S.list('compras').filter(c => c.estado === 'credito').map(c => ({ k: 'c', id: c.id, f: c.f, vence: c.vence || '', quien: c.prov || '—', concepto: 'Compra de ' + (c.items || []).length + ' productos' + (c.factura ? ' · fact. ' + c.factura : ''), monto: +c.total || 0 }));
  const b = S.list('movs').filter(m => m.tipo === 'egreso' && m.pagado === false).map(m => ({ k: 'm', id: m.id, f: m.f, vence: m.vence || '', quien: m.prov || '', concepto: (m.cat ? m.cat + ' · ' : '') + (m.concepto || ''), monto: +m.monto || 0 }));
  return [...a, ...b].map(d => ({ ...d, late: d.vence && d.vence < t })).sort((x, y) => (x.vence || '9').localeCompare(y.vence || '9'));
}
function peCalc() {
  const c = X.cfg(), pe = c.pe || {}, t = dstr(), from = addDays(t, -29), r30 = er(from, t), inc = 1 + (+c.inc || 0) / 100;
  // costos fijos: promedio de los últimos 3 meses con registros
  const ms = [0, -1, -2, -3].map(k => mShift(t.slice(0, 7), k)).map(m => { const x = er(...mR(m)); return x.nom + x.fijo + x.fin }).filter(v => v > 0);
  const autoF = ms.length ? sum(ms, v => v) / ms.length : 0;
  const fcR = r30.netas ? (r30.cInv + r30.cOtros + r30.perd) / r30.netas : NaN, varR = r30.netas ? (r30.vari + r30.com) / r30.netas : 0;
  const autoCv = (Number.isFinite(fcR) && fcR > 0 ? fcR : (+c.foodObj || 32) / 100) + varR;
  const autoT = r30.n ? r30.bruto / r30.n : 30000;
  const F = pe.fijos ?? autoF, cv = pe.cv != null ? pe.cv / 100 : autoCv, tk = pe.ticket ?? autoT, dias = pe.dias ?? 30, meta = pe.meta ?? 0;
  const mc = 1 - cv, peN = mc > 0 ? F / mc : Infinity, peB = peN * inc, metaB = mc > 0 ? (F + meta) / mc * inc : Infinity;
  return { F, cv, tk, dias, meta, mc, peN, peB, metaB, dia: peB / dias, ped: peB / dias / tk, pedMeta: metaB / dias / tk, auto: { F: autoF, cv: autoCv, tk: autoT, fc: fcR, varR }, pe, inc };
}
X.peCalc = peCalc;

X.views.finanzas = () => {
  const d = debts(), late = d.filter(x => x.late).length;
  const T = [['resumen', 'Resumen'], ['movs', 'Gastos e ingresos'], ['cxp', 'Cuentas por pagar', d.length || ''], ['flujo', 'Flujo de caja'], ['er', 'Estado de resultados'], ['pe', 'Punto de equilibrio']];
  const body = { resumen: fResumen, movs: fMovs, cxp: fCxp, flujo: fFlujo, er: fEr, pe: fPe }[ft] || fResumen;
  const mnav = ft === 'cxp' || ft === 'pe' ? '' : `<div class="mnav"><button class="ghost icon" data-a="fm" data-k="-1" aria-label="Mes anterior">‹</button><b>${mName(fm)}</b><button class="ghost icon" data-a="fm" data-k="1" aria-label="Mes siguiente" ${fm >= dstr().slice(0, 7) ? 'disabled' : ''}>›</button></div>`;
  return X.head('Finanzas', 'Contabilidad de gestión del restaurante' + (late ? ` · <b class="bad">${plural(late, 'cuenta vencida', 'cuentas vencidas')}</b>` : ''), mnav) + tabs(T, ft, 'ft') + body();
};

function fResumen() {
  const [from, to] = mR(fm), r = er(from, to), p = peCalc(), today = dstr(), cur = fm === today.slice(0, 7);
  const months = [-5, -4, -3, -2, -1, 0].map(k => mShift(fm, k)), hist = months.map(m => ({ m, r: er(...mR(m)) }));
  const d = debts(), fo = (+X.cfg().foodObj || 32) / 100, fc = r.netas ? (r.cv + r.perd) / r.netas : NaN;
  const elapsed = cur ? +today.slice(8) : dim(fm), proj = cur && elapsed ? r.bruto / elapsed * dim(fm) : r.bruto;
  const gastos = [['Insumos consumidos', r.cInv], ['Otros costos', r.cOtros], ['Mermas y ajustes', r.perd], ['Nómina', r.nom], ['Gastos fijos', r.fijo], ['Gastos variables', r.vari], ['Comisiones', r.com], ['Financieros', r.fin]].filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
  const notes = [];
  if (fc > fo) notes.push(`El costo de ventas va en ${pct(fc)} y tu objetivo es ${pct(fo, 0)}. Revisa precios, porciones y mermas.`);
  if (d.some(x => x.late)) notes.push(`Tienes ${plural(d.filter(x => x.late).length, 'cuenta vencida', 'cuentas vencidas')} por ${cop(sum(d.filter(x => x.late), 'monto'))}.`);
  if (!r.nom && !r.fijo) notes.push('Aún no hay gastos fijos ni nómina registrados este mes: la utilidad se ve más alta de lo real. Regístralos en Gastos e ingresos.');
  return `<div class="kpis">${kpi('Ventas del mes', cop(r.bruto), cur ? `Proyección al cierre ${cop(proj)}` : plural(r.n, 'pedido'), 'ventas', 'hl')}
    ${kpi('Costo de ventas', cop(r.cv + r.perd), `${pct(fc)} de las ventas netas`, 'inventario', fc > fo ? 'warn' : '')}
    ${kpi('Gastos de operación', cop(r.gop + r.fin), 'Nómina, fijos, variables y comisiones', 'finanzas')}
    ${kpi('Utilidad', cop(r.un), r.netas ? `Margen ${pct(r.un / r.netas)}` : '', 'caja', r.un < 0 ? 'warn' : '')}
    ${kpi('Punto de equilibrio', Number.isFinite(p.peB) ? pct(r.bruto / p.peB, 0) : '—', Number.isFinite(p.peB) ? `Necesitas ${short(p.peB)} al mes` : 'Revisa los supuestos', 'alerta', Number.isFinite(p.peB) && proj < p.peB ? 'warn' : '')}
    ${kpi('Por pagar', cop(sum(d, 'monto')), plural(d.length, 'cuenta'), 'camion', d.some(x => x.late) ? 'warn' : '')}</div>
  ${notes.length ? `<div class="note warn">${ic('alerta', 18)}<span>${notes.join(' ')}</span></div>` : ''}
  <div class="cols"><div class="card"><h3>Ventas netas vs. egresos (6 meses)</h3>${vbars(hist.map(h => ({ l: mShort(h.m), v: h.r.netas, v2: h.r.egresos })), { legend: '<span><i></i>Ventas netas</span><span><i class="b2"></i>Costos y gastos</span>' })}
    <div class="scroll"><table class="mini"><thead><tr><th></th>${hist.map(h => `<th class="n">${mShort(h.m)}</th>`).join('')}</tr></thead><tbody><tr><td>Utilidad</td>${hist.map(h => `<td class="n ${h.r.un < 0 ? 'bad' : ''}">${short(h.r.un)}</td>`).join('')}</tr></tbody></table></div></div>
  <div class="card"><h3>¿En qué se va la plata?</h3>${gastos.map(([k, v]) => hbar(k, v, gastos[0][1], `${cop(v)} · ${r.netas ? pct(v / r.netas, 0) : ''}`)).join('') || '<p class="mut">Sin costos registrados este mes.</p>'}
    ${r.capex ? `<p class="hint">Además invertiste ${cop(r.capex)} en equipos (no se resta de la utilidad).</p>` : ''}</div></div>`;
}

function fMovs() {
  const c = X.cfg(), [from, to] = mR(fm), ms = movsIn(from, to).sort((a, b) => b.f.localeCompare(a.f) || (b.ts || 0) - (a.ts || 0)), today = dstr();
  const r = er(from, to), eg = sum(ms.filter(m => m.tipo === 'egreso'), 'monto'), ing = sum(ms.filter(m => m.tipo === 'ingreso'), 'monto');
  const defF = today.slice(0, 7) === fm ? today : to;
  const cats = mvT === 'egreso' ? c.cats.map(x => x.n) : c.icats;
  return `<div class="cols"><form class="card grid" data-f="mov"><h3>Registrar ${mvT === 'egreso' ? 'gasto' : 'ingreso'}</h3>
    <div class="seg"><button type="button" data-a="mvT" data-t="egreso" class="${mvT === 'egreso' ? 'on' : ''}">Gasto</button><button type="button" data-a="mvT" data-t="ingreso" class="${mvT === 'ingreso' ? 'on' : ''}">Otro ingreso</button></div>
    <div class="f2"><label>Fecha<input type="date" name="f" value="${defF}" required></label><label>Categoría<select name="cat">${cats.map(x => `<option>${esc(x)}</option>`).join('')}</select></label></div>
    <label>Concepto<input name="concepto" required placeholder="${mvT === 'egreso' ? 'Ej. Arriendo de diciembre, pago de luz…' : 'Ej. Aporte de Malieth, préstamo…'}"></label>
    <div class="f2"><label>${mvT === 'egreso' ? 'Proveedor o a quién' : 'De quién'}<input name="prov" placeholder="Opcional"></label><label>Monto (COP)<input name="monto" inputmode="numeric" required placeholder="0"></label></div>
    <div class="f2"><label>Medio<select name="medio">${['Efectivo de caja', ...c.medios.map(m => m.n), 'Cuenta bancaria'].map(m => `<option>${esc(m)}</option>`).join('')}</select></label>
    ${mvT === 'egreso' ? `<label>Estado<select name="estado"><option value="pagado">Pagado</option><option value="credito">Por pagar (a crédito)</option></select></label>` : ''}</div>
    ${mvT === 'egreso' ? '<label>Fecha límite de pago (si queda por pagar)<input type="date" name="vence"></label>' : ''}
    <button class="pri big">Guardar</button>
    <p class="hint">${mvT === 'egreso' ? 'Las compras de insumos se registran en Inventario › Compras (suman al stock). Aquí van los demás gastos: nómina, arriendo, servicios, fletes sueltos, mantenimiento…' : 'Las ventas entran solas desde la caja. Aquí van aportes de socios, préstamos u otros ingresos. Aportes y préstamos no cuentan como utilidad.'}</p></form>
  <div class="card"><h3>${mName(fm)}</h3><div class="kv"><span>Ventas (automático desde la caja)</span><b class="ok">${cop(r.bruto)}</b></div><div class="kv"><span>Otros ingresos registrados</span><b>${cop(ing)}</b></div><div class="kv"><span>Gastos registrados</span><b class="bad">${cop(eg)}</b></div><div class="kv"><span>Compras de inventario</span><b>${cop(sum(S.list('compras').filter(x => x.f >= from && x.f <= to), 'total'))}</b></div>
    <p class="acts mt"><button class="ghost" data-a="copyFix">${ic('copiar', 16)} Copiar nómina y fijos del mes anterior</button><button class="ghost" data-a="movCsv">Exportar</button></p></div></div>
  <div class="card mt"><div class="scroll"><table><thead><tr><th>Fecha</th><th>Categoría</th><th>Concepto</th><th>Medio</th><th>Estado</th><th class="n">Monto</th><th></th></tr></thead><tbody>
  ${ms.map(m => `<tr><td>${fd(m.f)}</td><td>${esc(m.cat || '')}<small class="mut">${m.tipo === 'ingreso' ? 'Ingreso' : esc(X.GL[gOf(m)] || '')}</small></td><td>${esc(m.concepto || '')}${m.prov ? `<small class="mut">${esc(m.prov)}</small>` : ''}</td><td>${esc(m.medio || '')}</td><td>${m.tipo === 'egreso' && m.pagado === false ? `<span class="tag ${m.vence && m.vence < today ? 'bad' : 'warn'}">Por pagar${m.vence ? ' · ' + fd(m.vence) : ''}</span>` : '<span class="tag ok">Pagado</span>'}</td><td class="n ${m.tipo === 'ingreso' ? 'ok' : ''}"><b>${m.tipo === 'ingreso' ? '+' : '−'}${cop(m.monto)}</b></td><td class="n"><button class="link del" data-a="movDel" data-id="${esc(m.id)}">Borrar</button></td></tr>`).join('') || `<tr><td colspan="7">${empty('Sin gastos ni ingresos registrados en ' + mName(fm).toLowerCase())}</td></tr>`}</tbody></table></div></div>`;
}

function fCxp() {
  const d = debts(), t = dstr(), late = d.filter(x => x.late), soon = d.filter(x => !x.late && x.vence && x.vence <= addDays(t, 7));
  return `<div class="kpis sm">${kpi('Total por pagar', cop(sum(d, 'monto')), plural(d.length, 'cuenta'), 'finanzas')}${kpi('Vencidas', cop(sum(late, 'monto')), plural(late.length, 'cuenta'), 'alerta', late.length ? 'warn' : '')}${kpi('Vencen en 7 días', cop(sum(soon, 'monto')), plural(soon.length, 'cuenta'), 'camion')}</div>
  <div class="card"><div class="scroll"><table><thead><tr><th>Vence</th><th>A quién</th><th>Concepto</th><th>Desde</th><th class="n">Monto</th><th></th></tr></thead><tbody>${d.map(x => `<tr><td>${x.vence ? `<span class="tag ${x.late ? 'bad' : x.vence <= addDays(t, 7) ? 'warn' : ''}">${x.late ? 'Venció ' : ''}${fd(x.vence)}</span>` : '<span class="mut">Sin fecha</span>'}</td><td><b>${esc(x.quien)}</b></td><td>${esc(x.concepto)}</td><td>${fd(x.f)}</td><td class="n"><b>${cop(x.monto)}</b></td><td class="n"><button class="pri sm" data-a="payDebt" data-k="${x.k}" data-id="${esc(x.id)}">Registrar pago</button></td></tr>`).join('') || `<tr><td colspan="6">${empty('No debes nada', 'Las compras a crédito y los gastos por pagar aparecen aquí.')}</td></tr>`}</tbody></table></div></div>`;
}

function fFlujo() {
  const [from, to] = mR(fm), days = span(from, to <= dstr() ? to : dstr()), E = {}, Sx = {};
  const add = (o, d, v) => { if (d >= from && d <= to) o[d] = (o[d] || 0) + v };
  for (const o of paid(from, to)) { const t = X.tot(o); add(E, dstr(o.c), t.base); add(Sx, dstr(o.c), X.commOf(o)) }
  for (const m of S.list('movs')) { if (m.tipo === 'ingreso') add(E, m.f, +m.monto || 0); else if (m.pagado !== false) add(Sx, m.pagadoF || m.f, +m.monto || 0) }
  for (const c of S.list('compras')) if (c.estado !== 'credito') add(Sx, c.pagadaF || c.f, +c.total || 0);
  let acc = 0; const rows = days.map(d => { acc += (E[d] || 0) - (Sx[d] || 0); return { d, e: E[d] || 0, s: Sx[d] || 0, acc } });
  const te = sum(rows, 'e'), ts = sum(rows, 's');
  return `<div class="kpis sm">${kpi('Entró', cop(te), 'Ventas, aportes y otros ingresos', 'caja')}${kpi('Salió', cop(ts), 'Gastos pagados, compras de contado, comisiones', 'finanzas')}${kpi('Neto del mes', cop(te - ts), te - ts < 0 ? 'Salió más de lo que entró' : 'Quedó a favor', 'ventas', te - ts < 0 ? 'warn' : 'hl')}</div>
  <div class="card"><h3>Entradas y salidas por día</h3>${vbars(rows.map(r => ({ l: r.d.slice(8), v: r.e, v2: r.s })), { labelEvery: rows.length > 16 ? 2 : 1, legend: '<span><i></i>Entradas</span><span><i class="b2"></i>Salidas</span>' })}</div>
  <div class="card mt"><div class="scroll"><table><thead><tr><th>Día</th><th class="n">Entradas</th><th class="n">Salidas</th><th class="n">Neto</th><th class="n">Acumulado</th></tr></thead><tbody>${rows.filter(r => r.e || r.s).reverse().map(r => `<tr><td>${DOW[dow(r.d)]} ${fd(r.d)}</td><td class="n ok">${cop(r.e)}</td><td class="n bad">${cop(r.s)}</td><td class="n">${cop(r.e - r.s)}</td><td class="n"><b>${cop(r.acc)}</b></td></tr>`).join('') || `<tr><td colspan="5"><p class="mut">Sin movimientos de dinero este mes.</p></td></tr>`}</tbody></table></div>
  <p class="hint">Flujo de caja: cuenta el dinero cuando realmente entra o sale. Las compras a crédito cuentan el día en que se pagan.</p></div>`;
}

function fEr() {
  const a = er(...mR(fm)), pm_ = mShift(fm, -1), b = er(...mR(pm_)), y0 = fm.slice(0, 4) + '-01-01', y = er(y0, mR(fm)[1]);
  const L = [['Ventas brutas (con impuesto al consumo)', 'bruto'], ['(−) Impuesto al consumo', 'inc', 1], ['= Ventas netas', 'netas', 0, 'b'], ['(−) Insumos consumidos según recetas', 'cInv', 1], ['(−) Otros costos de insumos', 'cOtros', 1], ['(−) Mermas, desperdicios y ajustes de conteo', 'perd', 1], ['= Utilidad bruta', 'ub', 0, 'b'], ['(−) Nómina y prestaciones', 'nom', 1], ['(−) Gastos fijos', 'fijo', 1], ['(−) Gastos variables', 'vari', 1], ['(−) Comisiones de medios de pago y plataformas', 'com', 1], ['= Utilidad operacional', 'uop', 0, 'b'], ['(−) Gastos financieros', 'fin', 1], ['(+) Otros ingresos', 'otros'], ['= Utilidad antes de impuestos', 'un', 0, 'b t']];
  const cell = (r, k, neg) => `<td class="n ${r[k] < 0 ? 'bad' : ''}">${neg && r[k] ? '−' : ''}${cop(r[k])}</td><td class="n mut">${r.netas ? pct(r[k] / r.netas) : ''}</td>`;
  return `<div class="card"><div class="phead sm"><h3>Estado de resultados</h3><button class="ghost" data-a="erCsv">Exportar</button></div><div class="scroll"><table class="er"><thead><tr><th></th><th class="n">${mName(fm)}</th><th class="n">%</th><th class="n">${mName(pm_)}</th><th class="n">%</th><th class="n">Año a la fecha</th><th class="n">%</th></tr></thead><tbody>
  ${L.map(([n, k, neg, cl]) => `<tr class="${cl || ''}"><td>${n}</td>${cell(a, k, neg)}${cell(b, k, neg)}${cell(y, k, neg)}</tr>`).join('')}</tbody></table></div>
  <div class="cols mt"><div><div class="kv"><span>Propinas recibidas (del personal, no son ingreso)</span><b>${cop(a.prop)}</b></div><div class="kv"><span>Inversiones en equipos (fuera del resultado)</span><b>${cop(a.capex)}</b></div><div class="kv"><span>Aportes y préstamos recibidos</span><b>${cop(a.financ)}</b></div></div>
  <p class="hint">Estado de resultados de gestión: el costo de ventas sale de las recetas de cada plato vendido, valoradas a costo promedio con flete incluido, más las mermas registradas. No reemplaza la contabilidad formal ante la DIAN, pero tu contador puede partir de aquí.</p></div></div>`;
}

function fPe() {
  const p = peCalc(), c = X.cfg(), t = dstr(), cur = er(t.slice(0, 7) + '-01', t), el = +t.slice(8), ritmo = cur.bruto / el * dim(t.slice(0, 7));
  const ok = Number.isFinite(p.peB);
  const sc = [-0.1, 0, 0.1].map(dt => [-0.05, 0, 0.05].map(dc => { const mc = 1 - (p.cv + dc); return mc > 0 ? (p.F + p.meta) / mc * p.inc / p.dias / (p.tk * (1 + dt)) : Infinity }));
  const v = (k, val, d) => p.pe[k] != null ? (k === 'cv' ? String(p.pe[k]).replace('.', ',') : num(p.pe[k])) : '';
  return `<div class="cols"><div class="card pe"><h3>Para no perder plata necesitas vender</h3>
    <div class="bigtot"><span>Al mes</span><b>${ok ? cop(p.peB) : '—'}</b></div>
    <div class="kpis sm">${kpi('Al día', ok ? cop(p.dia) : '—', `Abriendo ${p.dias} días al mes`)}${kpi('Pedidos al día', ok ? qn(Math.ceil(p.ped), 0) : '—', `Con ticket de ${cop(p.tk)}`)}${p.meta ? kpi('Para ganar ' + short(p.meta) + ' al mes', Number.isFinite(p.metaB) ? cop(p.metaB) : '—', Number.isFinite(p.pedMeta) ? `${qn(Math.ceil(p.pedMeta), 0)} pedidos al día` : '', '', 'hl') : ''}</div>
    <div class="progress"><span style="width:${ok ? Math.min(100, ritmo / p.peB * 100).toFixed(1) : 0}%"></span></div>
    <p class="mut">Este mes llevas ${cop(cur.bruto)} en ${plural(el, 'día')}. A este ritmo cerrarías en <b>${cop(ritmo)}</b>${ok ? `, ${ritmo >= p.peB ? '<b class="ok">por encima</b>' : '<b class="bad">por debajo</b>'} del punto de equilibrio.` : '.'}</p>
    <p class="hint">Cómo se calcula: cada $100 que vendes (sin impuesto) dejan ${cop(p.mc * 100)} para cubrir los costos fijos, porque ${pct(p.cv)} se va en insumos, mermas, comisiones y gastos variables. Costos fijos ÷ ${pct(p.mc)} = punto de equilibrio.</p></div>
  <form class="card grid" data-f="pe"><h3>Supuestos</h3><p class="mut">Déjalos en blanco para usar lo que registra la app (últimos 30 días y promedio de fijos).</p>
    <label>Costos fijos al mes: nómina, arriendo, servicios… (COP)<input name="fijos" inputmode="numeric" value="${v('fijos')}" placeholder="Automático: ${num(p.auto.F)}"></label>
    <label>Costo variable (% de las ventas netas)<input name="cv" inputmode="decimal" value="${v('cv')}" placeholder="Automático: ${pct(p.auto.cv).replace('%', '')}"></label>
    <div class="f2"><label>Ticket promedio (COP)<input name="ticket" inputmode="numeric" value="${v('ticket')}" placeholder="Automático: ${num(p.auto.tk)}"></label><label>Días abiertos al mes<input name="dias" inputmode="numeric" value="${p.pe.dias ?? ''}" placeholder="30"></label></div>
    <label>Utilidad que quieres ganar al mes (COP)<input name="meta" inputmode="numeric" value="${v('meta')}" placeholder="0"></label>
    <button class="pri">Recalcular</button>${!p.auto.F && p.pe.fijos == null ? '<p class="note warn">Aún no hay nómina ni gastos fijos registrados. Escribe aquí un estimado o regístralos en Gastos e ingresos.</p>' : ''}</form></div>
  <div class="card mt"><h3>Escenarios: pedidos diarios que necesitas${p.meta ? ' para tu meta' : ''}</h3><div class="scroll"><table><thead><tr><th>Ticket promedio</th><th class="n">Costo variable ${pct(p.cv - .05, 0)}</th><th class="n">Actual ${pct(p.cv, 0)}</th><th class="n">${pct(p.cv + .05, 0)}</th></tr></thead><tbody>${[-0.1, 0, 0.1].map((dt, i) => `<tr><td>${cop(p.tk * (1 + dt))}${dt ? ` (${dt > 0 ? '+' : '−'}10%)` : ' (actual)'}</td>${sc[i].map((x, j) => `<td class="n ${i === 1 && j === 1 ? 'hl' : ''}">${Number.isFinite(x) ? qn(Math.ceil(x), 0) : '—'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
  <p class="hint">Subir el ticket (bebidas, entradas, postres) o bajar el costo variable (mermas, compras consolidadas, flete) reduce los pedidos que necesitas cada día.</p></div>`;
}

/* ================= eventos ================= */
Object.assign(X.actions, {
  rg: b => { rg = b.dataset.r; X.render() },
  ft: b => { ft = b.dataset.t; X.render(); scrollTo(0, 0) },
  fm: b => { const n = mShift(fm, +b.dataset.k); if (n <= dstr().slice(0, 7)) fm = n; X.render() },
  mvT: b => { mvT = b.dataset.t; X.render() },
  movDel: b => { const id = b.dataset.id; X.ask('Borrar registro', 'Se elimina este gasto o ingreso.', 'Borrar', async () => { await S.remove('movs', id); X.render() }) },
  payDebt: b => { debt = { k: b.dataset.k, id: b.dataset.id }; X.openModal('payDebt') },
  copyFix: () => {
    const pm_ = mShift(fm, -1), [f0, f1] = mR(pm_), src = movsIn(f0, f1).filter(m => m.tipo === 'egreso' && ['nomina', 'fijo'].includes(gOf(m)));
    if (!src.length) return toast('El mes anterior no tiene nómina ni gastos fijos registrados', 1);
    X.ask('Copiar gastos fijos', `Se crean ${plural(src.length, 'gasto')} en ${mName(fm)} como "por pagar", por ${cop(sum(src, 'monto'))}. Luego marcas cada uno como pagado.`, 'Copiar', async () => {
      await S.saveMany(src.map(m => ({ t: 'movs', f: fm + '-' + pad(Math.min(+m.f.slice(8), dim(fm))), ts: Date.now(), tipo: 'egreso', cat: m.cat, concepto: m.concepto, prov: m.prov || '', monto: m.monto, medio: m.medio === 'Efectivo de caja' ? 'Cuenta bancaria' : m.medio, pagado: false, vence: fm + '-' + pad(Math.min(+m.f.slice(8), dim(fm))), un: X.me().nombre })));
      ft = 'cxp'; toast('Gastos copiados'); X.render();
    });
  },
  movCsv: () => { const [a, b] = mR(fm); download(`gastos-ingresos-${fm}.csv`, csv([['Fecha', 'Tipo', 'Categoría', 'Grupo', 'Concepto', 'Tercero', 'Medio', 'Estado', 'Monto'], ...movsIn(a, b).sort((x, y) => x.f.localeCompare(y.f)).map(m => [m.f, m.tipo, m.cat, X.GL[gOf(m)] || gOf(m), m.concepto, m.prov, m.medio, m.pagado === false ? 'Por pagar' : 'Pagado', Math.round(m.monto)])])) },
  erCsv: () => { const r = er(...mR(fm)); download(`estado-resultados-${fm}.csv`, csv([['Concepto', mName(fm)], ['Ventas brutas', r.bruto], ['Impuesto al consumo', r.inc], ['Ventas netas', r.netas], ['Insumos consumidos', r.cInv], ['Otros costos', r.cOtros], ['Mermas y ajustes', r.perd], ['Utilidad bruta', r.ub], ['Nómina', r.nom], ['Gastos fijos', r.fijo], ['Gastos variables', r.vari], ['Comisiones', r.com], ['Utilidad operacional', r.uop], ['Gastos financieros', r.fin], ['Otros ingresos', r.otros], ['Utilidad antes de impuestos', r.un]].map(x => [x[0], typeof x[1] === 'number' ? Math.round(x[1]) : x[1]]))) },
  vCsvO: () => { const [a, b] = range(); download(`pedidos-${a}-a-${b}.csv`, csv([['Número', 'Fecha', 'Hora', 'Tipo', 'Dónde', 'Atendió', 'Cobró', 'Subtotal', 'Descuento', 'Venta', 'Imp. consumo', 'Propina', 'Total cobrado', 'Medios de pago'], ...paid(a, b).sort((x, y) => x.c - y.c).map(o => { const t = X.tot(o); return [o.num, dstr(o.c), hm(o.c), o.tipo, X.where(o), o.un, o.cob, Math.round(t.sub), Math.round(t.desc), Math.round(t.base), Math.round(t.inc), Math.round(t.prop), Math.round(t.total), (o.pagos || []).map(p => p.m + ' ' + Math.round(p.v)).join(' + ')] })])) },
  vCsvP: () => { const [a, b] = range(), P = {}; for (const o of paid(a, b)) for (const l of o.items || []) { P[l.n] = P[l.n] || [0, 0]; P[l.n][0] += l.q; P[l.n][1] += l.p * l.q } download(`productos-${a}-a-${b}.csv`, csv([['Producto', 'Cantidad', 'Ventas'], ...Object.entries(P).sort((x, y) => y[1][1] - x[1][1]).map(([n, v]) => [n, v[0], Math.round(v[1])])])) },
});
X.modals = { ...(X.modals || {}), payDebt: () => {
  const x = debts().find(d => d.k === debt.k && d.id === debt.id); if (!x) return '<p>Ya estaba pagada.</p><div class="acts"><button class="ghost" data-a="close">Cerrar</button></div>';
  return `<h2>Registrar pago</h2><p><b>${esc(x.quien)}</b> · ${esc(x.concepto)}</p><div class="bigtot"><span>Monto</span><b>${cop(x.monto)}</b></div>
  <form data-f="payDebt" class="grid"><div class="f2"><label>Fecha del pago<input type="date" name="f" value="${dstr()}"></label><label>Medio<select name="medio">${['Efectivo de caja', ...X.cfg().medios.map(m => m.n), 'Cuenta bancaria'].map(m => `<option>${esc(m)}</option>`).join('')}</select></label></div>
  <div class="acts"><button class="pri big">Marcar como pagada</button><button type="button" class="ghost" data-a="close">Cancelar</button></div></form>`;
} };
Object.assign(X.forms, {
  mov: async (f, v) => {
    const monto = pm(v('monto')); if (monto <= 0) return toast('Escribe el monto', 1);
    const cred = mvT === 'egreso' && f.estado && f.estado.value === 'credito', medio = f.medio.value;
    await S.save('movs', { f: v('f') || dstr(), ts: Date.now(), tipo: mvT, cat: f.cat.value, concepto: v('concepto'), prov: v('prov'), monto, medio, pagado: !cred, vence: cred ? v('vence') : '', pagadoF: cred ? '' : v('f'), turno: !cred && medio === 'Efectivo de caja' && X.turno ? X.turno() : null, un: X.me().nombre });
    toast(mvT === 'egreso' ? (cred ? 'Gasto guardado como cuenta por pagar' : 'Gasto registrado') : 'Ingreso registrado'); X.render();
  },
  payDebt: async (f, v) => {
    const fecha = v('f') || dstr(), medio = f.medio.value, turno = medio === 'Efectivo de caja' && X.turno ? X.turno() : null;
    if (debt.k === 'c') { const c = S.get('compras', debt.id); await S.save('compras', { ...c, estado: 'pagada', medio, pagadaF: fecha, turno }) }
    else { const m = S.get('movs', debt.id); await S.save('movs', { ...m, pagado: true, pagadoF: fecha, medio, turno }) }
    debt = null; X.closeModal(); toast('Pago registrado'); X.render();
  },
  pe: async (f, v) => {
    const rec = S.get('cfg', 'main') || { id: 'main' }, o = s => v(s) === '' ? null : s === 'cv' ? pq(v(s)) : pm(v(s));
    await S.save('cfg', { ...rec, pe: { fijos: o('fijos'), cv: o('cv'), ticket: o('ticket'), dias: v('dias') ? Math.max(1, Math.round(pq(v('dias')))) : null, meta: o('meta') } });
    toast('Punto de equilibrio recalculado'); X.render();
  },
});
X.changes.fin = t => {
  if (t.dataset.a2 === 'rf' || t.dataset.a2 === 'rt') { if (t.dataset.a2 === 'rf') rf = t.value; else rt = t.value; X.render(); return true }
};
