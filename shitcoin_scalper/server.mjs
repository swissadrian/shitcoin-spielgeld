// Dauerlauf: fragt Kurse ab, rechnet, zeigt die Seite in Home Assistant. Kann nichts kaufen, kennt keine Wallet.
import http from 'node:http';
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { VERSION, neuerZustand, leseCoin, merke, schritt, grundfilter } from './logik.mjs';

const DATEN = process.env.DATEN || '/data', DATEI = `${DATEN}/zustand.json`, ORT = new URL('.', import.meta.url);
const lese = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
const schluessel = String(lese(`${DATEN}/options.json`)?.jupiter_schluessel || '').trim();
const TAKT = schluessel ? 1050 : 2100; // erlaubt sind 1 bzw. 0,5 Anfragen pro Sekunde
let z = lese(DATEI);
if (z?.version !== VERSION) z = neuerZustand(Date.now());
const coins = new Map(), reihen = new Map();
const status = { takt: TAKT, letzterKurs: 0, beobachtet: 0, brauchbar: 0, signale: 0, fehler: null };
const log = (...a) => console.log(new Date().toISOString(), ...a);
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
function sichern() { writeFileSync(DATEI + '.neu', JSON.stringify(z)); renameSync(DATEI + '.neu', DATEI); }

async function hole(url, kopf = {}) {
  const a = await fetch(url, { headers: { accept: 'application/json', ...kopf }, signal: AbortSignal.timeout(8000) });
  if (!a.ok) throw Object.assign(new Error(`${new URL(url).host}: HTTP ${a.status}`), { code: a.status });
  return a.json();
}
const jup = (pfad) => hole('https://api.jup.ag' + pfad, schluessel ? { 'x-api-key': schluessel } : {});

async function waehrung() {
  const k = async (p) => Number((await hole(`https://api.coinbase.com/v2/prices/${p}/spot`)).data.amount);
  const [e, u] = await Promise.all([k('BTC-EUR'), k('BTC-USD')]);
  if (e > 0 && u > 0) { z.btcEur = e; z.eurUsd = u / e; }
}
let runde = 0;
async function liste() {
  const j = await jup(['/tokens/v2/toptraded/5m?limit=100', '/tokens/v2/toptrending/5m?limit=100'][runde++ % 2]);
  const jetzt = Date.now();
  for (const t of j) if (t?.id) coins.set(t.id, { ...leseCoin(t), gesehen: jetzt });
  for (const [a, c] of coins) if (jetzt - c.gesehen > 120_000) coins.delete(a);
}
const offen = () => Object.values(z.konten).flatMap((k) => [...k.pos, ...k.wartend].map((p) => p.adr));
async function kurse() {
  const jetzt0 = Date.now();
  const gut = [...coins.values()].filter((c) => grundfilter(c, jetzt0)).sort((a, b) => b.vol5 - a.vol5).map((c) => c.adr);
  const adr = [...new Set([...offen(), ...gut])].slice(0, 50);
  status.beobachtet = adr.length;
  const j = adr.length ? await jup('/price/v3?ids=' + adr.join(',')) : {};
  const jetzt = Date.now(), m = new Map();
  for (const a of adr) if (j[a]?.usdPrice > 0) {
    m.set(a, { preis: j[a].usdPrice, liq: Number(j[a].liquidity) || coins.get(a)?.liq || 0 });
    if (!reihen.has(a)) reihen.set(a, []);
    merke(reihen.get(a), jetzt, j[a].usdPrice);
  }
  for (const a of reihen.keys()) if (!adr.includes(a)) reihen.delete(a);
  const vorher = z.konten.strategie.n;
  Object.assign(status, schritt(z, { kurse: m, coins, reihen, jetzt }), { letzterKurs: jetzt });
  if (z.konten.strategie.n > vorher) { const t = z.konten.strategie.trades.at(-1); log('Verkauft', JSON.stringify(t.sym), t.grund, t.gewinn.toFixed(2), '€'); sichern(); }
}
async function dauerlauf() {
  let i = 0, pause = 0, naechsteWaehrung = 0;
  for (;;) {
    const start = Date.now();
    try {
      if (start >= naechsteWaehrung) {
        try { await waehrung(); } catch (e) { if (!z.eurUsd) throw e; log('Euro-Kurs:', e.message); }
        naechsteWaehrung = start + 60_000;
      }
      if (i % 15 === 0) await liste(); else await kurse();
      i++; pause = 0; status.fehler = null;
    } catch (e) {
      pause = Math.min(60_000, pause ? pause * 2 : 5000);
      status.fehler = e.code === 401 || e.code === 403 ? `${e.message} (Jupiter-Schlüssel prüfen)` : e.message;
      log('Fehler:', status.fehler);
    }
    await warte(Math.max(0, TAKT - (Date.now() - start)) + pause);
  }
}
const datei = (n, typ) => [readFileSync(new URL(n, ORT)), typ];
const seiten = { '/': datei('index.html', 'text/html; charset=utf-8'), '/logik.mjs': datei('logik.mjs', 'text/javascript; charset=utf-8') };
http.createServer((q, a) => {
  const von = q.socket.remoteAddress.replace('::ffff:', ''), pfad = '/' + q.url.split('?')[0].replace(/^\/+/, '');
  if (!['172.30.32.2', '127.0.0.1', '::1'].includes(von)) return a.writeHead(403).end(); // nur über Home Assistant
  const json = (o) => a.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(o));
  if (q.method === 'GET' && seiten[pfad]) return a.writeHead(200, { 'content-type': seiten[pfad][1], 'cache-control': 'no-cache' }).end(seiten[pfad][0]);
  if (q.method === 'GET' && pfad === '/api/zustand') return json({ ...z, status, jetzt: Date.now() });
  if (q.method === 'POST' && pfad === '/api/neu') { const { btcEur, eurUsd } = z; z = Object.assign(neuerZustand(Date.now()), { btcEur, eurUsd }); sichern(); log('Neu gestartet'); return json({ ok: true }); }
  a.writeHead(404).end();
}).listen(8099, () => log(`Bereit. Takt ${TAKT / 1000} s, ${schluessel ? 'mit' : 'ohne'} Jupiter-Schlüssel. Nur Spielgeld.`));
setInterval(sichern, 60_000);
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { sichern(); process.exit(0); });
dauerlauf();
