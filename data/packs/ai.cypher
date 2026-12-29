// ============================================================================
// Lumen subject pack: more of AI
// 22 ideas past the maths of training, which the seed holds: how machines learn
// from examples, how chatbots write, how AI sees and draws, using it well, and
// where it goes wrong.
//
// Unlike the other packs it adds to a subject that is already there, so each
// idea is added only where the map doesn't have it (graph/packs.rs). To leave
// the paths people are on as they were, no idea from the seed rests on one of
// these. In every line, the id comes first and then the name.
// ============================================================================

// --- How machines learn --------------------------------------------------------
CREATE (:Concept {
  id: 'training-data', name: 'Training Data', subject: 'ai',
  description: 'The examples a model learns from. What is in them, and what is missing, decides what it can do.',
  mastery: 0.3, confidence: 0.35, importance: 0.9,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'features', name: 'Features', subject: 'ai',
  description: 'The facts about an example a model gets to use, such as a flat\'s size and age when guessing its rent. Deep networks work out many of their own.',
  mastery: 0.22, confidence: 0.27, importance: 0.7,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'classification', name: 'Classification', subject: 'ai',
  description: 'Sorting things into named groups, such as spam or not spam, after learning from examples that were already sorted.',
  mastery: 0.28, confidence: 0.33, importance: 0.8,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'clustering', name: 'Clustering', subject: 'ai',
  description: 'Finding groups in examples nobody has labelled, by putting the ones that are alike together.',
  mastery: 0.1, confidence: 0.15, importance: 0.6,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'reinforcement-learning', name: 'Reinforcement Learning', subject: 'ai',
  description: 'Learning by trying: actions that lead to more reward are made more likely, as in a program learning a game.',
  mastery: 0.08, confidence: 0.13, importance: 0.75,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'test-data', name: 'Test Data', subject: 'ai',
  description: 'Examples kept back during training, to see how a model does on something it has never seen.',
  mastery: 0.25, confidence: 0.3, importance: 0.8,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});

// --- How chatbots work ---------------------------------------------------------
CREATE (:Concept {
  id: 'tokens', name: 'Tokens', subject: 'ai',
  description: 'The pieces a language model reads and writes: whole short words, parts of longer ones, and punctuation.',
  mastery: 0.2, confidence: 0.25, importance: 0.8,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'embeddings', name: 'Embeddings', subject: 'ai',
  description: 'A list of numbers for each token, word or text, arranged so that things used in similar ways end up close together.',
  mastery: 0.12, confidence: 0.17, importance: 0.8,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'language-model', name: 'Language Model', subject: 'ai',
  description: 'A model that gives each possible next token a chance, based on the text so far. Writing is choosing one, adding it, and asking again.',
  mastery: 0.15, confidence: 0.2, importance: 0.95,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'temperature', name: 'Sampling & Temperature', subject: 'ai',
  description: 'How the next token is chosen from the chances. Low temperature keeps to the likeliest; high temperature evens the chances out.',
  mastery: 0.08, confidence: 0.13, importance: 0.65,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'attention', name: 'Attention', subject: 'ai',
  description: 'How a model decides which other tokens matter for this one, such as which noun an \'it\' stands for.',
  mastery: 0.06, confidence: 0.11, importance: 0.85,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'transformer', name: 'Transformer', subject: 'ai',
  description: 'The network design behind most chatbots: layers of attention, each followed by a small neural network.',
  mastery: 0.05, confidence: 0.1, importance: 0.9,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'fine-tuning', name: 'Fine-Tuning', subject: 'ai',
  description: 'Training a model that already knows a lot a little further, on examples of the behaviour you want.',
  mastery: 0.08, confidence: 0.13, importance: 0.7,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});

// --- How AI sees and draws -----------------------------------------------------
CREATE (:Concept {
  id: 'images-as-numbers', name: 'Images as Numbers', subject: 'ai',
  description: 'To a computer a picture is a grid of numbers: how bright each dot is, usually in red, green and blue.',
  mastery: 0.3, confidence: 0.35, importance: 0.65,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'image-filters', name: 'Image Filters', subject: 'ai',
  description: 'A small grid of numbers slid across a picture to pick out one pattern, such as an edge. Networks that see can learn thousands of them.',
  mastery: 0.08, confidence: 0.13, importance: 0.7,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'diffusion-models', name: 'Diffusion Models', subject: 'ai',
  description: 'Making a picture by starting from random noise and removing a little at a time, as learned from pictures that had noise added.',
  mastery: 0.05, confidence: 0.1, importance: 0.7,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});

// --- Using it well -------------------------------------------------------------
CREATE (:Concept {
  id: 'prompting', name: 'Prompts', subject: 'ai',
  description: 'What you write to a model. Saying what you want, for whom, and showing an example usually gets a better answer.',
  mastery: 0.35, confidence: 0.4, importance: 0.7,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'context-window', name: 'Context Window', subject: 'ai',
  description: 'How much text a model can take into account at once, counted in tokens. Anything outside it might as well not have been said.',
  mastery: 0.12, confidence: 0.17, importance: 0.7,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'retrieval', name: 'Looking Things Up First (RAG)', subject: 'ai',
  description: 'Finding passages that fit a question and putting them in the prompt, so the answer can rest on them.',
  mastery: 0.06, confidence: 0.11, importance: 0.7,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'ai-agents', name: 'AI Agents', subject: 'ai',
  description: 'A model that works in a loop: it picks a tool, such as a search, sees what came back, and decides what to do next.',
  mastery: 0.08, confidence: 0.13, importance: 0.7,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});

// --- Where it goes wrong -------------------------------------------------------
CREATE (:Concept {
  id: 'hallucination', name: 'Made-Up Answers', subject: 'ai',
  description: 'When a model writes something false as smoothly as something true, because it writes what is likely and not what it has checked.',
  mastery: 0.2, confidence: 0.25, importance: 0.85,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});
CREATE (:Concept {
  id: 'ai-bias', name: 'Bias in AI', subject: 'ai',
  description: 'When a model treats some people or cases unfairly, often because its training data did or left them out.',
  mastery: 0.15, confidence: 0.2, importance: 0.8,
  last_reviewed: '{TODAY}', next_review: '{NEXT}'
});

// --- Within these ----------------------------------------------------------
MATCH (a:Concept {id: 'training-data'}), (b:Concept {id: 'features'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'training-data'}), (b:Concept {id: 'test-data'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'features'}), (b:Concept {id: 'classification'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'features'}), (b:Concept {id: 'clustering'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'tokens'}), (b:Concept {id: 'embeddings'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'tokens'}), (b:Concept {id: 'language-model'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'language-model'}), (b:Concept {id: 'temperature'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'embeddings'}), (b:Concept {id: 'attention'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'attention'}), (b:Concept {id: 'transformer'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'language-model'}), (b:Concept {id: 'fine-tuning'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'training-data'}), (b:Concept {id: 'fine-tuning'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'images-as-numbers'}), (b:Concept {id: 'image-filters'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'images-as-numbers'}), (b:Concept {id: 'diffusion-models'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'language-model'}), (b:Concept {id: 'prompting'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'tokens'}), (b:Concept {id: 'context-window'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'language-model'}), (b:Concept {id: 'context-window'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'embeddings'}), (b:Concept {id: 'retrieval'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'prompting'}), (b:Concept {id: 'retrieval'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'context-window'}), (b:Concept {id: 'retrieval'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'prompting'}), (b:Concept {id: 'ai-agents'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'context-window'}), (b:Concept {id: 'ai-agents'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'language-model'}), (b:Concept {id: 'hallucination'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'training-data'}), (b:Concept {id: 'ai-bias'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'training-data'}), (b:Concept {id: 'language-model'}) CREATE (a)-[:PREREQUISITE_OF]->(b);

// --- What they rest on elsewhere -------------------------------------------
MATCH (a:Concept {id: 'probability'}), (b:Concept {id: 'classification'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'vector'}), (b:Concept {id: 'clustering'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'expectation'}), (b:Concept {id: 'reinforcement-learning'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'vector'}), (b:Concept {id: 'embeddings'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'probability'}), (b:Concept {id: 'language-model'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'dot-product'}), (b:Concept {id: 'attention'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'neural-network'}), (b:Concept {id: 'transformer'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'vector'}), (b:Concept {id: 'images-as-numbers'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'dot-product'}), (b:Concept {id: 'image-filters'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'neural-network'}), (b:Concept {id: 'diffusion-models'}) CREATE (a)-[:PREREQUISITE_OF]->(b);

// --- Other ties ------------------------------------------------------------
MATCH (a:Concept {id: 'transformer'}), (b:Concept {id: 'language-model'}) CREATE (a)-[:APPLIES_TO]->(b);
MATCH (a:Concept {id: 'gradient-descent'}), (b:Concept {id: 'fine-tuning'}) CREATE (a)-[:RELATED_TO]->(b);
MATCH (a:Concept {id: 'test-data'}), (b:Concept {id: 'overfitting'}) CREATE (a)-[:RELATED_TO]->(b);
MATCH (a:Concept {id: 'classification'}), (b:Concept {id: 'cross-entropy'}) CREATE (a)-[:RELATED_TO]->(b);
MATCH (a:Concept {id: 'reinforcement-learning'}), (b:Concept {id: 'optimization'}) CREATE (a)-[:RELATED_TO]->(b);
MATCH (a:Concept {id: 'temperature'}), (b:Concept {id: 'entropy'}) CREATE (a)-[:RELATED_TO]->(b);
MATCH (a:Concept {id: 'image-filters'}), (b:Concept {id: 'neural-network'}) CREATE (a)-[:RELATED_TO]->(b);
MATCH (a:Concept {id: 'diffusion'}), (b:Concept {id: 'diffusion-models'}) CREATE (a)-[:RELATED_TO]->(b);
MATCH (a:Concept {id: 'retrieval'}), (b:Concept {id: 'hallucination'}) CREATE (a)-[:RELATED_TO]->(b);
MATCH (a:Concept {id: 'reinforcement-learning'}), (b:Concept {id: 'ai-agents'}) CREATE (a)-[:RELATED_TO]->(b);
