// ============================================================================
// Lumen subject pack: Biology
// 15 ideas, from the cell to natural selection, tied into what the learner
// already holds (enzymes change reaction rates, inheritance is probability,
// population growth is a derivative, a neuron inspired the perceptron).
//
// Applied like the chemistry pack, and after it: some ties start there.
// ============================================================================

CREATE (:Concept {
  id: 'cell', name: 'Cell', subject: 'biology',
  description: 'The smallest unit that is alive: a membrane around water, molecules and the DNA that runs it. Plant and animal cells have a nucleus; bacteria do not.',
  mastery: 0.35, confidence: 0.4, importance: 0.95,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'biological-molecules', name: 'Molecules of Life', subject: 'biology',
  description: 'Carbohydrates, lipids, proteins and nucleic acids: large molecules mostly built by joining small units.',
  mastery: 0.25, confidence: 0.3, importance: 0.85,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'cell-membrane', name: 'Cell Membrane', subject: 'biology',
  description: 'A double layer of lipids with proteins in it. It lets small uncharged molecules through and controls the rest.',
  mastery: 0.2, confidence: 0.25, importance: 0.75,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'diffusion', name: 'Diffusion & Osmosis', subject: 'biology',
  description: 'Particles spread from high concentration to low on average; water crosses a membrane towards the more concentrated solution.',
  mastery: 0.2, confidence: 0.25, importance: 0.75,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'enzymes', name: 'Enzymes', subject: 'biology',
  description: 'Catalysts, mostly proteins, that speed a reaction by lowering its activation energy and are not used up.',
  mastery: 0.15, confidence: 0.2, importance: 0.8,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'atp', name: 'ATP', subject: 'biology',
  description: 'The molecule a cell spends for energy: splitting off a phosphate releases energy that drives other work.',
  mastery: 0.12, confidence: 0.2, importance: 0.8,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'cellular-respiration', name: 'Cellular Respiration', subject: 'biology',
  description: 'Cells break down glucose, usually with oxygen, and capture part of the energy released as ATP, giving off CO2 and water.',
  mastery: 0.1, confidence: 0.15, importance: 0.8,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'photosynthesis', name: 'Photosynthesis', subject: 'biology',
  description: 'Plants use light energy to turn CO2 and water into sugar, releasing oxygen.',
  mastery: 0.2, confidence: 0.3, importance: 0.75,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'dna', name: 'DNA', subject: 'biology',
  description: 'A double helix of nucleotides; A pairs with T and C with G, so each strand can rebuild the other.',
  mastery: 0.2, confidence: 0.3, importance: 0.95,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'protein-synthesis', name: 'Protein Synthesis', subject: 'biology',
  description: 'DNA is transcribed into messenger RNA, which ribosomes translate three bases at a time into a chain of amino acids.',
  mastery: 0.08, confidence: 0.15, importance: 0.8,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'cell-division', name: 'Cell Division', subject: 'biology',
  description: 'Mitosis makes two genetically matching cells; meiosis makes four with half the chromosomes, mixed anew.',
  mastery: 0.1, confidence: 0.15, importance: 0.75,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'mendelian-genetics', name: 'Genetics & Inheritance', subject: 'biology',
  description: 'Genes come in versions (alleles), one from each parent; in the simplest cases dominance and chance set the ratios in offspring.',
  mastery: 0.08, confidence: 0.15, importance: 0.75,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'natural-selection', name: 'Natural Selection', subject: 'biology',
  description: 'Where inherited differences change how many offspring survive, the helpful ones become more common over generations.',
  mastery: 0.15, confidence: 0.3, importance: 0.85,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'population-growth', name: 'Population Growth', subject: 'biology',
  description: 'With plenty of resources a population grows exponentially, dN/dt = rN; limits bend it into an S-shaped logistic curve.',
  mastery: 0.05, confidence: 0.1, importance: 0.65,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'neuron', name: 'Neurons & Action Potentials', subject: 'biology',
  description: 'A nerve cell adds up incoming signals and, past a threshold, fires a pulse as ions rush across its membrane.',
  mastery: 0.05, confidence: 0.1, importance: 0.7,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});

// --- Within biology ----------------------------------------------------------
MATCH (a:Concept {id: 'cell'}), (b:Concept {id: 'cell-membrane'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'biological-molecules'}), (b:Concept {id: 'cell-membrane'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'cell-membrane'}), (b:Concept {id: 'diffusion'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'biological-molecules'}), (b:Concept {id: 'enzymes'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'biological-molecules'}), (b:Concept {id: 'atp'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'atp'}), (b:Concept {id: 'cellular-respiration'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'enzymes'}), (b:Concept {id: 'cellular-respiration'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'cell'}), (b:Concept {id: 'cellular-respiration'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'cell'}), (b:Concept {id: 'photosynthesis'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'atp'}), (b:Concept {id: 'photosynthesis'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'biological-molecules'}), (b:Concept {id: 'dna'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'dna'}), (b:Concept {id: 'protein-synthesis'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'dna'}), (b:Concept {id: 'cell-division'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'cell'}), (b:Concept {id: 'cell-division'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'cell-division'}), (b:Concept {id: 'mendelian-genetics'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'mendelian-genetics'}), (b:Concept {id: 'natural-selection'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'diffusion'}), (b:Concept {id: 'neuron'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'cell-membrane'}), (b:Concept {id: 'neuron'}) CREATE (a)-[:PREREQUISITE_OF]->(b);

// --- Bridges to the other subjects --------------------------------------------
MATCH (a:Concept {id: 'chemical-bonding'}), (b:Concept {id: 'biological-molecules'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'concentration'}), (b:Concept {id: 'diffusion'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'reaction-rate'}), (b:Concept {id: 'enzymes'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'probability'}), (b:Concept {id: 'mendelian-genetics'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'derivative'}), (b:Concept {id: 'population-growth'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'gibbs-free-energy'}), (b:Concept {id: 'atp'}) CREATE (a)-[:RELATED_TO]->(b);
MATCH (a:Concept {id: 'conservation-of-energy'}), (b:Concept {id: 'photosynthesis'}) CREATE (a)-[:RELATED_TO]->(b);
MATCH (a:Concept {id: 'electric-field'}), (b:Concept {id: 'neuron'}) CREATE (a)-[:RELATED_TO]->(b);
MATCH (a:Concept {id: 'entropy'}), (b:Concept {id: 'diffusion'}) CREATE (a)-[:RELATED_TO]->(b);
MATCH (a:Concept {id: 'neuron'}), (b:Concept {id: 'perceptron'}) CREATE (a)-[:APPLIES_TO]->(b);
MATCH (a:Concept {id: 'natural-selection'}), (b:Concept {id: 'optimization'}) CREATE (a)-[:RELATED_TO]->(b);
MATCH (a:Concept {id: 'natural-selection'}), (b:Concept {id: 'population-growth'}) CREATE (a)-[:RELATED_TO]->(b);
