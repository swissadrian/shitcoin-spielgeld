// Reine Logik ohne Netzwerk. Alles ist Spielgeld: keine Wallet, kein privater Schlüssel, keine echte Order.
const S = 1000, MIN = 60 * S, STD = 60 * MIN;
export const R = {
  START_EUR: 83,
  // Welche Coins überhaupt in Frage kommen
  MIN_LIQ: 5_000, MIN_VOL5: 2_000, MIN_TRADES5: 30, MIN_HAENDLER5: 15, MIN_ALTER: 3 * MIN, MAX_ALTER: 7 * 24 * STD, MAX_FDV: 50_000_000,
  MAX_TOPHALTER: 30, MAX_ERSTELLER: 10,
  // Signal
  ANSTIEG_30S: 0.02, ANSTIEG_60S: 0.03, ANSTIEG_MAX: 0.25, KAUFDRUCK: 1.2,
  // Positionen
  ANTEIL: 0.12, MAX_POS: 4, MIN_EINSATZ: 1, SPERRE: 10 * MIN, KAUFPAUSE: 10 * S,
  // Ausstieg
  STOP: -0.07, ZIEL: 0.15, NACHZIEH_AB: 0.08, NACHZIEH: 0.05, MAX_HALTEN: 5 * MIN, WEG: 10 * MIN,
  // Wirklichkeit: Verzögerung und Kosten je Kauf oder Verkauf
  VERZUG: 2 * S, GEBUEHR: 0.005, RUTSCH: 0.01, NETZ_EUR: 0.05,
};
const LUECKE = 15 * S, PUNKT = 5 * MIN, MAX_PUNKTE = 2000, MAX_TRADES = 300;

export const VERSION = 3; // erhöhen, wenn neue Regeln einen neuen Start verlangen
export const neuesKonto = () => ({ bar: R.START_EUR, pos: [], wartend: [], trades: [], sperre: {}, kosten: 0, n: 0, gewonnen: 0 });
export const neuerZustand = (jetzt) => ({ version: VERSION, gestartet: jetzt, btcStart: null, btcEur: null, eurUsd: null, letzterKauf: 0,
  konten: { strategie: neuesKonto(), zufall: neuesKonto() }, verlauf: [] });

const zahl = (x) => Number.isFinite(Number(x)) ? Number(x) : 0;
export function leseCoin(t) {
  const s = t?.stats5m || {}, a = t?.audit || {}, erstellt = Date.parse(t?.firstPool?.createdAt || t?.createdAt || '');
  return { adr: t.id, sym: String(t.symbol || '?').slice(0, 16), liq: zahl(t.liquidity), fdv: zahl(t.fdv), erstellt: erstellt || 0,
    vol5: zahl(s.buyVolume) + zahl(s.sellVolume), kaeufe: zahl(s.numBuys), verkaeufe: zahl(s.numSells), haendler: zahl(s.numTraders),
    // Fehlende Angaben gelten als unsicher
    sicher: !('isSus' in a) && a.mintAuthorityDisabled === true && a.freezeAuthorityDisabled === true
      && typeof a.topHoldersPercentage === 'number' && a.topHoldersPercentage <= R.MAX_TOPHALTER && zahl(a.devBalancePercentage) <= R.MAX_ERSTELLER };
}
export function grundfilter(c, jetzt) {
  const alter = jetzt - c.erstellt;
  return c.sicher && c.erstellt > 0 && alter >= R.MIN_ALTER && alter <= R.MAX_ALTER && c.liq >= R.MIN_LIQ && c.fdv > 0 && c.fdv <= R.MAX_FDV
    && c.vol5 >= R.MIN_VOL5 && c.kaeufe + c.verkaeufe >= R.MIN_TRADES5 && c.haendler >= R.MIN_HAENDLER5;
}
// Kursreihe je Coin: [[Zeit, Preis], ...]
export function merke(reihe, jetzt, preis) {
  if (reihe.length && jetzt - reihe.at(-1)[0] > LUECKE) reihe.length = 0;
  reihe.push([jetzt, preis]);
  while (jetzt - reihe[0][0] > 90 * S) reihe.shift();
}
export function anstieg(reihe, ms) {
  const [t, p] = reihe.at(-1) || [];
  for (let i = reihe.length - 1; i >= 0; i--) if (t - reihe[i][0] >= ms) return p / reihe[i][1] - 1;
  return null; // noch zu wenig Verlauf
}
export function signal(c, reihe) {
  const a = anstieg(reihe, 30 * S), b = anstieg(reihe, 60 * S);
  return a !== null && b !== null && a >= R.ANSTIEG_30S && b >= R.ANSTIEG_60S && b <= R.ANSTIEG_MAX && c.kaeufe >= c.verkaeufe * R.KAUFDRUCK;
}

const abschlag = (usd, liq) => R.RUTSCH + Math.min(0.9, usd / Math.max(1, liq / 2));
export const posWert = (p, eurUsd) => p.menge * p.preis / eurUsd;
export const kontoWert = (k, eurUsd) => k.bar + k.pos.reduce((s, p) => s + posWert(p, eurUsd), 0);
export const pleite = (k, eurUsd) => !k.pos.length && kontoWert(k, eurUsd) * R.ANTEIL < R.MIN_EINSATZ;

export const kannKaufen = (k, adr, jetzt) => k.pos.length + k.wartend.length < R.MAX_POS && ![...k.pos, ...k.wartend].some((p) => p.adr === adr) && !(k.sperre[adr] > jetzt);
export function kaufe(k, c, preis, liq, eurUsd, jetzt) {
  const einsatz = Math.min(k.bar, kontoWert(k, eurUsd) * R.ANTEIL);
  if (einsatz < R.MIN_EINSATZ || !(preis > 0)) return null;
  const usd = (einsatz - R.NETZ_EUR) * (1 - R.GEBUEHR) * eurUsd, menge = usd / (preis * (1 + abschlag(usd, liq)));
  k.bar -= einsatz; k.kosten += einsatz - menge * preis / eurUsd;
  const p = { adr: c.adr, sym: c.sym, menge, einsatz, preis, kaufPreis: preis, hoch: preis, liq, seit: jetzt };
  k.pos.push(p);
  return p;
}
export function verkaufe(k, p, eurUsd, jetzt, grund) {
  const usd = p.menge * p.preis, brutto = usd / eurUsd, weg = grund === 'verschwunden';
  const erloes = weg ? 0 : Math.max(0, usd * (1 - Math.min(1, abschlag(usd, p.liq))) * (1 - R.GEBUEHR) / eurUsd - R.NETZ_EUR);
  if (!weg) k.kosten += brutto - erloes;
  k.bar += erloes; k.pos = k.pos.filter((x) => x !== p); k.sperre[p.adr] = jetzt + R.SPERRE;
  const t = { adr: p.adr, sym: p.sym, von: p.seit, bis: jetzt, einsatz: p.einsatz, gewinn: erloes - p.einsatz, grund };
  k.n++; if (t.gewinn > 0) k.gewonnen++;
  k.trades.push(t); if (k.trades.length > MAX_TRADES) k.trades.shift();
  return t;
}
export function ausstieg(p, jetzt) {
  const g = p.preis / p.kaufPreis - 1;
  if (g <= R.STOP) return 'Stop';
  if (g >= R.ZIEL) return 'Ziel erreicht';
  if (p.hoch / p.kaufPreis - 1 >= R.NACHZIEH_AB && p.preis <= p.hoch * (1 - R.NACHZIEH)) return 'Gewinn gesichert';
  if (jetzt - p.seit >= R.MAX_HALTEN) return 'Zeit abgelaufen';
  return null;
}
// Eine erfolgreiche Kursabfrage verarbeiten. kurse: Map adr → {preis, liq}. Aufträge füllen erst nach VERZUG zum dann gültigen Kurs.
function konto(k, kurse, eurUsd, jetzt) {
  for (const p of [...k.pos]) {
    const c = kurse.get(p.adr);
    if (!c) { p.fehltSeit ??= jetzt; if (jetzt - p.fehltSeit >= R.WEG) verkaufe(k, p, eurUsd, jetzt, 'verschwunden'); continue; }
    delete p.fehltSeit;
    // Sprünge über Faktor 5 müssen sich bei der nächsten Abfrage bestätigen (Datenfehler)
    const f = c.preis / p.preis, nah = p.verdacht && c.preis / p.verdacht < 3 && c.preis / p.verdacht > 1 / 3;
    if ((f > 5 || f < 0.2) && !nah) { p.verdacht = c.preis; continue; }
    delete p.verdacht;
    p.preis = c.preis; if (c.liq > 0) p.liq = c.liq; p.hoch = Math.max(p.hoch, c.preis);
    if (p.verkaufAb) { if (jetzt >= p.verkaufAb) verkaufe(k, p, eurUsd, jetzt, p.grund); continue; }
    const g = ausstieg(p, jetzt);
    if (g) { p.grund = g; p.verkaufAb = jetzt + R.VERZUG; }
  }
  for (const w of [...k.wartend]) {
    if (jetzt < w.ab) continue;
    const c = kurse.get(w.adr);
    if (!c && jetzt < w.ab + 30 * S) continue;
    k.wartend = k.wartend.filter((x) => x !== w);
    if (c) kaufe(k, w, c.preis, c.liq > 0 ? c.liq : w.liq, eurUsd, jetzt);
  }
  for (const a in k.sperre) if (k.sperre[a] <= jetzt) delete k.sperre[a];
}
export function schritt(z, { kurse, coins, reihen, jetzt, zufall = Math.random }) {
  const { strategie: s, zufall: v } = z.konten, e = z.eurUsd;
  konto(s, kurse, e, jetzt); konto(v, kurse, e, jetzt);
  const gut = [...coins.values()].filter((c) => kurse.has(c.adr) && grundfilter(c, jetzt));
  const sig = gut.filter((c) => signal(c, reihen.get(c.adr) || [])).sort((a, b) => b.vol5 - a.vol5);
  const kauf = sig.find((c) => kannKaufen(s, c.adr, jetzt));
  // Kontrolle: gleicher Zeitpunkt, zufälliger anderer Coin. Ohne Alternative kauft keiner, sonst hinkt der Vergleich.
  const frei = kauf ? gut.filter((c) => c !== kauf && kannKaufen(v, c.adr, jetzt)) : [];
  if (kauf && (frei.length || pleite(v, e)) && jetzt - z.letzterKauf >= R.KAUFPAUSE && kontoWert(s, e) * R.ANTEIL >= R.MIN_EINSATZ && s.bar >= R.MIN_EINSATZ) {
    const auftrag = (c) => ({ adr: c.adr, sym: c.sym, liq: c.liq, ab: jetzt + R.VERZUG });
    s.wartend.push(auftrag(kauf)); z.letzterKauf = jetzt;
    if (frei.length) v.wartend.push(auftrag(frei[Math.floor(zufall() * frei.length)]));
  }
  if (z.btcEur) {
    z.btcStart ??= z.btcEur;
    const r = (x) => Math.round(x * 100) / 100, pkt = [jetzt, r(kontoWert(s, e)), r(kontoWert(v, e)), r(R.START_EUR * z.btcEur / z.btcStart)], l = z.verlauf;
    if (l.length > 1 && jetzt - l.at(-2)[0] < PUNKT) l[l.length - 1] = pkt; else l.push(pkt);
    if (l.length > MAX_PUNKTE) z.verlauf = l.filter((_, i) => i % 2 === 0 || i === l.length - 1);
  }
  return { brauchbar: gut.length, signale: sig.length };
}
