// Dealmaker engine: a bargaining game with hidden information, solved by self-play.
// The learning rule is Counterfactual Regret Minimization (CFR+). No libraries.

export const PRICES = Array.from({ length: 13 }, (_, i) => 8 + i); // $8k to $20k
export const FLOORS = [8, 10, 12, 14, 16];   // lowest price the seller can take
export const BUDGETS = [12, 14, 16, 18, 20]; // highest price the buyer can pay
export const TURNS = 6;      // offers alternate, seller first
export const DECAY = 0.94;   // every extra turn makes the deal worth 6% less
export const TREMBLE = 0.02; // chance the rival slips, so odd offers still get a trained answer
export const SELLER = 0, BUYER = 1;
export const TYPES = 5;

// Public tree. A node is what both sides can see: the last ask, the last bid, the turn.
// Actions: "accept", "walk", or a price index. Asks only fall and bids only rise.
export function buildTree() {
  const nodes = [];
  const index = new Map();
  const visit = (turn, ask, bid, path) => {
    const id = nodes.length;
    const player = turn % 2;
    const node = { id, turn, player, ask, bid, actions: [], next: [] };
    nodes.push(node);
    index.set(path, id);
    const facing = player === SELLER ? bid : ask;
    if (facing !== null) { node.actions.push('accept'); node.next.push(-1); }
    if (turn > 0) { node.actions.push('walk'); node.next.push(-1); }
    if (turn < TURNS - 1) {
      const lo = player === SELLER ? (bid === null ? 0 : bid + 1) : (bid === null ? 0 : bid);
      const hi = player === SELLER ? (ask === null ? 12 : ask) : ask - 1;
      for (let p = lo; p <= hi; p++) {
        node.actions.push(p);
        node.next.push(player === SELLER ? visit(turn + 1, p, bid, path + '/' + p)
                                         : visit(turn + 1, ask, p, path + '/' + p));
      }
    }
    return id;
  };
  visit(0, null, null, '');
  return { nodes, index };
}

const slip = (p, k) => (1 - TREMBLE) * p + TREMBLE / k;

export class Solver {
  constructor(tree = buildTree()) {
    this.tree = tree;
    this.offset = [];
    let size = 0;
    for (const n of tree.nodes) { this.offset.push(size); size += n.actions.length * TYPES; }
    this.regret = new Float32Array(size);
    this.sum = new Float32Array(size);
    this.iterations = 0;
  }

  // Regret matching: play each action in proportion to how much we wish we had played it.
  mix(table, node, type, out) {
    const k = node.actions.length, at = this.offset[node.id] + type * k;
    let total = 0;
    for (let a = 0; a < k; a++) total += out[a] = Math.max(0, table[at + a]);
    for (let a = 0; a < k; a++) out[a] = total > 0 ? out[a] / total : 1 / k;
    return out;
  }
  current(node, type) { return this.mix(this.regret, node, type, new Float64Array(node.actions.length)); }
  strategy(node, type) { return this.mix(this.sum, node, type, new Float64Array(node.actions.length)); }

  // Value to `me` (for each of my types) of a finished deal, given how likely each rival type is here.
  payoff(node, action, me, rival) {
    const out = new Float64Array(TYPES);
    if (action === 'walk') return out;
    const price = PRICES[node.player === SELLER ? node.bid : node.ask];
    let mass = 0;
    for (const r of rival) mass += r;
    const shrink = DECAY ** node.turn;
    for (let t = 0; t < TYPES; t++) {
      out[t] = mass * shrink * (me === SELLER ? price - FLOORS[t] : BUDGETS[t] - price);
    }
    return out;
  }

  walk(id, me, mine, rival) {
    const node = this.tree.nodes[id], k = node.actions.length;
    const mixes = [];
    for (let t = 0; t < TYPES; t++) mixes.push(this.current(node, t));
    const value = new Float64Array(TYPES), each = [];
    for (let a = 0; a < k; a++) {
      const nextMine = mine.slice(), nextRival = rival.slice();
      for (let t = 0; t < TYPES; t++) {
        if (node.player === me) nextMine[t] *= mixes[t][a];
        else nextRival[t] *= slip(mixes[t][a], k);
      }
      const v = node.next[a] < 0 ? this.payoff(node, node.actions[a], me, nextRival)
                                 : this.walk(node.next[a], me, nextMine, nextRival);
      each.push(v);
      for (let t = 0; t < TYPES; t++) value[t] += node.player === me ? mixes[t][a] * v[t] : v[t];
    }
    if (node.player === me) {
      const at = this.offset[id];
      for (let t = 0; t < TYPES; t++) for (let a = 0; a < k; a++) {
        const i = at + t * k + a;
        this.regret[i] = Math.max(0, this.regret[i] + each[a][t] - value[t]);
        this.sum[i] += this.iterations * mine[t] * mixes[t][a];
      }
    }
    return value;
  }

  step() {
    this.iterations++;
    for (const me of [SELLER, BUYER]) {
      this.walk(0, me, new Float64Array(TYPES).fill(1), new Float64Array(TYPES).fill(1 / TYPES));
    }
  }

  // Expected value for `me` when the rival plays the trained strategy.
  // best = true: me plays a perfect counter-strategy. best = false: me plays the trained strategy.
  value(id, me, rival, best) {
    const node = this.tree.nodes[id], k = node.actions.length;
    const each = this.actionValues(node, me, rival, best);
    const out = new Float64Array(TYPES);
    for (let t = 0; t < TYPES; t++) {
      if (node.player !== me) { for (const v of each) out[t] += v[t]; continue; }
      if (best) out[t] = Math.max(...each.map((v) => v[t]));
      else { const s = this.strategy(node, t); for (let a = 0; a < k; a++) out[t] += s[a] * each[a][t]; }
    }
    return out;
  }
  actionValues(node, me, rival, best) {
    const mixes = node.player === me ? null : [...Array(TYPES)].map((_, t) => this.strategy(node, t));
    return node.actions.map((action, a) => {
      const r = mixes ? rival.map((x, t) => x * mixes[t][a]) : rival;
      return node.next[a] < 0 ? this.payoff(node, action, me, r) : this.value(node.next[a], me, r, best);
    });
  }

  // How much a perfect opponent could still win from us, in $k per deal. Zero means unbeatable.
  exploitability() {
    const prior = new Float64Array(TYPES).fill(1 / TYPES);
    const mean = (v) => v.reduce((x, y) => x + y, 0) / TYPES;
    let gap = 0;
    for (const me of [SELLER, BUYER]) gap += mean(this.value(0, me, prior, true)) - mean(this.value(0, me, prior, false));
    return gap / 2;
  }
}

// Bayes' rule: after seeing an action, reweight each hidden type by how likely it was to do that.
export function updateBelief(solver, node, action, belief) {
  const a = node.actions.indexOf(action);
  const next = belief.map((b, t) => b * slip(solver.strategy(node, t)[a], node.actions.length));
  const total = next.reduce((x, y) => x + y, 0);
  return next.map((x) => x / total);
}

// Grade one of your moves. Each option is worth its average result against everything the
// rival might be holding, assuming you play perfectly afterwards. All values are in $k.
export function gradeMove(solver, node, action, me, myType, belief) {
  const values = solver.actionValues(node, me, Float64Array.from(belief), true).map((v) => v[myType]);
  const best = Math.max(...values);
  return { best: node.actions[values.indexOf(best)], cost: best - values[node.actions.indexOf(action)] };
}

// Runs training and yields a progress report every few rounds, for the page to animate.
export function* train(solver, rounds) {
  const root = solver.tree.nodes[0];
  const report = () => ({
    iterations: solver.iterations,
    done: solver.iterations >= rounds,
    gap: solver.exploitability(),
    opening: [0, 1, 2, 3, 4].map((t) => [...solver.strategy(root, t)]),
  });
  yield report();
  while (solver.iterations < rounds) {
    solver.step();
    if (solver.iterations <= 20 || solver.iterations % 5 === 0) yield report();
  }
}

export function sample(probabilities, random = Math.random) {
  let r = random();
  for (let i = 0; i < probabilities.length; i++) if ((r -= probabilities[i]) < 0) return i;
  return probabilities.length - 1;
}
