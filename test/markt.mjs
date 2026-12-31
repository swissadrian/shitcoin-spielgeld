// Künstlicher, fairer Markt: Kurse ohne jeden Vorteil (Martingal) mit wechselnder Hektik und Sprüngen. Kennzahlen wie bei Jupiter.
import { leseCoin, neueReihe, merke, SOL } from '../shitcoin_scalper/logik.mjs';
export function markt({ seed = 1, coins: anzahl = 60, start }) {
  let s = seed; const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647, g = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.283185 * rnd());
  const M = { t: start, rnd, coins: new Map(), reihen: new Map([[SOL, neueReihe()]]), kurse: new Map(), roh: [] }; let sol = 100, i = 0, nr = 0;
  const neu = () => { const art = nr % 5, alter = art === 0 ? 0.1 + rnd() : art < 3 ? rnd() * 60 : 300, fdv = art === 4 ? 6e6 + rnd() * 4e7 : 5e4 * Math.exp(rnd() * 4);
    return { id: 'Coin' + String(nr++).padStart(39, '1'), p: 1, fdv0: fdv, liq: art === 4 ? 3e5 + rnd() * 1e6 : 6e3 + rnd() * 9e4, er: M.t - alter * 3.6e6, gr: art === 0 ? M.t - alter * 3e6 : 0, art, h: [], hektik: 1, tod: M.t + (2 + rnd() * 20) * 3.6e6 }; };
  for (let n = 0; n < anzahl; n++) M.roh.push(neu());
  M.stat = (c) => { const ch = (n) => { const a = c.h[Math.max(0, c.h.length - n)]; return a ? (c.p / a - 1) * 100 : 0; }, kv = 1e3 + rnd() * 2e4 * c.hektik, vv = kv * Math.exp(g() * .6), nk = Math.ceil(kv / 60), nv = Math.ceil(vv / 60);
    return { id: c.id, symbol: 'TEST' + Number(c.id.slice(4).replace(/^1+/, '') || 1), usdPrice: c.p, liquidity: c.liq, fdv: c.fdv0 * c.p, firstPool: { createdAt: new Date(c.er).toISOString() }, graduatedAt: c.gr ? new Date(c.gr).toISOString() : null,
      audit: { mintAuthorityDisabled: true, freezeAuthorityDisabled: true, topHoldersPercentage: 15 }, stats5m: { priceChange: ch(5), holderChange: g(), buyVolume: kv, sellVolume: vv, numBuys: nk, numSells: nv, numTraders: 40, numNetBuyers: Math.round(g() * 25), buyOrganicVolume: kv * rnd() * .6, numOrganicBuyers: Math.round(rnd() * 30) },
      stats1h: { priceChange: ch(60), buyVolume: 6e4, sellVolume: 6e4 }, stats6h: { priceChange: ch(360) } }; };
  M.tick = (ms) => { M.t += ms; i++; const w = Math.sqrt(ms / 6e4); M.kurse = new Map();
    const zs = .003 * w; sol *= Math.exp(zs * g() - zs * zs / 2); M.kurse.set(SOL, { preis: sol, liq: 1e9 }); merke(M.reihen.get(SOL), M.t, sol);
    M.roh.forEach((c, n) => {
      if (M.t > c.tod && !M.gehalten?.has(c.id)) { M.coins.delete(c.id); M.reihen.delete(c.id); c = M.roh[n] = neu(); }
      if (rnd() < .002) c.hektik = Math.min(3, Math.exp(g() * .8)); const v = (c.art === 4 ? .006 : .025) * w * c.hektik; c.p *= Math.exp(v * g() - v * v / 2);
      if (rnd() < 2e-5 * ms / 1000) c.p *= rnd() < .5 ? 1.25 : .75; // seltene Sprünge, im Mittel null
      if (i % Math.round(6e4 / ms) === 0) { c.h.push(c.p); if (c.h.length > 361) c.h.shift(); }
      if (!M.reihen.has(c.id)) M.reihen.set(c.id, neueReihe()); merke(M.reihen.get(c.id), M.t, c.p); M.kurse.set(c.id, { preis: c.p, liq: c.liq });
      if (i % 8 === n % 8 || !M.coins.has(c.id)) M.coins.set(c.id, leseCoin(M.stat(c)));
    }); };
  return M;
}
