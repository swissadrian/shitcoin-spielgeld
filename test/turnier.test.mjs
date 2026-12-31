import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../shitcoin_scalper/logik.mjs';
import { STRATEGIEN } from '../shitcoin_scalper/strategien.mjs';
import { markt } from './markt.mjs';
const { R } = L, T = Date.UTC(2027, 0, 5, 8), nie = () => 0.99;
const C = (o = {}) => ({ adr: 'A', sym: 'WUFF', fdv: 1e6, erstellt: T - 48 * 3.6e6, ...o });
const probe = (aus, o = {}) => [{ id: 'x', name: 'x', gruppen: ['jung'], ein: () => true, aus: { stop: .07, max: 5, ...aus }, ...o }];
const stat = (o = {}, a = {}) => ({ id: 'A', symbol: 'WUFF', usdPrice: 1, liquidity: 1e5, fdv: 1e6, firstPool: { createdAt: new Date(T - 3.6e6).toISOString() }, stats5m: { buyVolume: 2e4, sellVolume: 9e3, numBuys: 200, numSells: 100, numTraders: 80 }, audit: { mintAuthorityDisabled: true, freezeAuthorityDisabled: true, topHoldersPercentage: 15, ...a }, ...o });
function welt(liste) { const w = { z: Object.assign(L.neuerZustand(T, liste), { eurUsd: 1.2 }), coins: new Map([['A', L.leseCoin(stat())]]), reihen: new Map([['A', L.neueReihe()]]), mem: L.neuesGedaechtnis(), t: T, liste };
  w.tick = (p, ms = 1000, zufall = nie) => { w.t += ms; const kurse = new Map(); if (p) { kurse.set('A', { preis: p, liq: 1e5 }); L.merke(w.reihen.get('A'), w.t, p); } L.schritt(w.z, liste, { kurse, coins: w.coins, reihen: w.reihen, t: w.t, mem: w.mem, zufall }); return w.z.konten.x; };
  return w; }

test('Kosten: kleiner junger Coin 4 bis 7 %, grosser alter 1.5 bis 3 % pro Runde', () => {
  const runde = (c, liq) => { const k = L.neuesKonto(), p = L.kaufe(k, { adr: 'A', c }, { preis: 1, liq }, 1.2, T), t = L.verkaufe(k, p, 1.2, T, 'x'); assert.ok(Math.abs(k.kosten + t.gewinn) < 1e-3); return -t.gewinn / R.EINSATZ; };
  const a = runde(C({ fdv: 5e4, erstellt: T - 6e5 }), 8000), b = runde(C({ fdv: 3e7 }), 1e6); console.log('Kosten klein', a.toFixed(3), 'gross', b.toFixed(3));
  assert.ok(a > .04 && a < .07); assert.ok(b > .015 && b < .03);
  assert.ok(Math.abs(L.gebuehr(5e4, 9e9) - .0135) < 1e-9 && Math.abs(L.gebuehr(5e7, 9e9) - .004) < 1e-9);
});
test('Unsichere Coins und Fallen ohne Verkäufe fallen durch', () => {
  assert.ok(L.brauchbar(L.leseCoin(stat()), T));
  for (const [o, a] of [[{ audit: null }], [{}, { isSus: true }], [{}, { mintAuthorityDisabled: null }], [{}, { topHoldersPercentage: 60 }], [{}, { devBalancePercentage: 40 }], [{ liquidity: 100 }], [{ stats5m: null }], [{ firstPool: null }],
    [{ stats5m: { buyVolume: 2e4, sellVolume: 9, numBuys: 200, numSells: 3, numTraders: 80 } }]]) assert.equal(L.brauchbar(L.leseCoin(stat(o, a)), T), false, JSON.stringify([o, a]));
});
test('Kennzahlen stimmen und bleiben ohne Verlauf NaN', () => {
  const r = L.neueReihe(); let k; const c = { erstellt: T, preis: 1, fdv: 1e6 };
  L.merke(r, T, 1); k = L.kennzahlen(c, r, T, null);
  for (const x of [k.ret(3e4), k.hoch(9e5), k.tief(3e5), k.ema(12), k.rsi(), k.band().mitte]) assert.ok(Number.isNaN(x));
  for (let i = 1; i <= 1200; i++) L.merke(r, T + i * 1000, 1 + i / 1000);
  k = L.kennzahlen(c, r, T + 1200e3, null);
  assert.ok(Math.abs(k.ret(6e4) - (2.2 / 2.14 - 1)) < 1e-9); assert.ok(Math.abs(k.ret(6e5) - (2.2 / 1.6 - 1)) < .02);
  assert.equal(k.hoch(9e5), 2.2); assert.ok(k.hoch(9e5, 2e4) <= 2.18 + 1e-9 && k.hoch(9e5, 2e4) > 2.15); assert.ok(k.tief(9e5) >= 1.29 && k.tief(9e5) < 1.32);
  assert.ok(k.rsi() > 99.9); assert.ok(k.ema(12) > k.ema(48)); assert.ok(k.band().mitte < k.p); assert.ok(Math.abs(k.fdv - 2.2e6) < 1);
  L.merke(r, T + 1300e3, 5); assert.equal(r.b.length, 1, 'Lücke verwirft den Verlauf');
});
test('Kauf und Stop erst nach Verzögerung, zum dann gültigen Kurs', () => {
  const w = welt(probe({})); let k = w.tick(1); assert.equal(k.wart.length, 1); k = w.tick(1.1); assert.equal(k.pos.length, 0); k = w.tick(1.2); assert.equal(k.pos[0].kaufPreis, 1.2);
  w.tick(1.1); w.tick(.9); k = w.tick(.6); assert.equal(k.trades[0].grund, 'Stop'); assert.ok(k.trades[0].gewinn < -4.9);
});
test('Ziel, nachziehender Stop, Zeit, Regel, Limit, Fehlschlag, Verschwinden, Datenfehler', () => {
  const lauf = (aus, folge, o) => { const w = welt(probe(aus, o)); w.tick(1); w.tick(1); w.tick(1); for (const [p, ms] of folge) w.tick(p, ms); return w.z.konten.x; };
  assert.equal(lauf({ ziel: .1 }, [[1.2], [1.2], [1.2]]).trades[0].grund, 'Ziel erreicht');
  assert.equal(lauf({ nachAb: .1, nach: .05 }, [[1.2], [1.1], [1.1], [1.1]]).trades[0].grund, 'Gewinn gesichert');
  assert.equal(lauf({}, [[1, 3e5], [1], [1]]).trades[0].grund, 'Zeit abgelaufen');
  assert.equal(lauf({ regel: () => true }, [[1], [1], [1]]).trades[0].grund, 'Signal weg');
  let k = lauf({}, [[.97], [.955], [.95], [.95]], { limit: .04 }); assert.equal(k.pos[0].kaufPreis, .95);
  k = lauf({}, [[1, 125e3]], { limit: .04 }); assert.equal(k.pos.length, 0);
  k = lauf({}, [[null], [null, 599e3]]); assert.equal(k.pos.length, 1); k = lauf({}, [[null], [null, 601e3]]); assert.equal(k.trades[0].gewinn, -10);
  k = lauf({}, [[900], [1]]); assert.equal(k.pos[0].hoch, 1);
  const w = welt(probe({})); w.tick(1); w.tick(1); k = w.tick(1, 1000, () => 0); assert.equal(k.pos.length, 0); assert.ok(Math.abs(k.bar - 99.97) < 1e-9);
});
test('Turnier im fairen Zufallsmarkt: jede Strategie handelt, keine gewinnt vor Kosten, Kassen gehen auf', () => {
  const m = markt({ seed: 5, coins: 60, start: T }), z = Object.assign(L.neuerZustand(T, STRATEGIEN), { eurUsd: 1.2 }), mem = L.neuesGedaechtnis();
  for (const k of Object.values(z.konten)) k.bar = 1e6; // genug Geld, damit viele Trades zusammenkommen
  for (let i = 0; i < 24 * 1440; i++) { m.gehalten = new Set(Object.values(z.konten).flatMap((k) => [...k.pos, ...k.wart].map((p) => p.adr))); m.tick(2500); L.schritt(z, STRATEGIEN, { kurse: m.kurse, coins: m.coins, reihen: m.reihen, t: m.t, mem, zufall: m.rnd }); }
  let N = 0, G = 0; const zeilen = [];
  for (const s of STRATEGIEN) { const k = z.konten[s.id], n = k.n, brutto = k.gew.reduce((a, x) => a + x, 0);
    assert.ok(Number.isFinite(k.bar)); const soll = 1e6 + brutto - k.pos.length * R.EINSATZ - (k.fehl || 0); if (n < 5000) assert.ok(Math.abs(k.bar - soll) < .001 * n + .01, s.id + ' Kasse ' + (k.bar - soll));
    const vor = (brutto + k.kosten) / Math.max(1, n) / R.EINSATZ, mw = brutto / n, se = Math.sqrt(k.gew.reduce((a, x) => a + (x - mw) ** 2, 0) / n / n) / R.EINSATZ;
    assert.ok(Math.abs(vor) < 4.5 * se + .002, `${s.id}: vor Kosten ${vor}, Fehler ${se}`); zeilen.push([s.id, n, (vor * 100).toFixed(1), (k.kosten / Math.max(1, n) / R.EINSATZ * 100).toFixed(1), 't=' + (vor / se).toFixed(1)]); if (!s.kontrolle) { N += n; G += brutto + k.kosten; } }
  console.log(zeilen.map((x) => x.join(' ')).join('\n')); console.log('alle vor Kosten %', (G / N / R.EINSATZ * 100).toFixed(2), 'Trades', N);
  for (const [id, n] of zeilen) assert.ok(n > 0, id + ' handelt nie');
  assert.ok(Math.abs(G / N / R.EINSATZ) < .015, 'Rechenfehler: Gewinn aus dem Nichts');
});
test('Falsche Kurse: Sprung nach oben wird nicht geglaubt, Absturz schon, echter Anstieg nach 60 s', () => {
  const c = { preis: 1 }, neu = () => { const r = L.neueReihe(); assert.ok(L.nimmKurs(r, c, { preis: 1, liq: 1e4 }, T)); return r; };
  let r = neu(); for (let i = 1; i < 300; i++) assert.equal(L.nimmKurs(r, c, { preis: 1700, liq: 1e4 }, T + i * 1000), false);
  assert.ok(r.sperre > T); assert.ok(L.nimmKurs(r, c, { preis: 1.1, liq: 1e4 }, T + 301e3));
  r = neu(); assert.equal(L.nimmKurs(r, c, { preis: .1, liq: 1e3 }, T + 1e3), false); assert.ok(L.nimmKurs(r, c, { preis: .1, liq: 1e3 }, T + 2e3));
  r = neu(); let ok = 0; for (let i = 1; i <= 70; i++) if (L.nimmKurs(r, { preis: 4 }, { preis: 4, liq: 2e4 }, T + i * 1000)) { ok = i; break; } assert.equal(ok, 61);
  assert.equal(L.nimmKurs(L.neueReihe(), c, { preis: .0005, liq: 1e4 }, T), false, 'falscher Tiefkurs beim ersten Blick');
});
test('Mitzieh-Stop: reitet den Pump mit, sinkt nie, verkauft ohne Pump nach 10 Minuten', () => {
  const s = STRATEGIEN.find((x) => x.id === 'sprint_zieh'), p = { kaufPreis: 1, preis: 1, hoch: 1, seit: T }; let letzter = 0;
  const kurs = (x, t = T + 6e4) => { p.preis = x; p.hoch = Math.max(p.hoch, x); const g = L.ausstieg(s, p, null, t); assert.ok(p.stopKurs >= letzter); letzter = p.stopKurs; return g; };
  for (const x of [1.05, 1.15, 1.29, 1.31, 1.2, 1.6, 2.5, 4, 3.1]) assert.equal(kurs(x), null, String(x));
  assert.equal(p.stopKurs, 3); assert.equal(kurs(2.99), 'Gewinn gesichert');
  assert.equal(L.ausstieg(s, { kaufPreis: 1, preis: .91, hoch: 1, seit: T }, null, T), 'Stop');
  assert.equal(L.ausstieg(s, { kaufPreis: 1, preis: 1.02, hoch: 1.05, seit: T }, null, T + 6e5), 'kein Pump');
});
test('Falscher Tiefkurs wie am 30.12.: offener Auftrag wird nicht zum 3000. Teil des Kurses ausgeführt', () => {
  const w = welt(probe({})), r = w.reihen.get('A'), c = { preis: 1 };
  const tick = (p) => { w.t += 1000; const m = new Map(), q = { preis: p, liq: 1e5 }; m.zweifel = new Set(); if (L.nimmKurs(r, c, q, w.t)) m.set('A', q); else m.zweifel.add('A'); L.schritt(w.z, w.liste, { kurse: m, coins: w.coins, reihen: w.reihen, t: w.t, mem: w.mem, zufall: nie }); };
  tick(1); assert.equal(w.z.konten.x.wart.length, 1); for (let i = 0; i < 30; i++) tick(1 / 3000); for (let i = 0; i < 700; i++) tick(1);
  const k = w.z.konten.x; assert.equal(k.pos.length + k.n, 0); assert.equal(k.bar, 100);
});
test('Verkauf bringt nie mehr als im Pool liegt', () => {
  const k = L.neuesKonto(), p = L.kaufe(k, { adr: 'A', c: C() }, { preis: 1, liq: 1e4 }, 1.2, T); p.preis = 1700;
  assert.ok(L.verkaufe(k, p, 1.2, T, 'x').gewinn < 5000 / 1.2);
});
test('Unglaubwürdiger Kurs annulliert den Trade nach 10 Minuten', () => {
  const w = welt(probe({})); w.tick(1); w.tick(1); w.tick(1); w.tick(900); const k = w.tick(900, 601e3); assert.equal(k.annulliert, 1); assert.equal(k.n, 0); assert.ok(Math.abs(k.bar - 100) < 1e-9);
});
test('Urteil ist streng', () => {
  const b = { pleite: false, n: 200, wert: 130, ohneBeste3: 5, haelfte1: 10, haelfte2: 10, t: 3.2 };
  assert.equal(L.urteil(b)[0], 'vielversprechend'); assert.equal(L.urteil({ ...b, ohneBeste3: -1 })[0], 'im Plus, unsicher'); assert.equal(L.urteil({ ...b, n: 50 })[0], 'zu früh'); assert.equal(L.urteil({ ...b, wert: 90 })[0], 'im Minus');
});
