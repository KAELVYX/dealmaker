import { Solver, PRICES, FLOORS, BUDGETS, TYPES, TURNS, DECAY, SELLER, BUYER, sample, updateBelief, gradeMove, train as learn } from './engine.js';

const $ = (id) => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const ROUNDS = 200;
const wait = (ms) => new Promise((r) => setTimeout(r, calm ? 0 : ms));
const usd = (k) => `$${Math.round(Math.abs(k) * 1000).toLocaleString('en-US')}`;
const at = (i) => `calc(22px + (100% - 44px) * ${i / 12})`;      // price index to a spot on the axis
const spot = (price) => at(price - 8);
const even = () => Array(TYPES).fill(1 / TYPES);

const solver = new Solver();
const { nodes } = solver.tree;
let game = null, side = SELLER, record = { deals: 0, lost: 0, earned: 0 };

for (let i = 0; i <= 12; i += 2) $('scale').insertAdjacentHTML('beforeend', `<span style="left:${at(i)}">$${PRICES[i]}k</span>`);

function say(title, lead) {
  $('title').textContent = title;
  $('lead').textContent = lead;
}

function bars(count, position, tint) {
  $('bars').style.setProperty('--tint', `var(--${tint})`);
  $('bars').innerHTML = Array.from({ length: count }, (_, i) => `<div class="bar" style="left:${position(i)}"><i></i><b></b></div>`).join('');
}
function setBars(values, labels) {
  [...$('bars').children].forEach((el, i) => {
    el.style.setProperty('--p', values[i].toFixed(3));
    el.lastChild.textContent = labels ? `${Math.round(values[i] * 100)}%` : '';
  });
}

// A price sits wide when it is strong for its side, so the two numbers push against each other.
const shown = { bid: null, ask: null };
function setPrice(which, index) {
  const el = $(which), other = which === 'bid' ? 'buyer' : 'seller';
  const fill = document.querySelector(`.fill.${other}`);
  el.classList.toggle('empty', index === null);
  const share = index === null ? 0 : which === 'bid' ? index / 12 : 1 - index / 12;
  el.style.setProperty('--w', index === null ? 96 : which === 'bid' ? 62 + 68 * share : 130 - 68 * share);
  fill.style.setProperty('--x', index === null ? '0px' : `calc(22px + (100% - 44px) * ${share})`);
  const from = shown[which];
  shown[which] = index;
  if (index === null) return void (el.textContent = '?');
  if (from === null || from === index || calm) return void (el.textContent = `$${PRICES[index]}k`);
  const start = performance.now();
  requestAnimationFrame(function tick(now) {
    if (shown[which] !== index) return;
    const t = Math.min(1, (now - start) / 320);
    el.textContent = `$${Math.round(PRICES[from] + (PRICES[index] - PRICES[from]) * (1 - (1 - t) ** 3))}k`;
    if (t < 1) requestAnimationFrame(tick);
  });
}

function setLimit(id, price, label) {
  const el = $(id);
  el.classList.toggle('on', price !== null);
  if (price === null) return;
  el.style.left = spot(price);
  el.classList.toggle('edgeL', price <= 10);
  el.classList.toggle('edgeR', price >= 18);
  el.firstElementChild.textContent = label;
}

function buttons(...list) {
  $('controls').replaceChildren(...list.map(([text, act, kind = '']) => {
    const b = document.createElement('button');
    b.textContent = text; b.className = kind; b.onclick = act;
    return b;
  }));
}

// ---------- Training ----------
function intro() {
  bars(13, at, 'seller');
  setBars(Array(13).fill(1.8 / 13));
  $('mindLabel').textContent = 'How often it opens at each price: pure guesswork';
  setPrice('bid', null); setPrice('ask', null);
  $('rail').classList.add('locked');
  buttons(['Train it', train, 'main']);
}

// Training reports, from a worker when the browser allows one and from this thread when it does not.
async function* progress() {
  const queue = [];
  let wake = () => {}, failed = false, worker;
  try {
    worker = new Worker('worker.js', { type: 'module' });
    worker.onmessage = (e) => { queue.push(e.data); wake(); };
    worker.onerror = () => { failed = true; wake(); };
    worker.postMessage({ rounds: ROUNDS });
  } catch { failed = true; }
  while (!failed) {
    if (!queue.length) await new Promise((r) => { wake = r; });
    if (!queue.length) break;
    const report = queue.shift();
    if (report.done) { solver.sum.set(report.sum); solver.iterations = report.iterations; worker.terminate(); }
    yield report;
    if (report.done) return;
  }
  yield* learn(solver, ROUNDS);
}

async function train() {
  document.body.dataset.phase = 'training';
  say('Bargaining with itself', 'It plays both sides of every possible deal, then shifts toward the moves it regrets not making.');
  $('controls').innerHTML = '<p class="gap"><strong id="gap"></strong><span class="status" id="gapNote"></span></p>';
  $('mindLabel').textContent = 'How often it opens at each price when selling';
  for await (const s of progress()) {
    setBars(PRICES.map((_, p) => Math.min(1, 1.8 * s.opening.reduce((x, row) => x + row[p], 0) / TYPES)));
    $('gap').textContent = usd(s.gap);
    $('gapNote').textContent = `is what a perfect opponent could still win from it per deal, after ${s.iterations} rounds`;
    await wait(s.iterations < 20 ? 110 : 45);
  }
  await wait(500);
  document.body.dataset.phase = 'ready';
  say('It is ready to deal', 'You sell software and it wants to buy. You each have a secret limit. Close at the best price you can, and do it quickly: every turn makes the deal worth 6% less.');
  buttons(['Start selling', () => deal(SELLER), 'main'], ['Be the buyer', () => deal(BUYER)]);
}

// ---------- Playing ----------
const pick = (n) => Math.floor(Math.random() * n);

function deal(as) {
  side = as;
  buttons();
  document.body.dataset.phase = 'play';
  $('review').hidden = true;
  // myBelief: what I can infer about the AI. itsBelief: what the AI can infer about me.
  game = { node: nodes[0], mine: pick(TYPES), its: pick(TYPES), myBelief: even(), itsBelief: even(), moves: [] };
  const limits = side === SELLER ? FLOORS : BUDGETS;
  $('buyerName').textContent = side === BUYER ? 'You offer' : 'AI offers';
  $('sellerName').textContent = side === SELLER ? 'You ask' : 'AI asks';
  setPrice('bid', null); setPrice('ask', null);
  setLimit('mine', limits[game.mine], side === SELLER ? `Your floor $${limits[game.mine]}k` : `Your budget $${limits[game.mine]}k`);
  setLimit('theirs', null);
  bars(TYPES, (i) => spot(limits[i]), side === SELLER ? 'seller' : 'buyer');
  showMind();
  side === SELLER ? yourTurn() : itsTurn();
}

function showMind() {
  $('mindLabel').textContent = `Inside its head: where it thinks your ${side === SELLER ? 'floor' : 'budget'} is`;
  setBars(game.itsBelief, true);
}

const myLimit = () => (side === SELLER ? FLOORS : BUDGETS)[game.mine];
const worth = (turn) => Math.round(DECAY ** turn * 100);

function yourTurn() {
  const { node } = game;
  const offers = node.actions.filter((a) => typeof a === 'number');
  const facing = side === SELLER ? node.bid : node.ask;
  const left = TURNS - node.turn - 1;
  if (node.turn === 0) say('Name your price', `Your floor is $${myLimit()}k, so anything above that is profit. Drag the handle to choose what to ask for.`);
  else say(`It ${side === SELLER ? 'offers' : 'asks for'} $${PRICES[facing]}k`,
    offers.length ? `The deal is worth ${worth(node.turn)}% of what it was. ${left === 1 ? 'If you counter, its next answer is final.' : 'Take it, or counter.'}`
                  : `The deal is worth ${worth(node.turn)}% of what it was. This is the last turn, so take it or leave it.`);
  const list = [];
  $('rail').classList.toggle('locked', !offers.length);
  if (offers.length) {
    const slider = $('slider'), lo = offers[0], hi = offers.at(-1);
    const limit = myLimit() - 8;
    const start = side === SELLER ? Math.max(limit, hi - (node.turn ? 1 : 2)) : Math.min(limit, node.bid === null ? lo + 2 : lo + 1);
    slider.value = Math.min(hi, Math.max(lo, start));
    const move = () => {
      const v = Math.min(hi, Math.max(lo, +slider.value));
      slider.value = v;
      slider.setAttribute('aria-valuetext', `$${PRICES[v]}k`);
      $('puck').style.left = at(v);
      const b = $('controls').querySelector('.main');
      if (b) b.textContent = `${side === SELLER ? 'Ask for' : 'Offer'} $${PRICES[v]}k`;
    };
    slider.oninput = move;
    list.push(['', () => act(+slider.value), 'main']);
    buttons(...list); move();
  }
  if (node.actions.includes('accept')) list.push([`Accept $${PRICES[facing]}k`, () => act('accept'), offers.length ? '' : 'main']);
  if (node.actions.includes('walk')) list.push(['Walk away', () => act('walk'), 'plain']);
  buttons(...list);
  if (offers.length) $('slider').oninput();
}

async function act(action) {
  const { node } = game;
  const facing = side === SELLER ? node.bid : node.ask;
  const grade = gradeMove(solver, node, action, side, game.mine, game.myBelief);
  game.moves.push({ action, facing, ...grade });
  game.itsBelief = updateBelief(solver, node, action, game.itsBelief);
  $('rail').classList.add('locked');
  buttons();
  showMind();
  if (advance(action)) await itsTurn();
}

// Applies a move. Returns false when it ended the deal.
function advance(action) {
  const { node } = game;
  if (typeof action !== 'number') { finish(action); return false; }
  setPrice(node.player === SELLER ? 'ask' : 'bid', action);
  game.node = nodes[node.next[node.actions.indexOf(action)]];
  return true;
}

async function itsTurn() {
  const { node, its } = game;
  say(node.turn ? 'It is weighing your offer' : 'It is choosing an opening price', node.turn ? 'Watch its guess about you change.' : 'It sells, you buy.');
  await wait(900);
  // Training leaves a trace of probability on bad moves. Ignore anything under 3%.
  const odds = [...solver.strategy(node, its)].map((p) => (p < 0.03 ? 0 : p));
  const total = odds.reduce((a, b) => a + b, 0);
  const action = node.actions[sample(odds.map((p) => p / total))];
  game.myBelief = updateBelief(solver, node, action, game.myBelief);
  if (advance(action)) yourTurn();
}

function finish(action) {
  const { node, mine, its, moves } = game;
  document.body.dataset.phase = 'done';
  const byMe = node.player === side;
  const itsLimit = (side === SELLER ? BUDGETS : FLOORS)[its];
  const floor = side === SELLER ? FLOORS[mine] : FLOORS[its], budget = side === SELLER ? BUDGETS[its] : BUDGETS[mine];
  const itsWord = side === SELLER ? 'budget' : 'floor';
  setLimit('theirs', itsLimit, `Its ${itsWord} $${itsLimit}k`);
  $('rail').classList.add('locked');
  let earned = 0;
  if (action === 'accept') {
    const index = node.player === SELLER ? node.bid : node.ask, price = PRICES[index];
    setPrice('bid', index); setPrice('ask', index);
    document.querySelector('.table').animate([{ scale: 1 }, { scale: 1.025 }, { scale: 1 }], { duration: calm ? 0 : 420, easing: 'cubic-bezier(.16,1,.3,1)' });
    earned = DECAY ** node.turn * (side === SELLER ? price - floor : budget - price);
    const its$ = DECAY ** node.turn * (side === SELLER ? budget - price : price - floor);
    say(`Deal at $${price}k`, `${byMe ? 'You accepted.' : 'It accepted.'} After the cost of time, you ${earned < 0 ? 'lost' : 'made'} ${usd(earned)} and it made ${usd(its$)}. Its secret ${itsWord} was $${itsLimit}k.`);
  } else {
    const room = budget - floor;
    say(byMe ? 'You walked away' : 'It walked away', room > 0
      ? `There was a deal to be made: its secret ${itsWord} was $${itsLimit}k, which left ${usd(room)} to share.`
      : `Its secret ${itsWord} was $${itsLimit}k, so there was no profit to share. Walking away cost nothing.`);
  }
  const lost = moves.reduce((s, m) => s + m.cost, 0);
  record.deals++; record.lost += lost; record.earned += earned;
  const name = (a, facing) => a === 'accept' ? `Accept $${PRICES[facing]}k` : a === 'walk' ? 'Walk away' : `${side === SELLER ? 'Ask for' : 'Offer'} $${PRICES[a]}k`;
  $('moves').innerHTML = moves.map((m) => m.cost < 0.05
    ? `<li><span>${name(m.action, m.facing)}</span><b class="good">Good move</b></li>`
    : `<li><span>${name(m.action, m.facing)}</span><b class="bad">Cost you ${usd(m.cost)}</b><small>Better: ${name(m.best, m.facing).toLowerCase()}</small></li>`).join('');
  $('tally').textContent = `Grades use only what you could have known at the time, averaged over every ${itsWord} it might have had. ` +
    (record.deals > 1 ? `Over ${record.deals} deals you ${record.earned < 0 ? 'lost' : 'made'} ${usd(record.earned)} and gave away ${usd(record.lost)} in mistakes.` : '');
  $('review').hidden = !moves.length;
  buttons(['Next deal', () => { scrollTo({ top: 0, behavior: 'smooth' }); deal(side); }, 'main'],
          [side === SELLER ? 'Switch to buying' : 'Switch to selling', () => { scrollTo({ top: 0, behavior: 'smooth' }); deal(1 - side); }]);
}

intro();
