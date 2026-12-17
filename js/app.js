import * as S from './store.js';
import * as Y from './sync.js';
import * as P from './print.js';
import { X } from './ctx.js';
import { $, $$, esc, cop, num, pm, pq, pct, dstr, hm, fdt, mins, sum, ic, toast, plural, empty, kpi } from './ui.js';
import './inv.js';
import './fin.js';

/* ================= permisos ================= */
const PERMS = { pos: 'Tomar pedidos', cobrar: 'Cobrar', caja: 'Abrir y cerrar caja', anular: 'Anular pedidos', descuentos: 'Dar descuentos', cocina: 'Pantalla de cocina', inventario: 'Inventario, compras y mermas', productos: 'Productos, precios y recetas', reportes: 'Ventas y dashboard', finanzas: 'Finanzas y contabilidad', usuarios: 'Usuarios y permisos', ajustes: 'Ajustes' };
const ROLES = {
  dueno: { n: 'Dueño(a)', p: Object.keys(PERMS) },
  admin: { n: 'Administrador(a)', p: Object.keys(PERMS).filter(k => k !== 'usuarios') },
  cajero: { n: 'Cajero(a)', p: ['pos', 'cobrar', 'caja', 'cocina'] },
  mesero: { n: 'Mesero(a)', p: ['pos'] },
  cocina: { n: 'Cocina', p: ['cocina'] },
  bodega: { n: 'Bodega y compras', p: ['inventario'] },
};
const NAV = [
  ['Operación', [['pedidos', 'Pedidos', 'pedidos', 'pos'], ['cocina', 'Cocina', 'cocina', 'cocina'], ['caja', 'Caja', 'caja', 'caja']]],
  ['Bodega', [['inventario', 'Inventario', 'inventario', 'inventario']]],
  ['Administración', [['ventas', 'Ventas', 'ventas', 'reportes'], ['finanzas', 'Finanzas', 'finanzas', 'finanzas'], ['productos', 'Productos y recetas', 'productos', 'productos'], ['usuarios', 'Usuarios', 'usuarios', 'usuarios'], ['ajustes', 'Ajustes', 'ajustes', 'ajustes']]],
];
const GL = { costo: 'Costo de insumos', nomina: 'Nómina', fijo: 'Gasto fijo', var: 'Gasto variable', fin: 'Gasto financiero', capex: 'Inversión (no afecta utilidad)' };
const DEFCFG = {
  nombre: 'Eskape', nit: '', dir: 'Río Quito, Chocó', tel: '', pie: '¡Gracias por tu visita!', inc: 8, prop: 10, autoRec: true, autoCom: true, lock: 15, foodObj: 32,
  ciclo: 7, seg: 2, prot: ['ventas', 'finanzas', 'usuarios', 'ajustes'],
  medios: [{ n: 'Efectivo', c: 0 }, { n: 'Nequi', c: 0 }, { n: 'Daviplata', c: 0 }, { n: 'Transferencia / Bre-B', c: 0 }, { n: 'Tarjeta', c: 2.9 }],
  canales: [{ n: 'Domicilio propio', c: 0 }],
  cats: [{ n: 'Insumos de cocina', g: 'costo' }, { n: 'Bebidas', g: 'costo' }, { n: 'Empaques y desechables', g: 'costo' }, { n: 'Nómina y prestaciones', g: 'nomina' }, { n: 'Arriendo', g: 'fijo' }, { n: 'Servicios públicos', g: 'fijo' }, { n: 'Internet, software y administración', g: 'fijo' }, { n: 'Contador e impuestos', g: 'fijo' }, { n: 'Transporte y fletes', g: 'var' }, { n: 'Marketing', g: 'var' }, { n: 'Mantenimiento y aseo', g: 'var' }, { n: 'Gas y combustible', g: 'var' }, { n: 'Intereses y gastos bancarios', g: 'fin' }, { n: 'Equipos e inversión', g: 'capex' }],
  icats: ['Aporte de socios', 'Préstamo', 'Otros ingresos'],
  icatsInv: ['Proteínas', 'Pescados y mariscos', 'Verduras y frutas', 'Abarrotes', 'Lácteos y huevos', 'Bebidas', 'Licores', 'Desechables', 'Aseo', 'Gas y combustible'],
};
const cfg = () => ({ ...DEFCFG, ...(S.get('cfg', 'main') || {}) });
let me = null, dev = '', view = 'pedidos', cur = null, modal = null, turnoId = null, lastAct = Date.now(), deferredInstall = null, unlocked = {}, navOpen = false, lastView = '';
const permsOf = u => u ? (Array.isArray(u.perms) ? u.perms : (ROLES[u.rol] || { p: [] }).p) : [];
const can = p => permsOf(me).includes(p);
const users = () => S.list('users').filter(u => u.activo !== false);
const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(x => x.toString(16).padStart(2, '0')).join('');
const pinHash = (uid, pin) => sha('eskape:' + uid + ':' + pin);

/* ================= cálculos de ventas ================= */
const tot = o => { const sub = sum(o.items || [], l => l.p * l.q), desc = Math.min(+o.desc || 0, sub), prop = +o.prop || 0, base = sub - desc, inc = base - base / (1 + (+cfg().inc || 0) / 100); return { sub, desc, prop, total: base + prop, base, inc } };
const orders = () => S.list('orders');
const openOrders = () => orders().filter(o => o.estado === 'abierta');
const turno = () => turnoId ? S.get('turnos', turnoId) : null;
const where = o => o.tipo === 'mesa' ? o.mesaN : o.tipo === 'llevar' ? 'Para llevar' : 'Domicilio' + (o.canal ? ' · ' + o.canal : '');
function commOf(o) {
  const c = cfg(), t = tot(o); let k = 0;
  if (o.tipo === 'domicilio') { const ch = c.canales.find(x => x.n === o.canal); if (ch) k += t.base * (+ch.c || 0) / 100 }
  for (const p of o.pagos || []) { const m = c.medios.find(x => x.n === p.m); if (m) k += Math.min(p.v, t.total) * (+m.c || 0) / 100 }
  return k;
}

/* ================= contexto compartido ================= */
Object.assign(X, { S, P, cfg, can, tot, orders, where, commOf, GL, ROLES, PERMS, me: () => me, dev: () => dev, turno: () => turnoId, render, ask, openModal, closeModal, doPrint, headDoc: (...a) => headDoc(...a) });

/* ================= impresión ================= */
function headDoc(w) { const c = cfg(), d = [{ t: c.nombre, c: 1, b: 1, big: 1 }]; if (c.nit) d.push({ t: 'NIT ' + c.nit, c: 1 }); if (c.dir) d.push(...P.wrap(c.dir, w).map(t => ({ t, c: 1 }))); if (c.tel) d.push({ t: 'Tel. ' + c.tel, c: 1 }); return d }
function receiptDoc(o, pre) {
  return w => {
    const c = cfg(), t = tot(o), d = headDoc(w);
    d.push({ hr: 1 }, { t: pre ? 'PRECUENTA' : 'RECIBO DE VENTA', c: 1, b: 1 }, { t: 'No. ' + o.num, c: 1 }, { t: fdt(pre ? Date.now() : o.c), c: 1 }, { t: where(o) + (o.cliente ? ' · ' + o.cliente : ''), c: 1 });
    if (o.tipo === 'domicilio' && o.dir) d.push(...P.wrap('Dir: ' + o.dir + (o.tel ? ' Tel: ' + o.tel : ''), w).map(t => ({ t })));
    d.push({ t: 'Atendió: ' + (o.un || '') }, { hr: 1 });
    for (const l of o.items) d.push({ t: P.cols(w, (l.q + ' ' + l.n).slice(0, w - 12), num(l.p * l.q)) });
    d.push({ hr: 1 }, { t: P.cols(w, 'Subtotal', cop(t.sub)) });
    if (t.desc) d.push({ t: P.cols(w, 'Descuento', '-' + cop(t.desc)) });
    if (pre) {
      const sug = o.tipo === 'mesa' && c.prop ? Math.round(t.base * c.prop / 100) : 0;
      d.push({ t: P.cols(w, 'TOTAL', cop(t.base)), b: 1 });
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
  if ('serviceWorker' in navigator) {
    // Cuando se publica una versión nueva, el equipo la descarga por detrás y se recarga solo una vez.
    const had = !!navigator.serviceWorker.controller; let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !reloaded && !modal) { reloaded = true; location.reload() } });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => { r.update().catch(() => {}); setInterval(() => r.update().catch(() => {}), 30 * 60000) }).catch(() => {});
  }
  render();
}
addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; if (view === 'ajustes' || !me) render() });
Y.onStatus(s => {
  for (const el of $$('.net')) {
    const t = !s.configured ? (s.n ? `Solo en este equipo · ${s.n} sin subir` : 'Solo en este equipo') : !s.online ? `Sin internet · ${plural(s.n, 'cambio')} por subir` : s.busy ? 'Sincronizando…' : s.lastErr ? s.lastErr : s.n ? `${s.n} por subir` : 'Sincronizado' + (s.lastOk ? ' ' + hm(s.lastOk) : '');
    el.innerHTML = `<i></i>${esc(t)}`; el.className = 'net ' + (!s.configured ? 'loc' : !s.online || s.lastErr ? 'off' : s.busy || s.n ? 'sync' : 'ok');
  }
});
S.onChange(t => {
  if (t === '*local') return;
  if (modal || document.activeElement && document.activeElement.matches('input,textarea,select')) return;
  render();
});

/* ================= estructura ================= */
const VIEWS = { pedidos: vPedidos, orden: vOrden, cocina: vCocina, caja: vCaja, productos: vProductos, usuarios: vUsuarios, ajustes: vAjustes };
function navItems() { return NAV.map(([g, it]) => [g, it.filter(n => can(n[3]))]).filter(([, it]) => it.length) }
function render() {
  const app = $('#app');
  if (!users().length) { app.innerHTML = vSetup(); Y.refresh(); return }
  if (!me) { app.innerHTML = vLogin(); Y.refresh(); return }
  const groups = navItems(), flat = groups.flatMap(g => g[1]);
  if (view !== 'orden' && !flat.some(n => n[0] === view)) view = flat[0] ? flat[0][0] : 'none';
  if (view === 'orden' && !S.get('orders', cur)) view = 'pedidos';
  const navKey = view === 'orden' ? 'pedidos' : view;
  const prot = cfg().prot.includes(navKey) && !(unlocked[navKey] && Date.now() - unlocked[navKey] < 15 * 60000);
  const fn = prot ? vLock : (VIEWS[view] || X.views[view] || (() => empty('Tu usuario no tiene permisos asignados.', 'Pídele a la dueña que te asigne permisos en Usuarios.')));
  const alerts = can('inventario') && X.invAlerts ? X.invAlerts() : 0;
  app.innerHTML = `<div class="shell ${navOpen ? 'open' : ''}">
  <aside class="side"><div class="brand"><img class="logo" src="logo.svg" alt="${esc(cfg().nombre)}"><small>${esc(cfg().dir || 'Tu momento, tu lugar')}</small></div>
    <nav>${groups.map(([g, it]) => `<p>${g}</p>${it.map(n => `<button data-a="go" data-v="${n[0]}" class="${navKey === n[0] ? 'on' : ''}">${ic(n[2])}<span>${n[1]}</span>${n[0] === 'inventario' && alerts ? `<em>${alerts}</em>` : ''}${cfg().prot.includes(n[0]) ? `<i class="lk" title="Protegido con PIN">${ic('candado', 14)}</i>` : ''}</button>`).join('')}`).join('')}</nav>
    <div class="me"><span class="net">…</span><div class="who"><span class="av">${esc(me.nombre[0] || '?')}</span><div><b>${esc(me.nombre)}</b><small>${esc((ROLES[me.rol] || {}).n || '')}</small></div><button class="ghost icon" data-a="logout" title="Cambiar de usuario" aria-label="Cambiar de usuario">${ic('salir')}</button></div></div></aside>
  <div class="scrim" data-a="navToggle"></div>
  <div class="main"><header class="mtop"><button class="ghost icon" data-a="navToggle" aria-label="Menú">${ic('menu')}</button><b><img class="logo" src="logo.svg" alt="${esc(cfg().nombre)}"></b><span class="net">…</span></header><main id="main" class="${view !== lastView ? 'enter' : ''}">${fn()}</main></div>
  <nav class="bnav">${flat.slice(0, 4).map(n => `<button data-a="go" data-v="${n[0]}" class="${navKey === n[0] ? 'on' : ''}">${ic(n[2], 22)}<span>${n[1].split(' ')[0]}</span></button>`).join('')}<button data-a="navToggle" class="${flat.slice(0, 4).some(n => n[0] === navKey) ? '' : 'on'}">${ic('menu', 22)}<span>Más</span></button></nav></div>`;
  lastView = view;
  Y.refresh();
  $$('[data-autofocus]').slice(0, 1).forEach(e => e.focus());
  drawModal();
}
const head = (title, sub = '', actions = '', eyebrow = '') => `<div class="phead"><div>${eyebrow ? `<span class="eyebrow">${eyebrow}</span>` : ''}<h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${actions ? `<div class="acts">${actions}</div>` : ''}</div>`;
X.head = head;
function vLock() {
  return `<div class="lockv card">${ic('candado', 40)}<h2>Sección protegida</h2><p class="mut">Escribe tu PIN para entrar. Se vuelve a bloquear tras 15 minutos.</p><form data-f="unlock" class="grid"><input name="pin" type="password" inputmode="numeric" autocomplete="off" placeholder="PIN" data-autofocus required><button class="pri big">Entrar</button></form></div>`;
}

/* ---------- primera vez ---------- */
let setupMode = 'nuevo';
const CLOUD_DEF = { url: 'https://hrbhmzddexnwjtxlktpl.supabase.co', key: 'sb_publishable_n9D_qwidsQmr3hs79-HUIw_TQKvs8hy' };
const cloudFields = (c = {}) => { c = { ...CLOUD_DEF, ...Object.fromEntries(Object.entries(c).filter(([, v]) => v)) }; return `<details><summary>Datos del proyecto en la nube</summary><label>Dirección del proyecto<input name="url" value="${esc(c.url)}" required></label><label>Clave pública<input name="key" value="${esc(c.key)}" required></label></details><label>Correo de la cuenta del restaurante<input name="email" type="email" value="${esc(c.email || '')}" required></label><label>Contraseña<input name="pass" type="password" required></label>` };
const authShell = inner => `<div class="auth"><div class="authArt"><img class="logo big" src="logo.svg" alt="${esc(cfg().nombre)}"><p class="tagline">Tu momento, tu lugar</p><p>Pedidos, caja, inventario y finanzas del restaurante en un solo lugar.</p><ul class="feats"><li>${ic('pedidos', 18)} Mesas, domicilios y comandas a cocina</li><li>${ic('inventario', 18)} Inventario con recetas y alertas de surtido</li><li>${ic('nube', 18)} Funciona con o sin internet</li></ul><span class="net">…</span></div><div class="authForm">${inner}</div></div>`;
function vSetup() {
  return authShell(`<div class="card"><h2>Configurar este equipo</h2>
  <div class="seg"><button data-a="setupMode" data-m="nuevo" class="${setupMode === 'nuevo' ? 'on' : ''}">Empezar desde cero</button><button data-a="setupMode" data-m="nube" class="${setupMode === 'nube' ? 'on' : ''}">Conectar a mi cuenta</button></div>
  ${setupMode === 'nuevo' ? `<form data-f="setup" class="grid">
    <label>Nombre del restaurante<input name="nombre" value="Eskape" required></label>
    <label>Tu nombre<input name="u" required></label>
    <div class="f2"><label>Crea tu PIN (4 a 6 números)<input name="pin" inputmode="numeric" type="password" autocomplete="new-password" pattern="[0-9]{4,6}" required></label><label>Repite el PIN<input name="pin2" inputmode="numeric" type="password" autocomplete="new-password" pattern="[0-9]{4,6}" required></label></div>
    <label>Código de este equipo<input name="dev" value="C1" maxlength="4" required></label>
    <label class="chk"><input type="checkbox" name="demo" checked> Cargar menú, mesas e insumos de ejemplo (se borran con un botón)</label>
    <button class="pri big">Empezar</button></form><p class="hint">El código del equipo (C1, C2, M1…) identifica cada caja o celular en los números de pedido.</p>`
    : `<form data-f="setupCloud" class="grid">${cloudFields()}<label>Código de este equipo<input name="dev" value="C2" maxlength="4" required></label><button class="pri big">Conectar y descargar datos</button></form><p class="hint">Para un segundo equipo, o para ver el restaurante desde otra ciudad. Necesita internet solo esta vez.</p>`}</div>`);
}

/* ---------- ingreso con PIN ---------- */
let loginU = null, pinBuf = '', fails = 0, lockUntil = 0;
function vLogin() {
  const us = users().sort((a, b) => a.nombre.localeCompare(b.nombre));
  return authShell(`<div class="card">${!loginU ? `<h2>¿Quién eres?</h2><div class="tiles">${us.map(u => `<button data-a="pickU" data-id="${esc(u.id)}"><span class="av">${esc(u.nombre[0])}</span><b>${esc(u.nombre)}</b><small>${esc((ROLES[u.rol] || {}).n || '')}</small></button>`).join('')}</div>`
    : `<button class="ghost" data-a="pickU" data-id="">← Otro usuario</button><h2>Hola, ${esc(S.get('users', loginU).nombre)}</h2><p class="mut">Escribe tu PIN</p><div class="dots">${[0, 1, 2, 3, 4, 5].map(i => `<i class="${i < pinBuf.length ? 'on' : ''}"></i>`).join('')}</div>
    <div class="pad3">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 'C', 0, 'OK'].map(k => `<button data-a="pin" data-k="${k}" class="${k === 'OK' ? 'pri' : ''}">${k === 'C' ? 'Borrar' : k === 'OK' ? 'Entrar' : k}</button>`).join('')}</div>`}
  ${deferredInstall ? '<p><button class="ghost" data-a="install">Instalar la app en este equipo</button></p>' : ''}</div>`);
}
async function tryPin() {
  if (Date.now() < lockUntil) return toast(`Espera ${Math.ceil((lockUntil - Date.now()) / 1000)} segundos`, 1);
  const u = S.get('users', loginU); if (!u) return;
  if (await pinHash(u.id, pinBuf) === u.pin) { me = u; fails = 0; pinBuf = ''; loginU = null; unlocked = {}; lastAct = Date.now(); view = can('pos') ? 'pedidos' : can('cocina') ? 'cocina' : can('inventario') ? 'inventario' : 'ventas'; render() }
  else { fails++; pinBuf = ''; if (fails >= 5) { lockUntil = Date.now() + 30000; fails = 0 } toast('PIN incorrecto', 1); render() }
}

/* ---------- pedidos ---------- */
function vPedidos() {
  const mesas = S.list('mesas').sort((a, b) => (a.orden || 0) - (b.orden || 0) || a.nombre.localeCompare(b.nombre, 'es', { numeric: true }));
  const open = openOrders(), byMesa = {}; for (const o of open) if (o.tipo === 'mesa') byMesa[o.mesa] = o;
  const others = open.filter(o => o.tipo !== 'mesa').sort((a, b) => a.a - b.a), busy = mesas.filter(m => byMesa[m.id]).length;
  const abierto = sum(open, o => tot(o).total), hoy = new Date().toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });
  return head('Pedidos', `${busy} de ${mesas.length} mesas ocupadas · ${plural(others.length, 'pedido')} para llevar o domicilio`, `<button class="ghost" data-a="newO" data-t="llevar">${ic('bolsa', 18)} Para llevar</button><button class="pri" data-a="newO" data-t="domicilio">${ic('camion', 18)} Domicilio</button>`, esc(hoy))
  + `<div class="stats"><div class="stat"><span class="si">${ic('mesa', 20)}</span><div><b>${mesas.length - busy}</b><small>Mesas libres</small></div></div><div class="stat"><span class="si b">${ic('pedidos', 20)}</span><div><b>${busy}</b><small>Mesas ocupadas</small></div></div><div class="stat"><span class="si p">${ic('camion', 20)}</span><div><b>${others.length}</b><small>Llevar y domicilio</small></div></div><div class="stat"><span class="si w">${ic('caja', 20)}</span><div><b>${cop(abierto)}</b><small>En cuentas abiertas</small></div></div></div>`
  + `${!turno() && can('cobrar') ? `<div class="note warn">${ic('alerta', 18)} La caja de este equipo está cerrada. <button class="link" data-a="go" data-v="caja">Abrir caja</button> antes de cobrar.</div>` : ''}
  <section class="sec"><h3>Mesas</h3><div class="mesas">${mesas.map(m => { const o = byMesa[m.id]; return `<button class="mesa ${o ? 'busy' : ''}${o && mins(o.a) >= 60 ? ' late' : ''}" data-a="${o ? 'openO' : 'newO'}" data-id="${o ? esc(o.id) : ''}" data-t="mesa" data-m="${esc(m.id)}"><i class="mi">${ic('mesa', 22)}</i><b>${esc(m.nombre)}</b>${o ? `<span>${cop(tot(o).total)}</span><small>${mins(o.a)} min · ${esc(o.un || '')}</small>` : '<small>Libre</small>'}</button>` }).join('') || empty('Aún no hay mesas', 'Créalas en Productos y recetas.')}</div></section>
  <section class="sec"><h3>Para llevar y domicilios</h3><div class="mesas">${others.map(o => `<button class="mesa busy alt" data-a="openO" data-id="${esc(o.id)}"><i class="mi">${ic(o.tipo === 'domicilio' ? 'camion' : 'bolsa', 22)}</i><b>${esc(where(o))}</b><span>${cop(tot(o).total)}</span><small>${esc(o.cliente || o.num)} · ${mins(o.a)} min</small></button>`).join('') || '<p class="mut">No hay pedidos abiertos.</p>'}</div></section>`;
}
async function nextNum() { const n = ((await S.kvGet('seqOrder')) || 0) + 1; await S.kvSet('seqOrder', n); return (dev || 'C1') + '-' + String(n).padStart(4, '0') }
async function newOrder(tipo, mesa) {
  const m = mesa ? S.get('mesas', mesa) : null;
  if (m && openOrders().some(o => o.mesa === m.id)) return;
  const o = await S.save('orders', { num: await nextNum(), tipo, mesa: m ? m.id : '', mesaN: m ? m.nombre : '', canal: tipo === 'domicilio' ? (cfg().canales[0] || {}).n || '' : '', cliente: '', tel: '', dir: '', items: [], estado: 'abierta', a: Date.now(), u: me.id, un: me.nombre, pagos: [], desc: 0, prop: 0 });
  cur = o.id; view = 'orden'; catSel = ''; q = ''; render();
}

/* ---------- pedido abierto ---------- */
// Colores por categoría del menú: [color, fondo]
const TINTS = [['#557232', '#eef1e0'], ['#a4521f', '#fbe9d6'], ['#1f6f68', '#e0f1ee'], ['#8a5a00', '#fbefd2'], ['#7a3b5e', '#f6e4ee'], ['#3d5a8a', '#e5ecf7'], ['#6b5a2e', '#f1ecdc'], ['#2f6b3a', '#e3f1e3']];
const tint = i => i === undefined ? '' : `--pc:${TINTS[i][0]};--pcl:${TINTS[i][1]}`;
let catSel = '', q = '';
const cats = () => S.list('pcats').sort((a, b) => (a.orden || 0) - (b.orden || 0) || a.nombre.localeCompare(b.nombre));
function vOrden() {
  const o = S.get('orders', cur), t = tot(o), cs = cats();
  const ps = S.list('prods').filter(p => p.activo !== false && (!catSel || p.cat === catSel) && (!q || p.nombre.toLowerCase().includes(q.toLowerCase()))).sort((a, b) => a.nombre.localeCompare(b.nombre));
  const pend = o.items.some(l => l.q !== (l.env || 0)), nItems = sum(o.items, 'q');
  const low = X.lowProds ? X.lowProds() : new Set(), ci = Object.fromEntries(cs.map((c, i) => [c.id, i % TINTS.length]));
  return `<div class="pos"><section class="prods"><div class="posbar"><button class="ghost" data-a="go" data-v="pedidos">← Pedidos</button><input id="q" placeholder="Buscar producto" value="${esc(q)}" aria-label="Buscar producto"></div>
    <div class="chips"><button data-a="cat" data-c="" class="${!catSel ? 'on' : ''}">Todo</button>${cs.map(c => `<button data-a="cat" data-c="${esc(c.id)}" class="${catSel === c.id ? 'on' : ''}">${esc(c.nombre)}</button>`).join('')}</div>
    <div class="pgrid">${ps.map(p => `<button data-a="add" data-id="${esc(p.id)}" class="${low.has(p.id) ? 'lowp' : ''}" style="${tint(ci[p.cat])}"><span class="pi">${esc((p.nombre.trim()[0] || '?').toUpperCase())}</span><b>${esc(p.nombre)}</b><span>${cop(p.precio)}</span>${low.has(p.id) ? '<small>Insumo bajo</small>' : ''}</button>`).join('') || empty('No hay productos', 'Créalos en Productos y recetas.')}</div>
    <button class="gotoT pri big" data-a="toTicket">Ver pedido · ${plural(nItems, 'producto')} · ${cop(t.total)}</button></section>
  <section class="ticket card" id="tk"><div class="thead"><div><h2>${esc(where(o))}</h2><small class="mut">No. ${esc(o.num)} · ${esc(o.un)} · ${mins(o.a)} min</small></div></div>
    ${o.tipo !== 'mesa' ? `<div class="f2"><input data-of="cliente" placeholder="Cliente" value="${esc(o.cliente)}"><input data-of="tel" placeholder="Teléfono" inputmode="tel" value="${esc(o.tel)}">${o.tipo === 'domicilio' ? `<input data-of="dir" placeholder="Dirección" value="${esc(o.dir)}" style="grid-column:1/-1"><select data-of="canal">${cfg().canales.map(c => `<option${c.n === o.canal ? ' selected' : ''}>${esc(c.n)}</option>`).join('')}</select>` : ''}</div>` : ''}
    <div class="lines">${o.items.filter(l => l.q > 0).map(l => `<div class="ln"><div><b>${esc(l.n)}</b>${l.nota ? `<small>${esc(l.nota)}</small>` : ''}${(l.env || 0) >= l.q ? '<small class="ok">En cocina</small>' : (l.env ? `<small class="warnt">${l.q - l.env} sin enviar</small>` : '')}<button class="link sm" data-a="nota" data-k="${l.k}">${l.nota ? 'Cambiar nota' : 'Agregar nota'}</button></div><span class="qty"><button data-a="qty" data-k="${l.k}" data-d="-1" aria-label="Quitar uno">−</button><b>${l.q}</b><button data-a="qty" data-k="${l.k}" data-d="1" aria-label="Agregar uno">+</button></span><span class="n">${cop(l.p * l.q)}</span></div>`).join('') || '<p class="mut pad1">Toca los productos para agregarlos.</p>'}</div>
    <input data-of="obs" placeholder="Observación general del pedido" value="${esc(o.obs || '')}">
    <div class="totl"><span>Total</span><b>${cop(t.total)}</b></div>
    <div class="acts2"><button class="${pend ? 'pri' : 'ghost'} big" data-a="send">Enviar a cocina</button>${can('cobrar') ? `<button class="pri big dark" data-a="pay" ${nItems ? '' : 'disabled'}>Cobrar ${cop(t.total)}</button>` : ''}</div>
    <div class="acts"><button class="ghost" data-a="pre">${ic('imprimir', 16)} Precuenta</button>${o.tipo === 'mesa' ? '<button class="ghost" data-a="moveM">Cambiar mesa</button>' : ''}${can('anular') ? '<button class="ghost del" data-a="void">Anular</button>' : ''}</div>
  </section></div>`;
}
async function upOrder(fn) { const o = structuredClone(S.get('orders', cur)); fn(o); await S.save('orders', o); render() }
async function upOrderQuiet(fn) { const o = structuredClone(S.get('orders', cur)); fn(o); await S.save('orders', o) }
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
  openModal('pay');
}
function payHtml() {
  const o = S.get('orders', cur), c = cfg(), sub = tot(o).sub, total = sub - Math.min(pay.desc, sub) + pay.prop, paid = sum(pay.pagos, 'v'), rest = total - paid, ef = sum(pay.pagos.filter(p => p.m === 'Efectivo'), 'v');
  return `<h2>Cobrar · ${esc(where(o))}</h2><div class="kv"><span>Subtotal</span><b>${cop(sub)}</b></div>
  <div class="f2">${can('descuentos') ? `<label>Descuento (COP)<input data-pf="desc" inputmode="numeric" value="${pay.desc ? num(pay.desc) : ''}" placeholder="0"></label>` : ''}
  <label>Propina voluntaria${c.prop ? ` (sugerida ${c.prop}%)` : ''}<input data-pf="prop" inputmode="numeric" value="${pay.prop ? num(pay.prop) : ''}" placeholder="0"></label></div>
  <div class="bigtot"><span>Total a pagar</span><b>${cop(total)}</b></div>
  <p class="mut">Toca el medio de pago para agregar lo que falta:</p><div class="chips">${c.medios.map(m => `<button data-a="addPay" data-m="${esc(m.n)}">${esc(m.n)}</button>`).join('')}</div>
  ${pay.pagos.map((p, i) => `<div class="rowl"><span class="grow">${esc(p.m)}</span><input data-pp="${i}" inputmode="numeric" value="${num(p.v)}" aria-label="Valor" style="max-width:160px"><button class="ghost icon del" data-a="rmPay" data-i="${i}" aria-label="Quitar">${ic('basura', 18)}</button></div>`).join('')}
  ${ef ? `<label>Efectivo recibido del cliente<input data-pf="rec" inputmode="numeric" value="${pay.rec ? num(pay.rec) : ''}" placeholder="${num(ef)}"></label>${pay.rec > ef ? `<div class="kv big"><span>Cambio</span><b class="ok">${cop(pay.rec - ef)}</b></div>` : ''}` : ''}
  <div class="kv"><span>${rest > 0 ? 'Falta' : rest < 0 ? 'Sobra' : 'Completo'}</span><b class="${rest ? 'bad' : 'ok'}">${cop(Math.abs(rest))}</b></div>
  <div class="acts"><button class="pri big" data-a="confirmPay" ${rest === 0 && pay.pagos.length ? '' : 'disabled'}>Confirmar pago</button><button class="ghost" data-a="close">Cancelar</button></div>`;
}
async function confirmPay() {
  let o = structuredClone(S.get('orders', cur)); const ef = sum(pay.pagos.filter(p => p.m === 'Efectivo'), 'v');
  if (o.items.some(l => l.q !== (l.env || 0)) && cfg().autoCom) { await sendKitchen(o); o = structuredClone(S.get('orders', cur)) }
  o.items = o.items.filter(l => l.q > 0); o.desc = Math.min(pay.desc, tot(o).sub); o.prop = pay.prop; o.pagos = pay.pagos; o.cambio = pay.rec > ef ? pay.rec - ef : 0;
  o.estado = 'pagada'; o.c = Date.now(); o.turno = turnoId; o.cob = me.nombre;
  await S.save('orders', o);
  if (X.consumeSale) await X.consumeSale(o);
  modal = null; pay = null; view = 'pedidos';
  toast('Pago registrado' + (o.cambio ? ` · Cambio ${cop(o.cambio)}` : '')); render();
  if (cfg().autoRec) await doPrint('recibos', receiptDoc(o), { drawer: ef > 0 });
}

/* ---------- modal ---------- */
let mdata = {};
function openModal(name, data = {}) { modal = name; mdata = data; drawModal() }
function closeModal() { modal = null; pay = null; drawModal() }
function drawModal() {
  let m = $('#modal'); if (!m) { m = document.createElement('div'); m.id = 'modal'; document.body.appendChild(m) }
  if (!modal) { m.remove(); return }
  const H = { pay: payHtml, nota: () => `<h2>Nota para cocina</h2><form data-f="nota" class="grid"><input name="nota" value="${esc(mdata.nota || '')}" placeholder="Sin cebolla, término medio…" data-autofocus><div class="acts"><button class="pri">Guardar</button><button type="button" class="ghost" data-a="close">Cancelar</button></div></form>`,
    void: () => `<h2>Anular pedido</h2><form data-f="void" class="grid"><label>Motivo (obligatorio)<input name="mot" required data-autofocus></label><div class="acts"><button class="pri del">Anular pedido</button><button type="button" class="ghost" data-a="close">Cancelar</button></div></form>`,
    move: () => `<h2>Cambiar de mesa</h2><div class="mesas">${S.list('mesas').filter(m => !openOrders().some(o => o.mesa === m.id)).map(m => `<button class="mesa" data-a="moveTo" data-m="${esc(m.id)}"><b>${esc(m.nombre)}</b><small>Libre</small></button>`).join('') || '<p class="mut">No hay mesas libres.</p>'}</div><div class="acts"><button class="ghost" data-a="close">Cancelar</button></div>`,
    confirm: () => `<h2>${esc(mdata.title)}</h2><p>${esc(mdata.text)}</p><div class="acts"><button class="pri del" data-a="confirmYes">${esc(mdata.yes || 'Sí')}</button><button class="ghost" data-a="close">Cancelar</button></div>`,
    ...(X.modals || {}) };
  const ae = document.activeElement, keep = ae && m.contains(ae) && (ae.dataset.pf || ae.dataset.pp || ae.dataset.mk) ? [ae.dataset.pf ? 'pf' : ae.dataset.pp ? 'pp' : 'mk', ae.dataset.pf || ae.dataset.pp || ae.dataset.mk, ae.selectionStart] : null;
  m.innerHTML = `<div class="sheet card" role="dialog" aria-modal="true">${H[modal](mdata)}</div>`;
  if (keep) { const el = m.querySelector(`[data-${keep[0]}="${keep[1]}"]`); if (el) { el.focus(); try { el.setSelectionRange(keep[2], keep[2]) } catch (e) {} } }
  else { const a = m.querySelector('[data-autofocus]'); a && a.focus() }
}
function ask(title, text, yes, fn) { openModal('confirm', { title, text, yes, fn }) }

/* ---------- cocina ---------- */
function vCocina() {
  const cs = S.list('coms').filter(c => Date.now() - c.ts < 864e5).sort((a, b) => a.ts - b.ts);
  const pen = cs.filter(c => c.estado === 'pendiente'), done = cs.filter(c => c.estado !== 'pendiente').slice(-8).reverse();
  return head('Cocina', pen.length ? `${plural(pen.length, 'comanda')} pendiente${pen.length === 1 ? '' : 's'}` : 'Todo al día')
  + `<div class="kds">${pen.map(c => `<div class="card kd ${mins(c.ts) >= 20 ? 'late' : ''}"><div class="kdh"><b>${esc(c.donde)}</b><span class="tag ${mins(c.ts) >= 20 ? 'bad' : ''}">${mins(c.ts)} min</span></div><small class="mut">${esc(c.dest === 'bar' ? 'Bar' : 'Cocina')} · No. ${esc(c.num)} · ${hm(c.ts)} · ${esc(c.un)}</small>
    <ul>${c.items.map(i => `<li class="${i.q < 0 ? 'bad' : ''}"><b>${i.q < 0 ? 'CANCELAR ' + (-i.q) : i.q}</b> ${esc(i.n)}${i.nota ? `<small>${esc(i.nota)}</small>` : ''}</li>`).join('')}</ul>${c.obs ? `<p class="mut">${esc(c.obs)}</p>` : ''}
    <button class="pri big" data-a="ready" data-id="${esc(c.id)}">${ic('check', 18)} Listo</button></div>`).join('') || empty('Sin comandas pendientes', 'Las comandas aparecen aquí cuando un mesero envía un pedido.')}</div>
  ${done.length ? `<p class="mut" style="margin-top:20px">Listas hace poco: ${done.map(c => `${esc(c.donde)} (${hm(c.ts)})`).join(' · ')}</p>` : ''}`;
}

/* ---------- caja ---------- */
function turnoSum(tu) {
  const O = orders().filter(o => o.estado === 'pagada' && o.turno === tu.id), by = {};
  for (const o of O) for (const p of o.pagos || []) by[p.m] = (by[p.m] || 0) + p.v;
  const sal = [...S.list('movs').filter(m => m.turno === tu.id && m.medio === 'Efectivo de caja' && m.pagado !== false), ...S.list('compras').filter(c => c.turno === tu.id && c.medio === 'Efectivo de caja' && c.estado !== 'credito').map(c => ({ tipo: 'egreso', concepto: 'Compra a ' + (c.prov || 'proveedor'), monto: c.total, ts: c.upd }))];
  const outC = sum(sal.filter(m => m.tipo === 'egreso'), 'monto'), inC = sum(sal.filter(m => m.tipo === 'ingreso'), 'monto');
  return { O, by, sal, outC, inC, efectivo: (+tu.base || 0) + (by['Efectivo'] || 0) - outC + inC, ventas: sum(O, o => tot(o).base), prop: sum(O, o => +o.prop || 0) };
}
function vCaja() {
  const tu = turno(), hist = S.list('turnos').filter(t => t.estado === 'cerrado').sort((a, b) => b.cierra - a.cierra).slice(0, 15);
  if (!tu) return head('Caja', `Equipo ${esc(dev)} · cerrada`) + `<form class="card grid narrow" data-f="openT"><h3>Abrir caja</h3><label>Base en efectivo para empezar (COP)<input name="base" inputmode="numeric" placeholder="200.000" data-autofocus></label><button class="pri big">Abrir caja</button></form>${histTable(hist)}`;
  const s = turnoSum(tu), c = cfg();
  return head('Caja abierta', `Equipo ${esc(dev)} · abrió ${esc(tu.un)} el ${fdt(tu.abre)}`)
  + `<div class="kpis">${kpi('Ventas del turno', cop(s.ventas), plural(s.O.length, 'pedido'), 'ventas')}${kpi('Propinas', cop(s.prop), 'Del personal', 'usuarios')}${kpi('Efectivo que debe haber', cop(s.efectivo), `Base ${cop(tu.base)} + efectivo − salidas`, 'caja', 'hl')}</div>
  <div class="cols"><div class="card"><h3>Por medio de pago</h3>${c.medios.map(m => `<div class="kv"><span>${esc(m.n)}</span><b>${cop(s.by[m.n] || 0)}</b></div>`).join('')}
    <h3 class="mt">Salidas y entradas de efectivo</h3>${s.sal.map(m => `<div class="kv"><span>${esc(m.concepto)} <small class="mut">${m.ts ? hm(m.ts) : ''}</small></span><b class="${m.tipo === 'egreso' ? 'bad' : 'ok'}">${m.tipo === 'egreso' ? '−' : '+'}${cop(m.monto)}</b></div>`).join('') || '<p class="mut">Ninguna.</p>'}
    <form data-f="cashMov" class="f2 mt"><select name="tipo"><option value="egreso">Salida (pago con efectivo de caja)</option><option value="ingreso">Entrada de efectivo</option></select><select name="cat">${c.cats.map(x => `<option>${esc(x.n)}</option>`).join('')}${c.icats.map(x => `<option>${esc(x)}</option>`).join('')}</select><input name="concepto" placeholder="Concepto" required><input name="monto" inputmode="numeric" placeholder="Monto" required><button class="ghost" style="grid-column:1/-1">Registrar</button></form></div>
  <form class="card grid" data-f="closeT"><h3>Cerrar caja</h3><label>Efectivo contado (COP)<input name="contado" inputmode="numeric" required></label><label>Notas<input name="notas" placeholder="Opcional"></label><button class="pri big">Cerrar caja e imprimir cierre</button><p class="hint">Cuenta billetes y monedas antes de cerrar. La diferencia queda registrada.</p></form></div>
  ${histTable(hist)}`;
}
const histTable = h => h.length && can('finanzas') ? `<div class="card mt"><h3>Cierres anteriores</h3><div class="scroll"><table><thead><tr><th>Equipo</th><th>Abrió</th><th>Cerró</th><th class="n">Ventas</th><th class="n">Esperado</th><th class="n">Contado</th><th class="n">Diferencia</th></tr></thead><tbody>${h.map(t => `<tr><td>${esc(t.dev)}</td><td>${esc(t.un)} · ${fdt(t.abre)}</td><td>${esc(t.unc || '')} · ${fdt(t.cierra)}</td><td class="n">${cop(t.ventas)}</td><td class="n">${cop(t.esperado)}</td><td class="n">${cop(t.contado)}</td><td class="n ${t.contado - t.esperado < 0 ? 'bad' : t.contado - t.esperado > 0 ? 'ok' : ''}">${cop(t.contado - t.esperado)}</td></tr>`).join('')}</tbody></table></div></div>` : '';
function cierreDoc(t, s) {
  return w => { const d = headDoc(w); d.push({ hr: 1 }, { t: 'CIERRE DE CAJA ' + t.dev, c: 1, b: 1 }, { t: 'Abrió: ' + t.un + ' ' + fdt(t.abre) }, { t: 'Cerró: ' + t.unc + ' ' + fdt(t.cierra) }, { hr: 1 }, { t: P.cols(w, 'Pedidos', String(s.O.length)) }, { t: P.cols(w, 'Ventas', cop(s.ventas)) }, { t: P.cols(w, 'Propinas', cop(s.prop)) }, { hr: 1 });
    for (const [m, v] of Object.entries(s.by)) d.push({ t: P.cols(w, m, cop(v)) });
    d.push({ hr: 1 }, { t: P.cols(w, 'Base', cop(t.base)) }, { t: P.cols(w, 'Salidas de efectivo', '-' + cop(s.outC)) }, { t: P.cols(w, 'Entradas de efectivo', cop(s.inC)) }, { t: P.cols(w, 'Efectivo esperado', cop(t.esperado)), b: 1 }, { t: P.cols(w, 'Efectivo contado', cop(t.contado)), b: 1 }, { t: P.cols(w, 'Diferencia', cop(t.contado - t.esperado)), b: 1 });
    if (t.notas) d.push(...P.wrap('Notas: ' + t.notas, w).map(t => ({ t })));
    return d };
}

/* ---------- productos y recetas ---------- */
let pEdit = null, cEdit = null, rx = null, pTab = 'productos';
function vProductos() {
  const cs = cats(), ps = S.list('prods').sort((a, b) => a.nombre.localeCompare(b.nombre)), ce = cEdit ? S.get('pcats', cEdit) : null;
  const ej = [...S.list('prods'), ...cs, ...S.list('mesas')].filter(x => x.ej).length, inc = 1 + (+cfg().inc || 0) / 100, fo = (+cfg().foodObj || 32) / 100;
  const mesas = S.list('mesas').sort((a, b) => (a.orden || 0) - (b.orden || 0));
  const rcost = X.recipeCost || (() => 0);
  return head('Productos y recetas', `${plural(ps.length, 'producto')} · food cost objetivo ${pct(fo, 0)}`, `<button class="pri" data-a="pNew">${ic('mas', 18)} Nuevo producto</button>`)
  + (ej ? `<div class="note">Hay ${ej} registros de ejemplo en productos y mesas. <button class="link" data-a="delDemo">Borrarlos</button></div>` : '')
  + (rx ? prodEditor() : '')
  + `<div class="card"><div class="scroll"><table><thead><tr><th>Producto</th><th>Categoría</th><th class="n">Precio</th><th class="n">Costo receta</th><th class="n">Food cost</th><th class="n">Margen</th><th></th></tr></thead><tbody>${ps.map(p => { const c = rcost(p.receta), net = p.precio / inc, f = net ? c / net : NaN; return `<tr><td><b>${esc(p.nombre)}</b>${p.ej ? ' <span class="tag">ejemplo</span>' : ''}${p.activo === false ? ' <span class="tag bad">agotado</span>' : ''}</td><td>${esc((S.get('pcats', p.cat) || {}).nombre || '—')}</td><td class="n">${cop(p.precio)}</td><td class="n">${(p.receta || []).length ? cop(c) : '<span class="mut">Sin receta</span>'}</td><td class="n ${f > fo ? 'bad' : 'ok'}">${(p.receta || []).length ? pct(f) : ''}</td><td class="n">${(p.receta || []).length ? cop(net - c) : ''}</td><td class="n"><button class="link" data-a="pEdit" data-id="${esc(p.id)}">Editar</button></td></tr>` }).join('') || `<tr><td colspan="7">${empty('Aún no hay productos')}</td></tr>`}</tbody></table></div></div>
  <div class="cols"><div class="card"><h3>Categorías del menú</h3>${cs.map(c => `<div class="kv"><span>${esc(c.nombre)} <small class="mut">· comanda a ${c.dest === 'bar' ? 'bar' : 'cocina'}</small></span><button class="link" data-a="cEdit" data-id="${esc(c.id)}">Editar</button></div>`).join('')}
    <form class="f2 mt" data-f="pcat"><input name="nombre" placeholder="Nombre de la categoría" value="${esc(ce ? ce.nombre : '')}" required><select name="dest"><option value="cocina">Comanda a cocina</option><option value="bar"${ce && ce.dest === 'bar' ? ' selected' : ''}>Comanda a bar</option></select><button class="ghost">${ce ? 'Guardar' : 'Agregar categoría'}</button>${ce ? '<button type="button" class="ghost" data-a="cCancel">Cancelar</button>' : ''}</form></div>
  <div class="card"><h3>Mesas (${mesas.length})</h3><div class="chips">${mesas.map(m => `<span class="chip">${esc(m.nombre)} <button class="ghost icon sm" data-a="mDel" data-id="${esc(m.id)}" aria-label="Quitar">✕</button></span>`).join('')}</div><form class="f2 mt" data-f="mesa"><input name="nombre" placeholder="Ej. Mesa 11, Terraza 2" required><button class="ghost">Agregar mesa</button></form></div></div>`;
}
function prodEditor() {
  const cs = cats(), ings = S.list('ings').sort((a, b) => a.nombre.localeCompare(b.nombre)), inc = 1 + (+cfg().inc || 0) / 100, fo = (+cfg().foodObj || 32) / 100;
  const c = X.recipeCost ? X.recipeCost(rx.receta) : 0, net = (+rx.precio || 0) / inc, sug = Math.ceil(c / fo * inc / 500) * 500;
  return `<div class="card editor"><div class="phead sm"><h2>${rx.id ? 'Editar producto' : 'Nuevo producto'}</h2><button class="ghost" data-a="pCancel">Cerrar</button></div>
  <div class="f3"><label>Nombre<input data-rx="nombre" value="${esc(rx.nombre)}" data-autofocus></label><label>Categoría<select data-rx="cat">${cs.map(c => `<option value="${esc(c.id)}"${rx.cat === c.id ? ' selected' : ''}>${esc(c.nombre)}</option>`).join('')}</select></label><label>Precio de venta con impuestos<input data-rx="precio" inputmode="numeric" value="${rx.precio ? num(rx.precio) : ''}"></label><label class="chk"><input type="checkbox" data-rx="activo" ${rx.activo !== false ? 'checked' : ''}> Disponible para vender</label></div>
  <h3 class="mt">Receta: insumos que gasta una unidad vendida</h3><p class="hint">Cada vez que se cobra este producto, el inventario descuenta estas cantidades. Para bebidas o productos que se revenden, pon el mismo producto como insumo con cantidad 1.</p>
  ${(rx.receta || []).map((l, i) => { const g = S.get('ings', l.i); return `<div class="rline"><select data-rl="${i}" data-f="i"><option value="">Elegir insumo…</option>${ings.map(x => `<option value="${esc(x.id)}"${x.id === l.i ? ' selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select><input data-rl="${i}" data-f="q" inputmode="decimal" value="${esc(String(l.q ?? '').replace('.', ','))}" aria-label="Cantidad"><span class="mut">${g ? esc(g.unidad) : ''}</span><span class="n">${g ? cop((g.costo || 0) * (+l.q || 0)) : ''}</span><button class="ghost icon del" data-a="rlDel" data-i="${i}" aria-label="Quitar">${ic('basura', 18)}</button></div>` }).join('')}
  <p class="acts"><button class="ghost" data-a="rlAdd">${ic('mas', 16)} Agregar insumo</button>${!ings.length ? '<span class="mut">Primero crea insumos en Inventario.</span>' : ''}</p>
  <div class="kpis sm">${kpi('Costo por unidad', cop(c))}${kpi('Food cost', pct(net ? c / net : NaN), `Objetivo ${pct(fo, 0)}`, '', net && c / net > fo ? 'warn' : '')}${kpi('Margen por unidad', cop(net - c), 'Sin impuesto al consumo')}${kpi('Precio sugerido', c ? cop(sug) : '—', `Para food cost de ${pct(fo, 0)}`)}</div>
  <div class="acts mt"><button class="pri big" data-a="pSave">Guardar producto</button>${rx.id ? '<button class="ghost del" data-a="pDel">Eliminar</button>' : ''}</div></div>`;
}

/* ---------- usuarios ---------- */
let uEdit = null, uDraft = null;
function vUsuarios() {
  const us = S.list('users').sort((a, b) => a.nombre.localeCompare(b.nombre));
  const d = uDraft;
  return head('Usuarios y permisos', 'Cada persona entra con su PIN y solo ve lo que tú le permitas.', `<button class="pri" data-a="uNew">${ic('mas', 18)} Nuevo usuario</button>`)
  + (d ? `<form class="card editor" data-f="user"><div class="phead sm"><h2>${d.id ? 'Editar usuario' : 'Nuevo usuario'}</h2><button type="button" class="ghost" data-a="uCancel">Cerrar</button></div>
    <div class="f3"><label>Nombre<input name="nombre" value="${esc(d.nombre || '')}" required data-autofocus></label><label>Rol base<select name="rol" data-a2="uRol">${Object.entries(ROLES).map(([k, r]) => `<option value="${k}"${d.rol === k ? ' selected' : ''}>${r.n}</option>`).join('')}</select></label><label>${d.id ? 'Nuevo PIN (vacío = no cambiar)' : 'PIN (4 a 6 números)'}<input name="pin" type="password" inputmode="numeric" autocomplete="new-password" pattern="[0-9]{4,6}" ${d.id ? '' : 'required'}></label><label class="chk"><input type="checkbox" name="activo" ${d.activo !== false ? 'checked' : ''}> Activo</label></div>
    <h3 class="mt">Qué puede ver y hacer</h3><p class="hint">El rol marca permisos de partida; ajústalos uno por uno si quieres.</p><div class="perms">${Object.entries(PERMS).map(([k, n]) => `<label class="chk"><input type="checkbox" name="perm" value="${k}" ${(d.perms || []).includes(k) ? 'checked' : ''}> ${n}</label>`).join('')}</div>
    <div class="acts mt"><button class="pri big">Guardar usuario</button></div></form>` : '')
  + `<div class="ucards">${us.map(u => `<div class="card ucard"><span class="av">${esc(u.nombre[0])}</span><div class="grow"><b>${esc(u.nombre)}</b><small>${esc((ROLES[u.rol] || {}).n || '')}${u.activo === false ? ' · inactivo' : ''}</small><div class="chips sm">${permsOf(u).map(p => `<span class="chip">${esc(PERMS[p] || p)}</span>`).join('')}</div></div><button class="ghost" data-a="uEdit" data-id="${esc(u.id)}">Editar</button></div>`).join('')}</div>`;
}

/* ---------- ajustes ---------- */
let prn = null, cfgDraft = null;
function vAjustes() {
  const c = cfgDraft || (cfgDraft = structuredClone(cfg())), cl = Y.config();
  if (!prn) P.printers().then(p => { prn = p; if (view === 'ajustes' && !modal) render() });
  const pr = rol => { const x = (prn || {})[rol] || { modo: 'navegador', ancho: 80 }; return `<div class="card"><h3>${ic('imprimir', 18)} Impresora de ${rol}</h3><div class="f2"><label>Conexión<select data-pr="${rol}" data-k="modo">${[['navegador', 'Ventana de impresión'], ['usb', 'USB directo (Chrome/Edge)'], ['serial', 'Puerto serie (Chrome/Edge en PC)'], ['bluetooth', 'Bluetooth BLE'], ['ninguna', 'No imprimir']].map(([k, n]) => `<option value="${k}"${x.modo === k ? ' selected' : ''}>${n}</option>`).join('')}</select></label><label>Papel<select data-pr="${rol}" data-k="ancho"><option value="80"${+x.ancho === 80 ? ' selected' : ''}>80 mm</option><option value="58"${+x.ancho === 58 ? ' selected' : ''}>58 mm</option></select></label></div>${['usb', 'serial', 'bluetooth'].includes(x.modo) ? `<p>${x.name ? 'Conectada: <b>' + esc(x.name) + '</b>' : 'Sin elegir'} <button type="button" class="ghost" data-a="pair" data-r="${rol}">${x.name ? 'Cambiar' : 'Elegir impresora'}</button></p>` : ''}<button type="button" class="ghost" data-a="testP" data-r="${rol}">Imprimir prueba</button></div>` };
  const lst = (k, label, kind) => `<div class="card"><h3>${label}</h3>${c[k].map((x, i) => `<div class="rowl"><input data-ck="${k}" data-i="${i}" data-f="n" value="${esc(kind === 'str' ? x : x.n)}" aria-label="Nombre">${kind === 'g' ? `<select data-ck="${k}" data-i="${i}" data-f="g">${Object.entries(GL).map(([g, l]) => `<option value="${g}"${x.g === g ? ' selected' : ''}>${l}</option>`).join('')}</select>` : kind === 'c' ? `<input data-ck="${k}" data-i="${i}" data-f="c" inputmode="decimal" value="${esc(String(x.c).replace('.', ','))}" aria-label="Comisión %" style="max-width:90px">` : ''}<button type="button" class="ghost icon del" data-a="cRm" data-k="${k}" data-i="${i}" aria-label="Quitar">${ic('basura', 18)}</button></div>`).join('')}<button type="button" class="ghost sm" data-a="cAdd" data-k="${k}">${ic('mas', 16)} Agregar</button></div>`;
  const PV = [['ventas', 'Ventas'], ['finanzas', 'Finanzas'], ['inventario', 'Inventario'], ['productos', 'Productos y recetas'], ['usuarios', 'Usuarios'], ['ajustes', 'Ajustes'], ['caja', 'Caja']];
  return head('Ajustes', 'Datos del negocio, impresoras, nube y seguridad')
  + `<form data-f="cfg" class="grid"><div class="card"><h3>Negocio</h3><div class="f3"><label>Nombre del restaurante<input name="nombre" value="${esc(c.nombre)}"></label><label>NIT<input name="nit" value="${esc(c.nit)}"></label><label>Dirección<input name="dir" value="${esc(c.dir)}"></label><label>Teléfono<input name="tel" value="${esc(c.tel)}"></label><label>Mensaje al pie del recibo<input name="pie" value="${esc(c.pie)}"></label><label>Impuesto al consumo %<input name="inc" inputmode="decimal" value="${esc(String(c.inc).replace('.', ','))}"></label><label>Propina sugerida % (0 = no)<input name="prop" inputmode="decimal" value="${esc(String(c.prop).replace('.', ','))}"></label><label>Food cost objetivo %<input name="foodObj" inputmode="decimal" value="${esc(String(c.foodObj).replace('.', ','))}"></label><label class="chk"><input type="checkbox" name="autoRec" ${c.autoRec ? 'checked' : ''}> Imprimir recibo al cobrar</label><label class="chk"><input type="checkbox" name="autoCom" ${c.autoCom ? 'checked' : ''}> Imprimir comanda al enviar</label></div></div>
  <div class="card"><h3>${ic('camion', 18)} Abastecimiento</h3><div class="f3"><label>Cada cuántos días hacen viaje de compras<input name="ciclo" inputmode="numeric" value="${esc(c.ciclo)}"></label><label>Días de reserva de seguridad<input name="seg" inputmode="numeric" value="${esc(c.seg)}"></label></div><p class="hint">Con esto la lista de surtido calcula cuánto comprar para aguantar hasta el siguiente viaje sin quedarse sin insumos.</p></div>
  <div class="card"><h3>${ic('candado', 18)} Seguridad</h3><p class="hint">Las secciones marcadas piden el PIN otra vez al entrar, aunque la persona tenga permiso.</p><div class="perms">${PV.map(([k, n]) => `<label class="chk"><input type="checkbox" name="prot" value="${k}" ${c.prot.includes(k) ? 'checked' : ''}> ${n}</label>`).join('')}</div><label style="max-width:320px" class="mt">Bloquear la app tras minutos sin uso (0 = nunca)<input name="lock" inputmode="numeric" value="${esc(c.lock)}"></label></div>
  <div class="cols">${lst('medios', 'Medios de pago y comisión %', 'c')}${lst('canales', 'Canales de domicilio y comisión %', 'c')}${lst('cats', 'Categorías de gasto', 'g')}${lst('icats', 'Categorías de ingreso (no ventas)', 'str')}${lst('icatsInv', 'Categorías de insumos', 'str')}</div>
  <p><button class="pri big">Guardar ajustes</button></p></form>
  <h2 class="mt2">Este equipo (${esc(dev)})</h2><div class="cols">${pr('recibos')}${pr('comandas')}</div>
  <div class="cols"><div class="card"><h3>${ic('nube', 18)} Nube</h3>${cl && cl.refresh ? `<p>Conectado como <b>${esc(cl.email)}</b>.</p><p class="acts"><button type="button" class="ghost" data-a="syncNow">Sincronizar ahora</button><button type="button" class="ghost del" data-a="cloudOut">Desconectar este equipo</button></p>` : `<p class="mut">Sin nube, los datos solo están en este equipo.</p><form class="grid" data-f="cloud">${cloudFields(cl || {})}<button class="pri">Conectar</button></form>`}</div>
  <div class="card"><h3>Copia de seguridad</h3><p class="mut">Descarga todos los datos en un archivo de vez en cuando, aunque tengas la nube.</p><p class="acts"><button type="button" class="ghost" data-a="backup">Descargar copia</button><label class="btn ghost">Restaurar copia<input type="file" accept=".json,application/json" data-a="restore" hidden></label></p>${deferredInstall ? '<p><button type="button" class="pri" data-a="install">Instalar la app en este equipo</button></p>' : ''}<p class="hint">Versión 2 · equipo ${esc(dev)}</p></div></div>`;
}

/* ================= eventos ================= */
document.addEventListener('input', e => {
  const t = e.target; lastAct = Date.now();
  if (t.id === 'q') { q = t.value; const pos = t.selectionStart; render(); const n = $('#q'); n.focus(); n.setSelectionRange(pos, pos); return }
  if (t.dataset.pf && pay) { pay[t.dataset.pf] = pm(t.value); drawModal(); return }
  if (t.dataset.pp && pay) { pay.pagos[+t.dataset.pp].v = pm(t.value); drawModal(); return }
  if (t.dataset.ck && cfgDraft) { const k = t.dataset.ck, i = +t.dataset.i; if (typeof cfgDraft[k][i] === 'string') cfgDraft[k][i] = t.value; else cfgDraft[k][i][t.dataset.f] = t.dataset.f === 'c' ? pq(t.value) : t.value; return }
  if (t.dataset.rx && rx) { const k = t.dataset.rx; rx[k] = k === 'precio' ? pm(t.value) : k === 'activo' ? t.checked : t.value; return }
  if (t.dataset.rl && rx) { rx.receta[+t.dataset.rl][t.dataset.f] = t.dataset.f === 'q' ? pq(t.value) : t.value; return }
  for (const f of Object.values(X.inputs)) if (f(t, e)) return;
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset.of) { const v = t.value; await upOrderQuiet(o => { o[t.dataset.of] = v }) }
  if (t.dataset.pr) { await P.setPrinter(t.dataset.pr, { [t.dataset.k]: t.dataset.k === 'ancho' ? +t.value : t.value }); prn = null; render() }
  if (t.dataset.a === 'restore' && t.files[0]) { try { await S.importAll(await t.files[0].text()); toast('Copia restaurada'); render() } catch (err) { toast(err.message, 1) } }
  if ((t.dataset.rx || t.dataset.rl) && rx) { const y = scrollY; render(); scrollTo(0, y) }
  if (t.dataset.a2 === 'uRol' && uDraft) { uDraft.rol = t.value; uDraft.perms = [...ROLES[t.value].p]; uDraft.nombre = t.form.nombre.value; render() }
  for (const f of Object.values(X.changes)) if (await f(t, e)) return;
});
document.addEventListener('keydown', e => { lastAct = Date.now(); if (!me && loginU && /^[0-9]$/.test(e.key)) { pinBuf = (pinBuf + e.key).slice(0, 6); render() } else if (!me && loginU && e.key === 'Enter') tryPin(); else if (!me && loginU && e.key === 'Backspace') { pinBuf = pinBuf.slice(0, -1); render() } else if (e.key === 'Escape' && modal) closeModal() });
document.addEventListener('pointerdown', () => { lastAct = Date.now() });
setInterval(() => { const l = +cfg().lock || 0; if (me && l && view !== 'cocina' && !modal && Date.now() - lastAct > l * 60000) { me = null; render() } if (me && (view === 'cocina' || view === 'pedidos') && !modal && !(document.activeElement && document.activeElement.matches('input,select,textarea'))) render() }, 30000);

const A = {
  setupMode: b => { setupMode = b.dataset.m; render() },
  pickU: b => { loginU = b.dataset.id || null; pinBuf = ''; render() },
  pin: b => { const k = b.dataset.k; if (k === 'C') pinBuf = pinBuf.slice(0, -1); else if (k === 'OK') return tryPin(); else pinBuf = (pinBuf + k).slice(0, 6); render() },
  logout: () => { me = null; modal = null; unlocked = {}; render() },
  install: () => { if (deferredInstall) { deferredInstall.prompt(); deferredInstall = null } },
  navToggle: () => { navOpen = !navOpen; $('.shell') && $('.shell').classList.toggle('open', navOpen) },
  go: b => { view = b.dataset.v; navOpen = false; cfgDraft = null; pEdit = cEdit = uEdit = null; uDraft = null; rx = null; render(); scrollTo(0, 0) },
  newO: b => newOrder(b.dataset.t, b.dataset.m),
  openO: b => { cur = b.dataset.id; view = 'orden'; catSel = ''; q = ''; render() },
  cat: b => { catSel = b.dataset.c; render() },
  toTicket: () => $('#tk').scrollIntoView({ behavior: 'smooth' }),
  add: b => { const p = S.get('prods', b.dataset.id); return upOrder(o => { const l = o.items.find(l => l.pid === p.id && !l.nota && l.q > 0); if (l) l.q++; else o.items.push({ k: S.uid().slice(0, 8), pid: p.id, n: p.nombre, p: p.precio, q: 1, env: 0, nota: '' }) }) },
  qty: b => upOrder(o => { const l = o.items.find(x => x.k === b.dataset.k); l.q = Math.max(0, l.q + +b.dataset.d); o.items = o.items.filter(x => x.q > 0 || x.env > 0) }),
  nota: b => { const l = S.get('orders', cur).items.find(x => x.k === b.dataset.k); openModal('nota', { k: l.k, nota: l.nota }) },
  send: () => sendKitchen(structuredClone(S.get('orders', cur))),
  pre: () => doPrint('recibos', receiptDoc(S.get('orders', cur), true)),
  pay: () => openPay(),
  addPay: b => { const o = S.get('orders', cur), sub = tot(o).sub, total = sub - Math.min(pay.desc, sub) + pay.prop, rest = total - sum(pay.pagos, 'v'); if (rest > 0) { const ex = pay.pagos.find(p => p.m === b.dataset.m); if (ex) ex.v += rest; else pay.pagos.push({ m: b.dataset.m, v: rest }) } drawModal() },
  rmPay: b => { pay.pagos.splice(+b.dataset.i, 1); drawModal() },
  confirmPay: () => confirmPay(),
  close: () => closeModal(),
  confirmYes: async () => { const f = mdata.fn; closeModal(); await f() },
  void: () => openModal('void'),
  moveM: () => openModal('move'),
  moveTo: async b => { const m = S.get('mesas', b.dataset.m); closeModal(); await upOrder(o => { o.mesa = m.id; o.mesaN = m.nombre }); toast('Pedido movido a ' + m.nombre) },
  ready: async b => { const c = S.get('coms', b.dataset.id); await S.save('coms', { ...c, estado: 'listo', listo: Date.now() }); render() },
  pNew: () => { rx = { nombre: '', cat: (cats()[0] || {}).id || '', precio: 0, activo: true, receta: [] }; render(); scrollTo(0, 0) },
  pEdit: b => { rx = structuredClone(S.get('prods', b.dataset.id)); rx.receta = rx.receta || []; render(); scrollTo(0, 0) },
  pCancel: () => { rx = null; render() },
  rlAdd: () => { rx.receta.push({ i: '', q: '' }); render() },
  rlDel: b => { rx.receta.splice(+b.dataset.i, 1); render() },
  pSave: async () => { if (!rx.nombre.trim()) return toast('Ponle nombre al producto', 1); if (!rx.cat) return toast('Crea primero una categoría', 1); await S.save('prods', { ...rx, nombre: rx.nombre.trim(), receta: rx.receta.filter(l => l.i && +l.q > 0).map(l => ({ i: l.i, q: +l.q })) }); rx = null; toast('Producto guardado'); render() },
  pDel: () => ask('Eliminar producto', 'Dejará de aparecer en el POS. Los pedidos anteriores no cambian.', 'Eliminar', async () => { await S.remove('prods', rx.id); rx = null; render() }),
  cEdit: b => { cEdit = b.dataset.id; render() },
  cCancel: () => { cEdit = null; render() },
  mDel: b => { const id = b.dataset.id, m = S.get('mesas', id); if (openOrders().some(o => o.mesa === id)) return toast('Esa mesa tiene un pedido abierto', 1); ask('Quitar ' + m.nombre, 'La mesa dejará de aparecer.', 'Quitar', async () => { await S.remove('mesas', id); render() }) },
  delDemo: () => ask('Borrar datos de ejemplo', 'Se borran los productos, categorías, mesas e insumos marcados como ejemplo.', 'Borrar', async () => { await S.saveMany(['prods', 'pcats', 'mesas', 'ings', 'invm', 'compras'].flatMap(t => S.list(t)).filter(x => x.ej).map(x => ({ ...x, del: 1 }))); toast('Ejemplos borrados'); render() }),
  uNew: () => { uDraft = { rol: 'mesero', perms: [...ROLES.mesero.p], activo: true }; render(); scrollTo(0, 0) },
  uEdit: b => { const u = S.get('users', b.dataset.id); uDraft = { ...u, perms: [...permsOf(u)] }; render(); scrollTo(0, 0) },
  uCancel: () => { uDraft = null; render() },
  cAdd: b => { const k = b.dataset.k; cfgDraft[k].push(typeof DEFCFG[k][0] === 'string' ? '' : k === 'cats' ? { n: '', g: 'var' } : { n: '', c: 0 }); render() },
  cRm: b => { cfgDraft[b.dataset.k].splice(+b.dataset.i, 1); render() },
  pair: async b => { try { const n = await P.pair(b.dataset.r); toast('Conectada: ' + n); prn = null; render() } catch (err) { toast(err.message || 'No se conectó', 1) } },
  testP: b => doPrint(b.dataset.r, w => [...headDoc(w), { hr: 1 }, { t: 'PRUEBA DE IMPRESIÓN', c: 1, b: 1 }, { t: 'Impresora de ' + b.dataset.r, c: 1 }, { t: P.cols(w, 'Ñandú con tilde áéíóú', '$ 12.345') }, { t: fdt(Date.now()), c: 1 }]),
  syncNow: () => Y.syncNow(),
  cloudOut: () => ask('Desconectar de la nube', 'Este equipo dejará de sincronizar. Los datos locales se conservan.', 'Desconectar', async () => { await Y.logout(); render() }),
  backup: () => import('./ui.js').then(u => u.download(`eskape-copia-${dstr()}.json`, S.exportAll(), 'application/json')),
};
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b || b.tagName === 'INPUT' || b.tagName === 'SELECT') return;
  lastAct = Date.now();
  if (modal && e.target.id === 'modal') { closeModal(); return }
  const f = A[b.dataset.a] || X.actions[b.dataset.a];
  if (f) { try { await f(b, e) } catch (err) { console.error(err); toast(err.message || 'Algo falló', 1) } }
});

const F = {
  unlock: async f => { if (await pinHash(me.id, f.pin.value) === me.pin) { unlocked[view === 'orden' ? 'pedidos' : view] = Date.now(); render() } else { toast('PIN incorrecto', 1); f.pin.value = '' } },
  setup: async (f, v) => {
    if (v('pin') !== v('pin2')) return toast('Los PIN no coinciden', 1);
    dev = v('dev').toUpperCase(); await S.kvSet('dev', dev); S.setDev(dev);
    await S.save('cfg', { ...DEFCFG, id: 'main', nombre: v('nombre') || 'Eskape' });
    const id = S.uid(); await S.save('users', { id, nombre: v('u'), rol: 'dueno', perms: [...ROLES.dueno.p], pin: await pinHash(id, v('pin')), activo: true });
    if (f.demo.checked) await demo();
    me = S.get('users', id); view = 'pedidos'; render(); toast('¡Listo! Ya puedes empezar');
  },
  setupCloud: async (f, v) => {
    dev = v('dev').toUpperCase(); await S.kvSet('dev', dev); S.setDev(dev);
    toast('Conectando…'); await Y.login(v('url'), v('key'), v('email'), f.pass.value); await Y.syncNow();
    if (!users().length) toast('Conectado, pero aún no hay datos en la nube. Créalos desde el equipo principal.', 1); render();
  },
  cloud: async (f, v) => { await Y.login(v('url'), v('key'), v('email'), f.pass.value); toast('Conectado a la nube'); render() },
  nota: async (f, v) => { const nota = v('nota'); closeModal(); await upOrder(o => { o.items.find(x => x.k === mdata.k).nota = nota }) },
  void: async (f, v) => { const mot = v('mot'); closeModal(); await upOrder(o => { o.estado = 'anulada'; o.c = Date.now(); o.mot = mot; o.anu = me.nombre }); view = 'pedidos'; toast('Pedido anulado'); render() },
  openT: async (f, v) => { const t = await S.save('turnos', { dev, abre: Date.now(), u: me.id, un: me.nombre, base: pm(v('base')), estado: 'abierto' }); turnoId = t.id; await S.kvSet('turno', t.id); toast('Caja abierta'); render() },
  closeT: async (f, v) => {
    const t = { ...turno() }, s = turnoSum(t); Object.assign(t, { estado: 'cerrado', cierra: Date.now(), unc: me.nombre, contado: pm(v('contado')), notas: v('notas'), esperado: s.efectivo, ventas: s.ventas, porMedio: s.by });
    await S.save('turnos', t); turnoId = null; await S.kvSet('turno', null); toast(`Caja cerrada · diferencia ${cop(t.contado - t.esperado)}`); render(); await doPrint('recibos', cierreDoc(t, s));
  },
  cashMov: async (f, v) => { await S.save('movs', { f: dstr(), ts: Date.now(), tipo: v('tipo'), cat: v('cat'), concepto: v('concepto'), monto: pm(v('monto')), medio: 'Efectivo de caja', pagado: true, turno: turnoId, un: me.nombre }); toast('Registrado'); render() },
  pcat: async (f, v) => { const old = cEdit ? S.get('pcats', cEdit) : { orden: cats().length }; await S.save('pcats', { ...old, nombre: v('nombre'), dest: f.dest.value }); cEdit = null; render() },
  mesa: async (f, v) => { await S.save('mesas', { nombre: v('nombre'), orden: S.list('mesas').length + 1 }); render() },
  user: async (f, v) => {
    const old = uDraft.id ? S.get('users', uDraft.id) : { id: S.uid() }, rol = f.rol.value, activo = f.activo.checked, perms = [...f.querySelectorAll('input[name=perm]:checked')].map(x => x.value);
    const owners = S.list('users').filter(u => permsOf(u).includes('usuarios') && u.activo !== false && u.id !== old.id);
    if (!owners.length && (!perms.includes('usuarios') || !activo)) return toast('Debe quedar al menos un usuario activo con permiso de Usuarios', 1);
    if (!old.pin && !v('pin')) return toast('Ponle un PIN', 1);
    const rec = { ...old, nombre: v('nombre'), rol, perms, activo }; if (v('pin')) rec.pin = await pinHash(rec.id, v('pin'));
    await S.save('users', rec); if (me.id === rec.id) me = rec; uDraft = null; toast('Usuario guardado'); render();
  },
  cfg: async (f, v) => {
    const d = cfgDraft; Object.assign(d, { nombre: v('nombre'), nit: v('nit'), dir: v('dir'), tel: v('tel'), pie: v('pie'), inc: pq(v('inc')), prop: pq(v('prop')), foodObj: pq(v('foodObj')) || 32, lock: Math.round(pq(v('lock'))), ciclo: Math.max(1, Math.round(pq(v('ciclo')))), seg: Math.max(0, Math.round(pq(v('seg')))), autoRec: f.autoRec.checked, autoCom: f.autoCom.checked, prot: [...f.querySelectorAll('input[name=prot]:checked')].map(x => x.value) });
    for (const k of ['medios', 'canales', 'cats']) d[k] = d[k].filter(x => x.n.trim()); for (const k of ['icats', 'icatsInv']) d[k] = d[k].map(x => x.trim()).filter(Boolean);
    await S.save('cfg', { ...d, id: 'main' }); cfgDraft = null; toast('Ajustes guardados'); render();
  },
};
document.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, k = f.dataset.f, v = n => f[n] && f[n].value !== undefined ? String(f[n].value).trim() : '';
  const fn = F[k] || X.forms[k];
  if (fn) { try { await fn(f, v) } catch (err) { console.error(err); toast(err.message || 'Algo falló', 1) } }
});

async function demo() {
  const C = [['Platos fuertes', 'cocina'], ['Entradas', 'cocina'], ['Sopas', 'cocina'], ['Bebidas', 'bar'], ['Cervezas y licores', 'bar']].map(([n, d], i) => ({ t: 'pcats', id: S.uid(), nombre: n, dest: d, orden: i, ej: 1 }));
  const c = n => C.find(x => x.nombre === n).id;
  const I = [['Pescado (bocachico)', 'kg', 'Pescados y mariscos', 'Pescadería del río', 14000, 8, 20, 1], ['Camarón', 'kg', 'Pescados y mariscos', 'Distribuidora Quibdó', 38000, 3, 8, 2], ['Pechuga de pollo', 'kg', 'Proteínas', 'Distribuidora Quibdó', 17000, 5, 15, 2], ['Carne de res', 'kg', 'Proteínas', 'Distribuidora Quibdó', 30000, 4, 10, 2], ['Arroz', 'kg', 'Abarrotes', 'Distribuidora Quibdó', 4200, 10, 40, 2], ['Plátano verde', 'und', 'Verduras y frutas', 'Plaza Quibdó', 900, 30, 80, 1], ['Coco', 'und', 'Verduras y frutas', 'Plaza Quibdó', 3000, 10, 30, 1], ['Limón', 'kg', 'Verduras y frutas', 'Plaza Quibdó', 4000, 2, 6, 1], ['Aceite', 'L', 'Abarrotes', 'Distribuidora Quibdó', 9000, 5, 15, 2], ['Gaseosa 400 ml', 'und', 'Bebidas', 'Distribuidora de bebidas', 2400, 24, 72, 3], ['Cerveza nacional', 'und', 'Licores', 'Distribuidora de bebidas', 3000, 24, 96, 3], ['Agua 600 ml', 'und', 'Bebidas', 'Distribuidora de bebidas', 1300, 24, 48, 3], ['Gas (cilindro 40 lb)', 'und', 'Gas y combustible', 'Gas Chocó', 120000, 1, 3, 3], ['Icopor para domicilio', 'und', 'Desechables', 'Distribuidora Quibdó', 450, 50, 200, 3]]
    .map(([n, u, cat, prov, costo, min, max, lead]) => ({ t: 'ings', id: S.uid(), nombre: n, unidad: u, cat, prov, costo, min, max, lead, ej: 1 }));
  const g = n => I.find(x => x.nombre.startsWith(n)).id;
  const Pr = [['Pescado frito con patacón', 'Platos fuertes', 32000, [['Pescado', .45], ['Plátano', 2], ['Aceite', .1], ['Limón', .03]]], ['Pescado en salsa de coco', 'Platos fuertes', 35000, [['Pescado', .45], ['Coco', 1], ['Arroz', .15]]], ['Arroz con camarones', 'Platos fuertes', 34000, [['Camarón', .2], ['Arroz', .18], ['Aceite', .03]]], ['Sudado de pollo', 'Platos fuertes', 22000, [['Pechuga', .25], ['Arroz', .15]]], ['Bandeja de carne asada', 'Platos fuertes', 28000, [['Carne', .25], ['Arroz', .15], ['Plátano', 1]]], ['Patacones con hogao', 'Entradas', 9000, [['Plátano', 2], ['Aceite', .05]]], ['Limonada de coco', 'Bebidas', 9000, [['Coco', .5], ['Limón', .08]]], ['Gaseosa', 'Bebidas', 4000, [['Gaseosa', 1]]], ['Agua', 'Bebidas', 3000, [['Agua', 1]]], ['Cerveza nacional', 'Cervezas y licores', 5000, [['Cerveza', 1]]]]
    .map(([n, k, p, r]) => ({ t: 'prods', nombre: n, cat: c(k), precio: p, activo: true, receta: r.map(([i, q]) => ({ i: g(i), q })), ej: 1 }));
  const M = Array.from({ length: 10 }, (_, i) => ({ t: 'mesas', nombre: 'Mesa ' + (i + 1), orden: i + 1, ej: 1 }));
  const stock = { 'Pescado': 12, 'Camarón': 2.5, 'Pechuga': 9, 'Carne': 6, 'Arroz': 25, 'Plátano': 45, 'Coco': 6, 'Limón': 3, 'Aceite': 8, 'Gaseosa': 40, 'Cerveza': 60, 'Agua': 30, 'Gas': 2, 'Icopor': 120 };
  const inv = { t: 'invm', tipo: 'inicial', f: dstr(), ts: Date.now(), lines: Object.entries(stock).map(([k, q]) => { const x = I.find(i => i.nombre.startsWith(k)); return { i: x.id, q, c: x.costo } }), nota: 'Inventario inicial de ejemplo', un: 'Ejemplo', ej: 1 };
  await S.saveMany([...C, ...I, ...Pr, ...M, inv]);
}

boot().catch(e => { document.body.innerHTML = '<p style="padding:20px">No se pudo iniciar la app: ' + esc(e.message) + '</p>' });
