// Almacenamiento local (IndexedDB). Todo se guarda primero en el equipo y queda en una cola
// ("out") para subir a la nube cuando haya internet. Funciona igual con o sin señal.
const DBN = 'eskape', VER = 1;
let idb = null;
export const T = {};            // tabla -> Map(id -> registro)
const subs = new Set();
export const onChange = f => subs.add(f);
const emit = t => subs.forEach(f => { try { f(t) } catch (e) { console.error(e) } });

function open() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DBN, VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore('rec', { keyPath: 'id' }).createIndex('t', 't');
      d.createObjectStore('out', { keyPath: 'id' });
      d.createObjectStore('kv');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
const pr = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) });
const done = tx => new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error) });

export async function init() {
  idb = await open();
  const all = await pr(idb.transaction('rec').objectStore('rec').getAll());
  for (const r of all) (T[r.t] || (T[r.t] = new Map())).set(r.id, r);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() :
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16) }));

export const list = t => [...(T[t] || new Map()).values()].filter(r => !r.del);
export const get = (t, id) => { const r = T[t] && T[t].get(id); return r && !r.del ? r : null };

let devId = null;
export const setDev = d => { devId = d };

// Guarda (crea o reemplaza) un registro y lo deja en cola para sincronizar.
export async function save(t, data) {
  const r = { ...data, t, id: data.id || uid(), upd: Date.now(), dev: devId || '' };
  if (!r.del) r.del = 0;
  (T[t] || (T[t] = new Map())).set(r.id, r);
  const tx = idb.transaction(['rec', 'out'], 'readwrite');
  tx.objectStore('rec').put(r);
  tx.objectStore('out').put({ id: r.id, t });
  await done(tx);
  emit(t); emit('*local');
  return r;
}
export async function saveMany(rows) {
  const tx = idb.transaction(['rec', 'out'], 'readwrite');
  const ts = new Set();
  for (const data of rows) {
    const r = { ...data, id: data.id || uid(), upd: Date.now(), dev: devId || '' };
    if (!r.del) r.del = 0;
    (T[r.t] || (T[r.t] = new Map())).set(r.id, r);
    tx.objectStore('rec').put(r); tx.objectStore('out').put({ id: r.id, t: r.t }); ts.add(r.t);
  }
  await done(tx);
  ts.forEach(emit); emit('*local');
}
export const remove = (t, id) => { const r = T[t] && T[t].get(id); return r ? save(t, { ...r, del: 1 }) : null };

// Cola de salida
export async function pending() {
  const outs = await pr(idb.transaction('out').objectStore('out').getAll());
  return outs.map(o => T[o.t] && T[o.t].get(o.id)).filter(Boolean);
}
export async function pendingCount() { return pr(idb.transaction('out').objectStore('out').count()) }
export async function markSent(rows) {
  const tx = idb.transaction('out', 'readwrite'), st = tx.objectStore('out');
  for (const r of rows) {
    const cur = T[r.t] && T[r.t].get(r.id);
    if (cur && cur.upd === r.upd) st.delete(r.id);   // si cambió mientras subía, sigue pendiente
  }
  await done(tx);
}
// Aplica registros que llegan de la nube (gana el más reciente)
export async function applyRemote(rows) {
  if (!rows.length) return;
  const outs = new Set((await pr(idb.transaction('out').objectStore('out').getAllKeys())));
  const tx = idb.transaction('rec', 'readwrite'), st = tx.objectStore('rec'), ts = new Set();
  for (const r of rows) {
    const cur = T[r.t] && T[r.t].get(r.id);
    if (cur && (cur.upd > r.upd || (outs.has(r.id) && cur.upd >= r.upd))) continue;
    (T[r.t] || (T[r.t] = new Map())).set(r.id, r); st.put(r); ts.add(r.t);
  }
  await done(tx);
  ts.forEach(emit); if (ts.size) emit('*remote');
}

// Valores locales de este equipo (no se sincronizan): impresoras, sesión de nube, etc.
export async function kvGet(k, def = null) { const v = await pr(idb.transaction('kv').objectStore('kv').get(k)); return v === undefined ? def : v }
export async function kvSet(k, v) { const tx = idb.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); await done(tx) }

// Copia de seguridad completa en JSON
export function exportAll() { return JSON.stringify({ app: 'eskape', v: 1, at: Date.now(), rows: Object.values(T).flatMap(m => [...m.values()]) }) }
export async function importAll(json) {
  const d = JSON.parse(json); if (d.app !== 'eskape' || !Array.isArray(d.rows)) throw new Error('Archivo no válido');
  const tx = idb.transaction(['rec', 'out'], 'readwrite');
  for (const r of d.rows) { if (!r || !r.id || !r.t) continue; (T[r.t] || (T[r.t] = new Map())).set(r.id, r); tx.objectStore('rec').put(r); tx.objectStore('out').put({ id: r.id, t: r.t }) }
  await done(tx); emit('*remote');
}
