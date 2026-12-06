// Sincronización con la nube (Supabase). Sube la cola local y baja lo que cambió en otros equipos.
// Si no hay internet, no pasa nada: se reintenta solo.
import * as S from './store.js';

let cloud = null, busy = false, timer = null, lastErr = '', lastOk = 0;
const subs = new Set();
export const onStatus = f => subs.add(f);
const tell = async () => { const n = await S.pendingCount(); subs.forEach(f => f({ n, busy, online: navigator.onLine, configured: !!(cloud && cloud.refresh), lastErr, lastOk })) };

export const refresh = () => { tell() };
export async function load() { cloud = await S.kvGet('cloud'); lastOk = (await S.kvGet('lastSync')) || 0; tell(); schedule(1500) }
export const config = () => cloud;

async function http(path, opt = {}, auth = true) {
  const h = { apikey: cloud.key, 'Content-Type': 'application/json', ...(opt.headers || {}) };
  if (auth && cloud.access) h.Authorization = 'Bearer ' + cloud.access;
  const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 25000);
  try {
    const r = await fetch(cloud.url.replace(/\/$/, '') + path, { ...opt, headers: h, signal: ctl.signal });
    const txt = await r.text(); let body = null; try { body = txt ? JSON.parse(txt) : null } catch (e) { body = txt }
    if (!r.ok) { const e = new Error((body && (body.msg || body.message || body.error_description || body.error)) || ('Error ' + r.status)); e.status = r.status; throw e }
    return body;
  } finally { clearTimeout(to) }
}

export async function login(url, key, email, password) {
  cloud = { url: url.trim(), key: key.trim(), email: email.trim() };
  const b = await http('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email: cloud.email, password }) }, false);
  cloud.access = b.access_token; cloud.refresh = b.refresh_token; cloud.exp = Date.now() + (b.expires_in || 3600) * 1000;
  await S.kvSet('cloud', cloud); await S.kvSet('seq', 0); lastErr = ''; tell(); schedule(100);
}
export async function logout() { cloud = null; await S.kvSet('cloud', null); tell() }

async function ensureToken() {
  if (cloud.exp - Date.now() > 120000) return;
  const b = await http('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: cloud.refresh }) }, false);
  cloud.access = b.access_token; cloud.refresh = b.refresh_token; cloud.exp = Date.now() + (b.expires_in || 3600) * 1000;
  await S.kvSet('cloud', cloud);
}

export async function syncNow() {
  if (busy || !cloud || !cloud.refresh || !navigator.onLine) { tell(); return }
  busy = true; tell();
  try {
    await ensureToken();
    // 1. subir
    let rows = await S.pending();
    for (let i = 0; i < rows.length; i += 200) {
      const part = rows.slice(i, i + 200);
      await http('/rest/v1/records?on_conflict=id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(part.map(r => ({ id: r.id, t: r.t, data: r, upd: r.upd, del: r.del ? 1 : 0, dev: r.dev || '' }))) });
      await S.markSent(part);
    }
    // 2. bajar
    let seq = (await S.kvGet('seq')) || 0;
    for (;;) {
      const got = await http(`/rest/v1/records?select=data,seq&seq=gt.${seq}&order=seq.asc&limit=500`);
      if (!got || !got.length) break;
      await S.applyRemote(got.map(g => g.data).filter(d => d && d.id && d.t));
      seq = got[got.length - 1].seq; await S.kvSet('seq', seq);
      if (got.length < 500) break;
    }
    lastErr = ''; lastOk = Date.now(); await S.kvSet('lastSync', lastOk);
  } catch (e) {
    lastErr = e.name === 'AbortError' ? 'La conexión está muy lenta' : (e.status === 401 || e.status === 400 && /token/i.test(e.message)) ? 'La sesión de la nube venció: vuelve a iniciarla en Ajustes' : (e.message || 'Error de conexión');
  } finally { busy = false; tell(); schedule(lastErr ? 60000 : 30000) }
}
export function schedule(ms) { clearTimeout(timer); timer = setTimeout(syncNow, ms) }
S.onChange(t => { if (t === '*local') { tell(); schedule(2500) } });
addEventListener('online', () => { tell(); schedule(500) });
addEventListener('offline', tell);
