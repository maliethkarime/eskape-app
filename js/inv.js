// Inventario: insumos, compras con flete, consumo por receta, mermas, conteo físico,
// alertas de faltantes y lista de surtido por proveedor (pensada para viajes de abastecimiento).
import * as S from './store.js';
import { X } from './ctx.js';
import { $, $$, esc, cop, num, qn, pm, pq, pct, dstr, addDays, daysBetween, fd, fdt, sum, ic, toast, plural, kpi, tabs, empty, hbar, csv, download } from './ui.js';

const UNITS = ['kg', 'g', 'lb', 'L', 'ml', 'und', 'paquete', 'caja', 'botella', 'bulto', 'galón', 'docena'];
const TIPOS = { inicial: 'Inventario inicial', compra: 'Compra', venta: 'Venta', merma: 'Merma', desperdicio: 'Desperdicio', ajuste: 'Ajuste por conteo' };
const MOTIVOS = ['Vencido', 'Dañado o podrido', 'Mal almacenamiento', 'Se rompió o derramó', 'Error de preparación', 'Devuelto por el cliente', 'Sobrante del día', 'Faltante sin explicación', 'Consumo del personal', 'Otro'];
const EST = { agotado: ['Agotado', 'bad'], urgente: ['Urgente', 'bad'], pedir: ['Pedir ya', 'warn'], ok: ['Bien', 'ok'] };

/* ---------- modelo calculado (se recalcula solo cuando cambian datos) ---------- */
let ver = 0, M = null, Mv = -1;
S.onChange(() => { ver++ });
const roundQ = (q, u) => u === 'und' || u === 'paquete' || u === 'caja' || u === 'botella' || u === 'bulto' || u === 'docena' ? Math.ceil(q) : Math.ceil(q * 2) / 2;
function model() {
  if (M && Mv === ver) return M;
  const c = X.cfg(), today = dstr(), win = addDays(today, -13), ciclo = +c.ciclo || 7, seg = +c.seg || 0;
  const st = {}, cons = {}; let first = today;
  for (const m of S.list('invm')) {
    if (m.f && m.f < first) first = m.f;
    for (const l of m.lines || []) {
      st[l.i] = (st[l.i] || 0) + (+l.q || 0);
      if ((m.tipo === 'venta' || m.tipo === 'merma' || m.tipo === 'desperdicio') && m.f >= win && l.q < 0) cons[l.i] = (cons[l.i] || 0) - l.q;
    }
  }
  const days = Math.max(1, Math.min(14, daysBetween(first, today) + 1));
  const rows = S.list('ings').filter(g => g.activo !== false).map(g => {
    const s = st[g.id] || 0, d = (cons[g.id] || 0) / days, L = +g.lead || 0, min = +g.min || 0, cov = d > 0 ? s / d : Infinity;
    let e = 'ok';
    if (s <= 0) e = 'agotado';
    else if (s <= min || cov <= L + seg) e = 'urgente';
    else if (d > 0 ? cov <= L + seg + ciclo : s <= min * 1.5) e = 'pedir';
    const obj = Math.max(+g.max || 0, min, d * (ciclo + L + seg)), sug = e === 'ok' ? 0 : roundQ(Math.max(0, obj - Math.max(0, s)), g.unidad);
    const lim = d > 0 ? addDays(today, Math.max(0, Math.floor(cov - L - seg))) : (e === 'ok' ? '' : today);
    return { g, s, d, cov, e, sug, obj, lim, val: Math.max(0, s) * (+g.costo || 0) };
  });
  M = { rows, by: Object.fromEntries(rows.map(r => [r.g.id, r])), days, ciclo, seg }; Mv = ver;
  return M;
}
const stockOf = id => (model().by[id] || {}).s || 0;
const ingName = id => (S.get('ings', id) || {}).nombre || 'Insumo borrado';
const provs = () => [...new Set([...S.list('ings').map(g => g.prov), ...S.list('compras').map(c => c.prov)].filter(Boolean))].sort();

/* ---------- funciones que usan otros módulos ---------- */
X.recipeCost = rec => sum(rec || [], l => ((S.get('ings', l.i) || {}).costo || 0) * (+l.q || 0));
X.invAlerts = () => model().rows.filter(r => r.e !== 'ok').length;
X.lowProds = () => {
  const bad = new Set(model().rows.filter(r => r.e === 'agotado' || r.e === 'urgente').map(r => r.g.id));
  return new Set(S.list('prods').filter(p => (p.receta || []).some(l => bad.has(l.i))).map(p => p.id));
};
X.consumeSale = async o => {
  if (S.list('invm').some(m => m.ref === o.id)) return;
  const agg = {};
  for (const l of o.items || []) { const p = S.get('prods', l.pid); for (const r of (p && p.receta) || []) agg[r.i] = (agg[r.i] || 0) + (+r.q || 0) * l.q }
  const lines = Object.entries(agg).filter(([i, q]) => S.get('ings', i) && q).map(([i, q]) => ({ i, q: -q, c: S.get('ings', i).costo || 0 }));
  if (lines.length) await S.save('invm', { tipo: 'venta', f: dstr(o.c || Date.now()), ts: o.c || Date.now(), ref: o.id, num: o.num, lines, un: o.cob || '' });
};
// Costo del inventario consumido entre dos fechas (para el estado de resultados).
X.invCost = (from, to) => {
  const r = { venta: 0, merma: 0, ajuste: 0 };
  for (const m of S.list('invm')) {
    if (!m.f || m.f < from || m.f > to) continue;
    const v = sum(m.lines || [], l => -(+l.q || 0) * (+l.c || 0));
    if (m.tipo === 'venta') r.venta += v; else if (m.tipo === 'merma' || m.tipo === 'desperdicio') r.merma += v; else if (m.tipo === 'ajuste') r.ajuste += v;
  }
  return r;
};
X.invValue = () => sum(model().rows, 'val');

/* ---------- estado de la pantalla ---------- */
let tab = 'resumen', ed = null, cp = null, cnt = {}, cntCat = '', kx = '', iq = '', mf = { tipo: 'merma' };

X.views.inventario = () => {
  const m = model(), alert = m.rows.filter(r => r.e !== 'ok').length;
  const T = [['resumen', 'Resumen'], ['insumos', 'Insumos'], ['compras', 'Compras'], ['surtido', 'Surtido', alert || ''], ['mermas', 'Mermas y desperdicios'], ['conteo', 'Conteo físico'], ['kardex', 'Movimientos']];
  const body = { resumen: vResumen, insumos: vInsumos, compras: vCompras, surtido: vSurtido, mermas: vMermas, conteo: vConteo, kardex: vKardex }[tab] || vResumen;
  return X.head('Inventario', `${plural(m.rows.length, 'insumo')} · valor en bodega ${cop(X.invValue())}`, `<button class="ghost" data-a="mermaGo">${ic('basura', 18)} Registrar merma</button><button class="pri" data-a="cpNew">${ic('mas', 18)} Registrar compra</button>`)
    + tabs(T, tab, 'invTab') + body();
};

/* ---------- resumen ---------- */
function vResumen() {
  const m = model(), today = dstr(), mes = today.slice(0, 7) + '-01';
  const need = m.rows.filter(r => r.e !== 'ok').sort((a, b) => (a.cov - b.cov) || (a.s - b.s));
  const ago = m.rows.filter(r => r.e === 'agotado').length, urg = m.rows.filter(r => r.e === 'urgente').length;
  const mer = X.invCost(mes, today).merma, cons = X.invCost(mes, today).venta;
  const comp = S.list('compras').filter(c => c.f >= addDays(today, -89)), fl = sum(comp, 'flete'), sub = sum(comp, 'sub');
  const lim = need.map(r => r.lim).filter(Boolean).sort()[0];
  const byCat = {}; for (const r of m.rows) byCat[r.g.cat || 'Sin categoría'] = (byCat[r.g.cat || 'Sin categoría'] || 0) + r.val;
  const catE = Object.entries(byCat).sort((a, b) => b[1] - a[1]), totV = X.invValue();
  const vence = S.list('compras').flatMap(c => (c.items || []).filter(l => l.vence && l.vence <= addDays(today, 7) && stockOf(l.i) > 0).map(l => ({ ...l, prov: c.prov }))).sort((a, b) => a.vence.localeCompare(b.vence));
  return `<div class="kpis">${kpi('Valor del inventario', cop(totV), 'A costo promedio', 'inventario')}
    ${kpi('Por surtir', String(need.length), ago || urg ? `${ago} agotados · ${urg} urgentes` : 'Nada urgente', 'alerta', need.length ? 'warn' : '')}
    ${kpi('Despachar pedido a más tardar', lim ? (lim <= today ? 'Hoy' : fd(lim)) : '—', lim ? 'Para que llegue antes de que se acabe' : 'Todo cubierto', 'camion', lim && lim <= addDays(today, 1) ? 'hl' : '')}
    ${kpi('Mermas del mes', cop(mer), cons ? pct(mer / cons) + ' del consumo' : 'Valoradas a costo', 'basura')}
    ${kpi('Flete sobre compras', sub ? pct(fl / sub) : '—', sub ? `${cop(fl)} en 90 días` : 'Registra el flete en cada compra', 'camion')}</div>
  <div class="cols"><div class="card"><div class="phead sm"><h3>Lo que se está acabando</h3><button class="link" data-a="invTab" data-t="surtido">Ver lista de surtido</button></div>
    ${need.length ? `<div class="scroll"><table><thead><tr><th>Insumo</th><th class="n">Hay</th><th class="n">Alcanza</th><th class="n">Pedir</th><th></th></tr></thead><tbody>${need.slice(0, 10).map(r => `<tr><td><b>${esc(r.g.nombre)}</b><small class="mut">${esc(r.g.prov || '')}</small></td><td class="n">${qn(r.s)} ${esc(r.g.unidad)}</td><td class="n">${covTxt(r)}</td><td class="n">${qn(r.sug)} ${esc(r.g.unidad)}</td><td>${estTag(r)}</td></tr>`).join('')}</tbody></table></div>` : empty('Todo el inventario está cubierto', `Para ${m.ciclo} días de ciclo de surtido más ${m.seg} de seguridad.`)}</div>
  <div class="card"><h3>Valor por categoría</h3>${catE.map(([k, v]) => hbar(k, v, catE[0][1])).join('') || '<p class="mut">Sin insumos.</p>'}
    <h3 class="mt">Próximos a vencer (7 días)</h3>${vence.map(l => `<div class="kv"><span>${esc(ingName(l.i))} <small class="mut">· ${esc(l.prov || '')}</small></span><b class="${l.vence < today ? 'bad' : ''}">${l.vence < today ? 'Venció ' : ''}${fd(l.vence)}</b></div>`).join('') || '<p class="mut">Nada por vencer. Anota la fecha de vencimiento al registrar compras de perecederos.</p>'}</div></div>
  <p class="hint">El consumo diario se calcula con las ventas (por receta) y mermas de los últimos ${plural(m.days, 'día')}. El ciclo de surtido (${m.ciclo} días) y los días de seguridad (${m.seg}) se cambian en Ajustes; el tiempo de entrega se pone en cada insumo.</p>`;
}
const covTxt = r => r.s <= 0 ? '<b class="bad">Nada</b>' : r.cov === Infinity ? '<span class="mut">Sin consumo</span>' : `${qn(r.cov, 1)} días`;
const estTag = r => `<span class="tag ${EST[r.e][1]}">${EST[r.e][0]}</span>`;

/* ---------- insumos ---------- */
function vInsumos() {
  const m = model(), c = X.cfg(), rows = m.rows.filter(r => !iq || (r.g.nombre + ' ' + (r.g.cat || '') + ' ' + (r.g.prov || '')).toLowerCase().includes(iq.toLowerCase())).sort((a, b) => a.g.nombre.localeCompare(b.g.nombre));
  return (ed ? ingEditor(c) : '') + `<div class="card"><div class="phead sm"><input id="iq" placeholder="Buscar insumo, categoría o proveedor" value="${esc(iq)}" aria-label="Buscar insumo" style="max-width:360px"><div class="acts"><button class="ghost" data-a="ingCsv">Exportar</button><button class="pri" data-a="ingNew">${ic('mas', 18)} Nuevo insumo</button></div></div>
  <div class="scroll"><table><thead><tr><th>Insumo</th><th>Categoría</th><th class="n">Hay</th><th class="n">Mínimo</th><th class="n">Consumo/día</th><th class="n">Alcanza</th><th class="n">Costo unit.</th><th class="n">Valor</th><th>Estado</th><th></th></tr></thead>
  <tbody>${rows.map(r => `<tr><td><b>${esc(r.g.nombre)}</b>${r.g.ej ? ' <span class="tag">ejemplo</span>' : ''}<small class="mut">${esc(r.g.prov || 'Sin proveedor')} · entrega ${r.g.lead || 0} d</small></td><td>${esc(r.g.cat || '')}</td><td class="n"><b>${qn(r.s)}</b> ${esc(r.g.unidad)}</td><td class="n">${qn(r.g.min || 0)}</td><td class="n">${r.d ? qn(r.d) : '—'}</td><td class="n">${covTxt(r)}</td><td class="n">${cop(r.g.costo)}</td><td class="n">${cop(r.val)}</td><td>${estTag(r)}</td><td class="n"><button class="link" data-a="ingEdit" data-id="${esc(r.g.id)}">Editar</button></td></tr>`).join('') || `<tr><td colspan="10">${empty('No hay insumos', 'Crea los ingredientes y productos que compras: arroz, pescado, gaseosas, desechables…')}</td></tr>`}</tbody></table></div></div>`;
}
function ingEditor(c) {
  const g = ed, isNew = !g.id;
  return `<form class="card editor" data-f="ing"><div class="phead sm"><h2>${isNew ? 'Nuevo insumo' : 'Editar ' + esc(g.nombre)}</h2><button type="button" class="ghost" data-a="ingCancel">Cerrar</button></div>
  <div class="f3"><label>Nombre<input name="nombre" value="${esc(g.nombre || '')}" required data-autofocus></label>
  <label>Unidad de medida<select name="unidad">${UNITS.map(u => `<option${u === (g.unidad || 'kg') ? ' selected' : ''}>${u}</option>`).join('')}</select></label>
  <label>Categoría<select name="cat">${c.icatsInv.map(x => `<option${x === g.cat ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></label>
  <label>Proveedor habitual<input name="prov" list="provs" value="${esc(g.prov || '')}" placeholder="Ej. Distribuidora Quibdó"></label>
  <label>Costo por unidad (COP)<input name="costo" inputmode="numeric" value="${g.costo ? num(g.costo) : ''}" placeholder="Se actualiza con cada compra"></label>
  <label>Días que tarda en llegar<input name="lead" inputmode="numeric" value="${g.lead ?? 2}"></label>
  <label>Mínimo (alerta)<input name="min" inputmode="decimal" value="${String(g.min ?? '').replace('.', ',')}"></label>
  <label>Máximo / nivel ideal<input name="max" inputmode="decimal" value="${String(g.max ?? '').replace('.', ',')}"></label>
  ${isNew ? `<label>Cantidad que hay hoy<input name="ini" inputmode="decimal" placeholder="0"></label>` : `<label>Hay en sistema<input value="${qn(stockOf(g.id))} ${esc(g.unidad)}" disabled></label>`}</div>
  <datalist id="provs">${provs().map(p => `<option value="${esc(p)}">`).join('')}</datalist>
  <p class="hint">La alerta salta cuando queda menos del mínimo o cuando lo que hay no alcanza para el tiempo de entrega más los días de seguridad. ${isNew ? '' : 'Para corregir la cantidad usa Conteo físico.'}</p>
  <div class="acts"><button class="pri big">Guardar insumo</button>${isNew ? '' : '<button type="button" class="ghost del" data-a="ingDel">Eliminar</button>'}</div></form>`;
}

/* ---------- compras ---------- */
function vCompras() {
  const cs = S.list('compras').sort((a, b) => (b.f || '').localeCompare(a.f || '') || b.upd - a.upd).slice(0, 80), today = dstr();
  const mes = cs.filter(c => c.f >= today.slice(0, 7) + '-01');
  return (cp ? cpEditor() : '') + `<div class="kpis sm">${kpi('Compras del mes', cop(sum(mes, 'total')), plural(mes.length, 'compra'))}${kpi('Flete del mes', cop(sum(mes, 'flete')), sum(mes, 'sub') ? pct(sum(mes, 'flete') / sum(mes, 'sub')) + ' sobre la mercancía' : '')}${kpi('A crédito sin pagar', cop(sum(S.list('compras').filter(c => c.estado === 'credito'), 'total')), 'Se pagan en Finanzas', '', '')}</div>
  <div class="card"><div class="scroll"><table><thead><tr><th>Fecha</th><th>Proveedor</th><th>Productos</th><th class="n">Mercancía</th><th class="n">Flete</th><th class="n">Total</th><th>Pago</th><th></th></tr></thead><tbody>
  ${cs.map(c => `<tr><td>${fd(c.f)}</td><td><b>${esc(c.prov || '—')}</b>${c.factura ? `<small class="mut">Fact. ${esc(c.factura)}</small>` : ''}</td><td>${esc((c.items || []).map(l => ingName(l.i)).slice(0, 3).join(', '))}${(c.items || []).length > 3 ? ` y ${c.items.length - 3} más` : ''}</td><td class="n">${cop(c.sub)}</td><td class="n">${cop(c.flete)}</td><td class="n"><b>${cop(c.total)}</b></td><td>${c.estado === 'credito' ? `<span class="tag warn">Crédito${c.vence ? ' · vence ' + fd(c.vence) : ''}</span>` : `<span class="tag ok">${esc(c.medio || 'Pagada')}</span>`}</td><td class="n"><button class="link" data-a="cpView" data-id="${esc(c.id)}">Ver</button></td></tr>`).join('') || `<tr><td colspan="8">${empty('Aún no hay compras', 'Cada compra suma al inventario y actualiza el costo de los insumos y de las recetas.')}</td></tr>`}</tbody></table></div></div>`;
}
function cpEditor() {
  const ings = S.list('ings').filter(g => g.activo !== false).sort((a, b) => a.nombre.localeCompare(b.nombre)), c = X.cfg();
  const subT = sum(cp.items, l => pm(l.v)), fl = pm(cp.flete);
  return `<div class="card editor"><div class="phead sm"><h2>Registrar compra</h2><button class="ghost" data-a="cpCancel">Cerrar</button></div>
  <div class="f3"><label>Fecha<input type="date" data-cp="f" value="${esc(cp.f)}"></label><label>Proveedor<input data-cp="prov" list="provs" value="${esc(cp.prov)}" placeholder="¿A quién se le compró?"></label><label>No. de factura o remisión<input data-cp="factura" value="${esc(cp.factura)}" placeholder="Opcional"></label></div>
  <datalist id="provs">${provs().map(p => `<option value="${esc(p)}">`).join('')}</datalist>
  <h3 class="mt">Productos comprados</h3>
  <div class="rline hd"><span>Insumo</span><span>Cantidad</span><span></span><span>Valor total de la línea</span><span>Vence</span><span></span></div>
  ${cp.items.map((l, i) => { const g = S.get('ings', l.i); return `<div class="rline cl"><select data-cl="${i}" data-k="i" aria-label="Insumo"><option value="">Elegir insumo…</option>${ings.map(x => `<option value="${esc(x.id)}"${x.id === l.i ? ' selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select><input data-cl="${i}" data-k="q" inputmode="decimal" value="${esc(l.q)}" placeholder="Cant." aria-label="Cantidad"><span class="mut">${g ? esc(g.unidad) : ''}</span><input data-cl="${i}" data-k="v" inputmode="numeric" value="${esc(l.v)}" placeholder="$ total" aria-label="Valor total"><input type="date" data-cl="${i}" data-k="vence" value="${esc(l.vence || '')}" aria-label="Fecha de vencimiento"><button class="ghost icon del" data-a="clDel" data-i="${i}" aria-label="Quitar">${ic('basura', 18)}</button><small class="mut full" data-cu="${i}">${cuTxt(l, subT, fl)}</small></div>` }).join('')}
  <p class="acts"><button class="ghost" data-a="clAdd">${ic('mas', 16)} Agregar producto</button><span class="mut">¿Falta un insumo? Créalo en la pestaña Insumos.</span></p>
  <div class="f3 mt"><label>Flete y transporte (lancha, carro, cargue)<input data-cp="flete" inputmode="numeric" value="${esc(cp.flete)}" placeholder="0"></label>
  <label>¿Cómo se pagó?<select data-cp="estado"><option value="pagada"${cp.estado === 'pagada' ? ' selected' : ''}>Pagada de contado</option><option value="credito"${cp.estado === 'credito' ? ' selected' : ''}>A crédito (queda por pagar)</option></select></label>
  ${cp.estado === 'credito' ? `<label>Fecha límite de pago<input type="date" data-cp="vence" value="${esc(cp.vence)}"></label>` : `<label>Medio de pago<select data-cp="medio">${['Efectivo de caja', ...c.medios.map(m => m.n)].map(m => `<option${m === cp.medio ? ' selected' : ''}>${esc(m)}</option>`).join('')}</select></label>`}</div>
  <div class="kpis sm" id="cpTot">${cpTot(subT, fl)}</div>
  <p class="hint">El flete se reparte entre los productos según su valor, para que el costo de cada insumo (y de cada plato) incluya lo que cuesta traerlo hasta Río Quito.</p>
  <div class="acts"><button class="pri big" data-a="cpSave">Guardar compra y sumar al inventario</button></div></div>`;
}
const cpTot = (subT, fl) => kpi('Mercancía', cop(subT)) + kpi('Flete', cop(fl), subT ? pct(fl / subT) + ' de la compra' : '') + kpi('Total compra', cop(subT + fl), '', '', 'hl');
function cuTxt(l, subT, fl) {
  const g = S.get('ings', l.i), q = pq(l.q), v = pm(l.v), u = q ? (v + (subT ? v / subT * fl : 0)) / q : 0;
  return u ? `Costo puesto en el restaurante: ${cop(u)} por ${g ? esc(g.unidad) : 'unidad'}${g && g.costo ? ` (antes ${cop(g.costo)})` : ''}` : '';
}
function cpLive() {
  const subT = sum(cp.items, l => pm(l.v)), fl = pm(cp.flete), t = $('#cpTot'); if (t) t.innerHTML = cpTot(subT, fl);
  cp.items.forEach((l, i) => { const e = $(`[data-cu="${i}"]`); if (e) e.innerHTML = cuTxt(l, subT, fl) });
}
function cpViewHtml(d) {
  const c = S.get('compras', d.id); if (!c) return '<p>Compra no encontrada.</p>';
  return `<h2>Compra · ${esc(c.prov || '')}</h2><p class="mut">${fd(c.f)}${c.factura ? ' · Fact. ' + esc(c.factura) : ''} · registró ${esc(c.un || '')}</p>
  <div class="scroll"><table><thead><tr><th>Insumo</th><th class="n">Cantidad</th><th class="n">Valor</th><th class="n">Costo puesto</th></tr></thead><tbody>${(c.items || []).map(l => `<tr><td>${esc(ingName(l.i))}${l.vence ? `<small class="mut">Vence ${fd(l.vence)}</small>` : ''}</td><td class="n">${qn(l.q)}</td><td class="n">${cop(l.v)}</td><td class="n">${cop(l.u)}</td></tr>`).join('')}</tbody></table></div>
  <div class="kv"><span>Mercancía</span><b>${cop(c.sub)}</b></div><div class="kv"><span>Flete</span><b>${cop(c.flete)}</b></div><div class="kv big"><span>Total</span><b>${cop(c.total)}</b></div>
  <div class="kv"><span>Pago</span><b>${c.estado === 'credito' ? 'A crédito, sin pagar' + (c.vence ? ' · vence ' + fd(c.vence) : '') : esc(c.medio || 'Pagada') + (c.pagadaF ? ' · ' + fd(c.pagadaF) : '')}</b></div>
  <div class="acts mt"><button class="ghost" data-a="close">Cerrar</button>${X.can('inventario') ? `<button class="ghost del" data-a="cpDel" data-id="${esc(c.id)}">Anular compra</button>` : ''}</div>`;
}

/* ---------- surtido ---------- */
function surGroups() {
  const need = model().rows.filter(r => r.e !== 'ok' && r.sug > 0), G = {};
  for (const r of need) (G[r.g.prov || 'Sin proveedor'] || (G[r.g.prov || 'Sin proveedor'] = [])).push(r);
  return Object.entries(G).map(([p, rs]) => ({ p, rs: rs.sort((a, b) => a.g.nombre.localeCompare(b.g.nombre)), tot: sum(rs, r => r.sug * (+r.g.costo || 0)), lim: rs.map(r => r.lim).filter(Boolean).sort()[0] || '' })).sort((a, b) => (a.lim || 'z').localeCompare(b.lim || 'z'));
}
function vSurtido() {
  const m = model(), G = surGroups(), today = dstr();
  const comp = S.list('compras').filter(c => c.f >= addDays(today, -89));
  const fp = {}; for (const c of comp) { const k = c.prov || 'Sin proveedor'; fp[k] = fp[k] || { f: 0, s: 0, n: 0 }; fp[k].f += +c.flete || 0; fp[k].s += +c.sub || 0; fp[k].n++ }
  const trips = comp.length, flTot = sum(comp, 'flete');
  return `<div class="note">${ic('camion', 18)} <span>Lista calculada para que lo que pidas alcance <b>${m.ciclo} días</b> (tu ciclo de surtido) más el tiempo de entrega de cada insumo y <b>${m.seg} días de seguridad</b>. Juntar todo en un solo viaje por proveedor ahorra flete.${X.can('ajustes') ? ' <button class="link" data-a="go" data-v="ajustes">Cambiar ciclo</button>' : ''}</span></div>
  ${G.length ? G.map(g => `<div class="card sup"><div class="phead sm"><div><h3>${esc(g.p)}</h3><p class="mut">${plural(g.rs.length, 'producto')} · aprox. ${cop(g.tot)}${g.lim ? ` · <b class="${g.lim <= today ? 'bad' : ''}">despachar ${g.lim <= today ? 'hoy' : 'a más tardar el ' + fd(g.lim)}</b>` : ''}${fp[g.p] && fp[g.p].s ? ` · flete habitual ${pct(fp[g.p].f / fp[g.p].s)}` : ''}</p></div>
    <div class="acts"><button class="ghost" data-a="surCopy" data-p="${esc(g.p)}">${ic('copiar', 16)} Copiar para WhatsApp</button><button class="ghost" data-a="surPrint" data-p="${esc(g.p)}">${ic('imprimir', 16)} Imprimir</button><button class="pri" data-a="surCompra" data-p="${esc(g.p)}">Convertir en compra</button></div></div>
    <div class="scroll"><table><thead><tr><th>Insumo</th><th class="n">Hay</th><th class="n">Consumo/día</th><th class="n">Alcanza</th><th class="n">Pedir</th><th class="n">Aprox.</th><th></th></tr></thead><tbody>${g.rs.map(r => `<tr><td><b>${esc(r.g.nombre)}</b></td><td class="n">${qn(r.s)} ${esc(r.g.unidad)}</td><td class="n">${r.d ? qn(r.d) : '—'}</td><td class="n">${covTxt(r)}</td><td class="n"><b>${qn(r.sug)} ${esc(r.g.unidad)}</b></td><td class="n">${cop(r.sug * (+r.g.costo || 0))}</td><td>${estTag(r)}</td></tr>`).join('')}</tbody></table></div></div>`).join('')
    : `<div class="card">${empty('No hace falta pedir nada por ahora', 'Cuando un insumo no alcance para el próximo ciclo aparecerá aquí, agrupado por proveedor.')}</div>`}
  ${trips ? `<div class="card mt"><h3>Costo logístico (últimos 90 días)</h3><p class="mut">${plural(trips, 'compra')} con ${cop(flTot)} en fletes. Menos viajes con más carga bajan este porcentaje.</p>${Object.entries(fp).sort((a, b) => b[1].f - a[1].f).map(([k, v]) => hbar(k + ' · ' + plural(v.n, 'viaje'), v.f, Math.max(...Object.values(fp).map(x => x.f)), `${cop(v.f)} · ${v.s ? pct(v.f / v.s) : '—'}`)).join('')}</div>` : ''}`;
}
const surText = g => `Pedido ${X.cfg().nombre} · ${fd(dstr())}\nProveedor: ${g.p}\n\n${g.rs.map(r => `• ${r.g.nombre}: ${qn(r.sug)} ${r.g.unidad}`).join('\n')}\n\nEntrega en Río Quito. Gracias.`;

/* ---------- mermas ---------- */
function vMermas() {
  const today = dstr(), from = addDays(today, -29), ings = S.list('ings').filter(g => g.activo !== false).sort((a, b) => a.nombre.localeCompare(b.nombre)), ps = S.list('prods').filter(p => (p.receta || []).length).sort((a, b) => a.nombre.localeCompare(b.nombre));
  const ms = S.list('invm').filter(m => (m.tipo === 'merma' || m.tipo === 'desperdicio') && m.f >= from).sort((a, b) => b.ts - a.ts);
  const val = m => sum(m.lines || [], l => -l.q * (+l.c || 0)), tm = sum(ms.filter(m => m.tipo === 'merma'), val), td = sum(ms.filter(m => m.tipo === 'desperdicio'), val), cons = X.invCost(from, today).venta;
  const byI = {}; for (const m of ms) for (const l of m.lines || []) byI[l.i] = (byI[l.i] || 0) - l.q * (+l.c || 0);
  const byM = {}; for (const m of ms) byM[m.motivo || 'Otro'] = (byM[m.motivo || 'Otro'] || 0) + val(m);
  const top = Object.entries(byI).sort((a, b) => b[1] - a[1]).slice(0, 6), topM = Object.entries(byM).sort((a, b) => b[1] - a[1]);
  return `<div class="kpis sm">${kpi('Mermas (30 días)', cop(tm), 'Se dañó, venció o se perdió en bodega', 'basura')}${kpi('Desperdicios (30 días)', cop(td), 'Se perdió en cocina o en la mesa', 'cocina')}${kpi('Pérdida sobre consumo', cons ? pct((tm + td) / cons) : '—', 'Ideal: menos de 3%', 'alerta', cons && (tm + td) / cons > .03 ? 'warn' : '')}</div>
  <div class="cols"><form class="card grid" data-f="merma" id="mermaF"><h3>Registrar pérdida</h3>
    <div class="seg"><button type="button" data-a="mfTipo" data-t="merma" class="${mf.tipo === 'merma' ? 'on' : ''}">Merma (bodega)</button><button type="button" data-a="mfTipo" data-t="desperdicio" class="${mf.tipo === 'desperdicio' ? 'on' : ''}">Desperdicio (cocina)</button></div>
    <label>¿Qué se perdió?<select name="item" required><option value="">Elegir…</option><optgroup label="Insumos">${ings.map(g => `<option value="i:${esc(g.id)}">${esc(g.nombre)} (${esc(g.unidad)})</option>`).join('')}</optgroup>${ps.length ? `<optgroup label="Platos ya preparados (descuenta su receta)">${ps.map(p => `<option value="p:${esc(p.id)}">${esc(p.nombre)}</option>`).join('')}</optgroup>` : ''}</select></label>
    <div class="f2"><label>Cantidad<input name="q" inputmode="decimal" required placeholder="0"></label><label>Fecha<input name="f" type="date" value="${today}"></label></div>
    <label>Motivo<select name="motivo">${MOTIVOS.map(x => `<option>${x}</option>`).join('')}</select></label>
    <label>Nota<input name="nota" placeholder="Opcional: qué pasó"></label>
    <button class="pri big">Registrar y descontar del inventario</button></form>
  <div class="card"><h3>Qué se está perdiendo más</h3>${top.map(([i, v]) => hbar(ingName(i), v, top[0][1])).join('') || '<p class="mut">Sin pérdidas registradas en 30 días.</p>'}
    ${topM.length ? `<h3 class="mt">Por motivo</h3>${topM.map(([k, v]) => hbar(k, v, topM[0][1])).join('')}` : ''}</div></div>
  <div class="card mt"><h3>Últimos registros</h3><div class="scroll"><table><thead><tr><th>Fecha</th><th>Tipo</th><th>Qué</th><th>Motivo</th><th class="n">Valor</th><th>Registró</th><th></th></tr></thead><tbody>${ms.slice(0, 40).map(m => `<tr><td>${fd(m.f)}</td><td><span class="tag ${m.tipo === 'merma' ? 'warn' : ''}">${TIPOS[m.tipo]}</span></td><td>${esc(m.que || (m.lines || []).map(l => `${qn(-l.q)} ${ingName(l.i)}`).join(', '))}${m.nota ? `<small class="mut">${esc(m.nota)}</small>` : ''}</td><td>${esc(m.motivo || '')}</td><td class="n">${cop(val(m))}</td><td>${esc(m.un || '')}</td><td class="n"><button class="link del" data-a="mvDel" data-id="${esc(m.id)}">Borrar</button></td></tr>`).join('') || `<tr><td colspan="7"><p class="mut">Nada registrado.</p></td></tr>`}</tbody></table></div></div>`;
}

/* ---------- conteo físico ---------- */
function vConteo() {
  const m = model(), c = X.cfg(), rows = m.rows.filter(r => !cntCat || r.g.cat === cntCat).sort((a, b) => (a.g.cat || '').localeCompare(b.g.cat || '') || a.g.nombre.localeCompare(b.g.nombre));
  const last = S.list('invm').filter(x => x.tipo === 'ajuste').sort((a, b) => b.ts - a.ts)[0];
  return `<form class="card" data-f="conteo"><div class="phead sm"><div><h3>Conteo físico</h3><p class="mut">Cuenta lo que hay en bodega y escríbelo. Solo se ajustan los insumos que llenes. ${last ? 'Último conteo: ' + fdt(last.ts) + ' por ' + esc(last.un || '') : 'Aún no se ha hecho ninguno.'}</p></div>
    <select data-a2="cntCat" aria-label="Filtrar por categoría" style="max-width:240px"><option value="">Todas las categorías</option>${c.icatsInv.map(x => `<option${x === cntCat ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
  <div class="scroll"><table><thead><tr><th>Insumo</th><th class="n">Según sistema</th><th class="n">Conteo real</th><th class="n">Diferencia</th><th class="n">Valor</th></tr></thead><tbody>${rows.map(r => `<tr><td><b>${esc(r.g.nombre)}</b><small class="mut">${esc(r.g.cat || '')}</small></td><td class="n">${qn(r.s)} ${esc(r.g.unidad)}</td><td class="n"><input data-cnt="${esc(r.g.id)}" inputmode="decimal" value="${esc(cnt[r.g.id] ?? '')}" aria-label="Conteo de ${esc(r.g.nombre)}" class="cntin"></td><td class="n" data-cd="${esc(r.g.id)}">${cntDiff(r).t}</td><td class="n" data-cv="${esc(r.g.id)}">${cntDiff(r).v}</td></tr>`).join('') || `<tr><td colspan="5">${empty('No hay insumos')}</td></tr>`}</tbody></table></div>
  <div class="phead sm mt"><b id="cntTot">${cntTotal()}</b><button class="pri big">Guardar conteo y ajustar inventario</button></div></form>`;
}
function cntDiff(r) {
  const v = cnt[r.g.id]; if (v === undefined || v === '') return { t: '', v: '', d: 0 };
  const d = pq(v) - r.s; return { t: `<span class="${d < 0 ? 'bad' : d > 0 ? 'ok' : ''}">${d > 0 ? '+' : ''}${qn(d)}</span>`, v: cop(d * (+r.g.costo || 0)), d };
}
function cntTotal() {
  const m = model(), ks = Object.keys(cnt).filter(k => cnt[k] !== '' && m.by[k]);
  if (!ks.length) return 'Sin conteos escritos';
  const v = sum(ks, k => (pq(cnt[k]) - m.by[k].s) * (+m.by[k].g.costo || 0));
  return `${plural(ks.length, 'insumo contado', 'insumos contados')} · diferencia ${v < 0 ? 'faltante' : 'sobrante'} de ${cop(Math.abs(v))}`;
}

/* ---------- movimientos (kárdex) ---------- */
function vKardex() {
  const ings = S.list('ings').sort((a, b) => a.nombre.localeCompare(b.nombre)), g = kx ? S.get('ings', kx) : null;
  const sel = `<select data-a2="kx" aria-label="Insumo" style="max-width:320px"><option value="">Todos los movimientos</option>${ings.map(x => `<option value="${esc(x.id)}"${x.id === kx ? ' selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select>`;
  const mv = S.list('invm').sort((a, b) => a.ts - b.ts);
  if (!g) {
    const last = mv.slice(-60).reverse();
    return `<div class="card"><div class="phead sm"><h3>Últimos movimientos</h3>${sel}</div><div class="scroll"><table><thead><tr><th>Fecha</th><th>Tipo</th><th>Detalle</th><th class="n">Insumos</th><th class="n">Valor</th><th>Usuario</th></tr></thead><tbody>${last.map(m => `<tr><td>${fdt(m.ts)}</td><td>${TIPOS[m.tipo] || m.tipo}</td><td>${esc(mvDet(m))}</td><td class="n">${(m.lines || []).length}</td><td class="n">${cop(Math.abs(sum(m.lines || [], l => l.q * (+l.c || 0))))}</td><td>${esc(m.un || '')}</td></tr>`).join('') || `<tr><td colspan="6"><p class="mut">Sin movimientos.</p></td></tr>`}</tbody></table></div></div>`;
  }
  let saldo = 0; const rows = [];
  for (const m of mv) for (const l of m.lines || []) if (l.i === g.id) { saldo += +l.q || 0; rows.push({ m, l, saldo }) }
  return `<div class="card"><div class="phead sm"><div><h3>${esc(g.nombre)}</h3><p class="mut">Hay ${qn(saldo)} ${esc(g.unidad)} · costo promedio ${cop(g.costo)}</p></div>${sel}</div><div class="scroll"><table><thead><tr><th>Fecha</th><th>Tipo</th><th>Detalle</th><th class="n">Entra</th><th class="n">Sale</th><th class="n">Saldo</th><th class="n">Costo unit.</th></tr></thead><tbody>${rows.slice(-150).reverse().map(({ m, l, saldo }) => `<tr><td>${fdt(m.ts)}</td><td>${TIPOS[m.tipo] || m.tipo}</td><td>${esc(mvDet(m))}</td><td class="n ok">${l.q > 0 ? qn(l.q) : ''}</td><td class="n bad">${l.q < 0 ? qn(-l.q) : ''}</td><td class="n"><b>${qn(saldo)}</b></td><td class="n">${cop(l.c)}</td></tr>`).join('') || `<tr><td colspan="7"><p class="mut">Sin movimientos.</p></td></tr>`}</tbody></table></div></div>`;
}
const mvDet = m => m.tipo === 'venta' ? 'Pedido ' + (m.num || '') : m.tipo === 'compra' ? (m.prov || '') + (m.factura ? ' · fact. ' + m.factura : '') : [m.motivo, m.nota].filter(Boolean).join(' · ');

/* ---------- eventos ---------- */
const newCp = (prov = '', items) => ({ f: dstr(), prov, factura: '', flete: '', estado: 'pagada', medio: 'Efectivo de caja', vence: '', items: items || [{ i: '', q: '', v: '', vence: '' }] });
Object.assign(X.actions, {
  invTab: b => { tab = b.dataset.t; X.render(); scrollTo(0, 0) },
  mermaGo: () => { tab = 'mermas'; X.render(); setTimeout(() => { const s = $('#mermaF select[name=item]'); s && s.focus() }, 0) },
  ingNew: () => { ed = { unidad: 'kg', lead: 2, cat: X.cfg().icatsInv[0] }; tab = 'insumos'; X.render(); scrollTo(0, 0) },
  ingEdit: b => { ed = structuredClone(S.get('ings', b.dataset.id)); X.render(); scrollTo(0, 0) },
  ingCancel: () => { ed = null; X.render() },
  ingDel: () => { const g = ed; X.ask('Eliminar ' + g.nombre, 'Dejará de aparecer en inventario y en las recetas. El historial se conserva.', 'Eliminar', async () => { await S.remove('ings', g.id); ed = null; X.render() }) },
  ingCsv: () => download(`insumos-${dstr()}.csv`, csv([['Insumo', 'Unidad', 'Categoría', 'Proveedor', 'Hay', 'Mínimo', 'Máximo', 'Consumo diario', 'Días que alcanza', 'Costo unitario', 'Valor', 'Estado'], ...model().rows.map(r => [r.g.nombre, r.g.unidad, r.g.cat, r.g.prov, qn(r.s), r.g.min, r.g.max, qn(r.d), r.cov === Infinity ? '' : qn(r.cov, 1), Math.round(r.g.costo || 0), Math.round(r.val), EST[r.e][0]])])),
  cpNew: () => { cp = newCp(); tab = 'compras'; X.render(); scrollTo(0, 0) },
  cpCancel: () => { cp = null; X.render() },
  clAdd: () => { cp.items.push({ i: '', q: '', v: '', vence: '' }); X.render() },
  clDel: b => { cp.items.splice(+b.dataset.i, 1); if (!cp.items.length) cp.items.push({ i: '', q: '', v: '', vence: '' }); X.render() },
  cpSave: () => saveCompra(),
  cpView: b => X.openModal('compra', { id: b.dataset.id }),
  cpDel: b => { const id = b.dataset.id; X.closeModal(); X.ask('Anular compra', 'Se resta del inventario lo que entró con esta compra. El costo promedio de los insumos no se devuelve.', 'Anular compra', async () => { const rows = S.list('invm').filter(m => m.ref === id).map(m => ({ ...m, del: 1 })); await S.saveMany([...rows, { ...S.get('compras', id), del: 1 }]); toast('Compra anulada'); X.render() }) },
  surCopy: async b => { const g = surGroups().find(x => x.p === b.dataset.p); try { await navigator.clipboard.writeText(surText(g)); toast('Lista copiada. Pégala en WhatsApp.') } catch (e) { X.openModal('texto', { t: surText(g) }) } },
  surPrint: b => { const g = surGroups().find(x => x.p === b.dataset.p); X.doPrint('recibos', w => [...X.headDoc(w), { hr: 1 }, { t: 'PEDIDO A PROVEEDOR', c: 1, b: 1 }, { t: g.p, c: 1, b: 1 }, { t: fd(dstr()), c: 1 }, { hr: 1 }, ...g.rs.map(r => ({ t: X.P.cols(w, r.g.nombre.slice(0, w - 12), qn(r.sug) + ' ' + r.g.unidad) })), { hr: 1 }, { t: X.P.cols(w, 'Aprox.', cop(g.tot)) }]) },
  surCompra: b => { const g = surGroups().find(x => x.p === b.dataset.p); cp = newCp(g.p === 'Sin proveedor' ? '' : g.p, g.rs.map(r => ({ i: r.g.id, q: String(r.sug).replace('.', ','), v: num(r.sug * (+r.g.costo || 0)), vence: '' }))); tab = 'compras'; X.render(); scrollTo(0, 0) },
  mfTipo: b => { mf.tipo = b.dataset.t; $$('#mermaF .seg button').forEach(x => x.classList.toggle('on', x.dataset.t === mf.tipo)) },
  mvDel: b => { const id = b.dataset.id; X.ask('Borrar registro', 'Lo que se había descontado vuelve al inventario.', 'Borrar', async () => { await S.remove('invm', id); X.render() }) },
});
X.modals = { ...(X.modals || {}), compra: cpViewHtml, texto: d => `<h2>Copia este texto</h2><textarea rows="12" readonly>${esc(d.t)}</textarea><div class="acts"><button class="ghost" data-a="close">Cerrar</button></div>` };

async function saveCompra() {
  const items = cp.items.filter(l => l.i && pq(l.q) > 0);
  if (!items.length) return toast('Agrega al menos un producto con cantidad', 1);
  if (cp.estado === 'credito' && !cp.prov.trim()) return toast('Escribe el proveedor de la compra a crédito', 1);
  const sub = sum(items, l => pm(l.v)), fl = pm(cp.flete), id = S.uid(), me = X.me();
  const its = items.map(l => { const q = pq(l.q), v = pm(l.v); return { i: l.i, q, v, u: (v + (sub ? v / sub * fl : 0)) / q, vence: l.vence || '' } });
  const upd = {};
  for (const l of its) {
    const g = upd[l.i] || structuredClone(S.get('ings', l.i)), s = Math.max(0, stockOf(l.i)) + (g._add || 0);
    g.costo = s > 0 && g.costo ? (s * g.costo + l.q * l.u) / (s + l.q) : l.u; g._add = (g._add || 0) + l.q;
    if (cp.prov && !g.prov) g.prov = cp.prov.trim();
    upd[l.i] = g;
  }
  const comp = { t: 'compras', id, f: cp.f || dstr(), prov: cp.prov.trim(), factura: cp.factura.trim(), items: its, sub, flete: fl, total: sub + fl, estado: cp.estado, medio: cp.estado === 'pagada' ? cp.medio : '', vence: cp.estado === 'credito' ? cp.vence : '', pagadaF: cp.estado === 'pagada' ? cp.f || dstr() : '', turno: cp.estado === 'pagada' && cp.medio === 'Efectivo de caja' ? X.turno() : null, un: me.nombre };
  const mv = { t: 'invm', tipo: 'compra', f: comp.f, ts: Date.now(), ref: id, prov: comp.prov, factura: comp.factura, lines: its.map(l => ({ i: l.i, q: l.q, c: l.u })), un: me.nombre };
  await S.saveMany([comp, mv, ...Object.values(upd).map(g => { delete g._add; return { ...g, t: 'ings' } })]);
  cp = null; toast(`Compra guardada · ${cop(sub + fl)} · inventario actualizado`); X.render();
}

Object.assign(X.forms, {
  ing: async (f, v) => {
    const old = ed.id ? S.get('ings', ed.id) : {};
    const rec = { ...old, nombre: v('nombre'), unidad: f.unidad.value, cat: f.cat.value, prov: v('prov'), costo: pm(v('costo')) || old.costo || 0, lead: Math.max(0, Math.round(pq(v('lead')))), min: pq(v('min')), max: pq(v('max')), activo: true };
    const g = await S.save('ings', rec);
    const ini = ed.id ? 0 : pq(v('ini'));
    if (ini > 0) await S.save('invm', { tipo: 'inicial', f: dstr(), ts: Date.now(), lines: [{ i: g.id, q: ini, c: g.costo || 0 }], nota: 'Cantidad inicial', un: X.me().nombre });
    ed = null; toast('Insumo guardado'); X.render();
  },
  merma: async (f, v) => {
    const it = f.item.value, q = pq(v('q')); if (!it || q <= 0) return toast('Elige qué se perdió y la cantidad', 1);
    const [k, id] = it.split(':'); let lines, que;
    if (k === 'i') { const g = S.get('ings', id); lines = [{ i: id, q: -q, c: g.costo || 0 }]; que = `${qn(q)} ${g.unidad} de ${g.nombre}` }
    else { const p = S.get('prods', id); lines = (p.receta || []).filter(l => S.get('ings', l.i)).map(l => ({ i: l.i, q: -(l.q * q), c: S.get('ings', l.i).costo || 0 })); que = `${qn(q)} × ${p.nombre}` }
    await S.save('invm', { tipo: mf.tipo, f: v('f') || dstr(), ts: Date.now(), lines, motivo: f.motivo.value, nota: v('nota'), que, un: X.me().nombre });
    toast(`${TIPOS[mf.tipo]} registrada · ${cop(sum(lines, l => -l.q * l.c))}`); X.render();
  },
  conteo: async () => {
    const m = model(), lines = Object.keys(cnt).filter(k => cnt[k] !== '' && m.by[k]).map(k => ({ i: k, q: pq(cnt[k]) - m.by[k].s, c: +m.by[k].g.costo || 0 })).filter(l => Math.abs(l.q) > 1e-9);
    if (!Object.keys(cnt).some(k => cnt[k] !== '')) return toast('Escribe al menos un conteo', 1);
    if (lines.length) await S.save('invm', { tipo: 'ajuste', f: dstr(), ts: Date.now(), lines, motivo: 'Conteo físico', un: X.me().nombre });
    cnt = {}; toast(lines.length ? `Inventario ajustado en ${plural(lines.length, 'insumo')}` : 'Todo coincide. No hubo ajustes.'); X.render();
  },
});
X.inputs.inv = t => {
  if (t.id === 'iq') { iq = t.value; const p = t.selectionStart; X.render(); const n = $('#iq'); n.focus(); n.setSelectionRange(p, p); return true }
  if (t.dataset.cp !== undefined && cp) { cp[t.dataset.cp] = t.value; cpLive(); return true }
  if (t.dataset.cl !== undefined && cp) { cp.items[+t.dataset.cl][t.dataset.k] = t.value; cpLive(); return true }
  if (t.dataset.cnt) { cnt[t.dataset.cnt] = t.value; const r = model().by[t.dataset.cnt], d = cntDiff(r); $(`[data-cd="${t.dataset.cnt}"]`).innerHTML = d.t; $(`[data-cv="${t.dataset.cnt}"]`).textContent = d.v; $('#cntTot').textContent = cntTotal(); return true }
};
X.changes.inv = t => {
  if ((t.dataset.cp !== undefined || t.dataset.cl !== undefined) && cp) {
    if (t.dataset.cp !== undefined) cp[t.dataset.cp] = t.value; else cp.items[+t.dataset.cl][t.dataset.k] = t.value;
    if (t.tagName === 'SELECT') { const y = scrollY; X.render(); scrollTo(0, y) } else cpLive();
    return true;
  }
  if (t.dataset.a2 === 'cntCat') { cntCat = t.value; X.render(); return true }
  if (t.dataset.a2 === 'kx') { kx = t.value; X.render(); return true }
};
