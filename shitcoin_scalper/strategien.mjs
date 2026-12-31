// 28 Strategien und 3 Zufalls-Kontrollen. aus: stop/ziel/nachAb/nach als Anteil, max in Minuten.
const S = 1000, MIN = 60 * S, STD = 60 * MIN;
const sprint = (k) => k.ret(30 * S) >= 0.02 && k.ret(MIN) >= 0.03 && k.ret(MIN) <= 0.25 && k.c.kaeufe >= k.c.verkaeufe * 1.2;
const kaufdruck = (k) => k.c.kv5 >= k.c.vv5 * 2 && k.c.netto >= 20 && k.c.ch5 <= 30 && k.ret(MIN) > 0;
const absturz = (k) => k.tief(3 * MIN) <= k.hoch(5 * MIN) * .85 && k.p >= k.tief(3 * MIN) * 1.03 && k.p <= k.hoch(5 * MIN) * .92;
const PUMP = { stop: .08, stufen: [[0, .1], [.3, .15], [1, .25]], flau: [10, .1], max: 360 };
const MARKEN = [1e5, 2.5e5, 5e5, 1e6, 2.5e6, 5e6, 1e7, 2.5e7];
const zwischen = (x, a, b) => x >= a && x <= b;
export const STRATEGIEN = [
  // Schwung
  { id: 'sprint', name: 'Sprint', art: 'Schwung', dauer: 'kurz', gruppen: ['jung'], text: 'Kauft, was in 60 Sekunden mindestens 3 % steigt. Die Strategie vom ersten Abend.',
    ein: sprint, aus: { stop: .07, ziel: .15, nachAb: .08, nach: .05, max: 5 } },
  { id: 'ausbruch', name: 'Ausbruch', art: 'Schwung', dauer: 'mittel', gruppen: ['jung', 'gross'], text: 'Kauft beim Sprung über das Hoch der letzten 15 Minuten, wenn das Volumen anzieht.',
    ein: (k) => k.p > k.hoch(15 * MIN, 20 * S) * 1.005 && k.c.vol5 * 12 > k.c.vol1h * 1.5, aus: { stop: .06, nachAb: .06, nach: .05, max: 20 } },
  { id: 'ema', name: 'Durchschnitte kreuzen', art: 'Schwung', dauer: 'mittel', gruppen: ['reif', 'gross'], text: 'Kauft, wenn der schnelle Durchschnitt (2 Min.) den langsamen (8 Min.) nach oben kreuzt, und verkauft beim Kreuzen nach unten.',
    ein: (k) => k.ema(12) > k.ema(48) * 1.002 && k.ema(12, 3) <= k.ema(48, 3) * 1.002, aus: { stop: .06, max: 30, regel: (k) => k.ema(12) < k.ema(48) * .998 } },
  { id: 'laeufer', name: 'Läufer laufen lassen', art: 'Schwung', dauer: 'lang', gruppen: ['jung'], text: 'Kauft starke Anstiege ohne festes Ziel, mit weitem Stop. Hofft auf den einen grossen Treffer.',
    ein: (k) => k.ret(MIN) >= .05 && k.ret(MIN) <= .4 && k.c.kaeufe >= k.c.verkaeufe * 1.2, aus: { stop: .15, nachAb: .2, nach: .2, max: 120 } },
  { id: 'stille', name: 'Stille vor dem Sturm', art: 'Schwung', dauer: 'mittel', gruppen: ['jung', 'gross'], text: 'Sucht Coins, die sich 10 Minuten kaum bewegen, und kauft den ersten Ausbruch nach oben.',
    ein: (k) => k.hoch(10 * MIN, 30 * S) / k.tief(10 * MIN, 30 * S) <= 1.04 && k.p > k.hoch(10 * MIN, 30 * S) * 1.015 && k.c.vol5 >= 3000, aus: { stop: .05, nachAb: .06, nach: .05, max: 20 } },
  { id: 'marke', name: 'Magische Marke', art: 'Schwung', dauer: 'mittel', gruppen: ['jung', 'gross'], text: 'Kauft, wenn der Marktwert eine runde Marke wie 500\'000 oder 1 Mio. $ überspringt.',
    ein: (k) => { const alt = k.hoch(5 * MIN, 30 * S) / k.p * k.fdv; return MARKEN.some((m) => alt < m && k.fdv >= m); }, aus: { stop: .07, nachAb: .08, nach: .06, max: 15 } },
  { id: 'happyhour', name: 'Happy Hour', art: 'Schwung', dauer: 'kurz', gruppen: ['jung'], text: 'Wie Sprint, aber nur von 14 bis 18 Uhr UTC (15 bis 19 Uhr Winterzeit), wenn die USA wach werden.',
    ein: (k) => zwischen(new Date(k.t).getUTCHours(), 14, 17) && sprint(k), aus: { stop: .07, ziel: .15, nachAb: .08, nach: .05, max: 5 } },
  // Rückprall
  { id: 'absturz', name: 'Absturz-Käufer', art: 'Rückprall', dauer: 'mittel', gruppen: ['jung', 'gross'], text: 'Kauft nach einem Sturz von mindestens 15 % in 5 Minuten, sobald der Kurs 3 % vom Tief hochkommt.',
    ein: absturz, aus: { stop: .1, ziel: .12, max: 10 } },
  { id: 'rsi', name: 'Überverkauft (RSI)', art: 'Rückprall', dauer: 'mittel', gruppen: ['jung', 'gross'], text: 'Kauft bei einem RSI unter 25, wenn der Kurs wieder dreht. Verkauft über 60.',
    ein: (k) => k.rsi() < 25 && k.ret(20 * S) > .005, aus: { stop: .08, max: 15, regel: (k) => k.rsi() > 60 } },
  { id: 'bollinger', name: 'Bollinger-Rückkehr', art: 'Rückprall', dauer: 'mittel', gruppen: ['jung', 'gross'], text: 'Kauft, wenn der Kurs unter das untere Band fällt und zurückkommt. Ziel ist die Mitte.',
    ein: (k) => { const b = k.band(); return b.breite >= .06 && k.tief(MIN) < b.unten && k.p > b.unten; }, aus: { stop: .08, max: 20, regel: (k) => k.p >= k.band().mitte } },
  { id: 'panik', name: 'Panik kaufen', art: 'Rückprall', dauer: 'mittel', gruppen: ['jung', 'gross'], text: 'Kauft, wenn doppelt so viel verkauft wie gekauft wird und der Kurs sich trotzdem fängt.',
    ein: (k) => k.c.vv5 >= k.c.kv5 * 2 && k.c.ch5 <= -10 && k.ret(30 * S) >= 0 && k.ret(MIN) >= -.01, aus: { stop: .1, ziel: .12, max: 15 } },
  { id: 'tieffall', name: 'Tiefer Fall', art: 'Rückprall', dauer: 'lang', gruppen: ['jung'], text: 'Kauft, was in 1 oder 6 Stunden die Hälfte verloren hat, und wartet bis zu 6 Stunden auf eine Verdopplung.',
    ein: (k) => (k.c.ch1h <= -50 || k.c.ch6h <= -50) && k.c.liq >= 15_000 && k.ret(MIN) > .01, aus: { stop: .35, ziel: 1, max: 360 } },
  { id: 'zweitechance', name: 'Zweite Chance', art: 'Rückprall', dauer: 'mittel', folgt: true, gruppen: ['jung', 'gross'], text: 'Kauft Coins, bei denen andere Strategien gerade ausgestoppt wurden, sobald sie sich um 3 % erholen.',
    ein: (k, m) => m.stops.some((x) => x.adr === k.c.adr && zwischen(k.t - x.t, 30 * S, 4 * MIN)) && k.p >= k.tief(3 * MIN) * 1.03, aus: { stop: .08, ziel: .12, max: 10 } },
  { id: 'geduld', name: 'Geduldiger Sprint', art: 'Rückprall', dauer: 'mittel', gruppen: ['jung'], limit: .04, text: 'Gleiches Signal wie Sprint, wartet aber bis zu 2 Minuten auf einen Rücksetzer von 4 %.',
    ein: sprint, aus: { stop: .07, ziel: .1, max: 10 } },
  // Käufer und Volumen
  { id: 'kaufdruck', name: 'Kaufdruck', art: 'Käufer', dauer: 'mittel', gruppen: ['jung', 'gross'], text: 'Kauft, wenn doppelt so viel gekauft wie verkauft wird und viele neue Käufer kommen.',
    ein: kaufdruck, aus: { stop: .08, ziel: .15, max: 10 } },
  { id: 'sammeln', name: 'Stilles Sammeln', art: 'Käufer', dauer: 'mittel', gruppen: ['jung', 'gross'], text: 'Viele neue Käufer, aber der Kurs steht noch still. Kauft vor der erwarteten Bewegung.',
    ein: (k) => k.c.netto >= 15 && Math.abs(k.c.ch5) <= 3 && k.c.kv5 > k.c.vv5 * 1.1, aus: { stop: .07, nachAb: .08, nach: .05, max: 30 } },
  { id: 'organisch', name: 'Echte Käufer', art: 'Käufer', dauer: 'mittel', gruppen: ['jung', 'gross'], text: 'Kauft nur, wenn Jupiter mindestens 30 % des Kaufvolumens als organisch einstuft, also nicht von Bots.',
    ein: (k) => k.c.orgVol >= k.c.kv5 * .3 && k.c.orgKaeufer >= 10 && k.c.ch5 > 0 && k.ret(MIN) > 0, aus: { stop: .1, ziel: .2, max: 30 } },
  { id: 'halter', name: 'Halter-Zuwachs', art: 'Käufer', dauer: 'mittel', gruppen: ['jung', 'gross'], text: 'Kauft, wenn die Zahl der Halter in 5 Minuten um 1 % wächst, der Kurs aber noch nicht.',
    ein: (k) => k.c.halter5 >= 1 && zwischen(k.c.ch5, -3, 8), aus: { stop: .1, nachAb: .1, nach: .07, max: 30 } },
  { id: 'volschock', name: 'Volumen-Schock', art: 'Käufer', dauer: 'kurz', gruppen: ['jung', 'gross'], text: 'Kauft, wenn das Volumen auf das Dreifache des Stundenschnitts springt und der Kurs leicht steigt.',
    ein: (k) => k.alter >= STD && k.c.vol1h > 0 && k.c.vol5 >= k.c.vol1h / 4 && zwischen(k.c.ch5, 2, 20) && k.ret(MIN) > 0, aus: { stop: .08, nachAb: .1, nach: .06, max: 10 } },
  // Auswahl und Markt
  { id: 'ueberlebt', name: 'Überlebende', art: 'Auswahl', dauer: 'lang', gruppen: ['reif'], text: 'Nur Coins, die 12 bis 72 Stunden überlebt haben, mit viel Liquidität. Hält bis zu 6 Stunden.',
    ein: (k) => zwischen(k.alter, 12 * STD, 72 * STD) && k.c.liq >= 5e4 && zwischen(k.c.ch1h, -10, 15) && k.ret(MIN) > 0, aus: { stop: .25, nachAb: .2, nach: .2, max: 360 } },
  { id: 'graduiert', name: 'Frisch an der Börse', art: 'Auswahl', dauer: 'lang', gruppen: ['jung'], text: 'Kauft 15 bis 60 Minuten nach dem Wechsel von Pump.fun an die Börse.',
    ein: (k) => k.c.graduiert > 0 && zwischen(k.t - k.c.graduiert, 15 * MIN, 60 * MIN) && k.c.liq >= 1e4 && k.ret(MIN) > 0, aus: { stop: .2, nachAb: .25, nach: .2, max: 60 } },
  { id: 'grosspull', name: 'Rücksetzer bei Grossen', art: 'Auswahl', dauer: 'mittel', gruppen: ['gross'], text: 'Kauft kleine Rücksetzer bei grossen Coins im Aufwärtstrend. Dort sind die Gebühren viel tiefer.',
    ein: (k) => k.c.ch1h >= 4 && k.p <= k.hoch(10 * MIN) * .98 && k.ret(30 * S) > .002, aus: { stop: .04, ziel: .05, max: 45 } },
  { id: 'spanne', name: 'Spanne bei Grossen', art: 'Auswahl', dauer: 'mittel', gruppen: ['gross'], text: 'Kauft grosse Coins am unteren Rand ihrer 30-Minuten-Spanne.',
    ein: (k) => { const h = k.hoch(30 * MIN), l = k.tief(30 * MIN); return zwischen(h / l, 1.03, 1.15) && k.p <= l + (h - l) * .15 && k.ret(30 * S) >= 0; }, aus: { stop: .03, ziel: .04, max: 60 } },
  { id: 'solnach', name: 'SOL-Nachzügler', art: 'Auswahl', dauer: 'mittel', gruppen: ['reif', 'gross'], text: 'Steigt SOL in 5 Minuten um 0,6 %, kauft er Coins, die noch nicht mitgezogen haben.',
    ein: (k) => k.sol?.ret(5 * MIN - 10 * S) >= .006 && zwischen(k.ret(5 * MIN - 10 * S), -.03, .005), aus: { stop: .04, ziel: .05, max: 20 } },
  { id: 'konsens', name: 'Konsens', art: 'Auswahl', dauer: 'mittel', folgt: true, gruppen: ['jung', 'gross'], text: 'Kauft nur, wenn mindestens 3 andere Strategien innert einer Minute denselben Coin wollen.',
    ein: (k, m) => new Set(m.signale.filter((x) => x.adr === k.c.adr).map((x) => x.s)).size >= 3, aus: { stop: .08, ziel: .2, nachAb: .1, nach: .06, max: 15 } },
  // Zwillinge: gleicher Einstieg, aber mitziehender Stop statt festem Ziel. folgt: zählt nicht als eigene Stimme beim Konsens.
  { id: 'sprint_zieh', name: 'Sprint mit Mitzieh-Stop', art: 'Pump', dauer: 'mittel', folgt: true, gruppen: ['jung'], text: 'Kauft wie Sprint, verkauft aber nie wegen eines Ziels. Der Stop steigt mit dem Kurs mit.', ein: sprint, aus: PUMP },
  { id: 'kaufdruck_zieh', name: 'Kaufdruck mit Mitzieh-Stop', art: 'Pump', dauer: 'mittel', folgt: true, gruppen: ['jung', 'gross'], text: 'Kauft wie Kaufdruck, aber der Stop steigt mit dem Kurs mit, statt bei +15 % zu verkaufen.', ein: kaufdruck, aus: PUMP },
  { id: 'absturz_zieh', name: 'Absturz mit Mitzieh-Stop', art: 'Pump', dauer: 'mittel', folgt: true, gruppen: ['jung', 'gross'], text: 'Kauft wie der Absturz-Käufer, aber der Stop steigt mit dem Kurs mit, statt bei +12 % zu verkaufen.', ein: absturz, aus: PUMP },
  // Kontrollen
  { id: 'z_kurz', name: 'Zufall kurz', art: 'Kontrolle', dauer: 'kurz', kontrolle: true, alle: 3, gruppen: ['jung'], text: 'Kauft etwa alle 3 Minuten irgendeinen Coin. Gleicher Ausstieg wie Sprint.', aus: { stop: .07, ziel: .15, nachAb: .08, nach: .05, max: 5 } },
  { id: 'z_mittel', name: 'Zufall mittel', art: 'Kontrolle', dauer: 'mittel', kontrolle: true, alle: 5, gruppen: ['jung', 'gross'], text: 'Kauft etwa alle 5 Minuten irgendeinen Coin und hält bis zu 20 Minuten.', aus: { stop: .08, ziel: .12, max: 20 } },
  { id: 'z_lang', name: 'Zufall lang', art: 'Kontrolle', dauer: 'lang', kontrolle: true, alle: 15, gruppen: ['jung'], text: 'Kauft etwa alle 15 Minuten irgendeinen Coin und hält bis zu 6 Stunden.', aus: { stop: .25, nachAb: .2, nach: .2, max: 360 } },
];
