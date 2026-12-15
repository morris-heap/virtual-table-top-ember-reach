import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRng } from '../src/rules.ts';
import { Deck, fullDeck, cardValue, handSize, averageHand, ACE, JOKER, type Card } from '../src/deck.ts';

test('the Ember deck is 52 cards plus 2 Jokers, every card ordered (§6.1)', () => {
  const cards = fullDeck();
  assert.equal(cards.length, 54);
  assert.equal(cards.filter((c) => c.rank === JOKER).length, 2);
  assert.equal(new Set(cards.map(cardValue)).size, 54);
});

test('Aces are high, Jokers highest, and suit breaks ties: Spades, Hearts, Diamonds, Clubs', () => {
  const c = (rank: number, suit: Card['suit']): Card => ({ rank, suit, id: 0 });
  assert.ok(cardValue(c(ACE, 'clubs')) > cardValue(c(13, 'spades')));
  assert.ok(cardValue(c(JOKER, 'joker')) > cardValue(c(ACE, 'spades')));
  assert.ok(cardValue(c(9, 'spades')) > cardValue(c(9, 'hearts')));
  assert.ok(cardValue(c(9, 'hearts')) > cardValue(c(9, 'diamonds')));
  assert.ok(cardValue(c(9, 'diamonds')) > cardValue(c(9, 'clubs')));
});

test('when the deck runs out, the discards are shuffled into a new deck', () => {
  const deck = new Deck(makeRng(2));
  const drawn: Card[] = [];
  for (let i = 0; i < 54; i++) drawn.push(deck.take()!);
  assert.equal(deck.take(), undefined);
  deck.discard(drawn.slice(0, 10));
  assert.ok(deck.take());
  assert.equal(deck.reshuffles, 1);
});

/** An RNG that makes each d20 roll the given faces, in order (roll = 1 + floor(r × 20)). */
const faces = (...d20s: number[]) => { let i = 0; return () => (d20s[i++] - 1 + 0.5) / 20; };

test('hand size by face: a natural 1 is 1 card and a fumble, a natural 20 is 3 cards whatever the Wits', () => {
  assert.deepEqual(handSize(faces(1), 9), { cards: 1, fumble: true }); // a modifier never rescues a natural 1
  assert.deepEqual(handSize(faces(20), -5), { cards: 3, fumble: false });
  // Wits +2: 9 + 2 = 11 misses DC 12 (a Success at a cost draws nothing), 10 + 2 = 12 succeeds, 15 + 2 = 17 is Strong.
  assert.equal(handSize(faces(9), 2).cards, 1);
  assert.equal(handSize(faces(10), 2).cards, 2);
  assert.equal(handSize(faces(14), 2).cards, 2);
  assert.equal(handSize(faces(15), 2).cards, 3);
});

test('hand size: 1, +1 on a DC 12 Wits success, +1 more on a Strong success, 3 at most', () => {
  // The worked numbers: Wits +2 averages 1.85 cards, Wits 0 averages 1.65.
  assert.ok(Math.abs(averageHand(2) - 1.85) < 1e-9);
  assert.ok(Math.abs(averageHand(0) - 1.65) < 1e-9);
  const rng = makeRng(4);
  let sum = 0;
  for (let i = 0; i < 20000; i++) {
    const { cards } = handSize(rng, 2);
    assert.ok(cards >= 1 && cards <= 3);
    sum += cards;
  }
  assert.ok(Math.abs(sum / 20000 - 1.85) < 0.02, `${sum / 20000}`);
});
