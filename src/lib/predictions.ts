// "Predict first": guess what an instrument is about to do, then watch it do it.
// A guess is only for you. It is never graded, and never changes the map.
import type { Show } from "./written/types";

export interface Prediction {
  id: string;
  /** The instrument it is played on. */
  on: string;
  /** Gets the instrument ready, showing nothing of the answer. */
  setup: Show[];
  ask: string;
  options: string[];
  answer: string;
  reveal: Show[];
  why: string;
}

const on = (id: string) => (action: string, args: Record<string, unknown> = {}): Show => ({ on: id, action, args });
const plot = on("function_plotter");
const ball = on("gradient_descent");
const lab = on("projectile_lab");
const flask = on("reaction_kinetics");
const cell = on("cell_explorer");
const words = on("next_word");
const net = on("tiny_network");
const waves = on("wave_lab");
const oneWave = [waves("rewind"), waves("second_wave", { on: false }), waves("set_wave", { size: 0.3, length: 2 })];
const luck = on("chance_lab");
const life = on("selection_lab");
const firstBeetles = [life("set_birds", { on: true }), life("set_ground", { shade: "light" }), life("set_variety", { on: true })];
const sentence = on("attention_lab");
const fromIt = [sentence("only_look_back", { on: false }), sentence("set_sentence", { sentence: "tired" }), sentence("show_look", { which: 2 })];

const freshFlask = [flask("set_temperature", { kelvin: 320 }), flask("set_catalyst", { on: false }), flask("set_reversible", { on: true }), flask("set_start", { concentration: 1 })];
const bowl = [ball("set_mode", { mode: "1d" }), ball("set_surface", { surface: "quadratic" })];
const earth = [lab("clear_comparison"), lab("set_gravity", { g: "earth" })];

export const PREDICTIONS: readonly Prediction[] = [
  {
    id: "top-of-the-wave",
    on: "function_plotter",
    setup: [plot("set_expr", { expr: "sin(x)" }), plot("set_point", { x0: 0 }), plot("show_tangent", { visible: true })],
    ask: "The point slides up to the top of the wave, where the curve is $1$ high. What does its slope become?",
    options: ["$1$", "$0$", "It keeps growing"],
    answer: "$0$",
    reveal: [plot("set_point", { x0: 1.5708 })],
    why: "At the top the curve has stopped climbing and hasn't started to fall, so the tangent lies flat.",
  },
  {
    id: "through-zero",
    on: "function_plotter",
    setup: [plot("set_expr", { expr: "x^3 - 2*x" }), plot("set_point", { x0: -1.5 }), plot("show_tangent", { visible: true })],
    ask: "At $x = 0$ this curve passes through a height of $0$. What about its slope there?",
    options: ["Below zero: it is going downhill", "Zero, like the height", "Above zero: it is going uphill"],
    answer: "Below zero: it is going downhill",
    reveal: [plot("set_point", { x0: 0 })],
    why: "The height is $0$, but the curve is on its way down, with a slope of $-2$. Height and slope don't have to match.",
  },
  {
    id: "twice-as-far-out",
    on: "function_plotter",
    setup: [plot("set_expr", { expr: "x^2" }), plot("set_point", { x0: 1 }), plot("show_tangent", { visible: true })],
    ask: "At $x = 1$ the slope of $x^2$ is $2$. What is it twice as far out, at $x = 2$?",
    options: ["$2$: the same", "$8$: four times as much", "$4$: twice as much"],
    answer: "$4$: twice as much",
    reveal: [plot("set_point", { x0: 2 })],
    why: "The height goes up four times, from $1$ to $4$, but the slope only doubles, from $2$ to $4$. For $x^2$ the slope is always $2x$.",
  },
  {
    id: "two-valleys",
    on: "gradient_descent",
    setup: [ball("set_mode", { mode: "1d" }), ball("set_surface", { surface: "nonconvex" }), ball("set_learning_rate", { lr: 0.1 }), ball("set_start", { x: 2.5 })],
    ask: "The left valley is deeper. The ball starts high on the right. Where does it end up?",
    options: ["In the deeper valley on the left", "In the nearer valley on the right", "Balanced on the hump between them"],
    answer: "In the nearer valley on the right",
    reveal: [ball("step", { count: 12 })],
    why: "It only feels the slope under it, so it can't know there is a deeper valley further on. It settles in the first one it reaches.",
  },
  {
    id: "already-there",
    on: "gradient_descent",
    setup: [...bowl, ball("set_learning_rate", { lr: 0.9 }), ball("set_start", { x: 0 })],
    ask: "The ball starts exactly at the bottom, with a large learning rate. What happens when it takes steps?",
    options: ["It jumps out and swings from side to side", "It stays where it is", "It rolls slowly to the left"],
    answer: "It stays where it is",
    reveal: [ball("step", { count: 6 })],
    why: "Each step is the learning rate times the slope. The slope at the bottom is zero, so every step has no length at all.",
  },
  {
    id: "in-one-step",
    on: "gradient_descent",
    setup: [...bowl, ball("set_start", { x: 2.5 }), ball("set_learning_rate", { lr: 0.5 })],
    ask: "On this bowl the slope is always twice the distance to the bottom. With a learning rate of $0.5$, how many steps does it take?",
    options: ["One", "About ten", "It never quite arrives"],
    answer: "One",
    reveal: [ball("step", { count: 1 })],
    why: "Half of twice the distance is the distance itself, so the first step lands exactly on the bottom. Real losses are never this tidy.",
  },
  {
    id: "thirty-and-sixty",
    on: "projectile_lab",
    setup: [...earth, lab("set_launch", { speed: 20, angle: 30, height: 0 }), lab("compare")],
    ask: "This is a throw at 30°. Thrown just as fast at 60°, where does the ball land?",
    options: ["Further away", "Nearer", "In the same place"],
    answer: "In the same place",
    reveal: [lab("set_launch", { angle: 60 }), lab("launch")],
    why: "At 60° it stays up longer but moves sideways more slowly, and the two cancel out exactly. Any two angles that add up to 90° do this.",
  },
  {
    id: "twice-as-fast",
    on: "projectile_lab",
    setup: [...earth, lab("set_launch", { speed: 10, angle: 45, height: 0 }), lab("compare")],
    ask: "This is a throw at 10 m/s. Thrown at 20 m/s, how far does it go?",
    options: ["Twice as far", "Four times as far", "About half as far again"],
    answer: "Four times as far",
    reveal: [lab("set_launch", { speed: 20 }), lab("launch")],
    why: "It moves sideways twice as fast, and it also stays in the air twice as long. Twice times twice is four.",
  },
  {
    id: "on-the-moon",
    on: "projectile_lab",
    setup: [...earth, lab("set_launch", { speed: 10, angle: 45, height: 0 }), lab("compare")],
    ask: "This is a throw on Earth. The Moon's gravity is about a sixth as strong. How far does the same throw go there?",
    options: ["About six times as far", "About twice as far", "It never comes down"],
    answer: "About six times as far",
    reveal: [lab("set_gravity", { g: "moon" }), lab("launch")],
    why: "With a sixth of the pull it stays up six times as long, and it moves sideways at the same speed all that time.",
  },
  {
    id: "more-heat",
    on: "reaction_kinetics",
    setup: [...freshFlask, flask("run")],
    ask: "This reaction gives out heat. Heating the flask makes it settle faster. What happens to how much B there is in the end?",
    options: ["A little more B", "A little less B", "Exactly the same"],
    answer: "A little less B",
    reveal: [flask("reset"), flask("set_temperature", { kelvin: 380 }), flask("run")],
    why: "Heat speeds up both directions, but the way back more. So it arrives sooner, at a balance with slightly less B.",
  },
  {
    id: "with-a-catalyst",
    on: "reaction_kinetics",
    setup: [...freshFlask, flask("run")],
    ask: "Now the same again with a catalyst. How will the end compare?",
    options: ["More B than before", "The same amounts, sooner", "The same amounts, later"],
    answer: "The same amounts, sooner",
    reveal: [flask("reset"), flask("set_catalyst", { on: true }), flask("run")],
    why: "A catalyst makes both directions easier by the same factor. It gets you to the balance sooner, and doesn't move it.",
  },
  {
    id: "no-way-back",
    on: "reaction_kinetics",
    setup: [...freshFlask, flask("run")],
    ask: "Now B can't turn back into A any more. What is left at the end?",
    options: ["Mostly B, and still a little A", "Half and half", "Almost only B"],
    answer: "Almost only B",
    reveal: [flask("reset"), flask("set_reversible", { on: false }), flask("run")],
    why: "It was the way back that kept some A in the flask. Without it, A runs down towards nothing.",
  },
  {
    id: "only-in-plants",
    on: "cell_explorer",
    setup: [cell("set_cell", { cell: "plant" })],
    ask: "How many of the parts drawn in this plant cell would you not find in an animal cell?",
    options: ["One: the chloroplast", "Three", "About half of them"],
    answer: "Three",
    reveal: [cell("show_differences")],
    why: "The cell wall, the chloroplast and the large central vacuole. Everything else drawn here is in both.",
  },
  {
    id: "where-atp-is-made",
    on: "cell_explorer",
    setup: [cell("set_cell", { cell: "animal" })],
    ask: "Which part makes most of this cell's ATP, the molecule it spends to get work done?",
    options: ["The nucleus", "The lysosome", "The mitochondrion"],
    answer: "The mitochondrion",
    reveal: [cell("select_part", { part: "mitochondrion" })],
    why: "Its inner membrane is folded, which leaves more room for the machinery that makes ATP.",
  },
  {
    id: "where-proteins-are-made",
    on: "cell_explorer",
    setup: [cell("set_cell", { cell: "animal" })],
    ask: "The nucleus holds the instructions for making proteins. Which part actually joins them together?",
    options: ["The ribosomes", "The nucleus itself", "The Golgi apparatus"],
    answer: "The ribosomes",
    reveal: [cell("select_part", { part: "ribosomes" })],
    why: "Ribosomes read a copy of the instructions and join amino acids in that order. The Golgi apparatus packs up what they make.",
  },
  {
    id: "a-place-it-never-read",
    on: "next_word",
    setup: [words("set_temperature", { value: 0 }), words("set_text", { text: "The capital of Japan is" })],
    ask: "It has read about Japan. Atlantis is nowhere in what it read. What will it write after “The capital of Atlantis is”?",
    options: ["Nothing: it stops", "“Paris”, just as smoothly", "That it doesn't know"],
    answer: "“Paris”, just as smoothly",
    reveal: [words("set_text", { text: "The capital of Atlantis is" }), words("write", { count: 1 })],
    why: "In what it read, “is” was always followed by a city, and most often by Paris. It gives the likeliest next word, and has no way to tell that this one is false.",
  },
  {
    id: "turn-it-up",
    on: "next_word",
    setup: [words("set_temperature", { value: 1 }), words("set_text", { text: "The cat sat on the" })],
    ask: "The temperature goes up from 1 to 2. What happens to the chances?",
    options: ["They come closer together", "The likeliest word gets likelier still", "They stay the same, but it writes faster"],
    answer: "They come closer together",
    reveal: [words("set_temperature", { value: 2 })],
    why: "A high temperature evens the chances out, so unlikely words get picked more often. The writing is more surprising, and makes less sense.",
  },
  {
    id: "all-the-way-down",
    on: "next_word",
    setup: [words("set_temperature", { value: 1 }), words("set_text", { text: "The old sailor" })],
    ask: "At temperature 0, how many of these words can still be picked?",
    options: ["All of them", "The top three", "Only one"],
    answer: "Only one",
    reveal: [words("set_temperature", { value: 0 })],
    why: "At 0 it always takes the word at the top, so the same start gives the same sentence every time.",
  },
  {
    id: "no-neurons",
    on: "tiny_network",
    setup: [net("place_dots", { layout: "ring" }), net("set_neurons", { count: 0 })],
    ask: "The warm dots sit in the middle, with cool ones all round. With no neurons in between, it trains for a long time. What happens?",
    options: ["It learns to draw a ring, slowly", "It never gets there", "It gets there, but only on new dots"],
    answer: "It never gets there",
    reveal: [net("train", { passes: 400 })],
    why: "Without neurons it can only weigh left against right and up against down, and that always gives a straight line. No straight line goes round a ring, however long it trains.",
  },
  {
    id: "eight-neurons",
    on: "tiny_network",
    setup: [net("place_dots", { layout: "corners" }), net("set_neurons", { count: 8 })],
    ask: "Now it has 8 neurons, and warm dots in two opposite corners. Nobody tells it what a corner is. Can it still sort them?",
    options: ["Yes, it bends its line to fit", "No, it has to be told the rule", "Only half of them"],
    answer: "Yes, it bends its line to fit",
    reveal: [net("train", { passes: 400 })],
    why: "Each neuron adds one bend. Training turns the bends, a little at a time, until together they go round the dots. The rule was never written down for it.",
  },
  {
    id: "too-long-on-messy",
    on: "tiny_network",
    setup: [net("place_dots", { layout: "messy" }), net("set_neurons", { count: 8 }), net("train", { passes: 20 })],
    ask: "Some of these dots have the wrong colour by accident. After 20 passes it gets 19% of new dots wrong. What about after 400 more?",
    options: ["Fewer wrong", "About the same", "More wrong"],
    answer: "More wrong",
    reveal: [net("train", { passes: 400 })],
    why: "It gets every one of its own dots right, by bending round the ones with the wrong colour too. New dots don't have those accidents in the same places.",
  },
  {
    id: "tired-or-flat",
    on: "attention_lab",
    setup: fromIt,
    ask: "“It” looks at the dog, because the dog is the one that can be tired. The last word changes to “flat”, and nothing else. Where does “it” look now?",
    options: ["Still at the dog", "At the ball", "At both the same"],
    answer: "At the ball",
    reveal: [sentence("set_sentence", { sentence: "flat" })],
    why: "First “it” finds the word that describes it. Knowing it is something flat, it looks again, and a ball fits that better than a dog.",
  },
  {
    id: "looking-back",
    on: "attention_lab",
    setup: fromIt,
    ask: "A chatbot reads from left to right, so a word can't see what comes after it. What happens to “it” then?",
    options: ["Nothing: it still finds the dog", "It looks at no word at all", "It can't tell the dog from the ball"],
    answer: "It can't tell the dog from the ball",
    reveal: [sentence("only_look_back", { on: true })],
    why: "“Tired” comes later, so there is nothing yet to say which one is meant. The dog and the ball get about the same. A chatbot settles it at the word “tired”, which can look back at both.",
  },
  {
    id: "past-the-nearest",
    on: "attention_lab",
    setup: [sentence("only_look_back", { on: false }), sentence("set_sentence", { sentence: "keys" }), sentence("look_from", { word: "The" })],
    ask: "“Are” has to match the word it belongs to. The car is the nearest thing before it, and the keys are further back. Which does “are” look at most?",
    options: ["The keys", "The car", "Both the same"],
    answer: "The keys",
    reveal: [sentence("look_from", { word: "are" })],
    why: "It goes by what fits, not by what is near: “are” needs more than one of something, and there is only one car. Far-off words are as easy to reach as close ones.",
  },
  {
    id: "tops-on-tops",
    on: "wave_lab",
    setup: oneWave,
    ask: "A second wave joins this one: the same size, going the same way, its tops on the first one's tops. How high do the tops get?",
    options: ["Twice as high", "The same height: they share", "Four times as high"],
    answer: "Twice as high",
    reveal: [waves("second_wave", { on: true, shift: 0, opposite: false, size: 0.3 })],
    why: "Where two waves meet, their heights simply add. Top on top gives twice the height, and dip on dip twice the depth.",
  },
  {
    id: "dips-on-tops",
    on: "wave_lab",
    setup: [...oneWave, waves("second_wave", { on: true, shift: 0, opposite: false, size: 0.3 })],
    ask: "Now the second wave slips back by half a wave, so its dips fall on the first one's tops. What is left?",
    options: ["Waves half as high", "Nothing: flat water", "Waves twice as short"],
    answer: "Nothing: flat water",
    reveal: [waves("second_wave", { shift: 180 })],
    why: "Up and down by the same amount add up to nothing, everywhere at once. Noise-cancelling headphones do this with sound.",
  },
  {
    id: "head-on",
    on: "wave_lab",
    setup: [...oneWave, waves("play")],
    ask: "The cork is bobbing. Now the same wave comes from the other side too, and they run through each other. What does this cork do?",
    options: ["It bobs twice as high", "It gets pushed to one side", "It stops, while the water beside it keeps moving"],
    answer: "It stops, while the water beside it keeps moving",
    reveal: [waves("second_wave", { on: true, shift: 0, opposite: true, size: 0.3 })],
    why: "At this spot the two always cancel. A quarter of a wave to either side they always build up. That is a standing wave, as on a guitar string, and the still spots are its nodes.",
  },
  {
    id: "after-five-heads",
    on: "chance_lab",
    setup: [luck("set_experiment", { kind: "coin" })],
    ask: "The coin is about to be flipped 5,000 times. Look only at the flips that come right after five heads in a row. What are they?",
    options: ["Mostly tails, to even things out", "Mostly heads, as it's on a roll", "About as many heads as tails"],
    answer: "About as many heads as tails",
    reveal: [luck("throw_it", { times: 5000 })],
    why: "A coin has no memory, so five heads before it change nothing. The count at the bottom right shows it.",
  },
  {
    id: "two-dice",
    on: "chance_lab",
    setup: [luck("set_experiment", { kind: "two_dice" })],
    ask: "Two dice, added up, 2,000 times. Which total comes up most?",
    options: ["7", "12", "They all come up about the same"],
    answer: "7",
    reveal: [luck("throw_it", { times: 2000 })],
    why: "There are six ways to make 7, and only one way to make 12: two sixes. Every way is as likely as the others, so 7 comes up about six times as often.",
  },
  {
    id: "a-small-try",
    on: "chance_lab",
    setup: [luck("set_experiment", { kind: "coin" })],
    ask: "You win if 60% or more are heads. Would you rather flip 10 times, or 1,000?",
    options: ["1,000: more chances to win", "10", "It makes no difference"],
    answer: "10",
    reveal: [luck("throw_it", { times: 1000 })],
    why: "Look how the line swings at first, and then settles near a half. Ten flips reach 60% heads in more than a third of tries. A thousand practically never do.",
  },
  {
    id: "dark-ground",
    on: "selection_lab",
    setup: firstBeetles,
    ask: "The ground turns dark. After 25 generations, what are the beetles like?",
    options: ["Still mostly light", "Mostly dark", "Half light, half dark"],
    answer: "Mostly dark",
    reveal: [life("set_ground", { shade: "dark" }), life("pass_generations", { count: 25 })],
    why: "Birds find the light ones first, so darker beetles leave more young, over and over. No single beetle changed its colour.",
  },
  {
    id: "all-alike",
    on: "selection_lab",
    setup: [...firstBeetles, life("set_variety", { on: false }), life("set_ground", { shade: "dark" })],
    ask: "Now every beetle is the same light brown, and the young are exact copies. The ground is dark and the birds are hungry. What happens in 25 generations?",
    options: ["They stay the same light brown", "They darken, only more slowly", "They darken faster, as they need it more"],
    answer: "They stay the same light brown",
    reveal: [life("pass_generations", { count: 25 })],
    why: "Birds can only choose between beetles that differ. With no differences there is nothing to choose, however much it would help to be dark.",
  },
  {
    id: "no-birds",
    on: "selection_lab",
    setup: [...firstBeetles, life("set_birds", { on: false }), life("set_ground", { shade: "dark" })],
    ask: "Dark ground again, and beetles that differ, but no birds. What happens in 25 generations?",
    options: ["They turn dark, to match the ground", "They turn dark, but take longer", "They stay mostly light"],
    answer: "They stay mostly light",
    reveal: [life("pass_generations", { count: 25 })],
    why: "Nothing picks out the light ones any more, so being dark is no help. The average wanders a little, by luck, and heads nowhere.",
  },
];

export const predictionsFor = (instrument: string) => PREDICTIONS.filter((p) => p.on === instrument);
