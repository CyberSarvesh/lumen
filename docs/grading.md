# Does Lumen judge answers correctly?

Lumen's main promise is that it finds the wrong belief that is holding you back. If it finds the wrong one, or makes one up, the map misleads you. So we test it, and publish what we find.

**In short:** on 46 made-up answers, it now finds every mix-up that is there and invents none. Before we tested it, it invented some, and one kind of question got it wrong by design. The test is small and easier than real life. [What it doesn't show](#what-this-doesnt-show) matters as much as the numbers.

## What we test

A mix-up can reach your map in two ways.

- **Question cards** are marked by Lumen's own code, with no AI. 10 sample answers.
- **What you say in a lesson** is judged by the AI model, with the same instructions and tools as in the app. 46 sample answers, across maths, physics, chemistry, biology and AI. Half show a mix-up. The rest are right, half right, slips, forgotten words, guesses and "I don't know".

The right verdict for each was written down before the grader was run on it. They are in [`data/grading/`](../data/grading). Nobody's real answers are used.

## Results, 27 December 2026

With Gemini (`gemini-3.5-flash`), one run each.

| | Before | After |
|---|---|---|
| Question cards marked as they should be | 6 of 10 | **10 of 10** |
| Mix-ups found | 17 of 17 | **23 of 23** |
| Mix-ups invented, in answers that had none | 2 of 17 | **0 of 23** |
| Moved understanding in the right direction | 34 of 34 | **46 of 46** |
| Most taken off for one answer | 40 points | **10 points** |

"Before" used the first 34 answers. After seeing those results, and before trying any fix, we wrote 12 more, so the fixes weren't only measured on the answers that led to them. All 12 came out right.

## What was wrong

1. **Any wrong answer to a card recorded the card's mix-up.** Picking "the area under the curve" put "thinks the derivative is the height" on the map. An arithmetic slip did the same. This was in Lumen's code, not the AI, and it was the most serious thing we found. A card now has to say which answer the mix-up leads to, and only that answer records it.
2. **`20 m/s` was marked wrong when the answer was 20**, and an answer in your own words was marked wrong unless it matched word for word. The first is now right. The second is left for the tutor to judge.
3. **A forgotten word and an open guess were recorded as beliefs.** "The messenger one... mDNA?" is not a belief about DNA. The tutor is now told the difference.
4. **"I don't know" cost 40 points.** The test map did say this learner knew the idea well, so some drop was fair. One sentence can now move an idea by at most 18 points up or 10 down.

## What this doesn't show

- **The answers are clear, and we wrote them.** Real students are vaguer, and say several things at once. Expect it to do worse with them.
- **One model, one run each.** Models vary from run to run, and other models may do worse, small ones on your own computer above all.
- **Whether a recorded mix-up is the expected one is checked by looking for words in it.** We also read all 23 ourselves.
- **It tests one answer at a time**, not a whole lesson, and not whether the teaching helps. Only real learners can show that.

## How well it draws

A separate check, on 30 December 2026: plain requests for a picture, such as "Draw the electric field between a positive and a negative charge". Each reply is read by the same code that draws it on your screen. The new version can draw four more kinds of thing, and eight of the first 20 requests ask for those.

| Readable, and the right kind of drawing | Before | After | 12 fresh requests |
|---|---|---|---|
| `gemini-3.5-flash` | 12 of 20 | 20 of 20 | **12 of 12** |
| `gemini-3.5-flash-lite`, a cheaper model | 12 of 20 | 19 and 20 of 20 (two runs) | **11 of 12** |

**The last column is the one to trust.** The model is given short examples of every kind of drawing, and several of the first 20 requests turned out to be nearly the same as an example, so it could pass by copying. We wrote the fresh ones after the guide was finished, to match no example, and ran each model on them once.

The right kind of drawing can still be wrong inside. We read all the fresh ones. The better model drew what was asked 12 times out of 12. The cheaper one did 9 times: once it garbled its reply, once it left the pull out of a sled being pulled, and once it forgot which number to search for.

We also ran the answers above again with this version. 22 of 23 mix-ups were found and none invented; the other was recorded in different words from the ones we look for. 45 of 46 moves were right, and the other was a rounding slip in the check itself, at its limit of 15 points.

We wrote these requests ourselves, and they are plain ones. Whether a drawing suits the lesson is something only a person can judge. They are all in [`draw.json`](../data/grading/draw.json).

## When it gets you wrong

<img src="media/why.webp" alt="A mix-up on Derivative, showing the question that was asked and the learner's own answer" width="100%">

Select the idea on your map. **Why does Lumen think this?** shows your own words that it came from. **That's not what I think** takes it off, and the tutor won't put it back on the same grounds.

If it was clearly wrong, [tell us](https://github.com/CyberSarvesh/lumen/issues/new/choose) what you said and what it recorded. Those are the best answers to add here.

## Run it yourself

```bash
# The cards. No key needed.
cargo run --manifest-path src-tauri/Cargo.toml --bin lumen-cli -- grade-check --cards

# Everything. Uses your Gemini key, about 110 requests.
cargo run --manifest-path src-tauri/Cargo.toml --bin lumen-cli -- grade-check --out results.json
```

It never touches your own map. To add an answer, put it in `data/grading/said.json` with the verdict you expect **before** you run it.
