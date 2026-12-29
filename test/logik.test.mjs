import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../shitcoin_scalper/logik.mjs';
const { R } = L, T = 1_800_000_000_000;
const roh = (o = {}, a = {}) => ({ id: 'A', symbol: 'WUFF', liquidity: 1e5, fdv: 1e6, firstPool: { createdAt: new Date(T - 3_600_000).toISOString() },
  stats5m: { buyVolume: 20000, sellVolume: 9000, numBuys: 200, numSells: 100, numTraders: 80 }, audit: { mintAuthorityDisabled: true, freezeAuthorityDisabled: true, topHoldersPercentage: 15, ...a }, ...o });
const welt = (...ids) => ({ z: Object.assign(L.neuerZustand(T), { eurUsd: 1.2, btcEur: 40000 }), coins: new Map((ids.length ? ids : ['A', 'B']).map((id) => [id, L.leseCoin(roh({ id }))])), reihen: new Map(), t: T });
function tick(w, preise, ms = 1000) {
  w.t += ms; const kurse = new Map();
  if (w.coins.has('B')) preise = { B: 1, ...preise };
  for (const [a, p] of Object.entries(preise)) { kurse.set(a, { preis: p, liq: 1e5 }); if (!w.reihen.has(a)) w.reihen.set(a, []); L.merke(w.reihen.get(a), w.t, p); }
  return L.schritt(w.z, { kurse, coins: w.coins, reihen: w.reihen, jetzt: w.t, zufall: w.rnd || (() => 0) });
}
const bisKauf = (w) => { for (let i = 0; i < 100 && !w.z.konten.strategie.pos.length; i++) tick(w, { A: 1 + i * 0.001 }); return w.z.konten.strategie.pos[0]; };

test('Runde ohne Kursänderung kostet 3 bis 5 Prozent, Kosten = Verlust', () => {
  const k = L.neuesKonto(), t = L.verkaufe(k, L.kaufe(k, { adr: 'A', sym: 'A' }, 1, 1e5, 1.2, T), 1.2, T, 'x');
  assert.ok(-t.gewinn / t.einsatz > 0.03 && -t.gewinn / t.einsatz < 0.05);
  assert.ok(Math.abs(k.kosten + t.gewinn) < 1e-9);
});
test('Sicherheit: fehlende oder schlechte Angaben fallen durch', () => {
  assert.ok(L.grundfilter(L.leseCoin(roh()), T));
  for (const [o, a] of [[{ audit: null }], [{}, { isSus: true }], [{}, { mintAuthorityDisabled: null }], [{}, { freezeAuthorityDisabled: false }], [{}, { topHoldersPercentage: null }], [{}, { topHoldersPercentage: 60 }], [{}, { devBalancePercentage: 40 }],
    [{ liquidity: 100 }], [{ stats5m: null }], [{ fdv: null }], [{ firstPool: null }], [{ firstPool: { createdAt: new Date(T - 60_000).toISOString() } }]])
    assert.equal(L.grundfilter(L.leseCoin(roh(o, a)), T), false, JSON.stringify([o, a]));
});
test('Kauf erst nach 60 s Verlauf und mit Verzögerung', () => {
  const w = welt(), p = bisKauf(w);
  assert.ok(p && w.t - T >= 63_000, String(w.t - T));
  const w2 = welt(); for (let i = 0; i < 200; i++) tick(w2, { A: 1 });
  assert.equal(w2.z.konten.strategie.n + w2.z.konten.strategie.pos.length, 0);
});
test('Stop füllt nach Verzögerung zum schlechteren Kurs', () => {
  const w = welt(), p = bisKauf(w), k = w.z.konten.strategie;
  tick(w, { A: p.kaufPreis * 0.92 }); assert.equal(k.pos.length, 1);
  tick(w, { A: p.kaufPreis * 0.8 }); tick(w, { A: p.kaufPreis * 0.6 });
  assert.equal(k.trades[0].grund, 'Stop'); assert.ok(k.trades[0].gewinn / k.trades[0].einsatz < -0.4);
});
test('Ziel, Gewinnsicherung und Zeitlimit', () => {
  for (const [folge, grund] of [[[1.16, 1.16, 1.16], 'Ziel erreicht'], [[1.1, 1.04, 1.04, 1.04], 'Gewinn gesichert'], [Array(310).fill(1.001), 'Zeit abgelaufen']]) {
    const w = welt(), k = w.z.konten.strategie, kp = bisKauf(w).kaufPreis;
    for (const f of folge) if (!k.n) tick(w, { A: kp * f });
    assert.equal(k.trades[0]?.grund, grund);
  }
});
test('Datenfehler wird ignoriert, Verschwinden nach 10 Minuten ist Totalverlust', () => {
  const w = welt(), p = bisKauf(w), k = w.z.konten.strategie, kp = p.preis;
  tick(w, { A: 900 }); assert.equal(p.preis, kp); tick(w, { A: kp }); assert.equal(k.pos.length, 1);
  tick(w, {}); tick(w, {}, 9 * 60_000); assert.equal(k.pos.length, 1);
  tick(w, {}, 61_000); assert.equal(k.trades[0].grund, 'verschwunden'); assert.equal(k.trades[0].gewinn, -k.trades[0].einsatz);
});
test('Zufalls-Bot nimmt nie denselben Coin, ohne Alternative kauft keiner', () => {
  const w = welt(); bisKauf(w); assert.equal(w.z.konten.zufall.pos[0].adr, 'B');
  const w2 = welt('A'); for (let i = 0; i < 100; i++) tick(w2, { A: 1 + i * 0.001 });
  assert.equal(w2.z.konten.strategie.pos.length + w2.z.konten.strategie.n, 0);
});
test('Unterbruch verwirft alten Kursverlauf', () => {
  const r = []; L.merke(r, T, 1); L.merke(r, T + 60_000, 2);
  assert.equal(r.length, 1); assert.equal(L.anstieg(r, 30_000), null);
});
test('Lange Zufallswelt: Kasse geht immer auf, Grenzen halten, auch über Speichern hinweg', () => {
  let s = 11; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, ids = Array.from({ length: 20 }, (_, i) => 'C' + i);
  const w = welt(...ids), pr = Object.fromEntries(ids.map((i) => [i, 1])); w.rnd = rnd;
  const m = { strategie: 0, zufall: 0 };
  for (let i = 0; i < 40000; i++) {
    for (const a of ids) pr[a] *= Math.exp((rnd() - 0.5) * 0.03);
    const vor = Object.fromEntries(Object.entries(w.z.konten).map(([n, k]) => [n, k.n]));
    tick(w, pr);
    for (const [n, k] of Object.entries(w.z.konten)) {
      if (k.n > vor[n]) m[n] += k.trades.slice(-(k.n - vor[n])).reduce((x, t) => x + t.gewinn, 0);
      assert.ok(k.bar >= -1e-9 && k.pos.length <= R.MAX_POS);
      assert.ok(Math.abs(R.START_EUR + m[n] - k.pos.reduce((x, p) => x + p.einsatz, 0) - k.bar) < 1e-6);
    }
    if (i % 5000 === 0) w.z = JSON.parse(JSON.stringify(w.z));
  }
  const k = w.z.konten.strategie; console.log('Trades', k.n, 'Wert', L.kontoWert(k, 1.2).toFixed(2), 'Kosten', k.kosten.toFixed(2));
  assert.ok(k.n > 50); assert.ok(L.kontoWert(k, 1.2) < R.START_EUR, 'Ohne Vorteil muss man an den Kosten verlieren');
});
