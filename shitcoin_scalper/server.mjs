// Dauerlauf: fragt Kurse ab, rechnet, zeigt die Seite in Home Assistant. Kann nichts kaufen, kennt keine Wallet.
import http from 'node:http';
import { readFileSync, writeFileSync, renameSync, readdirSync, unlinkSync, appendFileSync } from 'node:fs';
import { VERSION, SOL, neuerZustand, neuesGedaechtnis, neueReihe, leseCoin, nimmKurs, fuelleAuf, schritt, brauchbar, bilanz, urteil, R } from './logik.mjs';
import { STRATEGIEN } from './strategien.mjs';

const DATEN = process.env.DATEN || '/data', DATEI = `${DATEN}/zustand.json`, ORT = new URL('.', import.meta.url);
const lese = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
const opt = lese(`${DATEN}/options.json`) || {}, schluessel = String(opt.jupiter_schluessel || '').trim(), cmcSchluessel = String(opt.cmc_schluessel || '').trim();
const TAKT = schluessel ? 1050 : 2100; // erlaubt sind 1 bzw. 0,5 Anfragen pro Sekunde
const MAX_COINS = 100, APP = '3.0.0';
let z = lese(DATEI), mem = neuesGedaechtnis();
function archiv() { // alte Runde aufheben, höchstens 10 Dateien
  writeFileSync(`${DATEN}/archiv-${Date.now()}.json`, JSON.stringify(z));
  for (const m of [/^archiv-\d+\.json$/, /^trades-\d+\.jsonl$/]) readdirSync(DATEN).filter((f) => m.test(f)).sort().slice(0, -10).forEach((f) => unlinkSync(`${DATEN}/${f}`));
}
if (z?.version !== VERSION) { if (z) archiv(); z = neuerZustand(Date.now(), STRATEGIEN); }
const tradeDatei = () => `${DATEN}/trades-${z.gestartet}.jsonl`;
const SPALTEN = ['strategie', 'coin', 'adresse', 'gekauft', 'verkauft', 'einsatz_eur', 'gewinn_eur', 'grund', 'kaufkurs', 'verkaufskurs', 'hoechstkurs', 'liquiditaet_usd', 'marktwert_usd', 'alter_min'];
const alleTrades = () => { try { return readFileSync(tradeDatei(), 'utf8').split('\n').flatMap((x) => { try { return [JSON.parse(x)]; } catch { return []; } }); } catch { return []; } };
const bilanzen = () => z.eurUsd ? Object.fromEntries(Object.entries(z.konten).map(([id, k]) => [id, bilanz(k, z.eurUsd)])) : {};
const uebersicht = () => { const { konten, ...rest } = z; return { ...rest, status, jetzt: Date.now(), bilanzen: bilanzen() }; };
const coins = new Map(), reihen = new Map();
let wache = []; // beobachtete Adressen
const status = { takt: TAKT, letzterKurs: 0, beobachtet: 0, brauchbar: 0, abstand: 0, zweifel: 0, fehler: null, cmc: { an: !!cmcSchluessel, credits: 0, aufgefuellt: 0, bestaetigt: 0, fehler: null } };
const log = (...a) => console.log(new Date().toISOString(), ...a);
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
function sichern() { writeFileSync(DATEI + '.neu', JSON.stringify(z)); renameSync(DATEI + '.neu', DATEI); }

async function hole(url, kopf = {}) {
  const a = await fetch(url, { headers: { accept: 'application/json', ...kopf }, signal: AbortSignal.timeout(8000) });
  if (!a.ok) throw Object.assign(new Error(`${new URL(url).host}: HTTP ${a.status}`), { code: a.status });
  return a.json();
}
const jup = (pfad) => hole('https://api.jup.ag' + pfad, schluessel ? { 'x-api-key': schluessel } : {});

// ---------- CoinMarketCap: zweite Meinung bei Kurssprüngen und Kursverlauf für neue Coins. Ohne Schlüssel läuft alles wie bisher. ----------
const C = status.cmc, FUELL_BUDGET = 320, TAGES_BUDGET = 470, warteFuell = [], zuletzt = new Map(); // Gratis-Plan: 15'000 Credits im Monat
let cmcTag = '', cmcPause = 0, cmcLaeuft = false;
async function kerzen(adr, limit) {
  const a = await fetch('https://pro-api.coinmarketcap.com/v1/k-line/candles?' + new URLSearchParams({ platform: 'solana', address: adr, interval: '5s', limit }), { headers: { accept: 'application/json', 'X-CMC_PRO_API_KEY': cmcSchluessel }, signal: AbortSignal.timeout(8000) });
  const j = await a.json().catch(() => ({})); C.credits += Number(j.status?.credit_count) || (a.ok ? 1 : 0);
  if (!a.ok) throw Object.assign(new Error(`HTTP ${a.status}${j.status?.error_message ? ': ' + String(j.status.error_message).slice(0, 120) : ''}`), { code: a.status });
  C.fehler = null; return Array.isArray(j.data) ? j.data : [];
}
async function cmcRunde() {
  const t = Date.now(), tag = new Date(t).toISOString().slice(0, 10);
  if (tag !== cmcTag) { cmcTag = tag; C.credits = 0; }
  if (!C.an || cmcLaeuft || t < cmcPause || C.credits >= TAGES_BUDGET) return;
  const halten = new Set(offen()), pruef = [...reihen].filter(([a, r]) => r.v && a !== SOL && t - (zuletzt.get('p' + a) || 0) > 60_000).sort((a, b) => halten.has(b[0]) - halten.has(a[0]))[0]?.[0];
  let adr = pruef; if (!adr && C.credits < FUELL_BUDGET) while (warteFuell.length && !reihen.get(adr = warteFuell.shift())?.fein.length) adr = null;
  if (!adr) return;
  cmcLaeuft = true;
  try {
    if (pruef) { zuletzt.set('p' + adr, t); const k = await kerzen(adr, 2), p = k.at(-1)?.[3], r = reihen.get(adr); if (p > 0 && r && Date.now() - k.at(-1)[5] < 60_000) { r.cmc = { p, t: Date.now() }; C.bestaetigt++; } }
    else { const k = await kerzen(adr, 70), r = reihen.get(adr); if (r && fuelleAuf(r, k)) C.aufgefuellt++; }
  } catch (e) { C.fehler = e.code === 401 || e.code === 403 ? `${e.message} (Schlüssel oder Plan prüfen)` : e.message; cmcPause = Date.now() + (e.code === 429 ? 60_000 : e.code === 401 || e.code === 403 ? 3_600_000 : 30_000); log('CoinMarketCap:', C.fehler); }
  finally { cmcLaeuft = false; }
}
function cmcNeu(adr) { const t = Date.now(); if (!C.an || adr === SOL || t - (zuletzt.get('f' + adr) || 0) < 1_800_000) return; zuletzt.set('f' + adr, t); warteFuell.push(adr); if (zuletzt.size > 3000) zuletzt.clear(); }

async function waehrung() {
  const k = async (p) => { const x = Number((await hole(`https://api.coinbase.com/v2/prices/${p}/spot`)).data.amount); if (!(x > 0)) throw new Error('Kurs ungültig'); return x; };
  const [e, u, s] = await Promise.all([k('BTC-EUR'), k('BTC-USD'), k('SOL-EUR')]);
  z.btc = e; z.eurUsd = u / e; z.sol = s; z.btcStart ??= e; z.solStart ??= s;
}
const LISTEN = ['toptraded/5m', 'toptrending/5m', 'toptraded/1h', 'toporganicscore/5m', 'toptrending/1h'];
let runde = 0, stapel = 0;
const nimm = (j) => { const t = Date.now(); for (const x of j) if (x?.id && x.id !== SOL) coins.set(x.id, { ...leseCoin(x), gesehen: t }); };
const offen = () => Object.values(z.konten).flatMap((k) => [...k.pos, ...k.wart].map((p) => p.adr));
function auswahl() {
  const t = Date.now(), halten = new Set(offen()), alt = new Set(wache);
  for (const [a, c] of coins) if (t - c.gesehen > 600_000 && !halten.has(a)) coins.delete(a);
  const gut = [...coins.values()].filter((c) => brauchbar(c, t)).sort((a, b) => (alt.has(b.adr) - alt.has(a.adr)) || b.vol5 - a.vol5).map((c) => c.adr);
  wache = [...new Set([SOL, ...halten, ...gut])].slice(0, MAX_COINS); // offene Positionen zuerst, dann schon beobachtete wegen des Verlaufs
  const w = new Set(wache); for (const a of reihen.keys()) if (!w.has(a)) reihen.delete(a);
  status.beobachtet = wache.length - 1;
}
async function liste() { nimm(await jup(`/tokens/v2/${LISTEN[runde++ % LISTEN.length]}?limit=100`)); auswahl(); }
async function auffrischen() { const a = wache.filter((x) => x !== SOL); if (a.length) nimm(await jup('/tokens/v2/search?query=' + a.join(','))); auswahl(); }
async function kurse() {
  const n = Math.max(1, Math.ceil((wache.length - 1) / 49)), rest = wache.filter((a) => a !== SOL), i = stapel++ % n;
  const adr = wache.length ? [SOL, ...rest.filter((_, x) => x % n === i)] : []; // SOL ist in jeder Abfrage dabei
  if (!adr.length) return;
  const j = await jup('/price/v3?ids=' + adr.join(',')), t = Date.now(), m = new Map(); m.gefragt = new Set(adr); m.zweifel = new Set();
  for (const a of adr) if (j[a]?.usdPrice > 0) {
    const l = j[a].liquidity; const q = { preis: j[a].usdPrice, liq: typeof l === 'number' ? l : coins.get(a)?.liq || 0 };
    if (!reihen.has(a)) { reihen.set(a, neueReihe()); cmcNeu(a); }
    if (nimmKurs(reihen.get(a), coins.get(a), q, t)) m.set(a, q); else { m.zweifel.add(a); status.zweifel++; }
  }
  const { verkauft, ...e } = schritt(z, STRATEGIEN, { kurse: m, coins, reihen, t, mem });
  if (verkauft.length) appendFileSync(tradeDatei(), verkauft.map(([id, x]) => JSON.stringify([id, x.sym, x.adr, x.von, x.bis, x.einsatz, x.gewinn, x.grund, x.kp, x.vp, x.hoch, x.liq, x.fdv, x.alter]) + '\n').join(''));
  Object.assign(status, e, { letzterKurs: t, abstand: Math.round(n * TAKT / 80) / 10 });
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
      if (i % 10 === 0) await liste(); else if (i % 20 === 5) await auffrischen(); else await kurse();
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
const seiten = { '/': datei('index.html', 'text/html; charset=utf-8'), '/logik.mjs': datei('logik.mjs', 'text/javascript; charset=utf-8'), '/strategien.mjs': datei('strategien.mjs', 'text/javascript; charset=utf-8') };
http.createServer((q, a) => {
  const von = q.socket.remoteAddress.replace('::ffff:', ''), pfad = '/' + q.url.split('?')[0].replace(/^\/+/, '');
  if (!['172.30.32.2', '127.0.0.1', '::1'].includes(von)) return a.writeHead(403).end(); // nur über Home Assistant
  const json = (o) => a.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(o));
  if (q.method === 'GET' && seiten[pfad]) return a.writeHead(200, { 'content-type': seiten[pfad][1], 'cache-control': 'no-cache' }).end(seiten[pfad][0]);
  if (q.method === 'GET' && pfad === '/api/zustand') return json(uebersicht());
  if (q.method === 'GET' && pfad === '/api/export') {
    const u = uebersicht(), name = `turnier-${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')}.json`;
    a.writeHead(200, { 'content-type': 'application/json', 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'no-store' });
    return a.end(JSON.stringify({ was: 'Shitcoin-Turnier, nur Spielgeld', app: APP, ...u, regeln: R, strategien: STRATEGIEN.map(({ ein, aus, ...s }) => ({ ...s, aus: { ...aus, regel: aus.regel ? 'ja' : undefined }, urteil: u.bilanzen[s.id] && !s.kontrolle ? urteil(u.bilanzen[s.id])[0] : undefined })), offen: Object.fromEntries(Object.entries(z.konten).map(([id, k]) => [id, k.pos])), spalten: SPALTEN, trades: alleTrades() }));
  }
  const id = pfad.match(/^\/api\/konto\/(\w+)$/)?.[1];
  if (q.method === 'GET' && id && Object.hasOwn(z.konten, id)) return json({ ...z.konten[id], sperre: undefined });
  if (q.method === 'POST' && pfad === '/api/neu') { archiv(); const { btc, sol, eurUsd } = z; z = Object.assign(neuerZustand(Date.now(), STRATEGIEN), { btc, btcStart: btc, sol, solStart: sol, eurUsd }); mem = neuesGedaechtnis(); sichern(); log('Neue Runde'); return json({ ok: true }); }
  a.writeHead(404).end();
}).listen(8099, () => log(`Bereit. Takt ${TAKT / 1000} s, ${schluessel ? 'mit' : 'ohne'} Jupiter-Schlüssel, CoinMarketCap ${C.an ? 'eingetragen' : 'nicht eingetragen'}. Nur Spielgeld.`));
setInterval(sichern, 60_000);
setInterval(cmcRunde, 1500);
setInterval(() => { if (!z.eurUsd) return; const b = STRATEGIEN.map((s) => [s.name, bilanz(z.konten[s.id], z.eurUsd)]).sort((x, y) => y[1].wert - x[1].wert); log(`${b.reduce((a, x) => a + x[1].n, 0)} Trades, ${status.beobachtet} Coins. Vorne:`, b.slice(0, 3).map(([n, x]) => `${n} ${x.wert.toFixed(2)} €`).join(', ')); }, 3_600_000);
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { sichern(); process.exit(0); });
dauerlauf();
