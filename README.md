# Dealmaker

An AI that teaches itself to negotiate, live in your browser. Watch it learn, then try to close a deal against it.

**[Try it live](https://kaelvyx.github.io/dealmaker/)**

![A finished negotiation in Dealmaker, with both prices meeting at $16k](screenshot.png)

I negotiate for a living: I close B2B deals for US and Canadian companies. In a real negotiation neither side knows the other's limit, and every offer gives something away. I wanted to build an AI that handles exactly that, without giving it a single tip about how to negotiate.

## What you can do

- Press **Train it** and watch it go from random guessing to a real strategy in a few seconds
- Sell to it or buy from it, with a secret limit on each side
- See inside its head: after each of your offers, it updates its guess about your limit
- Get every move graded, with the better option and what the mistake cost you

## How it works

The game has hidden information, like poker, so it is solved with the same family of algorithm used by strong poker programs: **Counterfactual Regret Minimization (CFR+)**. The AI plays both sides of every possible deal, measures how much it regrets not making each move, and shifts toward the moves it regrets most.

| Part | File | What it does |
| --- | --- | --- |
| Game rules | `engine.js` | 6 turns, prices from $8k to $20k, 5 possible secret limits per side, 6% lost per turn |
| Learning | `engine.js` | CFR+ over 6,189 positions, 30,945 decision points |
| Reading you | `engine.js` | Bayes' rule on what each offer says about your limit |
| Grading you | `engine.js` | Compares your move with the best reply to the trained AI |
| Interface | `app.js`, `worker.js` | Animations, controls, and training in the background |

The full walkthrough is in [HOW_IT_WORKS.md](HOW_IT_WORKS.md).

## Is it any good?

For a game this size you can calculate the answer exactly instead of guessing. The measure is **exploitability**: how much a perfect opponent, who knows the AI's whole strategy, could still win from it.

| Training rounds | A perfect opponent could still win |
| --- | --- |
| 0 | $3,466 per deal |
| 5 | $329 per deal |
| 25 | $86 per deal |
| 200 | $39 per deal |

It also played 20,000 deals against two simple scripted opponents. It averaged $3,197 per deal against random moves (they averaged a $545 loss) and $2,391 against one that always splits the difference (they averaged $982). These are scripts, not people.

## Limits

- It is hard to beat at this game, not at real sales. It has no idea about tone, trust or relationships.
- It assumes you might be playing well. It does not adapt to your personal habits between deals.
- Prices move in $1k steps and there are only 5 possible limits per side, which keeps training fast enough for a phone.

## Run it yourself

```bash
node check.mjs              # trains it, measures it, runs the checks
python -m http.server 8000  # then open http://localhost:8000
```

No install and no build step. It's plain JavaScript with no libraries.

## License

MIT. The fonts, Anybody and Hanken Grotesk, are under the SIL Open Font License.
