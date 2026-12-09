// Hearts rules and computer players. Pure functions, no DOM or network,
// so the same file runs in the browser and in the Node tests.
//
// Cards are two-character strings: rank + suit, e.g. "QS", "TH", "2C".

export const RANKS = '23456789TJQKA';
export const SUITS = ['C', 'D', 'S', 'H']; // hand sort order (alternates black/red)
export const SUIT_SYMBOL = { C: '♣', D: '♦', S: '♠', H: '♥' };

export const rv = (c) => RANKS.indexOf(c[0]);
export const su = (c) => c[1];
export const isRed = (c) => su(c) === 'H' || su(c) === 'D';
export const label = (c) => (c[0] === 'T' ? '10' : c[0]) + SUIT_SYMBOL[su(c)];

// Cards taken out so the deck deals evenly.
export const REMOVED = { 3: ['2C'], 4: [], 5: ['2C', '2D'] };

// The lowest club in the deck leads the first trick: 2♣ with 4 players, 3♣ with 3 or 5.
export const leadCard = (n) => (REMOVED[n].includes('2C') ? '3C' : '2C');

export function buildDeck(n) {
  if (!REMOVED[n]) throw new Error(`Hearts needs 3, 4 or 5 players, not ${n}`);
  const out = [];
  for (const s of SUITS) for (const r of RANKS) if (!REMOVED[n].includes(r + s)) out.push(r + s);
  return out;
}

export function shuffle(a, rnd = Math.random) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function sortHand(h) {
  return [...h].sort((a, b) => SUITS.indexOf(su(a)) - SUITS.indexOf(su(b)) || rv(a) - rv(b));
}

export function deal(n, rnd = Math.random) {
  const d = shuffle(buildDeck(n), rnd);
  const per = d.length / n;
  return [...Array(n)].map((_, i) => sortHand(d.slice(i * per, (i + 1) * per)));
}

// Passing cycle, as seat offsets: pass to seat (p + offset) % n. 0 = hold (no pass).
const PASS_CYCLE = { 3: [1, 2, 0], 4: [1, 3, 2, 0], 5: [1, 4, 2, 3, 0] };
export const passOffset = (n, handNo) => PASS_CYCLE[n][(handNo - 1) % PASS_CYCLE[n].length];
export function passLabel(n, off) {
  if (off === 0) return 'No pass';
  if (off === 1) return 'Pass left';
  if (off === n - 1) return 'Pass right';
  if (n === 4) return 'Pass across';
  return off === 2 ? 'Pass 2 to the left' : 'Pass 2 to the right';
}

export const isPointCard = (c) => su(c) === 'H' || c === 'QS';
export const trickPoints = (cards) => cards.filter((c) => su(c) === 'H').length + (cards.includes('QS') ? 13 : 0);

// ctx: { trick: [{p, c}], firstTrick: bool, heartsBroken: bool, lead: card that opens the hand }
export function legalPlays(hand, { trick, firstTrick, heartsBroken, lead = '2C' }) {
  if (!trick.length) {
    if (firstTrick && hand.includes(lead)) return [lead];
    if (heartsBroken) return [...hand];
    const nonHearts = hand.filter((c) => su(c) !== 'H');
    return nonHearts.length ? nonHearts : [...hand];
  }
  const led = su(trick[0].c);
  const follow = hand.filter((c) => su(c) === led);
  if (follow.length) return follow;
  if (firstTrick) {
    // No points on the first trick, unless that's all you have.
    const safe = hand.filter((c) => !isPointCard(c));
    if (safe.length) return safe;
  }
  return [...hand];
}

export function trickWinner(trick) {
  const led = su(trick[0].c);
  let best = trick[0];
  for (const t of trick) if (su(t.c) === led && rv(t.c) > rv(best.c)) best = t;
  return best.p;
}

// Checked between tricks: can the rest of the hand be skipped without changing the score?
// hands: the cards everyone still holds; leader: who leads the next trick.
// Returns {by:-1} when no point cards are left (J♦ counts when it's on), {by:leader, cards}
// when the leader is sure to win every remaining trick, or null to keep playing.
// The leader keeps the lead as long as they win, and every card they hold beats every
// other card left in its suit, so whatever they lead wins.
export function quickFinish(hands, leader, cfg = {}) {
  const rest = hands.flat();
  if (!rest.length) return null;
  if (!rest.some((c) => isPointCard(c) || (cfg.jd && c === 'JD'))) return { by: -1 };
  const mine = hands[leader];
  const others = hands.filter((_, i) => i !== leader).flat();
  if (mine.every((c) => others.every((o) => su(o) !== su(c) || rv(o) < rv(c)))) return { by: leader, cards: [...mine] };
  return null;
}

// taken: array (per player) of the cards they won this hand.
// moonChoice: what the moon shooter picked, 'add' (everyone else +26) or 'sub' (shooter −26).
// Returns points per player for the hand, plus who shot the moon / took J♦.
export function scoreHand(taken, { jd = false, moonChoice = 'add' } = {}) {
  let pts = taken.map(trickPoints);
  const moon = pts.findIndex((x) => x === 26);
  if (moon >= 0) {
    pts = pts.map((_, i) => (moonChoice === 'sub' ? (i === moon ? -26 : 0) : (i === moon ? 0 : 26)));
  }
  let jdBy = -1;
  if (jd) {
    jdBy = taken.findIndex((cards) => cards.includes('JD'));
    if (jdBy >= 0) pts[jdBy] -= 10;
  }
  return { pts, moon, jdBy };
}

// New totals for each moon choice, so the shooter can see what they're picking.
export function moonOutcomes(totals, taken, cfg = {}) {
  const out = {};
  for (const choice of ['add', 'sub']) {
    const { pts } = scoreHand(taken, { ...cfg, moonChoice: choice });
    out[choice] = totals.map((t, i) => t + pts[i]);
  }
  return out;
}

// Computer's pick: never hand someone else the win; otherwise add 26 when leading
// (ends the game sooner) and take 26 off when behind (keeps the game going).
export function aiMoonChoice(outcomes, me, target) {
  const wins = (tot) => winners(tot).includes(me);
  const add = outcomes.add, sub = outcomes.sub;
  if (gameOver(add, target) && wins(add)) return 'add';
  if (gameOver(sub, target) && wins(sub)) return 'sub';
  if (gameOver(add, target)) return 'sub';
  if (gameOver(sub, target)) return 'add';
  return wins(add) ? 'add' : 'sub';
}

export const gameOver = (totals, target) => Math.max(...totals) >= target;
export function winners(totals) {
  const low = Math.min(...totals);
  return totals.map((t, i) => (t === low ? i : -1)).filter((i) => i >= 0);
}

/* ---------------- computer players ----------------
 *
 * Three levels:
 *   easy    Basic play with mistakes. Passes its worst-looking cards without much thought.
 *           Notices someone shooting the moon only late, and not always.
 *   medium  Solid basic play with the odd slip. Empties a one-card club or diamond suit when
 *           passing, otherwise sends high cards.
 *           Notices a moon attempt partway through. Shoots the moon only with a huge hand.
 *   expert  Thinks ahead: imagines possible deals of the unseen cards and plays each option out
 *           (see the end of this file). Passes like hard.
 *   hard    Tracks every card played and who is out of which suit. Passes with a plan
 *           (unprotected Q♠, high spades, voiding clubs or diamonds, then high cards).
 *           Spots a moon attempt early and stops it. Picks a game plan each hand from its cards.
 *
 * Hard game plans ("styles"), chosen fresh every hand from the dealt cards and never shown:
 *   moon       Aggressive. Goes for the moon when its hand gives it a real chance.
 *   cutthroat  Saves its points for whoever is winning the game.
 *   careful    Ducks everything and never tries the moon.
 */

export const LEVELS = ['easy', 'medium', 'hard', 'expert'];


const highest = (cs) => cs.reduce((a, b) => (rv(b) > rv(a) ? b : a));
const lowest = (cs) => cs.reduce((a, b) => (rv(b) < rv(a) ? b : a));
const ofSuit = (cs, s) => cs.filter((c) => su(c) === s);
const counts = (h) => { const c = { C: 0, D: 0, S: 0, H: 0 }; h.forEach((x) => c[su(x)]++); return c; };

// Hard computers pick a plan each hand from the cards they were dealt (before passing):
//   the computer with the best moon hand, if it's good enough, plays aggressively and goes for it;
//   one holding the Q♠ or lots of hearts saves its points for whoever is winning the game;
//   everyone else plays careful.
export function handStyles(hands, players, level) {
  const out = players.map(() => null);
  if (level !== 'hard') return out;
  const cpus = players.map((p, i) => (p.human ? -1 : i)).filter((i) => i >= 0);
  let best = -1, bestS = -1;
  for (const i of cpus) { const s = moonStrength(hands[i]); if (s > bestS) { bestS = s; best = i; } }
  for (const i of cpus) {
    const h = hands[i];
    if (i === best && bestS >= 20) out[i] = 'moon';
    else if (h.includes('QS') || ofSuit(h, 'H').length >= Math.ceil(h.length * 0.3)) out[i] = 'cutthroat';
    else out[i] = 'careful';
  }
  return out;
}

// How good a hand is for shooting the moon: high cards, plus long hearts at the top.
export function moonStrength(hand) {
  const honor = { A: 4, K: 3, Q: 2, J: 1 };
  let s = hand.reduce((t, c) => t + (honor[c[0]] || 0), 0);
  const h = ofSuit(hand, 'H');
  s += ['AH', 'KH', 'QH', 'JH'].filter((c) => hand.includes(c)).length * 2;
  if (h.length >= 5) s += h.length;
  // Fewer short-suit losers is better: count low cards in suits with no top card.
  for (const suit of SUITS) {
    const cs = ofSuit(hand, suit);
    if (cs.length && !cs.some((c) => rv(c) >= rv('QS'))) s -= cs.filter((c) => rv(c) < rv('TS')).length;
  }
  return Math.round((s * 13) / hand.length); // scale so 3- and 5-player hands compare to 13 cards
}

export function wantsMoon(hand, level, persona, slack = 0) {
  if (level === 'easy' || persona === 'careful') return false;
  const s = moonStrength(hand) + slack;
  if (persona === 'moon') return s >= 21 && (hand.includes('AH') || hand.includes('KH'));
  if (level === 'hard') return s >= 31 && hand.includes('AH');
  return s >= 34 && hand.includes('AH');
}

/* ----- passing ----- */

export function aiPass(hand, cfg = {}, { level = 'medium', persona = null, rnd = Math.random } = {}) {
  if (level === 'easy') return passEasy(hand, cfg, rnd);
  if (level === 'expert') level = 'hard';
  if (wantsMoon(hand, level, persona, 3)) return passForMoon(hand);
  return level === 'hard' ? passSmart(hand, cfg) : passMedium(hand, cfg);
}

// Easy: grabs three of its five scariest-looking cards.
function passEasy(hand, { jd = false }, rnd) {
  const danger = (c) => (c === 'QS' ? 100 : su(c) === 'H' ? 20 + rv(c) : (jd && c === 'JD') ? -50 : rv(c) + rnd() * 6);
  return shuffle([...hand].sort((a, b) => danger(b) - danger(a)).slice(0, 5), rnd).slice(0, 3);
}

// Medium: empties a club or diamond suit if it has just one card, then sends high cards.
function passMedium(hand, { jd = false }) {
  const c = counts(hand), spades = c.S;
  const picks = [];
  const add = (x) => { if (picks.length < 3 && hand.includes(x) && !picks.includes(x)) picks.push(x); };
  const minor = ['C', 'D'].filter((s) => c[s] === 1 && !(jd && s === 'D' && hand.includes('JD')))
    .sort((a, b) => c[a] - c[b])[0];
  if (minor) ofSuit(hand, minor).forEach(add);
  const danger = (x) => {
    if (x === 'QS') return spades >= 5 ? 20 : 100;
    if (x === 'AS' || x === 'KS') return spades >= 5 ? 10 : 80;
    if (jd && x === 'JD') return -50;
    if (su(x) === 'H') return 8 + rv(x);
    if (su(x) === 'S') return rv(x) - 6; // low spades protect against the Q♠
    if (jd && su(x) === 'D' && rv(x) > rv('JD')) return rv(x) - 6; // high diamonds catch the J♦
    return rv(x) + (rv(x) >= rv('QC') ? 6 : 0);
  };
  [...hand].sort((a, b) => danger(b) - danger(a)).forEach(add);
  return picks;
}

// Hard: unprotected Q♠ first, then the high spades that would catch it, then
// empty out clubs or diamonds so it can throw away whatever it likes when that suit is led,
// then high cards in its longest-odds suits. Keeps low spades and low cards.
function passSmart(hand, { jd = false }) {
  const c = counts(hand);
  const hasQ = hand.includes('QS');
  const picks = [];
  const add = (x) => { if (picks.length < 3 && hand.includes(x) && !picks.includes(x)) picks.push(x); };
  if (hasQ && c.S <= 3) add('QS');
  if (!hasQ && c.S <= 3) { add('AS'); add('KS'); }
  const room = 3 - picks.length;
  const maxRank = (s) => Math.max(...ofSuit(hand, s).map(rv));
  const voidable = ['C', 'D']
    .filter((s) => c[s] > 0 && c[s] <= room && !(jd && s === 'D' && hand.includes('JD')))
    .sort((a, b) => c[a] - c[b] || maxRank(b) - maxRank(a));
  if (voidable.length) ofSuit(hand, voidable[0]).forEach(add);
  const danger = (x) => {
    const r = rv(x), n = c[su(x)];
    if (x === 'QS') return hasQ && c.S >= 4 ? -20 : 100;
    if (x === 'AS' || x === 'KS') return hasQ ? -5 : c.S <= 3 ? 90 : 25;
    if (su(x) === 'S') return -30 + r; // keep low spades as Q♠ protection
    if (jd && x === 'JD') return -60;
    let d = r + (r >= rv('QC') ? 10 : 0);
    if (su(x) === 'H') d += r >= rv('JH') ? 6 : -8;
    if (n <= 2) d += 6; // short suit: closer to a void
    if (jd && su(x) === 'D' && r > rv('JD')) d -= 14; // high diamonds catch the J♦
    return d;
  };
  [...hand].sort((a, b) => danger(b) - danger(a)).forEach(add);
  return picks;
}

// Going for the moon: keep the high cards, pass the low ones (low hearts lose heart tricks).
function passForMoon(hand) {
  const keep = (x) => x === 'QS' || rv(x) >= rv('QC');
  const pool = hand.filter((x) => !keep(x));
  const c = counts(hand);
  return (pool.length >= 3 ? pool : [...hand])
    .sort((a, b) => rv(a) - rv(b) || c[su(a)] - c[su(b)]).slice(0, 3);
}

/* ----- playing ----- */

// Who looks like they're shooting the moon. -1 if nobody (or nobody noticed yet).
// One player has taken every point so far; how many points it takes to notice depends on level.
export function moonThreat(ctx, level = 'medium', rnd = Math.random) {
  const pts = ctx.handPts;
  if (!pts) return -1;
  const holders = pts.map((x, i) => (x > 0 ? i : -1)).filter((i) => i >= 0);
  if (holders.length !== 1) return -1;
  const p = holders[0];
  const need = { hard: 5, medium: 8, easy: 16 }[level] ?? 11;
  if (pts[p] < need) return -1;
  if (level === 'easy' && rnd() < 0.4) return -1;
  return p;
}

// ctx: legalPlays ctx plus { n, me, handPts, played, voids, totals, level, persona, plan, rnd }
export function aiPlay(hand, ctx, cfg = {}) {
  const legal = legalPlays(hand, ctx);
  if (legal.length === 1) return legal[0];
  const level = ctx.level || 'medium';
  const rnd = ctx.rnd || Math.random;
  if (level === 'expert') {
    const s = createExpertSearch(hand, ctx, cfg, rnd);
    s.step(ctx.samples || 60);
    return s.best();
  }
  const slip = { easy: 0.3, medium: 0.08 }[level] || 0; // chance of an off-the-cuff play
  if (rnd() < slip) {
    // Medium's slips are small ones: never the J♦ or its top heart.
    let pool = legal;
    if (level === 'medium') {
      const hearts = ofSuit(hand, 'H');
      const top = hearts.length ? highest(hearts) : null;
      pool = legal.filter((c) => c !== 'JD' && c !== top);
      if (!pool.length) pool = legal;
    }
    return pool[Math.floor(rnd() * pool.length)];
  }

  const threat = moonThreat(ctx, level, rnd);
  if (threat >= 0 && threat !== ctx.me) {
    const c = stopMoon(legal, ctx, threat);
    if (c) return c;
  }
  if (ctx.plan === 'moon' && moonAlive(ctx)) return shootPlay(hand, legal, ctx);
  return level === 'hard' ? smartPlay(hand, legal, ctx, cfg) : basicPlay(hand, legal, ctx, cfg);
}

// Is a moon still possible? Only while at most one player has taken points.
const moonPossible = (ctx) => (ctx.handPts || []).filter((x) => x > 0).length <= 1;

// Never give the J♦ away when another card will do.
const noJD = (cards, jd) => {
  if (!jd) return cards;
  const r = cards.filter((c) => c !== 'JD');
  return r.length ? r : cards;
};

// Diamonds trick with J♦ −10 on: grab a cheap J♦ from someone else, or win with your own
// when it's safe. Returns a card, or null when there's nothing special to do.
function jdMove(hand, legal, ctx, jd) {
  if (!jd || !ctx.trick.length) return null;
  const { led, winCard, last, cards } = trickState(ctx);
  if (led !== 'D' || su(legal[0]) !== 'D') return null;
  const pts = trickPoints(cards);
  if (pts >= 10) return null; // the −10 wouldn't cover the points
  const played = new Set(ctx.played || []);
  const higherOut = (c) => RANKS.slice(rv(c) + 1).split('')
    .some((r) => !played.has(r + 'D') && !hand.includes(r + 'D') && !cards.includes(r + 'D'));
  const over = legal.filter((c) => rv(c) > rv(winCard));
  if (cards.includes('JD') && over.length) {
    if (last) return lowest(over);
    const sure = over.filter((c) => !higherOut(c));
    if (sure.length) return lowest(sure);
  }
  if (over.includes('JD') && (last || !higherOut('JD'))) return 'JD';
  return null;
}

// Which heart to throw away when out of the suit led, or null to throw something else.
// Early in the hand, while a moon is still possible, the top heart is kept as a stopper.
function heartToDump(hand, hearts, ctx, earlyCards) {
  if (!hearts.length) return null;
  const top = highest(hearts);
  if (rv(top) >= rv('QH') && moonPossible(ctx) && hand.length > earlyCards) {
    const rest = hearts.filter((x) => x !== top);
    return rest.length ? highest(rest) : null;
  }
  return top;
}

const moonAlive = (ctx) => !ctx.handPts || ctx.handPts.every((x, i) => i === ctx.me || x === 0);

function trickState(ctx) {
  const { trick, n } = ctx;
  const w = trickWinner(trick);
  return { led: su(trick[0].c), winP: w, winCard: trick.find((t) => t.p === w).c,
    last: trick.length === n - 1, cards: trick.map((t) => t.c) };
}

// Someone is running away with every point: take one yourself, or hand one to someone else.
function stopMoon(legal, ctx, t) {
  const { trick } = ctx;
  if (!trick.length) {
    const hearts = ofSuit(legal, 'H');
    return hearts.length ? highest(hearts) : null; // a high heart may win and take a point
  }
  const { led, winP, winCard, cards } = trickState(ctx);
  const tPlayed = trick.some((x) => x.p === t);
  const pts = trickPoints(cards);
  if (su(legal[0]) === led) {
    const over = legal.filter((c) => rv(c) > rv(winCard));
    if (winP === t && over.length && (pts > 0 || led === 'H')) return lowest(over);
    if (!tPlayed && (pts > 0 || led === 'H') && over.length) return highest(legal);
    return null;
  }
  // Out of the suit led.
  const nonPoints = noJD(legal.filter((c) => !isPointCard(c)), true);
  if (winP === t || !tPlayed) return nonPoints.length ? highest(nonPoints) : null; // don't feed the shooter
  const hearts = ofSuit(legal, 'H');
  if (hearts.length) return lowest(hearts); // give the trick winner a point; keep high hearts as stoppers
  return legal.includes('QS') ? 'QS' : null;
}

// Trying to take every point: lead winners, win every trick with points, never give points away.
function shootPlay(hand, legal, ctx) {
  const seen = new Set([...(ctx.played || []), ...hand]);
  const boss = (c) => RANKS.slice(rv(c) + 1).split('').every((r) => seen.has(r + su(c)));
  if (!ctx.trick.length) {
    const bosses = legal.filter(boss);
    if (bosses.length) {
      const nonHearts = bosses.filter((c) => su(c) !== 'H');
      return highest(nonHearts.length ? nonHearts : bosses);
    }
    return highest(legal);
  }
  const { led, winCard, last } = trickState(ctx);
  if (su(legal[0]) === led) {
    const over = legal.filter((c) => rv(c) > rv(winCard));
    if (over.length) return last ? lowest(over) : highest(over);
    return lowest(legal);
  }
  const nonPoints = noJD(legal.filter((c) => !isPointCard(c)), true);
  return lowest(nonPoints.length ? nonPoints : legal);
}

// Medium (and the base of easy): sensible, no card memory.
function basicPlay(hand, legal, ctx, { jd = false }) {
  if (!ctx.trick.length) {
    const safe = legal.filter((c) => !(su(c) === 'S' && rv(c) >= rv('QS')) && !(jd && c === 'JD'));
    const pool = safe.length ? safe : legal;
    const nonHearts = pool.filter((c) => su(c) !== 'H');
    return lowest(nonHearts.length ? nonHearts : pool);
  }
  const { led, winCard, last, cards } = trickState(ctx);
  if (su(legal[0]) === led) {
    if (led === 'S' && legal.includes('QS') && (cards.includes('KS') || cards.includes('AS'))) return 'QS';
    const j = jdMove(hand, legal, ctx, jd);
    if (j) return j;
    const options = noJD(legal, jd);
    const under = options.filter((c) => rv(c) < rv(winCard));
    if (under.length) return highest(under);
    const noQ = options.filter((c) => c !== 'QS');
    const pool = noQ.length ? noQ : options;
    return last ? highest(pool) : lowest(pool);
  }
  for (const c of ['QS', 'AS', 'KS']) if (legal.includes(c)) return c;
  const hearts = ofSuit(legal, 'H');
  // Medium hangs on to its top heart for the first few tricks while a moon is possible.
  const h = heartToDump(hand, hearts, ctx, 5);
  if (h) return h;
  const rest = noJD(legal.filter((c) => su(c) !== 'H'), jd);
  return rest.length ? highest(rest) : highest(noJD(legal, jd));
}

// Hard: remembers what's been played and who is out of which suit.
function smartPlay(hand, legal, ctx, { jd = false }) {
  const played = new Set(ctx.played || []);
  const qOut = !played.has('QS') && !hand.includes('QS'); // Q♠ is still in someone else's hand
  const voids = ctx.voids || [];
  const others = [...Array(ctx.n).keys()].filter((i) => i !== ctx.me);
  const someoneVoid = (s) => others.some((i) => (voids[i] || []).includes(s));
  const totals = ctx.totals || [];
  const leader = totals.length ? others.reduce((a, b) => (totals[b] < totals[a] ? b : a)) : -1;

  if (!ctx.trick.length) {
    let pool = legal.filter((c) => !(jd && c === 'JD'));
    if (!pool.length) pool = legal;
    // The moon shooter plays aggressively early: cashes high clubs and diamonds to take control.
    if (ctx.persona === 'moon' && played.size < ctx.n * 3) {
      const big = pool.filter((c) => (su(c) === 'C' || su(c) === 'D') && rv(c) >= rv('QC') && !someoneVoid(su(c)));
      if (big.length) return highest(big);
    }
    // Holding no high spades while the Q♠ is out: lead spades to flush it out.
    const sp = ofSuit(pool, 'S');
    if (qOut && sp.length && !hand.some((c) => ['AS', 'KS'].includes(c))) return highest(sp);
    // Don't lead high spades into the Q♠, and avoid suits someone is out of (they'd dump points on you).
    const safe = pool.filter((c) => !(su(c) === 'S' && rv(c) >= rv('QS') && (qOut || hand.includes('QS'))));
    const quiet = safe.filter((c) => !someoneVoid(su(c)) && su(c) !== 'H');
    const nonHearts = safe.filter((c) => su(c) !== 'H');
    const choice = quiet.length ? quiet : nonHearts.length ? nonHearts : safe.length ? safe : pool;
    // Prefer the lowest card, from the shortest suit on a tie (to make a void sooner).
    const c = counts(hand);
    return choice.reduce((a, b) => (rv(b) < rv(a) || (rv(b) === rv(a) && c[su(b)] < c[su(a)]) ? b : a));
  }

  const { led, winP, winCard, last, cards } = trickState(ctx);
  const pts = trickPoints(cards);
  if (su(legal[0]) === led) {
    if (led === 'S' && legal.includes('QS') && (cards.includes('KS') || cards.includes('AS'))) return 'QS';
    const j = jdMove(hand, legal, ctx, jd);
    if (j) return j;
    const options = noJD(legal, jd);
    const under = options.filter((c) => rv(c) < rv(winCard));
    if (under.length) return highest(under);
    const noQ = options.filter((c) => c !== 'QS');
    const pool = noQ.length ? noQ : options;
    // Has to win: if it's last and there are no points, win with the highest card to get rid of it.
    if (last && pts === 0) {
      const notHighSpade = pool.filter((c) => !(su(c) === 'S' && qOut && rv(c) > rv('QS')));
      return highest(notHighSpade.length ? notHighSpade : pool);
    }
    return lowest(pool);
  }
  // Out of the suit: get rid of the most dangerous card. Cutthroats save points for the game leader.
  const cutthroat = ctx.persona === 'cutthroat';
  const toLeader = winP === leader || ctx.trick.every((t) => t.p !== leader);
  if (legal.includes('QS') && (!cutthroat || toLeader || legal.length <= 3)) return 'QS';
  for (const c of ['AS', 'KS']) if (legal.includes(c) && (qOut || legal.includes('QS'))) return c;
  const hearts = ofSuit(legal, 'H');
  // Keep the top heart for the first part of the hand while a moon is still possible.
  if (!cutthroat || toLeader) {
    const h = heartToDump(hand, hearts, ctx, 4);
    if (h) return h;
  }
  const c = counts(hand);
  const rest = noJD(legal.filter((x) => !isPointCard(x)), jd).filter((x) => !(jd && x === 'JD'));
  if (rest.length) {
    // Throw the highest card from the shortest suit, to empty it out.
    return rest.reduce((a, b) => (c[su(b)] < c[su(a)] || (c[su(b)] === c[su(a)] && rv(b) > rv(a)) ? b : a));
  }
  const left = noJD(legal, jd);
  const lowHearts = hearts.length > 1 ? hearts.filter((x) => x !== highest(hearts)) : [];
  if (lowHearts.length && moonPossible(ctx)) return highest(lowHearts);
  return hearts.length ? highest(hearts) : highest(left);
}

/* ----- expert: look-ahead search -----
 *
 * Before each card, the Expert imagines many ways the unseen cards could be split among the
 * other players, using only deals that fit what it knows: who has shown out of which suit,
 * the cards it passed (which the receiver still holds unless they've been played), and how many
 * cards each player has left. In every imagined deal it plays each of its legal cards, plays the
 * rest of the hand out with the Hard player's habits, and scores the result. It plays the card
 * with the best average. No peeking: it never looks at anyone's real hand.
 *
 * Passing uses the Hard player's plan.
 */

const NO_SLIP = () => 1;

// The Hard player without mistakes, used to play out the imagined hands quickly.
function rolloutPlay(hand, ctx, cfg) {
  const legal = legalPlays(hand, ctx);
  if (legal.length === 1) return legal[0];
  const threat = moonThreat(ctx, 'hard', NO_SLIP);
  if (threat >= 0 && threat !== ctx.me) {
    const c = stopMoon(legal, ctx, threat);
    if (c) return c;
  }
  if (ctx.plan === 'moon' && moonAlive(ctx)) return shootPlay(hand, legal, ctx);
  return smartPlay(hand, legal, ctx, cfg);
}

// One way the unseen cards could be held, consistent with what this player knows.
export function sampleDeal({ unseen, counts, voids, known, me, n }, rnd = Math.random) {
  const others = [...Array(n).keys()].filter((j) => j !== me);
  for (let attempt = 0; attempt < 40; attempt++) {
    const useVoids = attempt < 30; // give up on void info only if the deal is impossible
    const hands = [...Array(n)].map(() => []);
    const cap = [...counts];
    cap[me] = 0;
    const taken = new Set();
    for (const [j, cards] of Object.entries(known || {})) {
      for (const c of cards) if (unseen.includes(c) && cap[j] > 0) { hands[j].push(c); cap[j]--; taken.add(c); }
    }
    const canHold = (j, c) => cap[j] > 0 && !(useVoids && (voids[j] || []).includes(su(c)));
    const rest = shuffle(unseen.filter((c) => !taken.has(c)), rnd)
      .sort((a, b) => others.filter((j) => canHold(j, a)).length - others.filter((j) => canHold(j, b)).length);
    let ok = true;
    for (const c of rest) {
      const js = others.filter((j) => canHold(j, c));
      if (!js.length) { ok = false; break; }
      // Pick a player in proportion to how many cards they still need.
      let r = rnd() * js.reduce((t, j) => t + cap[j], 0);
      let pick = js[js.length - 1];
      for (const j of js) { r -= cap[j]; if (r < 0) { pick = j; break; } }
      hands[pick].push(c);
      cap[pick]--;
    }
    if (ok) return hands;
  }
  return null;
}

// Plays a hand to the end from the given position. Returns each player's points for the hand.
function playOut(st, cfg) {
  const { n, lead, plans } = st;
  const hands = st.hands.map((h) => [...h]);
  const voids = st.voids.map((v) => [...(v || [])]);
  const pts = [...st.pts];
  const played = [...st.played];
  let { trick, heartsBroken, trickNo, turn, jdBy } = st;
  trick = [...trick];
  for (;;) {
    if (trick.length === n) {
      const w = trickWinner(trick);
      const cards = trick.map((t) => t.c);
      pts[w] += trickPoints(cards);
      if (cards.includes('JD')) jdBy = w;
      trick = []; trickNo++; turn = w;
      if (!hands[w].length) break;
      continue;
    }
    const p = turn;
    const ctx = { trick, firstTrick: trickNo === 0, heartsBroken, n, lead, me: p, handPts: pts,
      played, voids, totals: st.totals, level: 'hard', plan: plans[p] };
    const c = rolloutPlay(hands[p], ctx, cfg);
    if (trick.length && su(c) !== su(trick[0].c) && !voids[p].includes(su(trick[0].c))) voids[p].push(su(trick[0].c));
    hands[p] = hands[p].filter((x) => x !== c);
    trick.push({ p, c });
    played.push(c);
    if (su(c) === 'H') heartsBroken = true;
    turn = (p + 1) % n;
  }
  const moon = pts.findIndex((x) => x === 26);
  const out = moon >= 0 ? pts.map((_, i) => (i === moon ? 0 : 26)) : pts;
  if (cfg.jd && jdBy >= 0) out[jdBy] -= 10;
  return out;
}

// ctx: the usual play ctx, plus counts (cards left per player), known ({player: cards I passed them}),
// and jdBy (who has taken the J♦ so far, or -1).
// Cards the Expert won't even consider: giving the J♦ away when something else would do, and
// throwing away its top heart early while a moon is still possible.
function expertCandidates(hand, legal, ctx, jd) {
  let out = legal;
  const j = jdMove(hand, legal, ctx, jd);
  if (j) return [j];
  if (jd && legal.includes('JD')) out = noJD(out, true);
  if (ctx.trick.length && su(out[0]) !== su(ctx.trick[0].c)) {
    const hearts = ofSuit(out, 'H');
    const top = hearts.length ? highest(hearts) : null;
    if (top && rv(top) >= rv('QH') && moonPossible(ctx) && hand.length > 4 && out.some((c) => c !== top)) {
      out = out.filter((c) => c !== top);
    }
  }
  return out.length ? out : legal;
}

export function createExpertSearch(hand, ctx, cfg = {}, rnd = Math.random) {
  const legal = expertCandidates(hand, legalPlays(hand, ctx), ctx, cfg.jd);
  const { n, me } = ctx;
  const seen = new Set([...hand, ...(ctx.played || [])]);
  const unseen = buildDeck(n).filter((c) => !seen.has(c));
  const counts = ctx.counts || [...Array(n)].map((_, j) => (j === me ? hand.length : 0));
  const voids = ctx.voids || [];
  const known = {};
  for (const [j, cards] of Object.entries(ctx.known || {})) known[j] = cards.filter((c) => unseen.includes(c));
  const scores = legal.map(() => 0);
  let samples = 0;
  const myPlan = ctx.plan || (wantsMoon(hand, 'hard', null) ? 'moon' : null);
  // If one other player has every point so far, picture them going for the moon.
  const hp = ctx.handPts || [];
  const holders = hp.map((x, j) => (x > 0 ? j : -1)).filter((j) => j >= 0);
  const suspect = holders.length === 1 && holders[0] !== me && hp[holders[0]] >= 3 ? holders[0] : -1;
  const base = { n, lead: ctx.lead || '2C', totals: ctx.totals || Array(n).fill(0),
    pts: ctx.handPts || Array(n).fill(0), jdBy: ctx.jdBy ?? -1, trickNo: ctx.firstTrick ? 0 : 1 };
  return {
    legal,
    get samples() { return samples; },
    step(k = 1) {
      if (legal.length === 1) return;
      for (let i = 0; i < k; i++) {
        const deal = sampleDeal({ unseen, counts, voids, known, me, n }, rnd);
        if (!deal) return;
        deal[me] = hand;
        const plans = deal.map((h, j) => (j === me ? myPlan : j === suspect || wantsMoon(h, 'hard', null) ? 'moon' : null));
        legal.forEach((c, ci) => {
          const v = voids.map((x) => [...(x || [])]);
          if (ctx.trick.length && su(c) !== su(ctx.trick[0].c)) v[me] = [...(v[me] || []), su(ctx.trick[0].c)];
          const pts = playOut({ ...base, plans, voids: v,
            hands: deal.map((h, j) => (j === me ? h.filter((x) => x !== c) : h)),
            trick: [...ctx.trick, { p: me, c }], played: [...(ctx.played || []), c],
            heartsBroken: ctx.heartsBroken || su(c) === 'H', turn: (me + 1) % n }, cfg);
          const others = pts.reduce((t, x, j) => (j === me ? t : t + x), 0) / (n - 1);
          scores[ci] += others - pts[me]; // higher is better: fewer points than the others
        });
        samples++;
      }
    },
    best() {
      let bi = 0;
      for (let i = 1; i < legal.length; i++) if (scores[i] > scores[bi]) bi = i;
      return legal[bi];
    },
    scores() { return legal.map((c, i) => [c, samples ? scores[i] / samples : 0]); },
  };
}
