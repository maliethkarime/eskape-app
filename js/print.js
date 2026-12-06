// Impresión de recibos y comandas.
// Modos: 'navegador' (ventana de impresión, sirve con cualquier impresora instalada),
// 'usb' (WebUSB), 'serial' (puerto serie/USB virtual) y 'bluetooth' (BLE), estos tres en ESC/POS directo.
import * as S from './store.js';

const CP850 = { 'á': 0xA0, 'é': 0x82, 'í': 0xA1, 'ó': 0xA2, 'ú': 0xA3, 'ñ': 0xA4, 'Ñ': 0xA5, '¿': 0xA8, '¡': 0xAD, 'Á': 0xB5, 'É': 0x90, 'Í': 0xD6, 'Ó': 0xE0, 'Ú': 0xE9, 'ü': 0x81, 'Ü': 0x9A, '°': 0xF8 };
function enc(text) {
  const out = [];
  for (const ch of text) {
    if (CP850[ch] !== undefined) out.push(CP850[ch]);
    else { const c = ch.normalize('NFD').replace(/[̀-ͯ]/g, ''); const k = c.charCodeAt(0); out.push(k >= 32 && k < 127 ? k : k === 10 ? 10 : 63) }
  }
  return out;
}
const ESC = 0x1b, GS = 0x1d;

// Un documento es una lista de líneas: {t:'texto', b:negrita, c:centrado, big:doble tamaño} o {hr:true}
export function toEscPos(doc, width, { cut = true, drawer = false } = {}) {
  const b = [ESC, 0x40, ESC, 0x74, 2];
  for (const l of doc) {
    if (l.hr) { b.push(...enc('-'.repeat(width)), 10); continue }
    b.push(ESC, 0x61, l.c ? 1 : 0, ESC, 0x45, l.b ? 1 : 0, GS, 0x21, l.big ? 0x11 : 0);
    b.push(...enc(l.t || ''), 10);
  }
  b.push(ESC, 0x45, 0, GS, 0x21, 0, ESC, 0x61, 0, 10, 10, 10);
  if (drawer) b.push(ESC, 0x70, 0, 25, 250);
  if (cut) b.push(GS, 0x56, 66, 0);
  return new Uint8Array(b);
}
export const cols = (w, l, r) => { l = String(l); r = String(r); const sp = w - l.length - r.length; return sp >= 1 ? l + ' '.repeat(sp) + r : l.slice(0, Math.max(0, w - r.length - 1)) + ' ' + r };
export function wrap(text, w) { const out = []; let line = ''; for (const word of String(text).split(/\s+/)) { if ((line + ' ' + word).trim().length > w) { if (line) out.push(line); line = word } else line = (line + ' ' + word).trim() } if (line) out.push(line); return out.length ? out : [''] }

// ---------- conexiones ----------
const conns = {}; // rol -> {write(bytes)}
async function usbConn(cfg, ask) {
  let dev = null;
  if (!navigator.usb) throw new Error('Este navegador no permite USB directo. Usa Chrome o el modo navegador.');
  const known = await navigator.usb.getDevices();
  dev = known.find(d => cfg.vid && d.vendorId === cfg.vid && d.productId === cfg.pid);
  if (!dev && ask) dev = await navigator.usb.requestDevice({ filters: [] });
  if (!dev) throw new Error('Impresora USB no conectada. Ve a Ajustes > Impresoras y vuelve a elegirla.');
  if (!dev.opened) await dev.open();
  if (dev.configuration === null) await dev.selectConfiguration(1);
  let iface = null, ep = null;
  for (const i of dev.configuration.interfaces) for (const a of i.alternates) { const e = a.endpoints.find(e => e.direction === 'out' && e.type === 'bulk'); if (e && !ep) { iface = i; ep = e } }
  if (!ep) throw new Error('La impresora USB no tiene salida de datos compatible.');
  if (!iface.claimed) await dev.claimInterface(iface.interfaceNumber);
  return { info: { vid: dev.vendorId, pid: dev.productId, name: dev.productName || 'USB' }, write: async bytes => { for (let i = 0; i < bytes.length; i += 4096) await dev.transferOut(ep.endpointNumber, bytes.slice(i, i + 4096)) } };
}
async function serialConn(cfg, ask) {
  if (!navigator.serial) throw new Error('Este navegador no permite puerto serie. Usa Chrome en computador.');
  const ports = await navigator.serial.getPorts();
  let port = ports.find(p => { const i = p.getInfo(); return cfg.vid && i.usbVendorId === cfg.vid && i.usbProductId === cfg.pid }) || (ports.length === 1 && !cfg.vid ? ports[0] : null);
  if (!port && ask) port = await navigator.serial.requestPort();
  if (!port) throw new Error('Impresora serie no conectada. Ve a Ajustes > Impresoras.');
  if (!port.readable) await port.open({ baudRate: +cfg.baud || 9600 });
  const i = port.getInfo();
  return { info: { vid: i.usbVendorId, pid: i.usbProductId, name: 'Puerto serie' }, write: async bytes => { const w = port.writable.getWriter(); try { await w.write(bytes) } finally { w.releaseLock() } } };
}
const BLE_SERVICES = ['000018f0-0000-1000-8000-00805f9b34fb', 'e7810a71-73ae-499d-8c15-faa9aef0c3f2', '49535343-fe7d-4ae5-8fa9-9fafd205e455', '0000ff00-0000-1000-8000-00805f9b34fb', '0000fee7-0000-1000-8000-00805f9b34fb'];
async function bleConn(cfg, ask) {
  if (!navigator.bluetooth) throw new Error('Este navegador no permite Bluetooth. Usa Chrome en Android o computador.');
  let dev = null;
  if (navigator.bluetooth.getDevices) { const ds = await navigator.bluetooth.getDevices(); dev = ds.find(d => d.id === cfg.bid) }
  if (!dev && ask) dev = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: BLE_SERVICES });
  if (!dev) throw new Error('Impresora Bluetooth no vinculada en esta sesión. Ve a Ajustes > Impresoras y tócala para conectar.');
  const srv = await dev.gatt.connect();
  let ch = null;
  for (const s of await srv.getPrimaryServices()) { for (const c of await s.getCharacteristics()) if (c.properties.write || c.properties.writeWithoutResponse) { ch = c; break } if (ch) break }
  if (!ch) throw new Error('No encontré cómo enviarle datos a esa impresora Bluetooth.');
  return { info: { bid: dev.id, name: dev.name || 'Bluetooth' }, write: async bytes => { for (let i = 0; i < bytes.length; i += 180) { const part = bytes.slice(i, i + 180); ch.writeValueWithoutResponse && ch.properties.writeWithoutResponse ? await ch.writeValueWithoutResponse(part) : await ch.writeValue(part) } } };
}
const OPEN = { usb: usbConn, serial: serialConn, bluetooth: bleConn };

export async function printers() { return (await S.kvGet('printers')) || { recibos: { modo: 'navegador', ancho: 80 }, comandas: { modo: 'navegador', ancho: 80 } } }
export async function pair(rol) {               // se llama desde un clic en Ajustes
  const all = await printers(), cfg = all[rol];
  const c = await OPEN[cfg.modo]({}, true);
  conns[rol] = c; all[rol] = { ...cfg, ...c.info }; await S.kvSet('printers', all);
  return c.info.name;
}
export async function setPrinter(rol, patch) { const all = await printers(); all[rol] = { ...all[rol], ...patch }; delete conns[rol]; await S.kvSet('printers', all) }

function browserPrint(doc, width) {
  const w = width === 58 ? 58 : 80, chars = w === 58 ? 32 : 48;
  const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const body = doc.map(l => l.hr ? `<div>${'-'.repeat(chars)}</div>` : `<div style="${l.c ? 'text-align:center;' : ''}${l.b ? 'font-weight:700;' : ''}${l.big ? 'font-size:1.6em;' : ''}">${esc(l.t || '') || '&nbsp;'}</div>`).join('');
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>@page{size:${w}mm auto;margin:0}body{margin:0;padding:2mm;width:${w - 4}mm;font:${w === 58 ? 10 : 12}px/1.25 ui-monospace,Consolas,monospace;white-space:pre-wrap;color:#000}</style></head><body>${body}</body></html>`;
  return new Promise(res => {
    const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    document.body.appendChild(f); f.contentDocument.open(); f.contentDocument.write(html); f.contentDocument.close();
    setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print() } catch (e) {} setTimeout(() => { f.remove(); res() }, 1500) }, 250);
  });
}

// Imprime un documento en la impresora del rol ('recibos' o 'comandas'). Devuelve true si salió.
export async function print(rol, build, opts = {}) {
  const all = await printers(), cfg = all[rol] || { modo: 'navegador', ancho: 80 };
  const width = (+cfg.ancho === 58) ? 32 : 48, doc = build(width);
  if (cfg.modo === 'ninguna') return true;
  if (cfg.modo === 'navegador' || !OPEN[cfg.modo]) { await browserPrint(doc, +cfg.ancho); return true }
  try {
    if (!conns[rol]) conns[rol] = await OPEN[cfg.modo](cfg, false);
    await conns[rol].write(toEscPos(doc, width, opts));
    return true;
  } catch (e) {
    delete conns[rol];
    throw new Error((e && e.message) || 'No se pudo imprimir');
  }
}
