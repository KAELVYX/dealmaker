// node check.mjs : proves the engine does what the README says.
import assert from 'node:assert/strict';
import { Solver, SELLER, BUYER, PRICES, FLOORS, BUDGETS, TYPES, DECAY, sample, updateBelief, gradeMove } from './engine.js';

const solver = new Solver();
const { nodes } = solver.tree;
console.log(`${nodes.length} public positions, ${nodes.length * TYPES} decision points once hidden limits are included`);

console.log('\nTraining rounds   A perfect opponent could still win');
const gaps = [];
for (const target of [0, 1, 5, 10, 25, 50, 100, 200]) {
  while (solver.iterations < target) solver.step();
  gaps.push(solver.exploitability());
  console.log(String(target).padStart(15), `  $${(gaps.at(-1) * 1000).toFixed(0)} per deal`);
}
assert(gaps.at(-1) < gaps[0] * 0.03, 'training should close at least 97% of the gap');

// Every strategy is a valid probability distribution.
for (const n of nodes) for (let t = 0; t < TYPES; t++) {
  const s = solver.strategy(n, t);
  assert(Math.abs(s.reduce((a, b) => a + b, 0) - 1) < 1e-6 && s.every((p) => p >= 0));
}

// Seeded games, so the numbers below are the same on every machine.
let seed = 7;
const random = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
// Stand-in opponents. Each one is a simple habit, not a model of real people.
const habits = {
  'random moves': (n) => sample(n.actions.map(() => 1 / n.actions.length), random),
  'split the difference': (n, limit, me) => {
    const facing = me === SELLER ? n.bid : n.ask;
    const gain = facing === null ? -1 : me === SELLER ? PRICES[facing] - limit : limit - PRICES[facing];
    if (gain >= 0 && n.turn >= 2) return n.actions.indexOf('accept');
    const offers = n.actions.filter((a) => typeof a === 'number' && (me === SELLER ? PRICES[a] >= limit : PRICES[a] <= limit));
    if (!offers.length) return n.actions.indexOf(gain >= 0 ? 'accept' : 'walk');
    const middle = ((n.bid ?? 0) + (n.ask ?? 12)) / 2;
    offers.sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle));
    return n.actions.indexOf(offers[0]);
  },
};
console.log('\n20,000 deals against each simple opponent, sides swapped halfway');
for (const [name, play] of Object.entries(habits)) {
  let ai = 0, other = 0, badDeals = 0;
  for (let g = 0; g < 20000; g++) {
    const side = g % 2, types = [sample(Array(5).fill(0.2), random), sample(Array(5).fill(0.2), random)];
    let n = nodes[0];
    for (;;) {
      const limit = (n.player === SELLER ? FLOORS : BUDGETS)[types[n.player]];
      const a = n.player === side ? sample(solver.strategy(n, types[side]), random) : play(n, limit, n.player);
      const action = n.actions[a];
      if (n.next[a] >= 0) { n = nodes[n.next[a]]; continue; }
      if (action === 'accept') {
        const price = PRICES[n.player === SELLER ? n.bid : n.ask], d = DECAY ** n.turn;
        const gains = [d * (price - FLOORS[types[SELLER]]), d * (BUDGETS[types[BUYER]] - price)];
        ai += gains[side]; other += gains[1 - side];
        if (gains[side] < 0) badDeals++;
      }
      break;
    }
  }
  console.log(`  ${name.padEnd(22)} AI $${(ai / 20).toFixed(0)} per deal, opponent $${(other / 20).toFixed(0)}, AI took a losing deal in ${(badDeals / 200).toFixed(2)}%`);
}

// The belief and the move grader stay sane everywhere they are used.
const b = updateBelief(solver, nodes[0], 6, Array(5).fill(0.2));
assert(Math.abs(b.reduce((x, y) => x + y) - 1) < 1e-9);
for (const a of nodes[0].actions) assert(gradeMove(solver, nodes[0], a, SELLER, 2, Array(5).fill(0.2)).cost >= 0);
console.log('\nAll checks passed.');
