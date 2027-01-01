// Turnier-Motor, reine Logik ohne Netzwerk. Alles ist Spielgeld: keine Wallet, kein privater Schlüssel, keine echte Order.
const S = 1000, MIN = 60 * S, STD = 60 * MIN;
export const VERSION = 6;
export const R = {
  START: 100, ANTEIL: 0.15, RESERVE: 0.1, MIN_EINSATZ: 1, MAX_POS: 6, KAUFPAUSE: 10 * S, SPERRE: 15 * MIN,
  VERZUG: 2 * S, FEHLSCHLAG: 0.1, NETZ: 0.03, WEG: 10 * MIN,
  MIN_LIQ: 5_000, MIN_VOL5: 1_000, MIN_TRADES5: 20, MIN_HAENDLER5: 10, MIN_ALTER: 3 * MIN, MAX_TOPHALTER: 30, MAX_ERSTELLER: 10,
};
export const SOL = 'So11111111111111111111111111111111111111112';
const FEIN = 5 * MIN, BALKEN = 10 * S, MAX_BALKEN = 720, LUECKE = MIN, MAX_TRADES = 40, MAX_GEWINNE = 5000;

// ---------- Kosten: am 1.1.2027 mit echten Jupiter-Angeboten an 58 Coins gemessen (Kauf und sofortiger Rückverkauf) ----------
const STUFEN = [[1e5, 1.1], [5e5, 0.98], [2e6, 0.95], [1e7, 0.5]]; // Prozent je Weg, ohne die eigene Wirkung auf den Kurs
export const gebuehr = (fdv) => (STUFEN.find(([g]) => fdv < g)?.[1] ?? 0.2) / 100;
const wirkung = (usd, liq) => Math.min(0.9, usd / Math.max(1, liq / 2));

// ---------- Coins ----------
const z0 = (x) => Number.isFinite(Number(x)) ? Number(x) : 0;
export function leseCoin(t) {
  const a = t?.audit || {}, s = t?.stats5m || {}, h = t?.stats1h || {}, v = t?.stats6h || {};
  return { adr: t.id, sym: String(t.symbol || '?').slice(0, 16), preis: z0(t.usdPrice), liq: z0(t.liquidity), fdv: z0(t.fdv),
    erstellt: Date.parse(t?.firstPool?.createdAt || t?.createdAt || '') || 0, graduiert: Date.parse(t?.graduatedAt || '') || 0,
    kv5: z0(s.buyVolume), vv5: z0(s.sellVolume), vol5: z0(s.buyVolume) + z0(s.sellVolume), vol1h: z0(h.buyVolume) + z0(h.sellVolume),
    kaeufe: z0(s.numBuys), verkaeufe: z0(s.numSells), haendler: z0(s.numTraders), netto: z0(s.numNetBuyers),
    orgVol: z0(s.buyOrganicVolume), orgKaeufer: z0(s.numOrganicBuyers), halter5: z0(s.holderChange),
    ch5: z0(s.priceChange), ch1h: z0(h.priceChange), ch6h: z0(v.priceChange),
    sicher: !('isSus' in a) && a.mintAuthorityDisabled === true && a.freezeAuthorityDisabled === true && typeof a.topHoldersPercentage === 'number'
      && a.topHoldersPercentage <= R.MAX_TOPHALTER && z0(a.devBalancePercentage) <= R.MAX_ERSTELLER };
}
export const brauchbar = (c, jetzt) => c.sicher && c.erstellt > 0 && jetzt - c.erstellt >= R.MIN_ALTER && c.liq >= R.MIN_LIQ && c.fdv > 0 && c.vol5 >= R.MIN_VOL5
  && c.kaeufe + c.verkaeufe >= R.MIN_TRADES5 && c.haendler >= R.MIN_HAENDLER5 && c.verkaeufe >= c.kaeufe * 0.1; // kaum Verkäufe = Falle, aus der niemand herauskommt
export const GRUPPEN = {
  jung: (c, t) => t - c.erstellt <= 7 * 24 * STD && c.fdv <= 5e7,
  reif: (c, t) => t - c.erstellt >= 6 * STD && c.liq >= 3e4 && c.fdv <= 5e7,
  gross: (c) => c.fdv >= 5e6 && c.liq >= 2e5,
  ab100k: (c, t) => c.fdv >= 1e5 && (GRUPPEN.jung(c, t) || GRUPPEN.gross(c)),
};

// ---------- Kursverlauf: fein (jede Abfrage, 5 Minuten) und Balken zu 10 Sekunden (2 Stunden) ----------
// Falsche Kurse abfangen. Sprung über Faktor 3: nach unten glauben, wenn die Liquidität mitfällt oder er 10 s hält (Coins stürzen wirklich ab),
// nach oben nur, wenn er 60 s hält, die Liquidität mitwächst und die Coin-Liste denselben Kurs nennt. Danach 30 Minuten keine Käufe.
export function nimmKurs(r, c, q, t) {
  const l = r.fein.at(-1), ref = l ? l[1] : c?.preis, f = q.preis / ref;
  if (ref > 0 && !(f <= 3 && f >= 1 / 3)) {
    r.sperre = t + 30 * MIN;
    if (r.v && q.preis / r.v.p <= 2 && q.preis / r.v.p >= 0.5) r.v.n++; else r.v = { p: q.preis, seit: t, n: 1 };
    const echt = f < 1 ? r.v.n >= 2 && (q.liq <= (r.liq || 0) * 0.8 || (r.v.n >= 5 && t - r.v.seit >= 10 * S)) : r.v.n >= 5 && t - r.v.seit >= MIN && q.liq >= (r.liq || 0) * Math.sqrt(f) * 0.5 && c?.preis / q.preis >= 0.5 && c?.preis / q.preis <= 2;
    if (!echt && !(r.cmc && t - r.cmc.t <= 30 * S && r.cmc.p / q.preis > 0.75 && r.cmc.p / q.preis < 1.33)) return false; // oder CoinMarketCap bestätigt ihn
  }
  delete r.v; r.liq = q.liq; merke(r, t, q.preis); q.geprueft = true;
  return true;
}
// Kerzen zu 5 Sekunden [o, h, l, c, v, zeit] vor den ersten eigenen Kurs setzen, damit der Verlauf sofort reicht
export function fuelleAuf(r, kerzen) {
  const erster = r.fein[0]; if (!erster || r.v || r.b.length * BALKEN >= FEIN) return false;
  const k = kerzen.filter((x) => x[3] > 0 && x[5] + 5 * S < erster[0]).sort((a, b) => a[5] - b[5]);
  if (k.length < 2 || Math.abs(k.at(-1)[3] / erster[1] - 1) > 0.1 || erster[0] - k.at(-1)[5] > 2 * MIN) return false;
  const neu = neueReihe(), alt = r.fein; let i = 0, c = null;
  for (let t = k[0][5] + 5 * S; t < erster[0]; t += 5 * S) { while (i < k.length && k[i][5] + 5 * S <= t) c = k[i++][3]; merke(neu, t, c); } // ohne Handel bleibt der Kurs stehen
  for (const [t, p] of alt) merke(neu, t, p);
  r.fein = neu.fein; r.b = neu.b; return true;
}
export const neueReihe = () => ({ fein: [], b: [] });
export function merke(r, t, p) {
  if (r.fein.length && t - r.fein.at(-1)[0] > LUECKE) { r.fein = []; r.b = []; }
  r.fein.push([t, p]); while (t - r.fein[0][0] > FEIN + 5 * S) r.fein.shift();
  const k = t - t % BALKEN, l = r.b.at(-1);
  if (l && l[0] === k) { if (p > l[1]) l[1] = p; if (p < l[2]) l[2] = p; l[3] = p; } else { r.b.push([k, p, p, p]); if (r.b.length > MAX_BALKEN) r.b.shift(); }
}
// Alle Kennzahlen geben NaN zurück, solange der Verlauf nicht reicht. Vergleiche mit NaN sind immer falsch, also kein Kauf.
export function kennzahlen(c, r, t, sol) {
  const p = r.fein.at(-1)?.[1] ?? NaN, f = r.fein, b = r.b, merk = {};
  const einmal = (k, fn) => k in merk ? merk[k] : (merk[k] = fn());
  const extrem = (ms, ohne, i, g) => {
    if (!b.length || t - b[0][0] < ms * 0.95) return NaN;
    let x = NaN;
    if (ms <= FEIN) { for (let n = f.length - 1; n >= 0 && t - f[n][0] <= ms; n--) if (t - f[n][0] >= ohne && !(g(x, f[n][1]) === x)) x = f[n][1]; return x; }
    for (let n = b.length - 1; n >= 0 && t - b[n][0] <= ms; n--) if ((!ohne || t - b[n][0] - BALKEN >= ohne) && !(g(x, b[n][i]) === x)) x = b[n][i];
    return x;
  };
  const schluss = (n, je) => { // Schlusskurse von Balken zu je×10 s, jüngster zuletzt, nur ganze Balken
    const o = []; for (let i = b.length - 2; i >= 0 && o.length < n; i -= je) o.push(b[i][3]); return o.length === n ? o.reverse() : null;
  };
  const K = {
    c, t, p, sol, alter: t - c.erstellt, fdv: c.preis > 0 ? c.fdv * p / c.preis : c.fdv,
    ret: (ms) => einmal('r' + ms, () => { for (let n = f.length - 1; n >= 0; n--) if (t - f[n][0] >= ms) return p / f[n][1] - 1;
      if (ms > FEIN) for (let n = b.length - 1; n >= 0; n--) if (t - b[n][0] >= ms) return p / b[n][3] - 1; return NaN; }),
    hoch: (ms, ohne = 0) => einmal('h' + ms + '_' + ohne, () => extrem(ms, ohne, 1, (x, y) => x >= y ? x : y)),
    tief: (ms, ohne = 0) => einmal('l' + ms + '_' + ohne, () => extrem(ms, ohne, 2, (x, y) => x <= y ? x : y)),
    ema: (n, vor = 0) => einmal('e' + n + '_' + vor, () => { const e = b.length - 1 - vor, a = Math.max(0, e - n * 4); if (e - a < n * 2) return NaN; const k = 2 / (n + 1); let x = b[a][3]; for (let i = a + 1; i <= e; i++) x += k * (b[i][3] - x); return x; }),
    rsi: () => einmal('rsi', () => { const s = schluss(15, 3); if (!s) return NaN; let g = 0, v = 0; for (let i = 1; i < 15; i++) { const d = s[i] / s[i - 1] - 1; if (d > 0) g += d; else v -= d; } return g + v > 0 ? 100 * g / (g + v) : NaN; }),
    band: () => einmal('band', () => { const s = schluss(20, 3); if (!s) return { mitte: NaN, unten: NaN, breite: NaN }; const m = s.reduce((a, x) => a + x, 0) / 20, d = Math.sqrt(s.reduce((a, x) => a + (x - m) ** 2, 0) / 20); return { mitte: m, unten: m - 2 * d, breite: 4 * d / m }; }),
  };
  return K;
}

// ---------- Konten ----------
export const neuesKonto = () => ({ bar: R.START, pos: [], wart: [], trades: [], gew: [], eur: [], sperre: {}, kosten: 0, n: 0, sieg: 0, letzter: 0 });
export const neuerZustand = (jetzt, liste) => ({ version: VERSION, gestartet: jetzt, eurUsd: null, btc: null, btcStart: null, sol: null, solStart: null, konten: Object.fromEntries(liste.map((s) => [s.id, neuesKonto()])) });
export const neuesGedaechtnis = () => ({ signale: [], stops: [] });
export const posWert = (p, eurUsd) => p.menge * p.preis / eurUsd;
export const kontoWert = (k, eurUsd) => k.bar + k.pos.reduce((s, p) => s + posWert(p, eurUsd), 0);
// Höchstens 15 % des Guthabens pro Trade, 10 % bleiben immer frei. Reicht es nicht für den halben Einsatz, wird nicht gekauft.
export function einsatz(k, eurUsd) { const w = kontoWert(k, eurUsd), soll = w * R.ANTEIL, e = Math.min(soll, k.bar - w * R.RESERVE); return e >= R.MIN_EINSATZ && e >= soll / 2 ? e : 0; }
export const pleite = (k) => !k.pos.length && k.bar * R.ANTEIL < R.MIN_EINSATZ;

export function kaufe(k, w, q, eurUsd, t) {
  const e = einsatz(k, eurUsd); if (!e || !(q.preis > 0)) return null;
  const c = w.c, g = gebuehr(c.fdv), usd = (e - R.NETZ) * (1 - g) * eurUsd, menge = usd / (q.preis * (1 + wirkung(usd, q.liq)));
  k.bar -= e; k.kosten += e - menge * q.preis / eurUsd;
  const p = { adr: w.adr, sym: c.sym, fdv: c.fdv, erstellt: c.erstellt, einsatz: e, menge, preis: q.preis, kaufPreis: q.preis, hoch: q.preis, liq: q.liq, seit: t };
  k.pos.push(p); return p;
}
export function verkaufe(k, p, eurUsd, t, grund) {
  const usd = p.menge * p.preis, brutto = usd / eurUsd, weg = grund === 'verschwunden', g = gebuehr(p.fdv * p.preis / p.kaufPreis);
  const erloes = weg ? 0 : Math.max(0, usd / (1 + usd / Math.max(1, p.liq / 2)) * (1 - g) / eurUsd - R.NETZ); // nie mehr, als im Pool liegt
  if (!weg) k.kosten += brutto - erloes;
  k.bar += erloes; k.pos = k.pos.filter((x) => x !== p); k.sperre[p.adr] = t + R.SPERRE;
  const gewinn = erloes - p.einsatz, tr = { adr: p.adr, sym: p.sym, von: p.seit, bis: t, einsatz: Math.round(p.einsatz * 1000) / 1000, gewinn: Math.round(gewinn * 1000) / 1000, grund, kp: p.kaufPreis, vp: p.preis, hoch: p.hoch, liq: Math.round(p.liq), fdv: Math.round(p.fdv), alter: Math.round((p.seit - p.erstellt) / MIN) };
  k.n++; if (gewinn > 0) k.sieg++;
  k.gew.push(Math.round(gewinn / p.einsatz * 1e5) / 1e5); k.eur.push(tr.gewinn); // Anteil vom Einsatz und Euro
  if (k.gew.length > MAX_GEWINNE) { k.gew.shift(); k.eur.shift(); }
  k.trades.push(tr); if (k.trades.length > MAX_TRADES) k.trades.shift();
  return tr;
}
export function ausstieg(s, p, K, t) {
  const g = p.preis / p.kaufPreis - 1, x = s.aus;
  if (x.anlauf && t - p.seit < x.anlauf * MIN) return g <= -x.notstop ? 'Notstop' : null; // am Anfang viel Luft
  if (g <= -x.stop) return 'Stop';
  if (x.stufen) { // mitziehender Stop: steigt mit dem Hoch, sinkt nie. Je grösser der Gewinn, desto mehr Luft.
    const h = p.hoch / p.kaufPreis - 1, luft = x.stufen.findLast(([ab]) => h >= ab)[1];
    p.stopKurs = Math.max(p.stopKurs || 0, p.hoch * (1 - luft));
    if (p.preis <= p.stopKurs) return g > 0 ? 'Gewinn gesichert' : 'Stop';
    if (x.flau && t - p.seit >= x.flau[0] * MIN && h < x.flau[1]) return 'kein Pump';
  }
  if (x.ziel && g >= x.ziel) return 'Ziel erreicht';
  if (x.nachAb && p.hoch / p.kaufPreis - 1 >= x.nachAb && p.preis <= p.hoch * (1 - x.nach)) return 'Gewinn gesichert';
  if (K && x.regel?.(K, p)) return 'Signal weg';
  if (t - p.seit >= x.max * MIN) return 'Zeit abgelaufen';
  return null;
}
// Bleibt ein Kurs 10 Minuten unglaubwürdig, wird der Trade annulliert: Einsatz zurück, zählt nicht.
function zweifel(k, p, t) {
  p.zweifelSeit ??= t;
  if (t - p.zweifelSeit >= R.WEG) { k.bar += p.einsatz; k.pos = k.pos.filter((x) => x !== p); k.sperre[p.adr] = t + STD; k.annulliert = (k.annulliert || 0) + 1; }
}
function bestand(z, s, k, kurse, K, t, mem, zufall, verkauft, reihen) {
  for (const p of [...k.pos]) {
    const q = kurse.get(p.adr);
    if (kurse.zweifel?.has(p.adr)) { zweifel(k, p, t); continue; }
    if (!q) { if (kurse.gefragt?.has(p.adr) ?? true) { p.fehltSeit ??= t; if (t - p.fehltSeit >= R.WEG) verkauft.push([s.id, verkaufe(k, p, z.eurUsd, t, 'verschwunden')]); } continue; }
    delete p.fehltSeit;
    if (q.preis / p.preis > 5 && !q.geprueft) { zweifel(k, p, t); continue; }
    delete p.zweifelSeit;
    p.preis = q.preis; p.liq = q.liq; p.hoch = Math.max(p.hoch, q.preis);
    if (p.verkaufAb) {
      if (t < p.verkaufAb) continue;
      if (zufall() < R.FEHLSCHLAG) { p.verkaufAb = t + R.VERZUG; k.bar -= R.NETZ; k.kosten += R.NETZ; k.fehl = (k.fehl || 0) + R.NETZ; continue; }
      const tr = verkaufe(k, p, z.eurUsd, t, p.grund); verkauft.push([s.id, tr]);
      if (tr.grund === 'Stop' && !s.kontrolle && !s.folgt) mem.stops.push({ t, adr: p.adr });
      continue;
    }
    const g = ausstieg(s, p, K.get(p.adr), t);
    if (g) { p.grund = g; p.verkaufAb = t + R.VERZUG; }
  }
  for (const w of [...k.wart]) {
    const q = kurse.get(w.adr), raus = () => { k.wart = k.wart.filter((x) => x !== w); };
    if (reihen.get(w.adr)?.sperre > t || (q && !(q.preis / w.preis > 0.5 && q.preis / w.preis < 2))) { raus(); continue; } // nie zu einem unglaubwürdigen Kurs kaufen
    if (w.limit) { if (t > w.bis) raus(); else if (q && q.preis <= w.limit) { delete w.limit; w.ab = t + R.VERZUG; } continue; }
    if (t < w.ab) continue;
    if (!q) { if (t > w.ab + 30 * S) raus(); continue; }
    raus();
    if (!einsatz(k, z.eurUsd)) continue;
    if (zufall() < R.FEHLSCHLAG) { k.bar -= R.NETZ; k.kosten += R.NETZ; k.fehl = (k.fehl || 0) + R.NETZ; continue; }
    kaufe(k, w, q, z.eurUsd, t);
  }
  for (const a in k.sperre) if (k.sperre[a] <= t) delete k.sperre[a];
}
// kurse: Map adr → {preis, liq} der soeben abgefragten Coins. kurse.gefragt: Set der abgefragten Adressen.
export function schritt(z, liste, { kurse, coins, reihen, t, mem, zufall = Math.random }) {
  const K = new Map(), solR = reihen.get(SOL), sol = solR?.fein.length ? kennzahlen({ erstellt: 0, preis: 0, fdv: 0 }, solR, t) : null;
  for (const a of kurse.keys()) { const c = coins.get(a), r = reihen.get(a); if (c && r && a !== SOL) K.set(a, kennzahlen(c, r, t, sol)); }
  mem.signale = mem.signale.filter((x) => t - x.t <= MIN); mem.stops = mem.stops.filter((x) => t - x.t <= 5 * MIN);
  const gut = [...K.values()].filter((k) => brauchbar(k.c, t) && !(reihen.get(k.c.adr).sperre > t)), dt = mem.letzte ? Math.min(30 * S, t - mem.letzte) : 0; mem.letzte = t;
  const neu = [], verkauft = [];
  for (const s of liste) {
    const k = z.konten[s.id];
    bestand(z, s, k, kurse, K, t, mem, zufall, verkauft, reihen);
    let kand = gut.filter((x) => s.gruppen.some((g) => GRUPPEN[g](x.c, t)));
    if (s.kontrolle) kand = kand.length && zufall() < dt / (s.alle * MIN) ? [kand[Math.floor(zufall() * kand.length)]] : [];
    else kand = kand.filter((x) => s.ein(x, mem)).sort((a, b) => b.c.vol5 - a.c.vol5);
    if (!s.kontrolle && !s.folgt) for (const x of kand) neu.push({ t, adr: x.c.adr, s: s.id });
    if (t - k.letzter < R.KAUFPAUSE || !einsatz(k, z.eurUsd) || k.pos.length + k.wart.length >= R.MAX_POS) continue;
    const x = kand.find((x) => !(k.sperre[x.c.adr] > t) && ![...k.pos, ...k.wart].some((p) => p.adr === x.c.adr));
    if (!x) continue;
    const w = { adr: x.c.adr, c: { sym: x.c.sym, fdv: x.fdv, erstellt: x.c.erstellt }, preis: x.p, ab: t + R.VERZUG };
    if (s.limit) { w.limit = x.p * (1 - s.limit); w.bis = t + 2 * MIN; }
    k.wart.push(w); k.letzter = t;
  }
  mem.signale.push(...neu);
  return { brauchbar: gut.length, verkauft };
}
// ---------- Auswertung ----------
export function bilanz(k, eurUsd) {
  const g = k.gew, n = g.length, sum = g.reduce((a, x) => a + x, 0), m = n ? sum / n : 0, sd = n > 1 ? Math.sqrt(g.reduce((a, x) => a + (x - m) ** 2, 0) / (n - 1)) : 0;
  const h = Math.floor(n / 2), mi = (a) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0, wert = kontoWert(k, eurUsd);
  return { wert, n: k.n, quote: k.n ? k.sieg / k.n : 0, schnitt: m, t: sd > 0 ? m / (sd / Math.sqrt(n)) : 0, kosten: k.kosten, vorKosten: wert - R.START + k.kosten,
    ohneBeste3: mi([...g].sort((a, b) => b - a).slice(3)), haelfte1: mi(g.slice(0, h)), haelfte2: mi(g.slice(h)), offen: k.pos.length, annulliert: k.annulliert || 0, pleite: pleite(k) };
}
export function urteil(b) {
  if (b.pleite) return ['aufgebraucht', 'n'];
  if (b.n < 200) return ['zu früh', 'g'];
  if (b.wert <= R.START) return ['im Minus', 'n'];
  if (b.ohneBeste3 > 0 && b.haelfte1 > 0 && b.haelfte2 > 0 && b.t >= 3) return ['vielversprechend', 'p'];
  return ['im Plus, unsicher', 'g'];
}
