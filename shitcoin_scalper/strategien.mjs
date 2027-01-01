// Runde 2: Absturz-Käufer mit drei Ausstiegen, dazu 3 Zufalls-Kontrollen. Anteile als Dezimalzahl, max, anlauf und flau in Minuten.
const S = 1000, MIN = 60 * S;
const absturz = (k) => k.tief(3 * MIN) <= k.hoch(5 * MIN) * .85 && k.p >= k.tief(3 * MIN) * 1.03 && k.p <= k.hoch(5 * MIN) * .92;
const ALT = { stop: .08, stufen: [[0, .1], [.3, .15], [1, .25]], flau: [10, .1], max: 360 };
const NEU = { anlauf: 1.5, notstop: .4, stop: .4, stufen: [[0, .1]], max: 180 };
const ZWISCHEN = { anlauf: 1.5, notstop: .2, stop: .2, stufen: [[0, .1], [.5, .15]], max: 180 };
const alle = ['jung', 'gross'], ab = ['ab100k'];
const s = (id, name, gruppen, aus, gegen, text) => ({ id, name, art: 'Absturz', gruppen, gegen, text, ein: absturz, aus });
const EIN = 'Kauft nach einem Sturz von mindestens 15 %, sobald der Kurs 3 % vom Tief hochkommt. ', NUR = 'Nur Coins ab 100\'000 $ Marktwert, dort sind die Kosten tiefer. ';
export const STRATEGIEN = [
  s('alt', 'Bisheriger Stop', alle, ALT, 'z_mittel', EIN + 'Stop wie in Runde 1.'),
  s('neu', 'Neuer Stop', alle, NEU, 'z_neu', EIN + 'Lässt dem Coin 90 Sekunden Luft und zieht den Stop danach 10 % unter dem Höchststand nach.'),
  s('zwischen', 'Zwischenform', alle, ZWISCHEN, 'z_neu', EIN + 'Wie der neue Stop, aber mit engerem Notstop und mehr Luft ab +50 %.'),
  s('alt_100', 'Bisheriger Stop, ab 100k', ab, ALT, 'z_mittel', EIN + NUR + 'Stop wie in Runde 1.'),
  s('neu_100', 'Neuer Stop, ab 100k', ab, NEU, 'z_neu', EIN + NUR + 'Neuer Stop.'),
  s('zwischen_100', 'Zwischenform, ab 100k', ab, ZWISCHEN, 'z_neu', EIN + NUR + 'Zwischenform.'),
  { id: 'z_kurz', name: 'Zufall kurz', art: 'Kontrolle', kontrolle: true, alle: 3, gruppen: ['jung'], text: 'Kauft etwa alle 3 Minuten irgendeinen Coin und hält höchstens 5 Minuten.', aus: { stop: .07, ziel: .15, nachAb: .08, nach: .05, max: 5 } },
  { id: 'z_mittel', name: 'Zufall mittel', art: 'Kontrolle', kontrolle: true, alle: 5, gruppen: alle, text: 'Kauft etwa alle 5 Minuten irgendeinen Coin und hält bis zu 20 Minuten.', aus: { stop: .08, ziel: .12, max: 20 } },
  { id: 'z_neu', name: 'Zufall mit neuem Stop', art: 'Kontrolle', kontrolle: true, alle: 5, gruppen: alle, text: 'Kauft etwa alle 5 Minuten irgendeinen Coin, verkauft aber mit dem neuen Stop. Zeigt, ob der Stop oder der Einstieg den Unterschied macht.', aus: NEU },
];
