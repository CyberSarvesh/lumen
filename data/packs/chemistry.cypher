// ============================================================================
// Lumen subject pack: Chemistry
// 15 ideas, from the atom to free energy, tied into the maths and physics the
// learner already holds (rates are derivatives, pH is a logarithm, enthalpy is
// energy conservation, gases are kinetic energy on average).
//
// Applied by GraphStore::apply_subject_packs whenever the graph has no
// 'chemistry' idea yet: on a fresh seed, on a reset, and once on an existing
// store when the app starts. {TODAY} and {NEXT} become dates at that moment,
// so a new subject never arrives already fading.
// ============================================================================

CREATE (:Concept {
  id: 'atom', name: 'Atom', subject: 'chemistry',
  description: 'A nucleus of protons and neutrons with electrons around it; the number of protons fixes the element.',
  mastery: 0.35, confidence: 0.4, importance: 0.95,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'periodic-table', name: 'Periodic Table', subject: 'chemistry',
  description: 'Elements ordered by atomic number; rows fill electron shells, so properties repeat down each column.',
  mastery: 0.25, confidence: 0.3, importance: 0.85,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'electron-configuration', name: 'Electron Configuration', subject: 'chemistry',
  description: 'How an atom\'s electrons fill shells and orbitals; the outer (valence) electrons decide how it reacts.',
  mastery: 0.15, confidence: 0.2, importance: 0.8,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'electronegativity', name: 'Electronegativity', subject: 'chemistry',
  description: 'How strongly an atom pulls shared electrons towards itself; rises across a period and up a group.',
  mastery: 0.1, confidence: 0.2, importance: 0.65,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'chemical-bonding', name: 'Chemical Bonding', subject: 'chemistry',
  description: 'Atoms held together by shared (covalent) or transferred (ionic) electrons, lowering their energy.',
  mastery: 0.15, confidence: 0.2, importance: 0.9,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'mole', name: 'The Mole', subject: 'chemistry',
  description: 'A count of particles: 6.022 x 10^23 of them. Molar mass turns grams into moles.',
  mastery: 0.2, confidence: 0.25, importance: 0.9,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'chemical-equations', name: 'Balancing Equations', subject: 'chemistry',
  description: 'A reaction written so every atom on the left appears on the right: mass is conserved.',
  mastery: 0.3, confidence: 0.35, importance: 0.8,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'stoichiometry', name: 'Stoichiometry', subject: 'chemistry',
  description: 'Using a balanced equation\'s mole ratios to find how much reacts and how much forms.',
  mastery: 0.08, confidence: 0.15, importance: 0.75,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'concentration', name: 'Concentration', subject: 'chemistry',
  description: 'Amount of solute per volume of solution, usually in moles per litre (molarity).',
  mastery: 0.12, confidence: 0.2, importance: 0.7,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'acids-and-bases', name: 'Acids, Bases & pH', subject: 'chemistry',
  description: 'Acids give H+ ions, bases take them; pH = -log10[H+], so each pH step is a factor of ten.',
  mastery: 0.1, confidence: 0.15, importance: 0.75,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'reaction-rate', name: 'Reaction Rate', subject: 'chemistry',
  description: 'How fast concentration changes in time, d[A]/dt; raised by concentration, temperature and catalysts.',
  mastery: 0.05, confidence: 0.1, importance: 0.7,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'chemical-equilibrium', name: 'Chemical Equilibrium', subject: 'chemistry',
  description: 'When forward and reverse rates are equal, concentrations stop changing; K describes the balance.',
  mastery: 0.05, confidence: 0.1, importance: 0.75,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'enthalpy', name: 'Enthalpy', subject: 'chemistry',
  description: 'Heat taken in or given out at constant pressure; breaking bonds costs energy, forming them releases it.',
  mastery: 0.05, confidence: 0.1, importance: 0.75,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'ideal-gas-law', name: 'Ideal Gas Law', subject: 'chemistry',
  description: 'PV = nRT: pressure, volume, amount and temperature of a gas, from particles\' average kinetic energy.',
  mastery: 0.1, confidence: 0.15, importance: 0.65,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'gibbs-free-energy', name: 'Gibbs Free Energy', subject: 'chemistry',
  description: 'G = H - TS decides whether a reaction goes on its own: it does when G falls.',
  mastery: 0.02, confidence: 0.1, importance: 0.7,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});

// --- Within chemistry ---------------------------------------------------------
MATCH (a:Concept {id: 'atom'}), (b:Concept {id: 'periodic-table'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'atom'}), (b:Concept {id: 'electron-configuration'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'electron-configuration'}), (b:Concept {id: 'electronegativity'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'periodic-table'}), (b:Concept {id: 'electronegativity'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'electronegativity'}), (b:Concept {id: 'chemical-bonding'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'atom'}), (b:Concept {id: 'mole'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'atom'}), (b:Concept {id: 'chemical-equations'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'mole'}), (b:Concept {id: 'stoichiometry'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'chemical-equations'}), (b:Concept {id: 'stoichiometry'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'mole'}), (b:Concept {id: 'concentration'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'concentration'}), (b:Concept {id: 'acids-and-bases'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'concentration'}), (b:Concept {id: 'reaction-rate'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'reaction-rate'}), (b:Concept {id: 'chemical-equilibrium'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'chemical-bonding'}), (b:Concept {id: 'enthalpy'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'mole'}), (b:Concept {id: 'ideal-gas-law'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'enthalpy'}), (b:Concept {id: 'gibbs-free-energy'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'chemical-equilibrium'}), (b:Concept {id: 'gibbs-free-energy'}) CREATE (a)-[:PREREQUISITE_OF]->(b);

// --- Bridges from maths and physics -------------------------------------------
MATCH (a:Concept {id: 'derivative'}), (b:Concept {id: 'reaction-rate'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'logarithm'}), (b:Concept {id: 'acids-and-bases'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'conservation-of-energy'}), (b:Concept {id: 'enthalpy'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'kinetic-energy'}), (b:Concept {id: 'ideal-gas-law'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'entropy'}), (b:Concept {id: 'gibbs-free-energy'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'electric-field'}), (b:Concept {id: 'chemical-bonding'}) CREATE (a)-[:RELATED_TO]->(b);
