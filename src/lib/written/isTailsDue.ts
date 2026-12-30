import type { Show, WrittenLesson } from "./types";

const coin = (action: string, args: Record<string, unknown> = {}): Show => ({ on: "chance_lab", action, args });

export const isTailsDue: WrittenLesson = {
  id: "is-tails-due",
  idea: "probability",
  ideaName: "Probability",
  subject: "maths",
  title: "Is tails due?",
  minutes: 5,
  mixUp: "After a run of heads, tails becomes more likely.",
  ideas: [
    { name: "Probability", subject: "maths", about: "How likely something is, from 0 (never) to 1 (certain)." },
    { name: "Expected Value", subject: "maths", about: "What you get on average, over very many tries.", rests_on: ["Probability"] },
  ],
  steps: [
    {
      text: "You flip an ordinary coin. Heads. Heads again. And again, and again, and again: **five heads in a row**.",
      show: [coin("set_experiment", { kind: "coin" })],
      ask: {
        kind: "mcq",
        prompt: "What will the next flip be?",
        options: ["Probably tails: it's due", "Probably heads: it's on a roll", "Either one, just as likely"],
        answer: "Either one, just as likely",
        trap: "Probably tails: it's due",
      },
      right: { text: "Right. Let's check it anyway. Here are 5,000 flips. Each time five heads came in a row, I noted what came next: **84 heads and 85 tails**. About even, like any other flip.\n\nThe coin doesn't know what it did before.", show: [coin("throw_it", { times: 5000 })] },
      mixedUp: { text: "Many people feel that. So let's count. Here are 5,000 flips. Each time five heads came in a row, I noted what came next: **84 heads and 85 tails**. About even, like any other flip.\n\nFor tails to be due, the coin would have to remember. It is only a piece of metal.", show: [coin("throw_it", { times: 5000 })] },
      wrong: { text: "Let's count. Here are 5,000 flips. Each time five heads came in a row, I noted what came next: **84 heads and 85 tails**. About even, like any other flip.\n\nThe coin can't be on a roll, because it doesn't know what it did before.", show: [coin("throw_it", { times: 5000 })] },
    },
    {
      text: "And yet, look at the line. It began with 70% heads after ten flips, and ended very close to 50%.",
      ask: {
        kind: "mcq",
        prompt: "If no tails were due, how did it get back to a half?",
        options: ["The early heads were swamped by thousands of ordinary flips", "Tails came up more often for a while, to make up for it", "The coin wore down evenly"],
        answer: "The early heads were swamped by thousands of ordinary flips",
      },
      right: { text: "Yes. After ten flips there were 4 more heads than tails. After 5,000 there were 52 more, so nothing was paid back. But 4 in ten is a lot, and 52 in 5,000 is about 1%. The early luck just stopped mattering." },
      wrong: { text: "Nothing was paid back, and nothing changed about the coin. After ten flips there were 4 more heads than tails, and after 5,000 there were 52 more. But 4 in ten is a lot, and 52 in 5,000 is about 1%. The early luck was swamped." },
    },
    {
      text: "Five heads in a row still feels strange. So here's a guess to make: somebody flips a coin **100 times**, and starts again if you ask.",
      ask: {
        kind: "predict",
        prompt: "How often would those 100 flips have five heads in a row, somewhere?",
        options: ["About 1 time in 30", "About 8 times in 10", "About half the time"],
        answer: "About 8 times in 10",
      },
      right: { text: "Yes, about 81% of the time. Here is one such hundred. A ring marks a flip that came right after five heads. There are only two here, and both are tails, but two are far too few to mean anything. Over 5,000 flips it was 84 and 85.\n\nReal luck has more runs in it than people expect. Ask someone to make up 100 flips, and they'll hardly dare write five the same.", show: [coin("set_experiment", { kind: "coin" }), coin("throw_it", { times: 100 })] },
      wrong: { text: "It's about 8 times in 10. Five in a row from one try is rare, 1 in 32, but 100 flips give it nearly a hundred places to start. Here is one such hundred. A ring marks a flip that came right after five heads. There are only two here, and both are tails, but two are far too few to mean anything. Over 5,000 flips it was 84 and 85.\n\nReal luck has more runs in it than people expect. Ask someone to make up 100 flips, and they'll hardly dare write five the same.", show: [coin("set_experiment", { kind: "coin" }), coin("throw_it", { times: 100 })] },
    },
    {
      text: "Last one. In a lottery, number 17 hasn't been drawn for a whole year. A friend says: *“Play 17, it has to come soon.”*",
      ask: {
        kind: "mcq",
        prompt: "What do you tell them?",
        options: ["17 is as likely as any other number", "Good thinking: it has waited the longest", "Avoid 17: it is clearly unlucky"],
        answer: "17 is as likely as any other number",
        trap: "Good thinking: it has waited the longest",
      },
      right: { text: "Right. The balls don't keep a diary. A year without 17 says nothing about the next draw." },
      mixedUp: { text: "It feels as if it has been waiting. But the balls don't keep a diary, any more than the coin did. 17 is exactly as likely as it was a year ago." },
      wrong: { text: "Unlucky is the same idea the other way round: it needs the balls to remember. They don't. 17 is exactly as likely as it was a year ago." },
    },
  ],
  end: "**Chance has no memory.** Over many tries the share settles, because old luck is swamped, not because it is paid back. This goes for things that start afresh each time, like coins, dice and lotteries. Cards dealt from one pack are different: an ace that has gone can't come again.",
};
