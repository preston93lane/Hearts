import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDeck, deal, leadCard, passOffset, passLabel, legalPlays, trickWinner, scoreHand,
  aiPass, aiPlay, quickFinish, trickPoints, winners, gameOver, moonOutcomes, aiMoonChoice,
} from '../rules.js';

test('deck sizes deal evenly for 3, 4 and 5 players', () => {
  assert.equal(buildDeck(3).length, 51);
  assert.ok(!buildDeck(3).includes('2C') && buildDeck(3).includes('2D'));
  assert.equal(buildDeck(4).length, 52);
  assert.equal(buildDeck(5).length, 50);
  assert.ok(!buildDeck(5).includes('2C') && !buildDeck(5).includes('2D') && buildDeck(5).includes('2S'));
  assert.deepEqual([3, 4, 5].map(leadCard), ['3C', '2C', '3C']);
  for (const n of [3, 4, 5]) {
    const hands = deal(n);
    assert.equal(new Set(hands.map((h) => h.length)).size, 1);
    assert.ok(hands.flat().includes(leadCard(n)) && hands.flat().includes('QS'));
  }
});

test('passing cycles', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map((h) => passLabel(4, passOffset(4, h))),
    ['Pass left', 'Pass right', 'Pass across', 'No pass', 'Pass left']);
  assert.deepEqual([1, 2, 3, 4].map((h) => passLabel(3, passOffset(3, h))),
    ['Pass left', 'Pass right', 'No pass', 'Pass left']);
  assert.equal(passOffset(5, 5), 0);
});

test('legal plays', () => {
  const t = (cs) => cs.map((c, p) => ({ p, c }));
  assert.deepEqual(legalPlays(['2C', '5H', 'QS'], { trick: [], firstTrick: true }), ['2C']);
  assert.deepEqual(legalPlays(['3C', '9C', '5H'], { trick: [], firstTrick: true, lead: '3C' }), ['3C']);
  // first trick, void in clubs: no hearts or Q♠
  assert.deepEqual(legalPlays(['5H', 'QS', '3D'], { trick: t(['2C']), firstTrick: true }), ['3D']);
  // ...unless that is all you have
  assert.deepEqual(legalPlays(['5H', 'QS'], { trick: t(['2C']), firstTrick: true }), ['5H', 'QS']);
  // can't lead hearts until broken
  assert.deepEqual(legalPlays(['5H', '3D'], { trick: [], heartsBroken: false }), ['3D']);
  assert.deepEqual(legalPlays(['5H', '3D'], { trick: [], heartsBroken: true }), ['5H', '3D']);
  assert.deepEqual(legalPlays(['5H', '6H'], { trick: [], heartsBroken: false }), ['5H', '6H']);
  // must follow suit
  assert.deepEqual(legalPlays(['5H', '3D', 'KD'], { trick: t(['4D']) }), ['3D', 'KD']);
});

test('trick winner is the highest card of the led suit', () => {
  assert.equal(trickWinner([{ p: 2, c: '4D' }, { p: 3, c: 'AS' }, { p: 0, c: 'KD' }, { p: 1, c: '9D' }]), 0);
});

test('scoring, moon, and jack of diamonds', () => {
  const H = (k) => 'AKQJT98765432'.slice(0, k).split('').map((r) => r + 'H');
  assert.deepEqual(scoreHand([[...H(5)], ['QS', ...H(13).slice(5)], [], []]).pts, [5, 21, 0, 0]);
  const moon = scoreHand([[...H(13), 'QS'], ['JD'], [], []], { jd: true });
  assert.deepEqual(moon.pts, [0, 16, 26, 26]);
  assert.equal(moon.moon, 0);
  assert.equal(moon.jdBy, 1);
  assert.deepEqual(scoreHand([[...H(13), 'QS', 'JD'], [], []], { jd: true }).pts, [-10, 26, 26]);
  // shooter can take 26 off their own score instead
  assert.deepEqual(scoreHand([[...H(13), 'QS'], ['JD'], [], []], { jd: true, moonChoice: 'sub' }).pts, [-26, -10, 0, 0]);
  assert.deepEqual(moonOutcomes([10, 20, 30], [[...H(13), 'QS'], [], []]), { add: [10, 46, 56], sub: [-16, 20, 30] });
  assert.deepEqual(scoreHand([['JD'], H(13), ['QS']], { jd: false }).pts, [0, 13, 13]);
});

test('computer moon choice', () => {
  // adding 26 would end the game with someone else winning: subtract instead
  assert.equal(aiMoonChoice({ add: [90, 110, 80], sub: [64, 84, 54] }, 0, 100), 'sub');
  // adding 26 ends the game and the shooter wins: add
  assert.equal(aiMoonChoice({ add: [40, 110, 105], sub: [14, 84, 79] }, 0, 100), 'add');
  // nobody near the end, shooter behind: subtract
  assert.equal(aiMoonChoice({ add: [60, 56, 46], sub: [34, 30, 20] }, 0, 100), 'sub');
});

test('winners and game over', () => {
  assert.deepEqual(winners([40, 101, 40, 77]), [0, 2]);
  assert.equal(gameOver([49, 12], 50), false);
  assert.equal(gameOver([50, 12], 50), true);
});

test('computer players only make legal moves, every hand scores correctly', () => {
  for (const n of [3, 4, 5]) {
    for (const jd of [false, true]) {
      for (let game = 0; game < 40; game++) {
        let hands = deal(n);
        // pass left
        const passes = hands.map((h) => aiPass(h, { jd }));
        passes.forEach((cs) => assert.equal(new Set(cs).size, 3));
        hands = hands.map((h, p) => [...h.filter((c) => !passes[p].includes(c)), ...passes[(p - 1 + n) % n]]);
        const taken = hands.map(() => []);
        let turn = hands.findIndex((h) => h.includes(leadCard(n)));
        let heartsBroken = false;
        for (let trickNo = 0; hands[0].length; trickNo++) {
          const trick = [];
          for (let k = 0; k < n; k++) {
            const p = (turn + k) % n;
            const ctx = { trick, firstTrick: trickNo === 0, heartsBroken, n, lead: leadCard(n) };
            const c = aiPlay(hands[p], ctx, { jd });
            assert.ok(legalPlays(hands[p], ctx).includes(c), `illegal ${c}`);
            hands[p] = hands[p].filter((x) => x !== c);
            trick.push({ p, c });
            if (c[1] === 'H') heartsBroken = true;
          }
          if (trickNo === 0) assert.equal(trick[0].c, leadCard(n));
          turn = trickWinner(trick);
          taken[turn].push(...trick.map((t) => t.c));
        }
        assert.equal(taken.flat().length, buildDeck(n).length);
        const { pts, moon, jdBy } = scoreHand(taken, { jd });
        const sum = pts.reduce((a, b) => a + b, 0) + (jdBy >= 0 ? 10 : 0);
        assert.equal(sum, moon >= 0 ? 26 * (n - 1) : 26);
        assert.equal(taken.map(trickPoints).reduce((a, b) => a + b, 0), 26);
      }
    }
  }
});

/* ---------------- computer levels ---------------- */
import { moonThreat, handStyles, wantsMoon, moonStrength, deal as dealCards } from '../rules.js';

test('hard passing empties a short club or diamond suit and keeps low spades', () => {
  const hand = ['4C', '9C', '3D', '6D', '8D', 'TD', '2S', '5S', '7S', '9S', '3H', '6H', '8H'];
  const p = aiPass(hand, {}, { level: 'hard' });
  assert.ok(p.includes('4C') && p.includes('9C'), `expected clubs voided, got ${p}`);
  assert.ok(!p.some((c) => c[1] === 'S'), 'low spades kept as Q♠ protection');
});

test('hard passes an unprotected Q♠ but keeps a protected one', () => {
  assert.ok(aiPass(['QS', '3S', '4C', '5C', '6C', '9D', 'TD', 'JD', 'KD', '2H', '4H', '7H', '9H'], {}, { level: 'hard' }).includes('QS'));
  assert.ok(!aiPass(['QS', '3S', '4S', '6S', '8S', '9D', 'TD', 'JD', 'KD', '2H', '4H', '7H', 'AC'], {}, { level: 'hard' }).includes('QS'));
});

test('every level passes 3 different cards from its own hand', () => {
  for (const level of ['easy', 'medium', 'hard']) {
    for (const persona of [null, 'moon', 'cutthroat', 'careful']) {
      for (let i = 0; i < 200; i++) {
        const h = dealCards(4)[0];
        const p = aiPass(h, { jd: i % 2 === 0 }, { level, persona });
        assert.equal(new Set(p).size, 3);
        assert.ok(p.every((c) => h.includes(c)));
      }
    }
  }
});

test('noticing a moon: hard first, easy last', () => {
  const ctx = { handPts: [0, 9, 0, 0] };
  assert.equal(moonThreat(ctx, 'hard'), 1);
  assert.equal(moonThreat(ctx, 'medium'), 1);
  assert.equal(moonThreat(ctx, 'easy', () => 0.9), -1);
  assert.equal(moonThreat({ handPts: [0, 6, 0, 0] }, 'medium'), -1);
  assert.equal(moonThreat({ handPts: [0, 6, 1, 0] }, 'hard'), -1); // someone else has a point: no moon possible
});

test('stopping a moon', () => {
  const base = { firstTrick: false, heartsBroken: true, n: 4, handPts: [0, 14, 0, 0], level: 'medium', rnd: () => 0.99 };
  // the shooter is winning a heart trick: beat it
  assert.equal(aiPlay(['KH', '3H', '4C'], { ...base, me: 2, trick: [{ p: 1, c: '9H' }] }), 'KH');
  // out of diamonds, someone other than the shooter is winning: hand them a heart
  assert.equal(aiPlay(['5H', 'AH', '2C'], { ...base, me: 0, trick: [{ p: 1, c: '4D' }, { p: 2, c: 'KD' }, { p: 3, c: '2D' }] }), '5H');
  // out of diamonds, the shooter is winning: don't feed them
  assert.equal(aiPlay(['5H', 'AH', '2C'], { ...base, me: 0, trick: [{ p: 2, c: '4D' }, { p: 3, c: '2D' }, { p: 1, c: 'KD' }] }), '2C');
});

test('hard computers pick a fresh plan each hand from their cards', () => {
  const players = [{ human: true }, { human: false }, { human: false }, { human: false }];
  const monster = ['AH', 'KH', 'QH', 'JH', 'TH', '9H', 'AS', 'KS', 'AC', 'KC', 'AD', 'KD', 'QD'];
  const weak = ['2C', '3C', '4C', '5C', '2D', '3D', '4D', '5D', '2S', '3S', '4S', '6S', '7D'];
  const queen = ['QS', '3C', '4C', '6C', '8C', '2D', '6D', '8D', '9D', '5S', '7S', '9C', '7C'];
  const styles = handStyles([weak, monster, weak, queen], players, 'hard');
  assert.deepEqual(styles, [null, 'moon', 'careful', 'cutthroat']);
  // a different deal gives different plans: now nobody has a moon hand
  assert.deepEqual(handStyles([monster, weak, queen, weak], players, 'hard'), [null, 'careful', 'cutthroat', 'careful']);
  // at most one computer goes for the moon in any hand
  for (let i = 0; i < 200; i++) {
    const st = handStyles(dealCards(4), players, 'hard');
    assert.equal(st[0], null);
    assert.ok(st.filter((x) => x === 'moon').length <= 1);
  }
  assert.deepEqual(handStyles(dealCards(4), players, 'medium'), [null, null, null, null]);
  assert.ok(moonStrength(monster) > 30);
  assert.ok(wantsMoon(monster, 'hard', 'moon') && wantsMoon(monster, 'medium', null));
  assert.ok(!wantsMoon(monster, 'hard', 'careful') && !wantsMoon(monster, 'easy', null));
});

test('every level and personality plays only legal cards with full table knowledge', () => {
  const seatsFor = [
    [{ level: 'easy' }, { level: 'medium' }, { level: 'hard', persona: 'moon' }, { level: 'hard', persona: 'cutthroat' }, { level: 'hard', persona: 'careful' }],
  ][0];
  for (const n of [3, 4, 5]) {
    for (let g = 0; g < 60; g++) {
      const seats = [...Array(n)].map((_, i) => seatsFor[(i + g) % seatsFor.length]);
      const jd = g % 2 === 0;
      let hands = dealCards(n);
      const ps = hands.map((h, i) => aiPass(h, { jd }, seats[i]));
      hands = hands.map((h, i) => [...h.filter((c) => !ps[i].includes(c)), ...ps[(i - 1 + n) % n]]);
      const plans = hands.map((h, i) => (wantsMoon(h, seats[i].level, seats[i].persona) ? 'moon' : null));
      const taken = hands.map(() => []), voids = hands.map(() => []);
      let turn = hands.findIndex((h) => h.includes(leadCard(n))), heartsBroken = false;
      for (let t = 0; hands[0].length; t++) {
        const trick = [];
        for (let k = 0; k < n; k++) {
          const p = (turn + k) % n;
          const ctx = { trick, firstTrick: t === 0, heartsBroken, n, lead: leadCard(n), me: p,
            handPts: taken.map(trickPoints), played: [...taken.flat(), ...trick.map((x) => x.c)], voids,
            totals: Array(n).fill(0), level: seats[p].level, persona: seats[p].persona, plan: plans[p] };
          const c = aiPlay(hands[p], ctx, { jd });
          assert.ok(legalPlays(hands[p], ctx).includes(c), `illegal ${c} by ${seats[p].level}`);
          if (trick.length && c[1] !== trick[0].c[1]) voids[p].push(trick[0].c[1]);
          hands[p] = hands[p].filter((x) => x !== c);
          trick.push({ p, c });
          if (c[1] === 'H') heartsBroken = true;
        }
        turn = trickWinner(trick);
        taken[turn].push(...trick.map((x) => x.c));
      }
      assert.equal(taken.map(trickPoints).reduce((a, b) => a + b, 0), 26);
    }
  }
});

/* ---------------- expert ---------------- */
import { sampleDeal, createExpertSearch } from '../rules.js';

test('imagined deals respect what the expert knows', () => {
  const unseen = ['2C', '3C', '4C', '5D', '6D', '7D', '8S', '9S', 'TH', 'JH', 'QS', 'KH'];
  for (let i = 0; i < 300; i++) {
    const d = sampleDeal({ unseen, counts: [5, 4, 4, 4], voids: [[], ['C'], [], ['H']], known: { 2: ['QS'] }, me: 0, n: 4 });
    assert.ok(d);
    assert.deepEqual(d.slice(1).map((h) => h.length), [4, 4, 4]);
    assert.ok(!d[1].some((c) => c[1] === 'C'), 'player 1 is out of clubs');
    assert.ok(!d[3].some((c) => c[1] === 'H'), 'player 3 is out of hearts');
    assert.ok(d[2].includes('QS'), 'the Q♠ I passed is still with player 2');
    assert.deepEqual([...d[1], ...d[2], ...d[3]].sort(), [...unseen].sort());
  }
});

test('expert makes the obvious plays', () => {
  const base = { firstTrick: false, heartsBroken: true, n: 4, lead: '2C', handPts: [0, 0, 0, 0], totals: [0, 0, 0, 0] };
  const pick = (hand, ctx) => { const s = createExpertSearch(hand, { ...base, ...ctx }, {}); s.step(80); return s.best(); };
  // out of diamonds while someone else wins: dump the Q♠
  assert.equal(pick(['QS', '2S', '3C', '4C'], { me: 3, trick: [{ p: 0, c: '5D' }, { p: 1, c: 'KD' }, { p: 2, c: '9D' }],
    played: ['5D', 'KD', '9D'], counts: [3, 3, 3, 4] }), 'QS');
  // last to play on a spade trick with the K♠ on it: drop the Q♠ underneath
  assert.equal(pick(['QS', '3S', '4C', '5C'], { me: 3, trick: [{ p: 0, c: '5S' }, { p: 1, c: 'KS' }, { p: 2, c: '9S' }],
    played: ['5S', 'KS', '9S'], counts: [3, 3, 3, 4] }), 'QS');
});

test('expert plays only legal cards through whole hands', () => {
  for (const n of [3, 4, 5]) {
    for (let g = 0; g < 4; g++) {
      const hands = dealCards(n);
      const taken = hands.map(() => []), voids = hands.map(() => []);
      let turn = hands.findIndex((h) => h.includes(leadCard(n))), heartsBroken = false;
      for (let t = 0; hands[0].length; t++) {
        const trick = [];
        for (let k = 0; k < n; k++) {
          const p = (turn + k) % n;
          const ctx = { trick, firstTrick: t === 0, heartsBroken, n, lead: leadCard(n), me: p, handPts: taken.map(trickPoints),
            played: [...taken.flat(), ...trick.map((x) => x.c)], voids, totals: Array(n).fill(0),
            counts: hands.map((h) => h.length), level: p === 0 ? 'expert' : 'hard', samples: 15 };
          const c = aiPlay(hands[p], ctx, { jd: g % 2 === 0 });
          assert.ok(legalPlays(hands[p], ctx).includes(c), `illegal ${c}`);
          if (trick.length && c[1] !== trick[0].c[1] && !voids[p].includes(trick[0].c[1])) voids[p].push(trick[0].c[1]);
          hands[p] = hands[p].filter((x) => x !== c);
          trick.push({ p, c });
          if (c[1] === 'H') heartsBroken = true;
        }
        turn = trickWinner(trick);
        taken[turn].push(...trick.map((x) => x.c));
      }
      assert.equal(taken.map(trickPoints).reduce((a, b) => a + b, 0), 26);
    }
  }
});

/* ---------------- J♦ and heart stoppers ---------------- */
test('computers handle the J♦ well at every level that should', () => {
  const base = { firstTrick: false, heartsBroken: true, n: 4, lead: '2C', handPts: [0, 0, 0, 0], totals: [0, 0, 0, 0], rnd: () => 0.99 };
  const play = (level, hand, ctx) => {
    const c = { ...base, level, samples: 60, ...ctx };
    return aiPlay(hand, { ...c, counts: c.counts || [hand.length, hand.length, hand.length, hand.length] }, { jd: true });
  };
  for (const level of ['medium', 'hard', 'expert']) {
    // someone's A♦ is winning: don't hand them your J♦, play another diamond
    assert.notEqual(play(level, ['JD', '4D', '9C', '5S'], { me: 2, trick: [{ p: 0, c: '6D' }, { p: 1, c: 'AD' }], played: ['6D', 'AD'] }), 'JD', level);
    // last to play, someone else's J♦ is in the trick and you can win it: take it
    assert.equal(play(level, ['QD', '3D', '9C', '5S'], { me: 3, trick: [{ p: 0, c: '6D' }, { p: 1, c: 'JD' }, { p: 2, c: '8D' }],
      played: ['6D', 'JD', '8D'] }), 'QD', level);
    // last to play and your J♦ wins a trick with no points: take your own −10
    assert.equal(play(level, ['JD', '3D', '9C', '5S'], { me: 3, trick: [{ p: 0, c: '6D' }, { p: 1, c: '9D' }, { p: 2, c: '8D' }],
      played: ['6D', '9D', '8D'] }), 'JD', level);
  }
});

test('computers keep their top heart early while a moon is possible', () => {
  const hand = ['AH', '4H', 'KC', '9S', '7S', '5S', '3S', '2S', '8S', 'TC'];
  const ctx = { firstTrick: false, heartsBroken: true, n: 4, lead: '2C', me: 3, handPts: [0, 0, 0, 0], totals: [0, 0, 0, 0],
    trick: [{ p: 0, c: '5D' }, { p: 1, c: 'KD' }, { p: 2, c: '9D' }], played: ['5D', 'KD', '9D', '2D', '3D', '4D', '6D'],
    rnd: () => 0.99, counts: [9, 9, 9, 10], samples: 60 };
  for (const level of ['medium', 'hard', 'expert']) assert.notEqual(aiPlay(hand, { ...ctx, level }, {}), 'AH', level);
  // ...but late in the hand, or once two players have points, it can go
  assert.equal(aiPlay(['AH', '4H', 'KC'], { ...ctx, level: 'hard' }, {}), 'AH');
  assert.equal(aiPlay(hand, { ...ctx, level: 'hard', handPts: [3, 0, 2, 0] }, {}), 'AH');
});

test('quickFinish ends a hand early only when the rest cannot change the score', () => {
  // No point cards left anywhere.
  assert.deepEqual(quickFinish([['2C', '5D'], ['9C', 'KS'], ['AC', '3D'], ['4S', 'TD']], 1), { by: -1 });
  // J♦ still out with the J♦ rule on: keep playing. Off: nothing left to score.
  assert.equal(quickFinish([['2C'], ['JD'], ['AC'], ['4S']], 0, { jd: true }), null);
  assert.deepEqual(quickFinish([['2C'], ['JD'], ['AC'], ['4S']], 0, { jd: false }), { by: -1 });
  // Leader holds the top cards of every suit they have: they take the rest.
  const hands = [['AS', 'KS', 'AH'], ['QS', '2C', '3C'], ['5H', '9D', 'TS'], ['2H', '3H', 'JC']];
  assert.deepEqual(quickFinish(hands, 0), { by: 0, cards: ['AS', 'KS', 'AH'] });
  // Someone else holds a higher spade: not guaranteed.
  assert.equal(quickFinish([['KS', 'AH'], ['AS', '2C'], ['5H', '9D'], ['2H', '3H']], 0), null);
  // Only the leader's cards matter; others' suits the leader lacks never get led.
  assert.deepEqual(quickFinish([['AH'], ['AC'], ['5H'], ['QS']], 0), { by: 0, cards: ['AH'] });
  assert.equal(quickFinish([[], [], [], []], 0), null);
});
