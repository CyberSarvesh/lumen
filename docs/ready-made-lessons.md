# Write a ready-made lesson

A ready-made lesson is written in advance, so it needs no AI model. It is the first real lesson many people take, in the app and in the [online demo](https://lumen.sarveshmohite.me). Knowing the subject matters more than knowing the code: a lesson is one file of text and questions.

## What makes one work

- **It is about one wrong idea**, the kind many people hold for years: "a derivative is the height of the curve", "at equilibrium a reaction has stopped". Not a topic.
- **The first question lets the wrong idea show itself.** One option should sound right to someone who holds it. Don't give the answer away in the text, or in the labels of an instrument on the page.
- **Each answer gets its own reply.** Say what is true about the wrong idea, then where it breaks.
- **Ask before you show.** Let them guess what the instrument will do, then run it.
- **The last question is somewhere new**, without the instrument, so a right answer means they have the idea and not the picture.

Four questions and about five minutes is plenty.

## The file

Copy [`src/lib/written/slope.ts`](../src/lib/written/slope.ts), change it, and add it to `LESSONS` in [`src/lib/written/index.ts`](../src/lib/written/index.ts).

| Part | What it is |
|---|---|
| `idea`, `ideaName` | the idea it teaches, as it is on the sample map |
| `mixUp` | the wrong belief, in a sentence. This is what shows on the learner's map |
| `ideas` | added when the learner's map doesn't have the idea yet: it, what it rests on, and what rests on it, lowest first |
| `steps` | the text, the question, and what is said to each kind of answer |
| `trap` | the option the wrong belief leads to. The first and last questions need one |
| `show` | what an instrument does, using the `actions` in its `manifest.ts` |

Maths goes between dollar signs, and `**two stars**` make text bold.

## What the learner's map does

The answers are graded like any others: the idea brightens or dims. Choosing the `trap` puts the mix-up on the map. When the last two answers are both right, the mix-up is cleared and its shadow lifts.

## Try it

```bash
npm test             # checks that every lesson can be answered and only asks instruments for what they can do
npm run dev          # then: new lesson, Ready-made lessons
```

Take it three times: all right, all wrong, and "not sure" throughout. Each way should read well. In the pull request, say where you checked the facts.
