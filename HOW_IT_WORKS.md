# How Dealmaker works

This explains the whole project from the ground up. All of the AI is in `engine.js`.

## 1. The game

A seller has a secret **floor**, the lowest price that still makes sense: $8k, 10k, 12k, 14k or 16k. A buyer has a secret **budget**: $12k, 14k, 16k, 18k or 20k. Each is picked at random.

They take turns, seller first, for up to 6 turns. On your turn you can accept the other side's last price, name a new price, or walk away. Asks can only come down and offers can only go up. Every turn makes the deal worth 6% less, so stalling costs both sides.

If they agree on a price:

- the seller earns `(price - floor) x 0.94^turn`
- the buyer earns `(budget - price) x 0.94^turn`

If anyone walks, both get zero.

## 2. Why a normal game AI does not work here

In chess you see everything, so you can search ahead for the best move. Here the best move depends on something you cannot see. There is a second problem: if you always play the same way, your moves give your secret away. A seller who always asks for exactly $4k over their floor has told the buyer their floor.

So the answer cannot be one best move. It has to be a **mix** of moves with the right probabilities. Poker has the same problem, and CFR was made for it.

## 3. The tree

`buildTree()` lists every situation that both sides can see: whose turn it is, the last ask and the last bid, and how they got there. There are 6,189. With 5 possible secret limits each, that is 30,945 separate decisions to learn.

## 4. Learning from regret

`Solver.walk()` is the core. For each decision it does this:

1. **Get the current mix.** Moves with positive regret are played in proportion to that regret. With no regret yet, all moves are equally likely. This is called regret matching.
2. **Find what each move is worth**, by following it to every possible ending.
3. **Update regret.** `regret += value of this move - value of the current mix`. A move that would have done better gains regret, so it is played more next time.
4. **Never let regret go below zero.** This is the "+" in CFR+. A move that was bad early can come back quickly when it becomes good.

"Counterfactual" means each value is weighted by how likely the *other* side was to bring us here. The question is "if I had tried to get to this spot, how much would I wish I had played differently?"

Both sides learn at once, each against the latest version of the other.

The final strategy is the **average** over all rounds, not the last round. The last round can keep circling, but the average settles toward an equilibrium: a pair of strategies where neither side gains by changing alone. Later rounds count for more, because early rounds are mostly noise.

## 5. A small trick: trembles

If the rival never makes a certain offer during training, the AI never learns how to answer it. A human will make that offer in the first minute. So during training the rival slips and plays a random move 2% of the time (`TREMBLE`). Every situation gets visited, and odd offers get sensible answers.

## 6. Measuring it

`exploitability()` builds the perfect counter-strategy to the trained AI and measures how much extra it wins. Zero would be a perfect equilibrium. It starts at $3,466 per deal and is about $39 after 200 rounds. It does not reach zero because training is stopped early and because of the trembles.

This is better than testing against one opponent, because it is the worst case against *every* opponent.

When it plays against you, any move it would choose less than 3% of the time is ignored. Those are leftovers from early training.

## 7. Reading your mind

It starts out thinking your 5 possible limits are equally likely, 20% each. After every move you make it applies Bayes' rule:

`new belief = old belief x chance that someone with this limit makes this move`

and scales the result to add up to 100%. That is what the bars show.

It assumes you play the way it would. If you play differently, its belief can be wrong, and you can use that to bluff.

The bars explain the AI's view of you. The strategy does not look them up while playing, because the same reasoning is already built into the numbers it learned.

## 8. Grading your moves

`gradeMove()` works out what each of your options was worth, averaged over every limit the AI might have, given what its moves had revealed so far. It assumes you play perfectly from then on. The cost of a move is the best option minus yours. Anything under $50 counts as a good move.

It never uses the AI's real secret, so a good decision with bad luck still gets a good grade.

## Further reading

- Zinkevich et al., *Regret Minimization in Games with Incomplete Information* (2007), the original CFR paper
- Tammelin, *Solving Large Imperfect Information Games Using CFR+* (2014)
