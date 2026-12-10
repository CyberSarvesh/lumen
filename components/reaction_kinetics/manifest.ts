import type { ComponentManifest } from "../types";

export const manifest: ComponentManifest = {
  id: "reaction_kinetics",
  title: "Reaction Rate & Equilibrium",
  subject: "chemistry",
  description:
    "Watch A turn into B (A ⇌ B, exothermic) as particles and as concentration curves. The tangent to [A] shows the rate as a slope. Change the temperature, add a catalyst, make it one-way, or add more A to the equilibrium and see Le Chatelier's principle play out.",
  concepts: ["reaction-rate", "chemical-equilibrium", "concentration", "enthalpy"],
  state: {
    temperature: 300,
    catalyst: false,
    reversible: true,
    startConcentration: 1.0,
    time: 0,
    A: 1.0,
    B: 0,
    rateForward: 0.05,
    rateReverse: 0,
    K: 8,
    atEquilibrium: false,
    running: false,
  },
  actions: {
    set_temperature: {
      args: { kelvin: "number" },
      desc: "Set the temperature in kelvin (280 to 380). Hotter is faster; this reaction is exothermic, so hotter also leaves less B at equilibrium",
    },
    set_catalyst: {
      args: { on: "boolean" },
      desc: "Add or remove a catalyst: lowers both activation energies, so it gets to equilibrium faster without moving it",
    },
    set_reversible: {
      args: { on: "boolean" },
      desc: "Allow B to turn back into A (equilibrium) or not (runs to completion)",
    },
    set_start: {
      args: { concentration: "number" },
      desc: "Restart with this starting [A] in mol/L (0.4 to 2.0) and no B",
    },
    run: { args: {}, desc: "Start or resume the reaction" },
    pause: { args: {}, desc: "Pause the reaction" },
    reset: { args: {}, desc: "Start over from the starting [A]; the last run stays as a faint ghost for comparison" },
    add_reactant: {
      args: { amount: "number" },
      desc: "Add this much A (mol/L, up to 1.0) to the mixture now, e.g. at equilibrium to show Le Chatelier's principle",
    },
    annotate: {
      args: { text: "string" },
      desc: "Show an explanatory callout over the concentration graph",
    },
  },
  events: ["param_changed", "reached_equilibrium", "reactant_added", "run_finished"],
};
