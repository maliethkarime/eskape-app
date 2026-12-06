import * as S from './store.js';
import * as Y from './sync.js';
import * as P from './print.js';

/* ================= utilidades ================= */
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const FM = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });
const cop = n => FM.format(Math.round(n || 0)).replace(/\s/g, ' ');
const num = n => cop(n).replace('$', '').trim();
const pm = s => { s = String(s ?? '').trim(); if (!s) return 0; s = s.replace(/[^\d,.-]/g, ''); if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); else s = s.replace(/[.,]/g, ''); return +s || 0 };
const pq = s => +String(s ?? '').replace(',', '.').replace(/[^\d.-]/g, '') || 0;
const pct = (n, d = 1) => Number.isFinite(n) ? (n * 100).toFixed(d).replace('.', ',') + '%' : '—';
const pad = n => String(n).padStart(2, '0');
const dstr = (d = new Date()) => { d = new Date(d); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) };
const hm = ts => new Date(ts).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' });
const fdt = ts => new Date(ts).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const mins = ts => Math.max(0, Math.round((Date.now() - ts) / 60000));
const sum = (a, f) => a.reduce((s, x) => s + (+(typeof f === 'function' ? f(x) : x[f]) || 0), 0);
const mName = m => { const [y, mm] = m.split('-'); const s = new Date(+y, +mm - 1, 1).toLocaleDateString('es-CO', { month: 'long', year: 'numeric' }); return s[0].toUpperCase() + s.slice(1) };
const mShift = (m, k) => { let [y, mm] = m.split('-').map(Number); mm += k; while (mm < 1) { mm += 12; y-- } while (mm > 12) { mm -= 12; y++ } return y + '-' + pad(mm) };
const dim = m => { const [y, mm] = m.split('-').map(Number); return new Date(y, mm, 0).getDate() };
function toast(t, bad) { const e = $('#toast'); e.textContent = t; e.className = 'on' + (bad ? ' bad' : ''); clearTimeout(toast.h); toast.h = setTimeout(() => e.className = '', 3200) }
async function sha(s) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('') }
const pinHash = (uid, pin) => sha('eskape:' + uid + ':' + pin);

/* ================= configuración y permisos ================= */
const PERMS = { pos: 'Tomar pedidos', cobrar: 'Cobrar', caja: 'Abrir y cerrar caja', anular: 'Anular pedidos', descuentos: 'Dar descuentos', productos: 'Productos, precios y mesas', gastos: 'Gastos e ingresos', reportes: 'Dashboard y reportes', cocina: 'Pantalla de cocina', usuarios: 'Usuarios y claves', ajustes: 'Ajustes' };
const ROLES = {
  dueno: { n: 'Dueño(a)', p: Object.keys(PERMS) },
  admin: { n: 'Administrador(a)', p: Object.keys(PERMS).filter(k => k !== 'usuarios') },
  cajero: { n: 'Cajero(a)', p: ['pos', 'cobrar', 'caja', 'cocina'] },
  mesero: { n: 'Mesero(a)', p: ['pos'] },
  cocina: { n: 'Cocina', p: ['cocina'] },
};
const GL = { costo: 'Costo de insumos', nomina: 'Nómina', fijo: 'Gasto fijo', var: 'Gasto variable', fin: 'Gasto financiero', capex: 'Inversión (no afecta utilidad)' };
const DEFCFG = {
  nombre: 'Eskape', nit: '', dir: 'Río Quito, Chocó', tel: '', pie: '¡Gracias por tu visita!', inc: 8, prop: 10, autoRec: true, autoCom: true, lock: 15,
  medios: [{ n: 'Efectivo', c: 0 }, { n: 'Nequi', c: 0 }, { n: 'Daviplata', c: 0 }, { n: 'Transferencia / Bre-B', c: 0 }, { n: 'Tarjeta', c: 2.9 }],
  canales: [{ n: 'Domicilio propio', c: 0 }],
  cats: [{ n: 'Insumos de cocina', g: 'costo' }, { n: 'Bebidas', g: 'costo' }, { n: 'Empaques y desechables', g: 'costo' }, { n: 'Nómina y prestaciones', g: 'nomina' }, { n: 'Arriendo', g: 'fijo' }, { n: 'Servicios públicos', g: 'fijo' }, { n: 'Internet, software y administración', g: 'fijo' }, { n: 'Contador e impuestos', g: 'fijo' }, { n: 'Transporte y fletes', g: 'var' }, { n: 'Marketing', g: 'var' }, { n: 'Mantenimiento y aseo', g: 'var' }, { n: 'Gas y combustible', g: 'var' }, { n: 'Intereses y gastos bancarios', g: 'fin' }, { n: 'Equipos e inversión', g: 'capex' }],
  icats: ['Aporte de socios', 'Préstamo', 'Otros ingresos'],
};
const cfg = () => ({ ...DEFCFG, ...(S.get('cfg', 'main') || {}) });
let me = null, dev = '', view = 'pedidos', cur = null, modal = null, turnoId = null, lastAct = Date.now(), deferredInstall = null;
const can = p => !!me && (ROLES[me.rol] || { p: [] }).p.includes(p);
const users = () => S.list('users').filter(u => u.activo !== false);

/* ================= cálculos ================= */
const tot = o => { const sub = sum(o.items || [], l => l.p * l.q), desc = Math.min(+o.desc || 0, sub), prop = +o.prop || 0, base = sub - desc, inc = base - base / (1 + (+cfg().inc || 0) / 100); return { sub, desc, prop, total: base + prop, base, inc } };
const orders = () => S.list('orders');
const openOrders = () => orders().filter(o => o.estado === 'abierta');
const turno = () => turnoId ? S.get('turnos', turnoId) : null;
function commOf(o) {
  const c = cfg(), t = tot(o); let k = 0;
  if (o.tipo === 'domicilio') { const ch = c.canales.find(x => x.n === o.canal); if (ch) k += t.base * (+ch.c || 0) / 100 }
  for (const p of o.pagos || []) { const m = c.medios.find(x => x.n === p.m); if (m) k += Math.min(p.v, t.total) * (+m.c || 0) / 100 }
  return k;
}
function pl(from, to) { // fechas 'YYYY-MM-DD' inclusive
  const c = cfg(), inR = d => d >= from && d <= to;
  const O = orders().filter(o => o.estado === 'pagada' && inR(dstr(o.c)));
  const A = orders().filter(o => o.estado === 'anulada' && inR(dstr(o.c || o.a)));
  const M = S.list('movs').filter(m => inR(m.f));
  const B = sum(O, o => tot(o).base), N = B / (1 + (+c.inc || 0) / 100), K = sum(O, commOf), prop = sum(O, o => +o.prop || 0), desc = sum(O, o => tot(o).desc);
  const g = { costo: 0, nomina: 0, fijo: 0, var: 0, fin: 0, capex: 0 }, byCat = {};
  const grp = n => (c.cats.find(x => x.n === n) || { g: 'var' }).g;
  for (const m of M) if (m.tipo === 'egreso') { const k = grp(m.cat); g[k] = (g[k] || 0) + m.monto; byCat[m.cat] = (byCat[m.cat] || 0) + m.monto }
  const oi = sum(M.filter(m => m.tipo === 'ingreso'), 'monto');
  const UB = N - K - g.costo, UO = UB - g.nomina - g.fijo - g.var, fixed = g.nomina + g.fijo + g.fin, vr = N ? (g.costo + K + g.var) / N : 0;
  return { O, A, M, B, N, inc: B - N, K, prop, desc, g, byCat, grp, oi, UB, UO, UAI: UO - g.fin, fixed, vr, PE: vr < 1 ? fixed / (1 - vr) : Infinity, ticket: O.length ? B / O.length : NaN, food: N ? g.costo / N : NaN, prime: N ? (g.costo + g.nomina) / N : NaN, margen: N ? UO / N : NaN };
}

/* ================= impresión ================= */
function headDoc(w) { const c = cfg(), d = [{ t: c.nombre, c: 1, b: 1, big: 1 }]; if (c.nit) d.push({ t: 'NIT ' + c.nit, c: 1 }); if (c.dir) d.push(...P.wrap(c.dir, w).map(t => ({ t, c: 1 }))); if (c.tel) d.push({ t: 'Tel. ' + c.tel, c: 1 }); return d }
const where = o => o.tipo === 'mesa' ? o.mesaN : o.tipo === 'llevar' ? 'Para llevar' : 'Domicilio' + (o.canal ? ' · ' + o.canal : '');
function receiptDoc(o, pre) {
  return w => {
    const c = cfg(), t = tot(o), d = headDoc(w);
    d.push({ hr: 1 }, { t: pre ? 'PRECUENTA' : 'RECIBO DE VENTA', c: 1, b: 1 }, { t: 'No. ' + o.num, c: 1 }, { t: fdt(pre ? Date.now() : o.c), c: 1 }, { t: where(o) + (o.cliente ? ' · ' + o.cliente : ''), c: 1 });
    if (o.tipo === 'domicilio' && o.dir) d.push(...P.wrap('Dir: ' + o.dir + (o.tel ? ' Tel: ' + o.tel : ''), w).map(t => ({ t })));
    d.push({ t: 'Atendió: ' + (o.un || '') }, { hr: 1 });
    for (const l of o.items) { d.push({ t: P.cols(w, (l.q + ' ' + l.n).slice(0, w - 12), num(l.p * l.q)) }) }
    d.push({ hr: 1 }, { t: P.cols(w, 'Subtotal', cop(t.sub)) });
    if (t.desc) d.push({ t: P.cols(w, 'Descuento', '-' + cop(t.desc)) });
    if (pre) {
      const sug = o.tipo === 'mesa' && c.prop ? Math.round(t.base * c.prop / 100) : 0;
      d.push({ t: P.cols(w, 'TOTAL', cop(t.base)), b: 1, big: w > 40 ? 0 : 0 });
      if (sug) d.push({ t: P.cols(w, `Propina voluntaria ${c.prop}%`, cop(sug)) }, { t: P.cols(w, 'Total con propina', cop(t.base + sug)), b: 1 }, ...P.wrap('La propina es voluntaria. Puedes aceptarla, modificarla o no pagarla.', w).map(t => ({ t })));
    } else {
      if (t.prop) d.push({ t: P.cols(w, 'Propina voluntaria', cop(t.prop)) });
      d.push({ t: P.cols(w, 'TOTAL', cop(t.total)), b: 1 }, { hr: 1 });
      for (const p of o.pagos || []) d.push({ t: P.cols(w, p.m, cop(p.v)) });
      if (o.cambio) d.push({ t: P.cols(w, 'Cambio', cop(o.cambio)) });
    }
    if (c.inc) d.push({ t: P.cols(w, `Incluye imp. consumo ${c.inc}%`, cop(t.inc)) });
    d.push({ hr: 1 }, ...P.wrap(c.pie || '', w).map(t => ({ t, c: 1 })));
    return d;
  };
}
function comandaDoc(o, lines, dest) {
  return w => {
    const d = [{ t: 'COMANDA ' + (dest === 'bar' ? 'BAR' : 'COCINA'), c: 1, b: 1, big: 1 }, { t: where(o), c: 1, b: 1, big: 1 }, { t: `No. ${o.num} · ${hm(Date.now())} · ${me ? me.nombre : ''}`, c: 1 }, { hr: 1 }];
    for (const l of lines) { d.push({ t: (l.q < 0 ? 'CANCELAR ' + (-l.q) : l.q) + ' x ' + l.n, b: 1, big: 1 }); if (l.nota) d.push(...P.wrap('  > ' + l.nota, w).map(t => ({ t }))) }
    if (o.obs) d.push({ hr: 1 }, ...P.wrap('Obs: ' + o.obs, w).map(t => ({ t })));
    return d;
  };
}
async function doPrint(rol, build, opts) { try { await P.print(rol, build, opts) } catch (e) { toast('Impresora de ' + rol + ': ' + e.message, 1) } }

/* ================= arranque ================= */
async function boot() {
  await S.init();
  dev = await S.kvGet('dev', ''); S.setDev(dev);
  turnoId = await S.kvGet('turno', null);
  await Y.load();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  render();
}
addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; if (view === 'ajustes' || !me) render() });

Y.onStatus(s => {
  const el = $('#net'); if (!el) return;
  const t = !s.configured ? (s.n ? `Solo en este equipo · ${s.n} sin subir` : 'Solo en este equipo') : !s.online ? `Sin internet · ${s.n} cambio${s.n === 1 ? '' : 's'} por subir` : s.busy ? 'Sincronizando…' : s.lastErr ? s.lastErr : s.n ? `${s.n} por subir` : 'Sincronizado' + (s.lastOk ? ' ' + hm(s.lastOk) : '');
  el.textContent = t; el.className = 'net ' + (!s.configured ? 'loc' : !s.online || s.lastErr ? 'off' : s.busy || s.n ? 'sync' : 'ok');
});
S.onChange(t => {
  if (t === '*local') return;
  if (modal || document.activeElement && document.activeElement.matches('input,textarea,select')) { soft(); return }
  render();
});
function soft() { /* actualiza contadores sin perder lo que se está escribiendo */ if (view === 'cocina') render() }

/* ================= render ================= */
function render() {
  const app = $('#app');
  if (!users().length) { app.innerHTML = vSetup(); return }
  if (!me) { app.innerHTML = vLogin(); Y.refresh(); return }
  const nav = [['pedidos', 'Pedidos', 'pos'], ['cocina', 'Cocina', 'cocina'], ['caja', 'Caja', 'caja'], ['gastos', 'Gastos', 'gastos'], ['reportes', 'Dashboard', 'reportes'], ['productos', 'Productos', 'productos'], ['usuarios', 'Usuarios', 'usuarios'], ['ajustes', 'Ajustes', 'ajustes']].filter(n => can(n[2]));
  if (!nav.some(n => n[0] === view) && view !== 'orden') view = nav[0] ? nav[0][0] : 'none';
  if (view === 'orden' && !S.get('orders', cur)) view = 'pedidos';
  const V = { pedidos: vPedidos, orden: vOrden, cocina: vCocina, caja: vCaja, gastos: vGastos, reportes: vReportes, productos: vProductos, usuarios: vUsuarios, ajustes: vAjustes, none: () => '<p class="pad">Tu usuario no tiene permisos asignados.</p>' };
  app.innerHTML = `<header class="top"><b class="logo">${esc(cfg().nombre)}</b><nav>${nav.map(n => `<button data-a="go" data-v="${n[0]}" class="${view === n[0] || (view === 'orden' && n[0] === 'pedidos') ? 'on' : ''}">${n[1]}</button>`).join('')}</nav><span id="net" class="net">…</span><button class="who" data-a="logout" title="Cambiar de usuario">${esc(me.nombre)} · Salir</button></header><main id="main">${V[view]()}</main>`;
  Y.refresh();
  $$('[data-autofocus]').slice(0, 1).forEach(e => e.focus());
  drawModal();
}

/* ---------- primera vez ---------- */
let setupMode = 'nuevo';
function vSetup() {
  return `<div class="center"><div class="card setup"><h1>Bienvenida a ${esc(DEFCFG.nombre)}</h1>
  <div class="seg"><button data-a="setupMode" data-m="nuevo" class="${setupMode === 'nuevo' ? 'on' : ''}">Empezar desde cero</button><button data-a="setupMode" data-m="nube" class="${setupMode === 'nube' ? 'on' : ''}">Conectar a mi cuenta en la nube</button></div>
  ${setupMode === 'nuevo' ? `<form data-f="setup" class="grid">
    <label>Nombre del restaurante<input name="nombre" value="Eskape" required></label>
    <label>Tu nombre<input name="u" required placeholder="Malieth"></label>
    <label>Crea tu PIN (4 a 6 números)<input name="pin" inputmode="numeric" type="password" pattern="[0-9]{4,6}" required></label>
    <label>Repite el PIN<input name="pin2" inputmode="numeric" type="password" pattern="[0-9]{4,6}" required></label>
    <label>Código de este equipo<input name="dev" value="C1" maxlength="4" required></label>
    <label class="chk"><input type="checkbox" name="demo" checked> Cargar un menú y mesas de ejemplo (se borran con un botón)</label>
    <button class="pri big">Empezar</button></form>
    <p class="hint">El código del equipo (C1, C2, M1…) identifica cada caja o celular en los números de pedido.</p>`
    : `<form data-f="setupCloud" class="grid">${cloudFields()}<label>Código de este equipo<input name="dev" value="C2" maxlength="4" required></label><button class="pri big">Conectar y descargar datos</button></form><p class="hint">Úsalo en un segundo equipo o para ver el restaurante desde otra ciudad. Necesita internet solo esta primera vez.</p>`}
  </div></div>`;
}
const CLOUD_DEF = { url: 'https://hrbhmzddexnwjtxlktpl.supabase.co', key: 'sb_publishable_n9D_qwidsQmr3hs79-HUIw_TQKvs8hy' };
const cloudFields = (c = {}) => { c = { ...CLOUD_DEF, ...Object.fromEntries(Object.entries(c).filter(([, v]) => v)) }; return `<label>Dirección del proyecto (Project URL)<input name="url" value="${esc(c.url || '')}" placeholder="https://xxxx.supabase.co" required></label><label>Clave pública (publishable key)<input name="key" value="${esc(c.key || '')}" required></label><label>Correo de la cuenta<input name="email" type="email" value="${esc(c.email || '')}" required></label><label>Contraseña<input name="pass" type="password" required></label>` };

/* ---------- ingreso con PIN ---------- */
let loginU = null, pinBuf = '', fails = 0, lockUntil = 0;
function vLogin() {
  const us = users().sort((a, b) => a.nombre.localeCompare(b.nombre));
  return `<div class="center"><div class="card login"><h1>${esc(cfg().nombre)}</h1>
  ${!loginU ? `<p class="mut">¿Quién eres?</p><div class="tiles">${us.map(u => `<button data-a="pickU" data-id="${esc(u.id)}"><b>${esc(u.nombre)}</b><small>${esc((ROLES[u.rol] || {}).n || '')}</small></button>`).join('')}</div>`
    : `<p><button class="link" data-a="pickU" data-id="">← Otro usuario</button></p><h2>${esc(S.get('users', loginU).nombre)}</h2><p class="mut">Escribe tu PIN</p><div class="dots">${'●'.repeat(pinBuf.length) || '&nbsp;'}</div>
    <div class="pad3">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 'C', 0, 'OK'].map(k => `<button data-a="pin" data-k="${k}" class="${k === 'OK' ? 'pri' : ''}">${k === 'C' ? 'Borrar' : k}</button>`).join('')}</div>`}
  ${deferredInstall ? '<p><button data-a="install">Instalar la app en este equipo</button></p>' : ''}
  <p class="hint"><span id="net" class="net">…</span></p></div></div>`;
}
async function tryPin() {
  if (Date.now() < lockUntil) return toast(`Espera ${Math.ceil((lockUntil - Date.now()) / 1000)} segundos`, 1);
  const u = S.get('users', loginU); if (!u) return;
  if (await pinHash(u.id, pinBuf) === u.pin) { me = u; fails = 0; pinBuf = ''; loginU = null; lastAct = Date.now(); view = can('pos') ? 'pedidos' : can('cocina') ? 'cocina' : 'reportes'; render() }
  else { fails++; pinBuf = ''; if (fails >= 5) { lockUntil = Date.now() + 30000; fails = 0 } toast('PIN incorrecto', 1); render() }
}

/* ---------- pedidos (mesas y abiertos) ---------- */
function vPedidos() {
  const mesas = S.list('mesas').sort((a, b) => (a.orden || 0) - (b.orden || 0) || a.nombre.localeCompare(b.nombre, 'es', { numeric: true }));
  const open = openOrders(), byMesa = {}; for (const o of open) if (o.tipo === 'mesa') byMesa[o.mesa] = o;
  const others = open.filter(o => o.tipo !== 'mesa').sort((a, b) => a.a - b.a);
  return `<div class="pad"><div class="bar2"><h2>Pedidos</h2><span><button class="pri" data-a="newO" data-t="llevar">+ Para llevar</button> <button class="pri" data-a="newO" data-t="domicilio">+ Domicilio</button></span></div>
  ${!turno() && can('cobrar') ? `<p class="warn">La caja de este equipo está cerrada. Ábrela en <button class="link" data-a="go" data-v="caja">Caja</button> antes de cobrar.</p>` : ''}
  <h3>Mesas</h3><div class="mesas">${mesas.map(m => { const o = byMesa[m.id]; return `<button class="mesa ${o ? 'busy' : ''}" data-a="${o ? 'openO' : 'newO'}" data-id="${o ? esc(o.id) : ''}" data-t="mesa" data-m="${esc(m.id)}"><b>${esc(m.nombre)}</b>${o ? `<span>${cop(tot(o).total)}</span><small>${mins(o.a)} min · ${esc(o.un || '')}</small>` : '<small>Libre</small>'}</button>` }).join('') || '<p class="mut">Crea tus mesas en Productos.</p>'}</div>
  <h3>Para llevar y domicilios abiertos</h3><div class="mesas">${others.map(o => `<button class="mesa busy alt" data-a="openO" data-id="${esc(o.id)}"><b>${esc(where(o))}</b><span>${cop(tot(o).total)}</span><small>${esc(o.cliente || o.num)} · ${mins(o.a)} min</small></button>`).join('') || '<p class="mut">No hay pedidos abiertos.</p>'}</div></div>`;
}
async function nextNum() { const n = ((await S.kvGet('seqOrder')) || 0) + 1; await S.kvSet('seqOrder', n); return (dev || 'C1') + '-' + String(n).padStart(4, '0') }
async function newOrder(tipo, mesa) {
  const m = mesa ? S.get('mesas', mesa) : null;
  if (m && openOrders().some(o => o.mesa === m.id)) return;
  const o = await S.save('orders', { num: await nextNum(), tipo, mesa: m ? m.id : '', mesaN: m ? m.nombre : '', canal: tipo === 'domicilio' ? (cfg().canales[0] || {}).n || '' : '', cliente: '', tel: '', dir: '', items: [], estado: 'abierta', a: Date.now(), u: me.id, un: me.nombre, pagos: [], desc: 0, prop: 0 });
  cur = o.id; view = 'orden'; catSel = ''; render();
}

/* ---------- pedido abierto ---------- */
let catSel = '', q = '';
const cats = () => S.list('pcats').sort((a, b) => (a.orden || 0) - (b.orden || 0) || a.nombre.localeCompare(b.nombre));
function vOrden() {
  const o = S.get('orders', cur), t = tot(o), cs = cats();
  const ps = S.list('prods').filter(p => p.activo !== false && (!catSel || p.cat === catSel) && (!q || p.nombre.toLowerCase().includes(q.toLowerCase()))).sort((a, b) => a.nombre.localeCompare(b.nombre));
  const pend = o.items.some(l => l.q !== (l.env || 0));
  return `<div class="pos"><section class="prods"><div class="bar2"><button data-a="go" data-v="pedidos">← Pedidos</button><input id="q" placeholder="Buscar producto" value="${esc(q)}" aria-label="Buscar producto"></div>
    <div class="chips"><button data-a="cat" data-c="" class="${!catSel ? 'on' : ''}">Todo</button>${cs.map(c => `<button data-a="cat" data-c="${esc(c.id)}" class="${catSel === c.id ? 'on' : ''}">${esc(c.nombre)}</button>`).join('')}</div>
    <div class="pgrid">${ps.map(p => `<button data-a="add" data-id="${esc(p.id)}"><b>${esc(p.nombre)}</b><span>${cop(p.precio)}</span></button>`).join('') || '<p class="mut">No hay productos. Créalos en Productos.</p>'}</div>
    <button class="gotoT pri big" data-a="toTicket">Ver pedido · ${sum(o.items, 'q')} producto${sum(o.items, 'q') === 1 ? '' : 's'} · ${cop(t.total)}</button></section>
  <section class="ticket card" id="tk"><div class="bar2"><h2>${esc(where(o))}</h2><small class="mut">No. ${esc(o.num)} · ${esc(o.un)}</small></div>
    ${o.tipo !== 'mesa' ? `<div class="f2"><input data-of="cliente" placeholder="Cliente" value="${esc(o.cliente)}"><input data-of="tel" placeholder="Teléfono" inputmode="tel" value="${esc(o.tel)}">${o.tipo === 'domicilio' ? `<input data-of="dir" placeholder="Dirección" value="${esc(o.dir)}" style="grid-column:1/-1"><select data-of="canal">${cfg().canales.map(c => `<option${c.n === o.canal ? ' selected' : ''}>${esc(c.n)}</option>`).join('')}</select>` : ''}</div>` : ''}
    <div class="lines">${o.items.filter(l => l.q > 0).map(l => `<div class="ln"><div><b>${esc(l.n)}</b>${l.nota ? `<small>${esc(l.nota)}</small>` : ''}${(l.env || 0) >= l.q ? '<small class="ok">En cocina</small>' : (l.env ? `<small class="warnt">${l.q - l.env} sin enviar</small>` : '')}</div><span class="qty"><button data-a="qty" data-k="${l.k}" data-d="-1" aria-label="Quitar uno">−</button><b>${l.q}</b><button data-a="qty" data-k="${l.k}" data-d="1" aria-label="Agregar uno">+</button></span><span class="n">${cop(l.p * l.q)}</span><button class="link" data-a="nota" data-k="${l.k}">Nota</button></div>`).join('') || '<p class="mut">Toca los productos para agregarlos.</p>'}</div>
    <input data-of="obs" placeholder="Observación general del pedido" value="${esc(o.obs || '')}">
    <div class="totl"><span>Total</span><b>${cop(t.total)}</b></div>
    <div class="acts"><button class="pri big ${pend ? '' : 'dim'}" data-a="send">Enviar a cocina</button><button data-a="pre">Precuenta</button>${can('cobrar') ? `<button class="pri big" data-a="pay" ${o.items.some(l => l.q > 0) ? '' : 'disabled'}>Cobrar</button>` : ''}${o.tipo === 'mesa' ? '<button data-a="moveM">Cambiar mesa</button>' : ''}${can('anular') ? '<button class="del" data-a="void">Anular</button>' : ''}</div>
  </section></div>`;
}
async function upOrder(fn) { const o = structuredClone(S.get('orders', cur)); fn(o); await S.save('orders', o); render() }
async function sendKitchen(o) {
  const groups = {};
  for (const l of o.items) { const d = l.q - (l.env || 0); if (!d) continue; const p = S.get('prods', l.pid), c = p && S.get('pcats', p.cat), dest = (c && c.dest) || 'cocina'; (groups[dest] || (groups[dest] = [])).push({ n: l.n, q: d, nota: l.nota }) }
  const dests = Object.keys(groups); if (!dests.length) return toast('No hay nada nuevo para enviar');
  for (const dst of dests) {
    await S.save('coms', { order: o.id, num: o.num, donde: where(o), dest: dst, items: groups[dst], obs: o.obs || '', ts: Date.now(), estado: 'pendiente', un: me.nombre });
    if (cfg().autoCom) await doPrint('comandas', comandaDoc(o, groups[dst], dst));
  }
  o.items = o.items.filter(l => l.q > 0).map(l => ({ ...l, env: l.q }));
  await S.save('orders', o); toast('Comanda enviada'); render();
}

/* ---------- cobro ---------- */
let pay = null;
function openPay() {
  const o = S.get('orders', cur), t = tot(o), c = cfg();
  if (!turno()) { toast('Primero abre la caja de este equipo', 1); view = 'caja'; render(); return }
  pay = { desc: t.desc, prop: o.tipo === 'mesa' && c.prop ? Math.round(t.base * c.prop / 100 / 100) * 100 : 0, pagos: [], rec: 0 };
  modal = 'pay'; drawModal();
}
function payHtml() {
  const o = S.get('orders', cur), c = cfg(), sub = tot(o).sub, total = sub - Math.min(pay.desc, sub) + pay.prop, paid = sum(pay.pagos, 'v'), rest = total - paid, ef = sum(pay.pagos.filter(p => p.m === 'Efectivo'), 'v');
  return `<h2>Cobrar ${esc(where(o))}</h2><div class="kv"><span>Subtotal</span><b>${cop(sub)}</b></div>
  ${can('descuentos') ? `<label>Descuento (COP)<input data-pf="desc" inputmode="numeric" value="${pay.desc ? num(pay.desc) : ''}" placeholder="0"></label>` : ''}
  <label>Propina voluntaria (COP)${c.prop ? ` · sugerida ${c.prop}%` : ''}<input data-pf="prop" inputmode="numeric" value="${pay.prop ? num(pay.prop) : ''}" placeholder="0"></label>
  <div class="kv big"><span>Total a pagar</span><b>${cop(total)}</b></div>
  <p class="mut">Medio de pago (toca para agregar lo que falta):</p><div class="chips">${c.medios.map(m => `<button data-a="addPay" data-m="${esc(m.n)}">${esc(m.n)}</button>`).join('')}</div>
  ${pay.pagos.map((p, i) => `<div class="rowl"><span>${esc(p.m)}</span><input data-pp="${i}" inputmode="numeric" value="${num(p.v)}" aria-label="Valor"><button class="link del" data-a="rmPay" data-i="${i}">Quitar</button></div>`).join('')}
  ${ef ? `<label>Efectivo recibido del cliente<input data-pf="rec" inputmode="numeric" value="${pay.rec ? num(pay.rec) : ''}" placeholder="${num(ef)}"></label>${pay.rec > ef ? `<div class="kv big"><span>Cambio</span><b class="ok">${cop(pay.rec - ef)}</b></div>` : ''}` : ''}
  <div class="kv"><span>${rest > 0 ? 'Falta' : rest < 0 ? 'Sobra' : 'Completo'}</span><b class="${rest ? 'bad' : 'ok'}">${cop(Math.abs(rest))}</b></div>
  <div class="acts"><button class="pri big" data-a="confirmPay" ${rest === 0 && pay.pagos.length ? '' : 'disabled'}>Confirmar pago</button><button data-a="close">Cancelar</button></div>`;
}
async function confirmPay() {
  const o = structuredClone(S.get('orders', cur)), ef = sum(pay.pagos.filter(p => p.m === 'Efectivo'), 'v');
  if (o.items.some(l => l.q !== (l.env || 0)) && cfg().autoCom) { await sendKitchen(o); Object.assign(o, structuredClone(S.get('orders', cur))) }
  o.items = o.items.filter(l => l.q > 0); o.desc = Math.min(pay.desc, tot(o).sub); o.prop = pay.prop; o.pagos = pay.pagos; o.cambio = pay.rec > ef ? pay.rec - ef : 0;
  o.estado = 'pagada'; o.c = Date.now(); o.turno = turnoId; o.cob = me.nombre;
  await S.save('orders', o); modal = null; pay = null; view = 'pedidos';
  toast('Pago registrado' + (o.cambio ? ` · Cambio ${cop(o.cambio)}` : '')); render();
  if (cfg().autoRec) await doPrint('recibos', receiptDoc(o), { drawer: ef > 0 });
}

/* ---------- modal genérico ---------- */
let mdata = {};
function drawModal() {
  let m = $('#modal'); if (!m) { m = document.createElement('div'); m.id = 'modal'; document.body.appendChild(m) }
  if (!modal) { m.remove(); return }
  const H = { pay: payHtml, nota: () => `<h2>Nota para cocina</h2><form data-f="nota"><input name="nota" value="${esc(mdata.nota || '')}" placeholder="Sin cebolla, término medio…" data-autofocus><div class="acts"><button class="pri">Guardar</button><button type="button" data-a="close">Cancelar</button></div></form>`,
    void: () => `<h2>Anular pedido</h2><form data-f="void"><label>Motivo (obligatorio)<input name="mot" required data-autofocus></label><div class="acts"><button class="pri del">Anular pedido</button><button type="button" data-a="close">Cancelar</button></div></form>`,
    move: () => `<h2>Cambiar de mesa</h2><div class="mesas">${S.list('mesas').filter(m => !openOrders().some(o => o.mesa === m.id)).map(m => `<button class="mesa" data-a="moveTo" data-m="${esc(m.id)}"><b>${esc(m.nombre)}</b><small>Libre</small></button>`).join('') || '<p class="mut">No hay mesas libres.</p>'}</div><div class="acts"><button data-a="close">Cancelar</button></div>`,
    confirm: () => `<h2>${esc(mdata.title)}</h2><p>${esc(mdata.text)}</p><div class="acts"><button class="pri del" data-a="confirmYes">${esc(mdata.yes || 'Sí')}</button><button data-a="close">Cancelar</button></div>` };
  const keep = document.activeElement && m.contains(document.activeElement) ? [document.activeElement.dataset.pf || document.activeElement.dataset.pp, document.activeElement.selectionStart] : null;
  m.innerHTML = `<div class="sheet card" role="dialog" aria-modal="true">${H[modal]()}</div>`;
  if (keep && keep[0] !== undefined) { const el = m.querySelector(`[data-pf="${keep[0]}"],[data-pp="${keep[0]}"]`); if (el) { el.focus(); try { el.setSelectionRange(keep[1], keep[1]) } catch (e) {} } }
  else { const a = m.querySelector('[data-autofocus]'); a && a.focus() }
}
function ask(title, text, yes, fn) { mdata = { title, text, yes, fn }; modal = 'confirm'; drawModal() }

/* ---------- cocina ---------- */
function vCocina() {
  const cs = S.list('coms').filter(c => Date.now() - c.ts < 864e5).sort((a, b) => a.ts - b.ts);
  const pen = cs.filter(c => c.estado === 'pendiente'), done = cs.filter(c => c.estado !== 'pendiente').slice(-8).reverse();
  return `<div class="pad"><div class="bar2"><h2>Cocina · ${pen.length} comanda${pen.length === 1 ? '' : 's'} pendiente${pen.length === 1 ? '' : 's'}</h2></div>
  <div class="kds">${pen.map(c => `<div class="card kd ${mins(c.ts) >= 20 ? 'late' : ''}"><div class="bar2"><b>${esc(c.donde)}</b><span class="tag">${mins(c.ts)} min</span></div><small class="mut">${esc(c.dest === 'bar' ? 'Bar' : 'Cocina')} · No. ${esc(c.num)} · ${hm(c.ts)} · ${esc(c.un)}</small>
    <ul>${c.items.map(i => `<li class="${i.q < 0 ? 'bad' : ''}"><b>${i.q < 0 ? 'CANCELAR ' + (-i.q) : i.q}</b> ${esc(i.n)}${i.nota ? `<small>${esc(i.nota)}</small>` : ''}</li>`).join('')}</ul>${c.obs ? `<p class="mut">${esc(c.obs)}</p>` : ''}
    <button class="pri big" data-a="ready" data-id="${esc(c.id)}">Listo</button></div>`).join('') || '<p class="mut">Sin comandas pendientes.</p>'}</div>
  ${done.length ? `<h3>Listas hace poco</h3><div class="mut">${done.map(c => `${esc(c.donde)} (${hm(c.ts)})`).join(' · ')}</div>` : ''}</div>`;
}

/* ---------- caja ---------- */
function turnoSum(tu) {
  const O = orders().filter(o => o.estado === 'pagada' && o.turno === tu.id), by = {};
  for (const o of O) for (const p of o.pagos || []) by[p.m] = (by[p.m] || 0) + p.v;
  const sal = S.list('movs').filter(m => m.turno === tu.id && m.medio === 'Efectivo de caja');
  const outC = sum(sal.filter(m => m.tipo === 'egreso'), 'monto'), inC = sum(sal.filter(m => m.tipo === 'ingreso'), 'monto');
  const efectivo = (+tu.base || 0) + (by['Efectivo'] || 0) - outC + inC;
  return { O, by, sal, outC, inC, efectivo, ventas: sum(O, o => tot(o).base), prop: sum(O, o => +o.prop || 0) };
}
function vCaja() {
  const tu = turno(), hist = S.list('turnos').filter(t => t.estado === 'cerrado').sort((a, b) => b.cierra - a.cierra).slice(0, 15);
  if (!tu) return `<div class="pad"><h2>Caja</h2><form class="card grid narrow" data-f="openT"><p>La caja de este equipo (${esc(dev)}) está cerrada.</p><label>Base en efectivo para empezar (COP)<input name="base" inputmode="numeric" placeholder="200.000" data-autofocus></label><button class="pri big">Abrir caja</button></form>${histTable(hist)}</div>`;
  const s = turnoSum(tu), c = cfg();
  return `<div class="pad"><div class="bar2"><h2>Caja abierta · ${esc(tu.un)} desde ${fdt(tu.abre)}</h2></div>
  <div class="kpis"><div class="kpi"><span>Ventas del turno</span><b>${cop(s.ventas)}</b><small>${s.O.length} pedidos</small></div><div class="kpi"><span>Propinas</span><b>${cop(s.prop)}</b></div><div class="kpi"><span>Efectivo que debe haber</span><b>${cop(s.efectivo)}</b><small>Base ${cop(tu.base)} + ventas en efectivo − salidas</small></div></div>
  <div class="cols"><div class="card"><h3>Por medio de pago</h3>${c.medios.map(m => `<div class="kv"><span>${esc(m.n)}</span><b>${cop(s.by[m.n] || 0)}</b></div>`).join('')}
    <h3 style="margin-top:18px">Salidas y entradas de efectivo</h3>${s.sal.map(m => `<div class="kv"><span>${esc(m.concepto)} <small class="mut">${hm(m.ts || Date.now())}</small></span><b class="${m.tipo === 'egreso' ? 'bad' : 'ok'}">${m.tipo === 'egreso' ? '−' : '+'}${cop(m.monto)}</b></div>`).join('') || '<p class="mut">Ninguna.</p>'}
    <form data-f="cashMov" class="f2" style="margin-top:10px"><select name="tipo"><option value="egreso">Salida (pago con efectivo de caja)</option><option value="ingreso">Entrada de efectivo</option></select><select name="cat">${c.cats.map(x => `<option>${esc(x.n)}</option>`).join('')}${c.icats.map(x => `<option>${esc(x)}</option>`).join('')}</select><input name="concepto" placeholder="Concepto" required><input name="monto" inputmode="numeric" placeholder="Monto" required><button style="grid-column:1/-1">Registrar</button></form></div>
  <form class="card grid" data-f="closeT"><h3>Cerrar caja</h3><label>Efectivo contado (COP)<input name="contado" inputmode="numeric" required></label><label>Notas<input name="notas" placeholder="Opcional"></label><button class="pri big">Cerrar caja e imprimir cierre</button><p class="hint">Cuenta los billetes y monedas antes de cerrar. La diferencia queda registrada.</p></form></div>
  ${histTable(hist)}</div>`;
}
const histTable = h => h.length && can('reportes') ? `<h3>Cierres anteriores</h3><div class="scroll"><table><thead><tr><th>Equipo</th><th>Abrió</th><th>Cerró</th><th class="n">Ventas</th><th class="n">Esperado</th><th class="n">Contado</th><th class="n">Diferencia</th></tr></thead><tbody>${h.map(t => `<tr><td>${esc(t.dev)}</td><td>${esc(t.un)} ${fdt(t.abre)}</td><td>${esc(t.unc || '')} ${fdt(t.cierra)}</td><td class="n">${cop(t.ventas)}</td><td class="n">${cop(t.esperado)}</td><td class="n">${cop(t.contado)}</td><td class="n ${t.contado - t.esperado < 0 ? 'bad' : t.contado - t.esperado > 0 ? 'ok' : ''}">${cop(t.contado - t.esperado)}</td></tr>`).join('')}</tbody></table></div>` : '';
function cierreDoc(t, s) {
  return w => { const d = headDoc(w); d.push({ hr: 1 }, { t: 'CIERRE DE CAJA ' + t.dev, c: 1, b: 1 }, { t: 'Abrió: ' + t.un + ' ' + fdt(t.abre) }, { t: 'Cerró: ' + t.unc + ' ' + fdt(t.cierra) }, { hr: 1 }, { t: P.cols(w, 'Pedidos', String(s.O.length)) }, { t: P.cols(w, 'Ventas', cop(s.ventas)) }, { t: P.cols(w, 'Propinas', cop(s.prop)) }, { hr: 1 });
    for (const [m, v] of Object.entries(s.by)) d.push({ t: P.cols(w, m, cop(v)) });
    d.push({ hr: 1 }, { t: P.cols(w, 'Base', cop(t.base)) }, { t: P.cols(w, 'Salidas de efectivo', '-' + cop(s.outC)) }, { t: P.cols(w, 'Entradas de efectivo', cop(s.inC)) }, { t: P.cols(w, 'Efectivo esperado', cop(t.esperado)), b: 1 }, { t: P.cols(w, 'Efectivo contado', cop(t.contado)), b: 1 }, { t: P.cols(w, 'Diferencia', cop(t.contado - t.esperado)), b: 1 });
    if (t.notas) d.push(...P.wrap('Notas: ' + t.notas, w).map(t => ({ t })));
    return d };
}

/* ---------- gastos ---------- */
let gMonth = dstr().slice(0, 7), gTipo = 'egreso', gEdit = null;
function vGastos() {
  const c = cfg(), M = S.list('movs').filter(m => m.f && m.f.slice(0, 7) === gMonth).sort((a, b) => b.f.localeCompare(a.f));
  const e = gEdit ? S.get('movs', gEdit) : null, tp = e ? e.tipo : gTipo, byCat = {};
  for (const m of M) if (m.tipo === 'egreso') byCat[m.cat] = (byCat[m.cat] || 0) + m.monto;
  const te = sum(Object.values(byCat), x => x), cl = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  return `<div class="pad"><div class="bar2"><h2>Gastos e ingresos</h2>${monthPick(gMonth, 'gm')}</div>
  <form class="card f3" data-f="mov"><div class="seg"><button type="button" data-a="gTipo" data-t="egreso" class="${tp === 'egreso' ? 'on' : ''}">Gasto</button><button type="button" data-a="gTipo" data-t="ingreso" class="${tp === 'ingreso' ? 'on' : ''}">Ingreso (no ventas)</button></div>
    <label>Fecha<input type="date" name="f" value="${esc(e ? e.f : dstr())}" required></label>
    <label>Categoría<select name="cat">${(tp === 'egreso' ? c.cats.map(x => x.n) : c.icats).map(n => `<option${e && e.cat === n ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
    <label>Concepto<input name="concepto" value="${esc(e ? e.concepto : '')}" required></label>
    <label>Proveedor<input name="prov" value="${esc(e ? e.prov : '')}"></label>
    <label>Monto (COP)<input name="monto" inputmode="numeric" value="${e ? num(e.monto) : ''}" required></label>
    <label>Pagado con<select name="medio">${['Banco o transferencia', 'Efectivo (fuera de caja)', 'Tarjeta de crédito', 'Crédito con proveedor'].map(n => `<option${e && e.medio === n ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
    <span class="acts"><button class="pri">${e ? 'Guardar cambios' : 'Agregar'}</button>${e ? '<button type="button" data-a="gCancel">Cancelar</button>' : ''}</span></form>
  <div class="cols"><div class="card"><h3>Gastos del mes por categoría</h3>${cl.map(([k, v]) => bar(k, v, te)).join('') || '<p class="mut">Sin gastos.</p>'}<p><b>Total ${cop(te)}</b></p></div>
  <div class="card"><h3>Detalle</h3><div class="scroll"><table><thead><tr><th>Fecha</th><th>Concepto</th><th>Categoría</th><th class="n">Monto</th><th></th></tr></thead><tbody>${M.map(m => `<tr><td>${esc(m.f)}</td><td>${esc(m.concepto)}${m.prov ? `<small class="mut"> · ${esc(m.prov)}</small>` : ''}${m.turno ? ' <span class="tag">caja</span>' : ''}</td><td>${esc(m.cat)}</td><td class="n ${m.tipo === 'ingreso' ? 'ok' : ''}">${m.tipo === 'ingreso' ? '+' : '−'}${cop(m.monto)}</td><td class="nowrap"><button class="link" data-a="gEdit" data-id="${esc(m.id)}">Editar</button> <button class="link del" data-a="gDel" data-id="${esc(m.id)}">Borrar</button></td></tr>`).join('') || '<tr><td colspan="5" class="mut">Nada en este mes.</td></tr>'}</tbody></table></div></div></div></div>`;
}
const monthPick = (m, k) => `<span class="mon"><button data-a="mPrev" data-k="${k}" aria-label="Mes anterior">‹</button><b>${mName(m)}</b><button data-a="mNext" data-k="${k}" aria-label="Mes siguiente">›</button></span>`;
const bar = (k, v, t) => `<div class="bar"><span>${esc(k)}</span><span class="t"><i style="width:${t ? (v / t * 100).toFixed(1) : 0}%"></i></span><span class="v">${cop(v)}</span></div>`;

/* ---------- dashboard y reportes ---------- */
let rRange = 'mes', rFrom = dstr(), rTo = dstr();
function range() {
  const d = new Date(), t = dstr(d);
  if (rRange === 'hoy') return [t, t];
  if (rRange === 'ayer') { const y = dstr(new Date(Date.now() - 864e5)); return [y, y] }
  if (rRange === '7d') return [dstr(new Date(Date.now() - 6 * 864e5)), t];
  if (rRange === 'mes') return [t.slice(0, 8) + '01', t];
  if (rRange === 'mesant') { const m = mShift(t.slice(0, 7), -1); return [m + '-01', m + '-' + pad(dim(m))] }
  return [rFrom, rTo];
}
function vReportes() {
  const [a, b] = range(), R = pl(a, b), c = cfg();
  const by = (f) => { const o = {}; for (const x of R.O) { const k = f(x); o[k] = (o[k] || 0) + tot(x).base } return Object.entries(o).sort((p, q) => q[1] - p[1]) };
  const med = {}; for (const o of R.O) for (const p of o.pagos || []) med[p.m] = (med[p.m] || 0) + p.v;
  const prod = {}; for (const o of R.O) for (const l of o.items) { const x = prod[l.n] || (prod[l.n] = { q: 0, v: 0 }); x.q += l.q; x.v += l.q * l.p }
  const top = Object.entries(prod).sort((p, q) => q[1].v - p[1].v).slice(0, 15), hrs = Array(24).fill(0); for (const o of R.O) hrs[new Date(o.c).getHours()] += tot(o).base;
  const hmax = Math.max(1, ...hrs), h0 = hrs.findIndex(v => v > 0), h1 = 23 - [...hrs].reverse().findIndex(v => v > 0);
  const m = b.slice(0, 7), PM = pl(m + '-01', m + '-' + pad(dim(m))), days = dim(m), elapsed = m === dstr().slice(0, 7) ? +dstr().slice(8) : days;
  const peB = PM.PE * (1 + (+c.inc || 0) / 100), need = peB * elapsed / days;
  return `<div class="pad"><div class="bar2"><h2>Dashboard</h2><div class="seg">${[['hoy', 'Hoy'], ['ayer', 'Ayer'], ['7d', '7 días'], ['mes', 'Este mes'], ['mesant', 'Mes anterior'], ['rango', 'Fechas']].map(([k, n]) => `<button data-a="rr" data-r="${k}" class="${rRange === k ? 'on' : ''}">${n}</button>`).join('')}</div></div>
  ${rRange === 'rango' ? `<form class="f3" data-f="rango"><label>Desde<input type="date" name="a" value="${a}"></label><label>Hasta<input type="date" name="b" value="${b}"></label><button>Ver</button></form>` : ''}
  <p class="headline">${R.O.length ? `Vendiste ${cop(R.B)} en ${R.O.length} pedido${R.O.length === 1 ? '' : 's'}, ticket promedio de ${cop(R.ticket)}.` : 'Sin ventas en este periodo.'}</p>
  <div class="kpis">${[['Ventas', cop(R.B), `${R.O.length} pedido${R.O.length === 1 ? '' : 's'}`], ['Ticket promedio', Number.isFinite(R.ticket) ? cop(R.ticket) : '—', ''], ['Propinas', cop(R.prop), 'Del personal, no son ventas'], ['Descuentos', cop(R.desc), ''], ['Anulados', String(R.A.length), cop(sum(R.A, o => tot(o).base))], ['Gastos', cop(sum(R.M.filter(x => x.tipo === 'egreso' && R.grp(x.cat) !== 'capex'), 'monto')), ''], ['Utilidad operacional', cop(R.UO), pct(R.margen) + ' de ventas netas'], ['Food cost', pct(R.food), 'Compras de insumos / ventas netas']].map(k => `<div class="kpi"><span>${k[0]}</span><b>${k[1]}</b><small>${k[2]}</small></div>`).join('')}</div>
  <div class="cols"><div class="card"><h3>Ventas por hora</h3>${h0 < 0 ? '<p class="mut">Sin datos.</p>' : hrs.slice(h0, h1 + 1).map((v, i) => `<div class="bar"><span>${(h0 + i) % 12 || 12}${h0 + i < 12 ? ' am' : ' pm'}</span><span class="t"><i style="width:${(v / hmax * 100).toFixed(1)}%"></i></span><span class="v">${cop(v)}</span></div>`).join('')}</div>
  <div class="card"><h3>Por tipo de pedido</h3>${by(o => o.tipo === 'mesa' ? 'Mesas' : o.tipo === 'llevar' ? 'Para llevar' : 'Domicilio · ' + (o.canal || '')).map(([k, v]) => bar(k, v, R.B)).join('') || '<p class="mut">Sin datos.</p>'}<h3 style="margin-top:18px">Por medio de pago</h3>${Object.entries(med).sort((p, q) => q[1] - p[1]).map(([k, v]) => bar(k, v, sum(Object.values(med), x => x))).join('') || '<p class="mut">Sin datos.</p>'}<h3 style="margin-top:18px">Por mesero</h3>${by(o => o.un || '—').map(([k, v]) => bar(k, v, R.B)).join('')}</div></div>
  <div class="cols"><div class="card"><h3>Productos más vendidos</h3><div class="scroll"><table><thead><tr><th>Producto</th><th class="n">Cant.</th><th class="n">Ventas</th></tr></thead><tbody>${top.map(([n, x]) => `<tr><td>${esc(n)}</td><td class="n">${x.q}</td><td class="n">${cop(x.v)}</td></tr>`).join('') || '<tr><td class="mut" colspan="3">Sin datos.</td></tr>'}</tbody></table></div></div>
  <div class="card pinkb"><h3>Punto de equilibrio · ${esc(mName(m))}</h3>${!PM.fixed ? '<p>Registra tus gastos fijos (nómina, arriendo, servicios) en Gastos para calcularlo.</p>' : !Number.isFinite(PM.PE) ? '<p>Los costos variables superan las ventas: revisa precios y compras.</p>' : `<p>Necesitas vender <b>${cop(peB)}</b> en el mes, unos <b>${cop(peB / days)}</b> por día, para cubrir ${cop(PM.fixed)} de costos fijos.</p><div class="meter"><i style="width:${Math.min(100, need ? PM.B / need * 100 : 0).toFixed(1)}%"></i></div><p><b>${PM.B >= need ? `Vas ${cop(PM.B - need)} por encima del equilibrio a la fecha.` : `Vas ${cop(need - PM.B)} por debajo del equilibrio a la fecha.`}</b></p>`}</div></div>
  ${erTable(m)}
  <p class="acts"><button data-a="csvO">Descargar ventas (CSV)</button><button data-a="csvM">Descargar gastos (CSV)</button></p></div>`;
}
function erTable(m) {
  const cols = [[mName(m), pl(m + '-01', m + '-' + pad(dim(m)))], [mName(mShift(m, -1)), (k => pl(k + '-01', k + '-' + pad(dim(k))))(mShift(m, -1))]];
  const cats = [...new Set(cols.flatMap(c => Object.keys(c[1].byCat)))];
  const row = (l, f, cls = '', neg) => `<tr class="${cls}"><td>${l}</td>${cols.map(([, p]) => { const v = f(p); return `<td class="n">${neg && v ? '−' : ''}${cop(v)}</td><td class="n mut">${p.N ? pct(v / p.N) : '—'}</td>` }).join('')}</tr>`;
  const det = g => cats.filter(c => cols[0][1].grp(c) === g).map(c => row('&nbsp;&nbsp;' + esc(c), p => p.byCat[c] || 0, 'ind', 1)).join('');
  return `<div class="card"><h3>Estado de resultados</h3><div class="scroll"><table><thead><tr><th>Concepto</th>${cols.map(c => `<th class="n">${esc(c[0])}</th><th class="n">%</th>`).join('')}</tr></thead><tbody>
  ${row('Ventas (con impuesto al consumo)', p => p.B)}${row('(−) Impuesto al consumo', p => p.inc, '', 1)}${row('Ventas netas', p => p.N, 'sub')}${row('(−) Comisiones', p => p.K, '', 1)}${row('(−) Costo de insumos', p => p.g.costo, '', 1)}${det('costo')}${row('Utilidad bruta', p => p.UB, 'sub')}${row('(−) Nómina', p => p.g.nomina, '', 1)}${det('nomina')}${row('(−) Gastos fijos', p => p.g.fijo, '', 1)}${det('fijo')}${row('(−) Gastos variables', p => p.g.var, '', 1)}${det('var')}${row('Utilidad operacional', p => p.UO, 'sub')}${row('(−) Gastos financieros', p => p.g.fin, '', 1)}${row('Utilidad antes de impuesto de renta', p => p.UAI, 'tot')}${row('Inversiones en equipos (aparte)', p => p.g.capex)}
  </tbody></table></div><p class="hint">Las propinas no son ventas del restaurante: se muestran aparte. El costo de insumos usa las compras del mes; en la fase 2 lo calcularemos con el inventario.</p></div>`;
}
function download(name, text, type = 'text/csv') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove() }, 1000) }
const csv = rows => '﻿' + rows.map(r => r.map(v => { v = String(v ?? ''); return /[";\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v }).join(';')).join('\n');

/* ---------- productos y mesas ---------- */
let pEdit = null, cEdit = null;
function vProductos() {
  const cs = cats(), ps = S.list('prods').sort((a, b) => a.nombre.localeCompare(b.nombre)), e = pEdit ? S.get('prods', pEdit) : null, ce = cEdit ? S.get('pcats', cEdit) : null;
  const ej = [...S.list('prods'), ...cs, ...S.list('mesas')].filter(x => x.ej).length;
  const mesas = S.list('mesas').sort((a, b) => (a.orden || 0) - (b.orden || 0));
  return `<div class="pad"><h2>Productos y mesas</h2>${ej ? `<p class="warn">Tienes ${ej} registros de ejemplo. <button class="link" data-a="delDemo">Borrar los de ejemplo</button></p>` : ''}
  <div class="cols"><div class="card"><h3>${e ? 'Editar producto' : 'Nuevo producto'}</h3><form class="grid" data-f="prod"><label>Nombre<input name="nombre" value="${esc(e ? e.nombre : '')}" required></label><label>Categoría<select name="cat">${cs.map(c => `<option value="${esc(c.id)}"${e && e.cat === c.id ? ' selected' : ''}>${esc(c.nombre)}</option>`).join('')}</select></label><label>Precio de venta con impuestos (COP)<input name="precio" inputmode="numeric" value="${e ? num(e.precio) : ''}" required></label><label class="chk"><input type="checkbox" name="activo" ${!e || e.activo !== false ? 'checked' : ''}> Disponible para vender</label><span class="acts"><button class="pri">${e ? 'Guardar' : 'Agregar producto'}</button>${e ? '<button type="button" data-a="pCancel">Cancelar</button><button type="button" class="del" data-a="pDel">Eliminar</button>' : ''}</span></form></div>
  <div class="card"><h3>Categorías</h3>${cs.map(c => `<div class="kv"><span>${esc(c.nombre)} <small class="mut">→ ${c.dest === 'bar' ? 'Bar' : 'Cocina'}</small></span><button class="link" data-a="cEdit" data-id="${esc(c.id)}">Editar</button></div>`).join('')}
    <form class="f2" data-f="pcat" style="margin-top:10px"><input name="nombre" placeholder="Nombre de la categoría" value="${esc(ce ? ce.nombre : '')}" required><select name="dest"><option value="cocina">Comanda a cocina</option><option value="bar"${ce && ce.dest === 'bar' ? ' selected' : ''}>Comanda a bar</option></select><button>${ce ? 'Guardar' : 'Agregar categoría'}</button>${ce ? '<button type="button" data-a="cCancel">Cancelar</button>' : ''}</form></div></div>
  <div class="card"><h3>Lista de precios (${ps.length})</h3><div class="scroll"><table><thead><tr><th>Producto</th><th>Categoría</th><th class="n">Precio</th><th>Estado</th><th></th></tr></thead><tbody>${ps.map(p => `<tr><td>${esc(p.nombre)}${p.ej ? ' <span class="tag">ejemplo</span>' : ''}</td><td>${esc((S.get('pcats', p.cat) || {}).nombre || '—')}</td><td class="n">${cop(p.precio)}</td><td>${p.activo === false ? '<span class="tag">Agotado</span>' : 'Disponible'}</td><td><button class="link" data-a="pEdit" data-id="${esc(p.id)}">Editar</button></td></tr>`).join('')}</tbody></table></div></div>
  <div class="card"><h3>Mesas (${mesas.length})</h3><div class="chips">${mesas.map(m => `<span class="chip">${esc(m.nombre)} <button class="link del" data-a="mDel" data-id="${esc(m.id)}" aria-label="Quitar">✕</button></span>`).join('')}</div><form class="f2" data-f="mesa" style="margin-top:10px"><input name="nombre" placeholder="Nombre (ej. Mesa 11, Terraza 2)" required><button>Agregar mesa</button></form></div></div>`;
}

/* ---------- usuarios ---------- */
let uEdit = null;
function vUsuarios() {
  const us = S.list('users').sort((a, b) => a.nombre.localeCompare(b.nombre)), e = uEdit ? S.get('users', uEdit) : null;
  return `<div class="pad"><h2>Usuarios y permisos</h2><div class="cols"><div class="card"><h3>${e ? 'Editar usuario' : 'Nuevo usuario'}</h3><form class="grid" data-f="user"><label>Nombre<input name="nombre" value="${esc(e ? e.nombre : '')}" required></label><label>Rol<select name="rol">${Object.entries(ROLES).map(([k, r]) => `<option value="${k}"${e && e.rol === k ? ' selected' : ''}>${r.n}</option>`).join('')}</select></label><label>${e ? 'Nuevo PIN (déjalo vacío para no cambiarlo)' : 'PIN (4 a 6 números)'}<input name="pin" type="password" inputmode="numeric" pattern="[0-9]{4,6}" ${e ? '' : 'required'}></label><label class="chk"><input type="checkbox" name="activo" ${!e || e.activo !== false ? 'checked' : ''}> Activo</label><span class="acts"><button class="pri">${e ? 'Guardar' : 'Crear usuario'}</button>${e ? '<button type="button" data-a="uCancel">Cancelar</button>' : ''}</span></form></div>
  <div class="card"><h3>Qué puede hacer cada rol</h3><div class="scroll"><table><thead><tr><th>Permiso</th>${Object.values(ROLES).map(r => `<th>${r.n}</th>`).join('')}</tr></thead><tbody>${Object.entries(PERMS).map(([k, n]) => `<tr><td>${n}</td>${Object.values(ROLES).map(r => `<td>${r.p.includes(k) ? '✓' : ''}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div></div>
  <div class="card"><table><thead><tr><th>Nombre</th><th>Rol</th><th>Estado</th><th></th></tr></thead><tbody>${us.map(u => `<tr><td>${esc(u.nombre)}</td><td>${esc((ROLES[u.rol] || {}).n)}</td><td>${u.activo === false ? 'Inactivo' : 'Activo'}</td><td><button class="link" data-a="uEdit" data-id="${esc(u.id)}">Editar</button></td></tr>`).join('')}</tbody></table></div></div>`;
}

/* ---------- ajustes ---------- */
let prn = null, cfgDraft = null;
function vAjustes() {
  const c = cfgDraft || (cfgDraft = structuredClone(cfg())), cl = Y.config();
  if (!prn) P.printers().then(p => { prn = p; if (view === 'ajustes' && !modal) render() });
  const pr = rol => { const x = (prn || {})[rol] || { modo: 'navegador', ancho: 80 }; return `<div class="card"><h3>Impresora de ${rol}</h3><div class="f2"><label>Conexión<select data-pr="${rol}" data-k="modo">${[['navegador', 'Ventana de impresión (cualquier impresora instalada)'], ['usb', 'USB directo (Chrome)'], ['serial', 'Puerto serie / USB-serie (Chrome en PC)'], ['bluetooth', 'Bluetooth BLE (Chrome)'], ['ninguna', 'No imprimir']].map(([k, n]) => `<option value="${k}"${x.modo === k ? ' selected' : ''}>${n}</option>`).join('')}</select></label><label>Ancho del papel<select data-pr="${rol}" data-k="ancho"><option value="80"${+x.ancho === 80 ? ' selected' : ''}>80 mm</option><option value="58"${+x.ancho === 58 ? ' selected' : ''}>58 mm</option></select></label></div>${['usb', 'serial', 'bluetooth'].includes(x.modo) ? `<p>${x.name ? 'Conectada: <b>' + esc(x.name) + '</b>' : 'Sin elegir'} <button type="button" data-a="pair" data-r="${rol}">${x.name ? 'Cambiar' : 'Elegir impresora'}</button></p>` : ''}<button type="button" data-a="testP" data-r="${rol}">Imprimir prueba</button></div>` };
  const lst = (k, label, withC) => `<div class="card"><h3>${label}</h3>${c[k].map((x, i) => `<div class="rowl"><input data-ck="${k}" data-i="${i}" data-f="n" value="${esc(withC === 'g' ? x.n : withC ? x.n : x)}" aria-label="Nombre">${withC === 'g' ? `<select data-ck="${k}" data-i="${i}" data-f="g">${Object.entries(GL).map(([g, l]) => `<option value="${g}"${x.g === g ? ' selected' : ''}>${l}</option>`).join('')}</select>` : withC ? `<input data-ck="${k}" data-i="${i}" data-f="c" inputmode="decimal" value="${esc(String(x.c).replace('.', ','))}" aria-label="Comisión %" style="max-width:90px">` : ''}<button type="button" class="link del" data-a="cRm" data-k="${k}" data-i="${i}">✕</button></div>`).join('')}<button type="button" class="sm" data-a="cAdd" data-k="${k}">Agregar</button></div>`;
  return `<div class="pad"><h2>Ajustes</h2>
  <form data-f="cfg" class="grid"><div class="card f3"><label>Nombre del restaurante<input name="nombre" value="${esc(c.nombre)}"></label><label>NIT<input name="nit" value="${esc(c.nit)}"></label><label>Dirección<input name="dir" value="${esc(c.dir)}"></label><label>Teléfono<input name="tel" value="${esc(c.tel)}"></label><label>Mensaje al pie del recibo<input name="pie" value="${esc(c.pie)}"></label><label>Impuesto al consumo %<input name="inc" inputmode="decimal" value="${esc(String(c.inc).replace('.', ','))}"></label><label>Propina sugerida % (0 = no sugerir)<input name="prop" inputmode="decimal" value="${esc(String(c.prop).replace('.', ','))}"></label><label>Bloquear la app tras minutos sin uso (0 = nunca)<input name="lock" inputmode="numeric" value="${esc(c.lock)}"></label><label class="chk"><input type="checkbox" name="autoRec" ${c.autoRec ? 'checked' : ''}> Imprimir recibo al cobrar</label><label class="chk"><input type="checkbox" name="autoCom" ${c.autoCom ? 'checked' : ''}> Imprimir comanda al enviar a cocina</label></div>
  <div class="cols">${lst('medios', 'Medios de pago y comisión %', true)}${lst('canales', 'Canales de domicilio y comisión %', true)}${lst('cats', 'Categorías de gasto', 'g')}${lst('icats', 'Categorías de ingreso (no ventas)', false)}</div>
  <p><button class="pri big">Guardar ajustes del negocio</button></p></form>
  <h2 style="margin-top:28px">Este equipo (${esc(dev)})</h2><div class="cols">${pr('recibos')}${pr('comandas')}</div>
  <div class="cols"><div class="card"><h3>Nube</h3>${cl && cl.refresh ? `<p>Conectado como <b>${esc(cl.email)}</b>.</p><p class="acts"><button type="button" data-a="syncNow">Sincronizar ahora</button><button type="button" class="del" data-a="cloudOut">Desconectar este equipo</button></p>` : `<p class="mut">Sin nube, los datos solo están en este equipo.</p><form class="grid" data-f="cloud">${cloudFields(cl || {})}<button class="pri">Conectar</button></form>`}</div>
  <div class="card"><h3>Copia de seguridad</h3><p class="mut">Descarga todos los datos en un archivo. Hazlo de vez en cuando aunque tengas la nube.</p><p class="acts"><button type="button" data-a="backup">Descargar copia</button><label class="btn">Restaurar copia<input type="file" accept=".json,application/json" data-a="restore" hidden></label></p>${deferredInstall ? '<p><button type="button" data-a="install">Instalar la app en este equipo</button></p>' : ''}<p class="hint">Versión fase 1 · Código de equipo ${esc(dev)}</p></div></div></div>`;
}

/* ================= eventos ================= */
document.addEventListener('input', e => {
  const t = e.target; lastAct = Date.now();
  if (t.id === 'q') { q = t.value; const pos = t.selectionStart; render(); const n = $('#q'); n.focus(); n.setSelectionRange(pos, pos); return }
  if (t.dataset.pf && pay) { pay[t.dataset.pf] = pm(t.value); drawModal(); return }
  if (t.dataset.pp && pay) { pay.pagos[+t.dataset.pp].v = pm(t.value); drawModal(); return }
  if (t.dataset.ck && cfgDraft) { const k = t.dataset.ck, i = +t.dataset.i; if (k === 'icats') cfgDraft.icats[i] = t.value; else cfgDraft[k][i][t.dataset.f] = t.dataset.f === 'c' ? pq(t.value) : t.value }
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset.of) { const v = t.value; await upOrderQuiet(o => { o[t.dataset.of] = v }) }
  if (t.dataset.pr) { await P.setPrinter(t.dataset.pr, { [t.dataset.k]: t.dataset.k === 'ancho' ? +t.value : t.value }); prn = null; render() }
  if (t.dataset.a === 'restore' && t.files[0]) { try { await S.importAll(await t.files[0].text()); toast('Copia restaurada'); render() } catch (err) { toast(err.message, 1) } }
});
async function upOrderQuiet(fn) { const o = structuredClone(S.get('orders', cur)); fn(o); await S.save('orders', o) }
document.addEventListener('keydown', e => { lastAct = Date.now(); if (!me && loginU && /^[0-9]$/.test(e.key)) { pinBuf = (pinBuf + e.key).slice(0, 6); render() } else if (!me && loginU && e.key === 'Enter') tryPin(); else if (!me && loginU && e.key === 'Backspace') { pinBuf = pinBuf.slice(0, -1); render() } else if (e.key === 'Escape' && modal) { modal = null; pay = null; drawModal() } });
document.addEventListener('pointerdown', () => { lastAct = Date.now() });
setInterval(() => { const l = +cfg().lock || 0; if (me && l && view !== 'cocina' && !modal && Date.now() - lastAct > l * 60000) { me = null; render() } if (me && (view === 'cocina' || view === 'pedidos') && !modal && !(document.activeElement && document.activeElement.matches('input,select,textarea'))) render() }, 30000);

document.addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b || b.tagName === 'INPUT') return;
  const a = b.dataset.a, id = b.dataset.id; lastAct = Date.now();
  if (modal && e.target.id === 'modal') { modal = null; pay = null; drawModal(); return }
  switch (a) {
    case 'setupMode': setupMode = b.dataset.m; render(); break;
    case 'pickU': loginU = id || null; pinBuf = ''; render(); break;
    case 'pin': { const k = b.dataset.k; if (k === 'C') pinBuf = pinBuf.slice(0, -1); else if (k === 'OK') return tryPin(); else pinBuf = (pinBuf + k).slice(0, 6); render(); break }
    case 'logout': me = null; modal = null; render(); break;
    case 'install': if (deferredInstall) { deferredInstall.prompt(); deferredInstall = null } break;
    case 'go': view = b.dataset.v; cfgDraft = null; pEdit = cEdit = uEdit = gEdit = null; render(); break;
    case 'newO': await newOrder(b.dataset.t, b.dataset.m); break;
    case 'openO': cur = id; view = 'orden'; catSel = ''; q = ''; render(); break;
    case 'cat': catSel = b.dataset.c; render(); break;
    case 'toTicket': $('#tk').scrollIntoView({ behavior: 'smooth' }); break;
    case 'add': { const p = S.get('prods', id); await upOrder(o => { const l = o.items.find(l => l.pid === p.id && !l.nota && l.q > 0); if (l) l.q++; else o.items.push({ k: S.uid().slice(0, 8), pid: p.id, n: p.nombre, p: p.precio, q: 1, env: 0, nota: '' }) }); break }
    case 'qty': await upOrder(o => { const l = o.items.find(x => x.k === b.dataset.k); l.q = Math.max(0, l.q + +b.dataset.d); o.items = o.items.filter(x => x.q > 0 || x.env > 0) }); break;
    case 'nota': { const o = S.get('orders', cur), l = o.items.find(x => x.k === b.dataset.k); mdata = { k: l.k, nota: l.nota }; modal = 'nota'; drawModal(); break }
    case 'send': await sendKitchen(structuredClone(S.get('orders', cur))); break;
    case 'pre': await doPrint('recibos', receiptDoc(S.get('orders', cur), true)); break;
    case 'pay': openPay(); break;
    case 'addPay': { const o = S.get('orders', cur), sub = tot(o).sub, total = sub - Math.min(pay.desc, sub) + pay.prop, rest = total - sum(pay.pagos, 'v'); if (rest > 0) { const ex = pay.pagos.find(p => p.m === b.dataset.m); if (ex) ex.v += rest; else pay.pagos.push({ m: b.dataset.m, v: rest }) } drawModal(); break }
    case 'rmPay': pay.pagos.splice(+b.dataset.i, 1); drawModal(); break;
    case 'confirmPay': await confirmPay(); break;
    case 'close': modal = null; pay = null; drawModal(); break;
    case 'confirmYes': { const f = mdata.fn; modal = null; drawModal(); await f(); break }
    case 'void': modal = 'void'; drawModal(); break;
    case 'moveM': modal = 'move'; drawModal(); break;
    case 'moveTo': { const m = S.get('mesas', b.dataset.m); modal = null; drawModal(); await upOrder(o => { o.mesa = m.id; o.mesaN = m.nombre }); toast('Pedido movido a ' + m.nombre); break }
    case 'ready': { const c = S.get('coms', id); await S.save('coms', { ...c, estado: 'listo', listo: Date.now() }); render(); break }
    case 'gTipo': gTipo = b.dataset.t; render(); break;
    case 'gEdit': gEdit = id; render(); scrollTo(0, 0); break;
    case 'gCancel': gEdit = null; render(); break;
    case 'gDel': ask('Borrar movimiento', 'Esta acción no se puede deshacer.', 'Borrar', async () => { await S.remove('movs', id); render() }); break;
    case 'mPrev': case 'mNext': if (b.dataset.k === 'gm') gMonth = mShift(gMonth, a === 'mPrev' ? -1 : 1); render(); break;
    case 'rr': rRange = b.dataset.r; render(); break;
    case 'csvO': { const [x, y] = range(); download(`ventas-${x}-a-${y}.csv`, csv([['Número', 'Fecha', 'Hora', 'Tipo', 'Mesa o canal', 'Atendió', 'Subtotal', 'Descuento', 'Propina', 'Total', 'Pagos', 'Productos'], ...pl(x, y).O.sort((p, q) => p.c - q.c).map(o => { const t = tot(o); return [o.num, dstr(o.c), hm(o.c), o.tipo, o.mesaN || o.canal, o.un, t.sub, t.desc, t.prop, t.total, (o.pagos || []).map(p => p.m + ' ' + p.v).join(' + '), o.items.map(l => l.q + ' ' + l.n).join(', ')] })])); break }
    case 'csvM': { const [x, y] = range(); download(`gastos-${x}-a-${y}.csv`, csv([['Fecha', 'Tipo', 'Categoría', 'Concepto', 'Proveedor', 'Monto', 'Pagado con'], ...pl(x, y).M.sort((p, q) => p.f.localeCompare(q.f)).map(m => [m.f, m.tipo, m.cat, m.concepto, m.prov || '', m.monto, m.medio || ''])])); break }
    case 'pEdit': pEdit = id; render(); scrollTo(0, 0); break;
    case 'pCancel': pEdit = null; render(); break;
    case 'pDel': ask('Eliminar producto', 'Dejará de aparecer en el POS. Los pedidos anteriores no cambian.', 'Eliminar', async () => { await S.remove('prods', pEdit); pEdit = null; render() }); break;
    case 'cEdit': cEdit = id; render(); break;
    case 'cCancel': cEdit = null; render(); break;
    case 'mDel': { const m = S.get('mesas', id); if (openOrders().some(o => o.mesa === id)) return toast('Esa mesa tiene un pedido abierto', 1); ask('Quitar ' + m.nombre, 'La mesa dejará de aparecer.', 'Quitar', async () => { await S.remove('mesas', id); render() }); break }
    case 'delDemo': ask('Borrar datos de ejemplo', 'Se borran los productos, categorías y mesas marcados como ejemplo.', 'Borrar', async () => { await S.saveMany([...S.list('prods'), ...S.list('pcats'), ...S.list('mesas')].filter(x => x.ej).map(x => ({ ...x, del: 1 }))); toast('Ejemplos borrados'); render() }); break;
    case 'uEdit': uEdit = id; render(); scrollTo(0, 0); break;
    case 'uCancel': uEdit = null; render(); break;
    case 'cAdd': { const k = b.dataset.k; cfgDraft[k].push(k === 'icats' ? '' : k === 'cats' ? { n: '', g: 'var' } : { n: '', c: 0 }); render(); break }
    case 'cRm': cfgDraft[b.dataset.k].splice(+b.dataset.i, 1); render(); break;
    case 'pair': try { const n = await P.pair(b.dataset.r); toast('Conectada: ' + n); prn = null; render() } catch (err) { toast(err.message || 'No se conectó', 1) } break;
    case 'testP': await doPrint(b.dataset.r, w => [...headDoc(w), { hr: 1 }, { t: 'PRUEBA DE IMPRESIÓN', c: 1, b: 1 }, { t: 'Impresora de ' + b.dataset.r, c: 1 }, { t: P.cols(w, 'Ñandú con tilde áéíóú', '$ 12.345') }, { t: fdt(Date.now()), c: 1 }]); break;
    case 'syncNow': Y.syncNow(); break;
    case 'cloudOut': ask('Desconectar de la nube', 'Este equipo dejará de sincronizar. Los datos locales se conservan.', 'Desconectar', async () => { await Y.logout(); render() }); break;
    case 'backup': download(`eskape-copia-${dstr()}.json`, S.exportAll(), 'application/json'); break;
  }
});

document.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, k = f.dataset.f, v = n => f[n] ? f[n].value.trim() : '';
  try {
    if (k === 'setup') {
      if (v('pin') !== v('pin2')) return toast('Los PIN no coinciden', 1);
      dev = v('dev').toUpperCase(); await S.kvSet('dev', dev); S.setDev(dev);
      await S.save('cfg', { ...DEFCFG, id: 'main', nombre: v('nombre') || 'Eskape' });
      const id = S.uid(); await S.save('users', { id, nombre: v('u'), rol: 'dueno', pin: await pinHash(id, v('pin')), activo: true });
      if (f.demo.checked) await demo();
      me = S.get('users', id); view = 'pedidos'; render(); toast('¡Listo! Ya puedes empezar a vender');
    }
    if (k === 'setupCloud') {
      dev = v('dev').toUpperCase(); await S.kvSet('dev', dev); S.setDev(dev);
      toast('Conectando…'); await Y.login(v('url'), v('key'), v('email'), f.pass.value); await Y.syncNow();
      if (!users().length) toast(Y.config() ? 'Conectado, pero aún no hay datos en la nube' : 'No se pudo conectar', 1); render();
    }
    if (k === 'cloud') { await Y.login(v('url'), v('key'), v('email'), f.pass.value); toast('Conectado a la nube'); render() }
    if (k === 'nota') { const nota = v('nota'); modal = null; drawModal(); await upOrder(o => { const l = o.items.find(x => x.k === mdata.k); l.nota = nota }) }
    if (k === 'void') { const mot = v('mot'); modal = null; drawModal(); await upOrder(o => { o.estado = 'anulada'; o.c = Date.now(); o.mot = mot; o.anu = me.nombre }); view = 'pedidos'; toast('Pedido anulado'); render() }
    if (k === 'openT') { const t = await S.save('turnos', { dev, abre: Date.now(), u: me.id, un: me.nombre, base: pm(v('base')), estado: 'abierto' }); turnoId = t.id; await S.kvSet('turno', t.id); toast('Caja abierta'); render() }
    if (k === 'closeT') {
      const t = { ...turno() }, s = turnoSum(t); Object.assign(t, { estado: 'cerrado', cierra: Date.now(), unc: me.nombre, contado: pm(v('contado')), notas: v('notas'), esperado: s.efectivo, ventas: s.ventas, porMedio: s.by });
      await S.save('turnos', t); turnoId = null; await S.kvSet('turno', null); toast(`Caja cerrada · diferencia ${cop(t.contado - t.esperado)}`); render(); await doPrint('recibos', cierreDoc(t, s));
    }
    if (k === 'cashMov') { await S.save('movs', { f: dstr(), ts: Date.now(), tipo: v('tipo'), cat: v('cat'), concepto: v('concepto'), monto: pm(v('monto')), medio: 'Efectivo de caja', turno: turnoId, un: me.nombre }); toast('Registrado'); render() }
    if (k === 'mov') { const old = gEdit ? S.get('movs', gEdit) : {}; await S.save('movs', { ...old, f: v('f'), tipo: old.tipo || gTipo, cat: v('cat'), concepto: v('concepto'), prov: v('prov'), monto: pm(v('monto')), medio: old.turno ? old.medio : v('medio'), un: me.nombre }); gEdit = null; gMonth = v('f').slice(0, 7); toast('Guardado'); render() }
    if (k === 'rango') { rFrom = v('a'); rTo = v('b'); render() }
    if (k === 'prod') { const old = pEdit ? S.get('prods', pEdit) : {}; if (!f.cat.value) return toast('Crea primero una categoría', 1); await S.save('prods', { ...old, nombre: v('nombre'), cat: f.cat.value, precio: pm(v('precio')), activo: f.activo.checked }); pEdit = null; toast('Producto guardado'); render() }
    if (k === 'pcat') { const old = cEdit ? S.get('pcats', cEdit) : { orden: cats().length }; await S.save('pcats', { ...old, nombre: v('nombre'), dest: f.dest.value }); cEdit = null; render() }
    if (k === 'mesa') { await S.save('mesas', { nombre: v('nombre'), orden: S.list('mesas').length + 1 }); render() }
    if (k === 'user') {
      const old = uEdit ? S.get('users', uEdit) : { id: S.uid() }, rol = f.rol.value, activo = f.activo.checked;
      const owners = S.list('users').filter(u => u.rol === 'dueno' && u.activo !== false && u.id !== old.id);
      if (!owners.length && (rol !== 'dueno' || !activo)) return toast('Debe quedar al menos un usuario Dueño(a) activo', 1);
      const rec = { ...old, nombre: v('nombre'), rol, activo }; if (v('pin')) rec.pin = await pinHash(rec.id, v('pin'));
      await S.save('users', rec); if (me.id === rec.id) me = rec; uEdit = null; toast('Usuario guardado'); render();
    }
    if (k === 'cfg') {
      const d = cfgDraft; Object.assign(d, { nombre: v('nombre'), nit: v('nit'), dir: v('dir'), tel: v('tel'), pie: v('pie'), inc: pq(v('inc')), prop: pq(v('prop')), lock: Math.round(pq(v('lock'))), autoRec: f.autoRec.checked, autoCom: f.autoCom.checked });
      d.medios = d.medios.filter(x => x.n.trim()); d.canales = d.canales.filter(x => x.n.trim()); d.cats = d.cats.filter(x => x.n.trim()); d.icats = d.icats.map(x => x.trim()).filter(Boolean);
      await S.save('cfg', { ...d, id: 'main' }); cfgDraft = null; toast('Ajustes guardados'); render();
    }
  } catch (err) { toast(err.message || 'Algo falló', 1) }
});

async function demo() {
  const C = [['Platos fuertes', 'cocina'], ['Entradas', 'cocina'], ['Sopas', 'cocina'], ['Bebidas', 'bar'], ['Cervezas y licores', 'bar']].map(([n, d], i) => ({ t: 'pcats', id: S.uid(), nombre: n, dest: d, orden: i, ej: 1 }));
  const c = n => C.find(x => x.nombre === n).id;
  const Pr = [['Pescado frito con patacón', 'Platos fuertes', 32000], ['Pescado en salsa de coco', 'Platos fuertes', 35000], ['Arroz con camarones', 'Platos fuertes', 34000], ['Sudado de pollo', 'Platos fuertes', 22000], ['Bandeja de carne asada', 'Platos fuertes', 28000], ['Patacones con hogao', 'Entradas', 9000], ['Empanadas (3)', 'Entradas', 7500], ['Sopa del día', 'Sopas', 12000], ['Sancocho de pescado', 'Sopas', 25000], ['Jugo natural', 'Bebidas', 6000], ['Limonada de coco', 'Bebidas', 9000], ['Gaseosa', 'Bebidas', 4000], ['Agua', 'Bebidas', 3000], ['Cerveza nacional', 'Cervezas y licores', 5000], ['Michelada', 'Cervezas y licores', 9000]]
    .map(([n, k, p]) => ({ t: 'prods', nombre: n, cat: c(k), precio: p, activo: true, ej: 1 }));
  const M = Array.from({ length: 10 }, (_, i) => ({ t: 'mesas', nombre: 'Mesa ' + (i + 1), orden: i + 1, ej: 1 }));
  await S.saveMany([...C, ...Pr, ...M]);
}

boot().catch(e => { document.body.innerHTML = '<p style="padding:20px">No se pudo iniciar la app: ' + esc(e.message) + '</p>' });
