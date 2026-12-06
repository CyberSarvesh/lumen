// ============================================================================
// Lumen — Seed Knowledge Graph (Relate by Neo4j / openCypher)
// 48 concepts across Maths, Physics, and AI/ML with cross-subject links,
// 3 past learning sessions, 3 past comprehension checks, and 2 unresolved
// misconceptions.
// ============================================================================

// --- Constraints & Indexes --------------------------------------------------
CREATE CONSTRAINT concept_id_unique FOR (c:Concept) REQUIRE c.id IS UNIQUE;
CREATE CONSTRAINT misconception_id_unique FOR (m:Misconception) REQUIRE m.id IS UNIQUE;
CREATE CONSTRAINT session_id_unique FOR (s:Session) REQUIRE s.id IS UNIQUE;
CREATE CONSTRAINT check_id_unique FOR (k:Check) REQUIRE k.id IS UNIQUE;
CREATE CONSTRAINT component_id_unique FOR (p:Component) REQUIRE p.id IS UNIQUE;

// --- Maths Concepts (18) ----------------------------------------------------
CREATE (:Concept {
  id: 'function', name: 'Function', subject: 'maths',
  description: 'A rule mapping each input x in a domain to a unique output f(x).',
  mastery: 0.90, confidence: 0.92, importance: 0.95,
  last_reviewed: '2026-11-28', next_review: '2026-12-20'
});
CREATE (:Concept {
  id: 'slope', name: 'Slope', subject: 'maths',
  description: 'Rate of change of a line: rise over run (delta y / delta x).',
  mastery: 0.82, confidence: 0.85, importance: 0.85,
  last_reviewed: '2026-11-30', next_review: '2026-12-18'
});
CREATE (:Concept {
  id: 'limit', name: 'Limit', subject: 'maths',
  description: 'The value a function approaches as its input approaches a point.',
  mastery: 0.64, confidence: 0.65, importance: 0.80,
  last_reviewed: '2026-12-01', next_review: '2026-12-10'
});
CREATE (:Concept {
  id: 'secant-line', name: 'Secant Line', subject: 'maths',
  description: 'A straight line intersecting a curve at two distinct points, giving average rate of change.',
  mastery: 0.72, confidence: 0.75, importance: 0.60,
  last_reviewed: '2026-12-01', next_review: '2026-12-15'
});
CREATE (:Concept {
  id: 'tangent-line', name: 'Tangent Line', subject: 'maths',
  description: 'The straight line that best approximates a smooth curve at a single point x0.',
  mastery: 0.45, confidence: 0.48, importance: 0.82,
  last_reviewed: '2026-12-03', next_review: '2026-12-06'
});
CREATE (:Concept {
  id: 'derivative', name: 'Derivative', subject: 'maths',
  description: 'Instantaneous rate of change of a function at a point — the slope of its tangent line.',
  mastery: 0.32, confidence: 0.35, importance: 0.98,
  last_reviewed: '2026-12-03', next_review: '2026-12-05'
});
CREATE (:Concept {
  id: 'power-rule', name: 'Power Rule', subject: 'maths',
  description: 'Differentiation rule: d/dx (x^n) = n * x^(n-1).',
  mastery: 0.50, confidence: 0.55, importance: 0.65,
  last_reviewed: '2026-12-03', next_review: '2026-12-08'
});
CREATE (:Concept {
  id: 'chain-rule', name: 'Chain Rule', subject: 'maths',
  description: 'Rule for differentiating composite functions: d/dx f(g(x)) = f\'(g(x)) * g\'(x).',
  mastery: 0.25, confidence: 0.30, importance: 0.90,
  last_reviewed: '2026-11-25', next_review: '2026-12-05'
});
CREATE (:Concept {
  id: 'partial-derivative', name: 'Partial Derivative', subject: 'maths',
  description: 'Derivative of a multivariable function with respect to one variable while holding others constant.',
  mastery: 0.30, confidence: 0.32, importance: 0.88,
  last_reviewed: '2026-11-29', next_review: '2026-12-05'
});
CREATE (:Concept {
  id: 'gradient-vector', name: 'Gradient Vector', subject: 'maths',
  description: 'Vector of partial derivatives pointing in the direction of steepest ascent of a scalar field.',
  mastery: 0.28, confidence: 0.30, importance: 0.92,
  last_reviewed: '2026-11-29', next_review: '2026-12-05'
});
CREATE (:Concept {
  id: 'vector', name: 'Vector', subject: 'maths',
  description: 'An ordered list of numbers representing magnitude and direction in space.',
  mastery: 0.80, confidence: 0.85, importance: 0.88,
  last_reviewed: '2026-11-27', next_review: '2026-12-19'
});
CREATE (:Concept {
  id: 'dot-product', name: 'Dot Product', subject: 'maths',
  description: 'Inner product of two vectors measuring alignment and projection.',
  mastery: 0.76, confidence: 0.78, importance: 0.82,
  last_reviewed: '2026-11-27', next_review: '2026-12-16'
});
CREATE (:Concept {
  id: 'matrix-multiplication', name: 'Matrix Multiplication', subject: 'maths',
  description: 'Composition of linear maps computed via row-column dot products.',
  mastery: 0.68, confidence: 0.70, importance: 0.85,
  last_reviewed: '2026-11-26', next_review: '2026-12-12'
});
CREATE (:Concept {
  id: 'linear-transformation', name: 'Linear Transformation', subject: 'maths',
  description: 'A map preserving vector addition and scalar multiplication.',
  mastery: 0.55, confidence: 0.58, importance: 0.75,
  last_reviewed: '2026-11-24', next_review: '2026-12-09'
});
CREATE (:Concept {
  id: 'eigenvalues', name: 'Eigenvalues & Eigenvectors', subject: 'maths',
  description: 'Directions that a linear transformation only scales without rotating.',
  mastery: 0.22, confidence: 0.25, importance: 0.72,
  last_reviewed: '2026-11-20', next_review: '2026-12-07'
});
CREATE (:Concept {
  id: 'probability', name: 'Probability', subject: 'maths',
  description: 'Quantifying uncertainty of events on a scale from 0 to 1.',
  mastery: 0.78, confidence: 0.80, importance: 0.84,
  last_reviewed: '2026-11-29', next_review: '2026-12-18'
});
CREATE (:Concept {
  id: 'expectation', name: 'Expected Value', subject: 'maths',
  description: 'Probability-weighted average outcome of a random variable.',
  mastery: 0.66, confidence: 0.68, importance: 0.74,
  last_reviewed: '2026-11-29', next_review: '2026-12-14'
});
CREATE (:Concept {
  id: 'logarithm', name: 'Logarithm', subject: 'maths',
  description: 'Inverse of exponentiation; turns multiplication into addition.',
  mastery: 0.81, confidence: 0.82, importance: 0.76,
  last_reviewed: '2026-11-25', next_review: '2026-12-20'
});

// --- Physics Concepts (14) --------------------------------------------------
CREATE (:Concept {
  id: 'position', name: 'Position', subject: 'physics',
  description: 'Location of an object in space relative to a chosen origin.',
  mastery: 0.92, confidence: 0.95, importance: 0.75,
  last_reviewed: '2026-11-20', next_review: '2026-12-25'
});
CREATE (:Concept {
  id: 'velocity', name: 'Velocity', subject: 'physics',
  description: 'Instantaneous rate of change of position with respect to time: v = dx/dt.',
  mastery: 0.84, confidence: 0.88, importance: 0.88,
  last_reviewed: '2026-11-28', next_review: '2026-12-18'
});
CREATE (:Concept {
  id: 'acceleration', name: 'Acceleration', subject: 'physics',
  description: 'Rate of change of velocity with respect to time: a = dv/dt.',
  mastery: 0.78, confidence: 0.80, importance: 0.82,
  last_reviewed: '2026-11-28', next_review: '2026-12-17'
});
CREATE (:Concept {
  id: 'kinematics', name: 'Kinematics', subject: 'physics',
  description: 'Describing motion using position, velocity, and acceleration without considering forces.',
  mastery: 0.80, confidence: 0.82, importance: 0.70,
  last_reviewed: '2026-11-22', next_review: '2026-12-22'
});
CREATE (:Concept {
  id: 'force', name: 'Force', subject: 'physics',
  description: 'An interaction that changes an object\'s momentum or state of motion.',
  mastery: 0.85, confidence: 0.88, importance: 0.86,
  last_reviewed: '2026-11-24', next_review: '2026-12-21'
});
CREATE (:Concept {
  id: 'newtons-second-law', name: 'Newton\'s Second Law', subject: 'physics',
  description: 'Net force equals mass times acceleration: F = m * a.',
  mastery: 0.83, confidence: 0.85, importance: 0.90,
  last_reviewed: '2026-11-26', next_review: '2026-12-19'
});
CREATE (:Concept {
  id: 'work', name: 'Mechanical Work', subject: 'physics',
  description: 'Energy transferred by a force acting over a displacement: W = F . d.',
  mastery: 0.74, confidence: 0.76, importance: 0.74,
  last_reviewed: '2026-11-26', next_review: '2026-12-16'
});
CREATE (:Concept {
  id: 'kinetic-energy', name: 'Kinetic Energy', subject: 'physics',
  description: 'Energy of motion: K = 1/2 m v^2.',
  mastery: 0.82, confidence: 0.84, importance: 0.78,
  last_reviewed: '2026-11-26', next_review: '2026-12-20'
});
CREATE (:Concept {
  id: 'potential-energy', name: 'Potential Energy', subject: 'physics',
  description: 'Stored energy as a function of position in a force field; objects move downhill along -grad U.',
  mastery: 0.81, confidence: 0.84, importance: 0.86,
  last_reviewed: '2026-11-28', next_review: '2026-12-18'
});
CREATE (:Concept {
  id: 'conservation-of-energy', name: 'Conservation of Energy', subject: 'physics',
  description: 'Total energy in an isolated system remains constant over time.',
  mastery: 0.77, confidence: 0.80, importance: 0.84,
  last_reviewed: '2026-11-27', next_review: '2026-12-19'
});
CREATE (:Concept {
  id: 'momentum', name: 'Momentum', subject: 'physics',
  description: 'Product of mass and velocity (p = m v), conserved in isolated collisions.',
  mastery: 0.75, confidence: 0.78, importance: 0.76,
  last_reviewed: '2026-11-23', next_review: '2026-12-17'
});
CREATE (:Concept {
  id: 'harmonic-oscillator', name: 'Harmonic Oscillator', subject: 'physics',
  description: 'System with a restoring force proportional to displacement: F = -k x.',
  mastery: 0.52, confidence: 0.55, importance: 0.72,
  last_reviewed: '2026-11-21', next_review: '2026-12-08'
});
CREATE (:Concept {
  id: 'electric-field', name: 'Electric Field', subject: 'physics',
  description: 'Force per unit charge; equals the negative gradient of electric potential: E = -grad V.',
  mastery: 0.38, confidence: 0.40, importance: 0.74,
  last_reviewed: '2026-11-19', next_review: '2026-12-06'
});
CREATE (:Concept {
  id: 'entropy', name: 'Entropy', subject: 'physics',
  description: 'Measure of disorder or information uncertainty across microstates.',
  mastery: 0.44, confidence: 0.45, importance: 0.80,
  last_reviewed: '2026-11-25', next_review: '2026-12-07'
});

// --- AI / ML Concepts (16) --------------------------------------------------
CREATE (:Concept {
  id: 'linear-regression', name: 'Linear Regression', subject: 'ai',
  description: 'Fitting a linear model y = w x + b to predict continuous outputs from inputs.',
  mastery: 0.74, confidence: 0.76, importance: 0.82,
  last_reviewed: '2026-12-01', next_review: '2026-12-15'
});
CREATE (:Concept {
  id: 'loss-function', name: 'Loss Function', subject: 'ai',
  description: 'Scalar objective measuring how far a model\'s predictions are from target values.',
  mastery: 0.72, confidence: 0.74, importance: 0.92,
  last_reviewed: '2026-12-02', next_review: '2026-12-14'
});
CREATE (:Concept {
  id: 'mse-loss', name: 'Mean Squared Error', subject: 'ai',
  description: 'Average squared difference between predictions and targets: (1/n) sum (y_hat - y)^2.',
  mastery: 0.70, confidence: 0.72, importance: 0.76,
  last_reviewed: '2026-12-02', next_review: '2026-12-14'
});
CREATE (:Concept {
  id: 'optimization', name: 'Optimization', subject: 'ai',
  description: 'Finding parameters that minimize or maximize an objective function.',
  mastery: 0.58, confidence: 0.60, importance: 0.88,
  last_reviewed: '2026-12-02', next_review: '2026-12-09'
});
CREATE (:Concept {
  id: 'gradient-descent', name: 'Gradient Descent', subject: 'ai',
  description: 'Iterative optimization that updates parameters opposite to the gradient of the loss: theta <- theta - lr * grad L.',
  mastery: 0.18, confidence: 0.22, importance: 0.98,
  last_reviewed: '2026-12-03', next_review: '2026-12-05'
});
CREATE (:Concept {
  id: 'learning-rate', name: 'Learning Rate', subject: 'ai',
  description: 'Step-size hyperparameter scaling each gradient descent update; too high overshoots, too low stalls.',
  mastery: 0.24, confidence: 0.28, importance: 0.90,
  last_reviewed: '2026-12-03', next_review: '2026-12-05'
});
CREATE (:Concept {
  id: 'stochastic-gradient-descent', name: 'Stochastic Gradient Descent', subject: 'ai',
  description: 'Gradient descent using noisy mini-batch gradient estimates for scalability.',
  mastery: 0.14, confidence: 0.18, importance: 0.84,
  last_reviewed: '2026-11-28', next_review: '2026-12-06'
});
CREATE (:Concept {
  id: 'local-minima', name: 'Local Minima & Saddle Points', subject: 'ai',
  description: 'Points where the gradient vanishes without necessarily being the global minimum.',
  mastery: 0.26, confidence: 0.30, importance: 0.78,
  last_reviewed: '2026-11-30', next_review: '2026-12-06'
});
CREATE (:Concept {
  id: 'perceptron', name: 'Perceptron', subject: 'ai',
  description: 'Single artificial neuron computing an activation over a weighted sum of inputs.',
  mastery: 0.62, confidence: 0.65, importance: 0.76,
  last_reviewed: '2026-12-01', next_review: '2026-12-12'
});
CREATE (:Concept {
  id: 'activation-function', name: 'Activation Function', subject: 'ai',
  description: 'Non-linearity (ReLU, sigmoid, tanh) enabling neural networks to model complex functions.',
  mastery: 0.55, confidence: 0.58, importance: 0.80,
  last_reviewed: '2026-12-01', next_review: '2026-12-10'
});
CREATE (:Concept {
  id: 'neural-network', name: 'Neural Network', subject: 'ai',
  description: 'Layered composition of affine transforms and non-linear activations learned from data.',
  mastery: 0.42, confidence: 0.45, importance: 0.94,
  last_reviewed: '2026-12-02', next_review: '2026-12-07'
});
CREATE (:Concept {
  id: 'forward-pass', name: 'Forward Pass', subject: 'ai',
  description: 'Evaluating a neural network layer by layer from input to output prediction.',
  mastery: 0.56, confidence: 0.60, importance: 0.78,
  last_reviewed: '2026-12-02', next_review: '2026-12-10'
});
CREATE (:Concept {
  id: 'backpropagation', name: 'Backpropagation', subject: 'ai',
  description: 'Reverse-mode automatic differentiation applying the chain rule to compute parameter gradients.',
  mastery: 0.12, confidence: 0.15, importance: 0.96,
  last_reviewed: '2026-11-28', next_review: '2026-12-05'
});
CREATE (:Concept {
  id: 'cross-entropy', name: 'Cross-Entropy Loss', subject: 'ai',
  description: 'Loss measuring divergence between predicted class probabilities and true labels.',
  mastery: 0.28, confidence: 0.30, importance: 0.82,
  last_reviewed: '2026-11-29', next_review: '2026-12-06'
});
CREATE (:Concept {
  id: 'overfitting', name: 'Overfitting', subject: 'ai',
  description: 'Memorizing training noise at the expense of generalization to unseen data.',
  mastery: 0.65, confidence: 0.68, importance: 0.84,
  last_reviewed: '2026-12-01', next_review: '2026-12-13'
});
CREATE (:Concept {
  id: 'regularization', name: 'Regularization', subject: 'ai',
  description: 'Techniques (L2 penalty, dropout) that constrain model complexity to curb overfitting.',
  mastery: 0.48, confidence: 0.50, importance: 0.80,
  last_reviewed: '2026-12-01', next_review: '2026-12-08'
});

// --- PREREQUISITE_OF Edges --------------------------------------------------
MATCH (a:Concept {id: 'function'}), (b:Concept {id: 'slope'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'function'}), (b:Concept {id: 'limit'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'slope'}), (b:Concept {id: 'secant-line'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'secant-line'}), (b:Concept {id: 'tangent-line'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'limit'}), (b:Concept {id: 'tangent-line'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'tangent-line'}), (b:Concept {id: 'derivative'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'limit'}), (b:Concept {id: 'derivative'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'derivative'}), (b:Concept {id: 'power-rule'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'derivative'}), (b:Concept {id: 'chain-rule'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'derivative'}), (b:Concept {id: 'partial-derivative'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'partial-derivative'}), (b:Concept {id: 'gradient-vector'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'vector'}), (b:Concept {id: 'gradient-vector'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'vector'}), (b:Concept {id: 'dot-product'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'dot-product'}), (b:Concept {id: 'matrix-multiplication'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'matrix-multiplication'}), (b:Concept {id: 'linear-transformation'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'linear-transformation'}), (b:Concept {id: 'eigenvalues'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'probability'}), (b:Concept {id: 'expectation'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'expectation'}), (b:Concept {id: 'entropy'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'logarithm'}), (b:Concept {id: 'entropy'}) CREATE (a)-[:PREREQUISITE_OF]->(b);

// Physics prerequisites
MATCH (a:Concept {id: 'position'}), (b:Concept {id: 'velocity'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'velocity'}), (b:Concept {id: 'acceleration'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'acceleration'}), (b:Concept {id: 'kinematics'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'acceleration'}), (b:Concept {id: 'newtons-second-law'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'force'}), (b:Concept {id: 'newtons-second-law'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'newtons-second-law'}), (b:Concept {id: 'work'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'work'}), (b:Concept {id: 'kinetic-energy'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'kinetic-energy'}), (b:Concept {id: 'conservation-of-energy'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'potential-energy'}), (b:Concept {id: 'conservation-of-energy'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'force'}), (b:Concept {id: 'momentum'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'newtons-second-law'}), (b:Concept {id: 'harmonic-oscillator'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'gradient-vector'}), (b:Concept {id: 'electric-field'}) CREATE (a)-[:PREREQUISITE_OF]->(b);

// AI / ML prerequisites (including cross-subject prerequisites from Maths!)
MATCH (a:Concept {id: 'function'}), (b:Concept {id: 'linear-regression'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'linear-regression'}), (b:Concept {id: 'mse-loss'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'mse-loss'}), (b:Concept {id: 'loss-function'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'loss-function'}), (b:Concept {id: 'optimization'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'optimization'}), (b:Concept {id: 'gradient-descent'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'derivative'}), (b:Concept {id: 'gradient-descent'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'gradient-vector'}), (b:Concept {id: 'gradient-descent'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'gradient-descent'}), (b:Concept {id: 'learning-rate'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'gradient-descent'}), (b:Concept {id: 'stochastic-gradient-descent'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'gradient-descent'}), (b:Concept {id: 'local-minima'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'dot-product'}), (b:Concept {id: 'perceptron'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'perceptron'}), (b:Concept {id: 'neural-network'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'activation-function'}), (b:Concept {id: 'neural-network'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'neural-network'}), (b:Concept {id: 'forward-pass'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'matrix-multiplication'}), (b:Concept {id: 'forward-pass'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'forward-pass'}), (b:Concept {id: 'backpropagation'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'chain-rule'}), (b:Concept {id: 'backpropagation'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'gradient-descent'}), (b:Concept {id: 'backpropagation'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'entropy'}), (b:Concept {id: 'cross-entropy'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'loss-function'}), (b:Concept {id: 'overfitting'}) CREATE (a)-[:PREREQUISITE_OF]->(b);
MATCH (a:Concept {id: 'overfitting'}), (b:Concept {id: 'regularization'}) CREATE (a)-[:PREREQUISITE_OF]->(b);

// --- Cross-Subject APPLIES_TO Bridges ---------------------------------------
MATCH (a:Concept {id: 'derivative'}), (b:Concept {id: 'gradient-descent'}) CREATE (a)-[:APPLIES_TO]->(b);
MATCH (a:Concept {id: 'derivative'}), (b:Concept {id: 'velocity'}) CREATE (a)-[:APPLIES_TO]->(b);
MATCH (a:Concept {id: 'gradient-vector'}), (b:Concept {id: 'gradient-descent'}) CREATE (a)-[:APPLIES_TO]->(b);
MATCH (a:Concept {id: 'gradient-vector'}), (b:Concept {id: 'electric-field'}) CREATE (a)-[:APPLIES_TO]->(b);
MATCH (a:Concept {id: 'chain-rule'}), (b:Concept {id: 'backpropagation'}) CREATE (a)-[:APPLIES_TO]->(b);
MATCH (a:Concept {id: 'potential-energy'}), (b:Concept {id: 'loss-function'}) CREATE (a)-[:APPLIES_TO]->(b);
MATCH (a:Concept {id: 'potential-energy'}), (b:Concept {id: 'gradient-descent'}) CREATE (a)-[:APPLIES_TO]->(b);
MATCH (a:Concept {id: 'dot-product'}), (b:Concept {id: 'work'}) CREATE (a)-[:APPLIES_TO]->(b);
MATCH (a:Concept {id: 'dot-product'}), (b:Concept {id: 'perceptron'}) CREATE (a)-[:APPLIES_TO]->(b);
MATCH (a:Concept {id: 'entropy'}), (b:Concept {id: 'cross-entropy'}) CREATE (a)-[:APPLIES_TO]->(b);

// --- RELATED_TO, PART_OF, CONTRASTS_WITH ------------------------------------
MATCH (a:Concept {id: 'velocity'}), (b:Concept {id: 'derivative'}) CREATE (a)-[:RELATED_TO]->(b);
MATCH (a:Concept {id: 'slope'}), (b:Concept {id: 'derivative'}) CREATE (a)-[:PART_OF]->(b);
MATCH (a:Concept {id: 'learning-rate'}), (b:Concept {id: 'gradient-descent'}) CREATE (a)-[:PART_OF]->(b);
MATCH (a:Concept {id: 'forward-pass'}), (b:Concept {id: 'neural-network'}) CREATE (a)-[:PART_OF]->(b);
MATCH (a:Concept {id: 'potential-energy'}), (b:Concept {id: 'local-minima'}) CREATE (a)-[:RELATED_TO]->(b);
MATCH (a:Concept {id: 'secant-line'}), (b:Concept {id: 'tangent-line'}) CREATE (a)-[:CONTRASTS_WITH]->(b);
MATCH (a:Concept {id: 'velocity'}), (b:Concept {id: 'acceleration'}) CREATE (a)-[:CONTRASTS_WITH]->(b);
MATCH (a:Concept {id: 'overfitting'}), (b:Concept {id: 'regularization'}) CREATE (a)-[:CONTRASTS_WITH]->(b);
MATCH (a:Concept {id: 'gradient-descent'}), (b:Concept {id: 'stochastic-gradient-descent'}) CREATE (a)-[:CONTRASTS_WITH]->(b);

// --- Unresolved Misconceptions (2) ------------------------------------------
CREATE (:Misconception {
  id: 'misc-deriv-value',
  statement: 'A derivative at x0 is the height (y-value) of the function f(x0) rather than the slope of its tangent line.',
  first_seen: '2026-12-03T18:20:00Z',
  resolved: false
});
CREATE (:Misconception {
  id: 'misc-lr-bigger',
  statement: 'A larger learning rate always makes gradient descent converge faster to the minimum.',
  first_seen: '2026-12-03T19:05:00Z',
  resolved: false
});

MATCH (c:Concept {id: 'derivative'}), (m:Misconception {id: 'misc-deriv-value'})
CREATE (c)-[:HAS_MISCONCEPTION]->(m);
MATCH (c:Concept {id: 'learning-rate'}), (m:Misconception {id: 'misc-lr-bigger'})
CREATE (c)-[:HAS_MISCONCEPTION]->(m);

// --- Past Sessions (3) ------------------------------------------------------
CREATE (:Session {
  id: 'sess-001',
  started_at: '2026-11-28T17:00:00Z',
  ended_at: '2026-11-28T17:35:00Z',
  summary: 'Reviewed position, velocity, and potential energy landscapes. Strong intuition for rolling downhill on a potential energy curve.'
});
CREATE (:Session {
  id: 'sess-002',
  started_at: '2026-12-01T18:10:00Z',
  ended_at: '2026-12-01T18:45:00Z',
  summary: 'Explored linear regression and MSE loss functions. Connected dot products to the perceptron.'
});
CREATE (:Session {
  id: 'sess-003',
  started_at: '2026-12-03T18:00:00Z',
  ended_at: '2026-12-03T19:15:00Z',
  summary: 'Started calculus for ML: secant vs tangent lines and derivatives. Confused f(x0) with f\'(x0) on x^2, and assumed larger learning rates always converge faster.'
});

MATCH (s:Session {id: 'sess-001'}), (c:Concept {id: 'velocity'}) CREATE (s)-[:COVERED]->(c);
MATCH (s:Session {id: 'sess-001'}), (c:Concept {id: 'potential-energy'}) CREATE (s)-[:COVERED]->(c);
MATCH (s:Session {id: 'sess-002'}), (c:Concept {id: 'linear-regression'}) CREATE (s)-[:COVERED]->(c);
MATCH (s:Session {id: 'sess-002'}), (c:Concept {id: 'loss-function'}) CREATE (s)-[:COVERED]->(c);
MATCH (s:Session {id: 'sess-003'}), (c:Concept {id: 'tangent-line'}) CREATE (s)-[:COVERED]->(c);
MATCH (s:Session {id: 'sess-003'}), (c:Concept {id: 'derivative'}) CREATE (s)-[:COVERED]->(c);
MATCH (s:Session {id: 'sess-003'}), (c:Concept {id: 'learning-rate'}) CREATE (s)-[:COVERED]->(c);

// --- Past Checks (3) --------------------------------------------------------
CREATE (:Check {
  id: 'chk-001',
  prompt: 'If a ball sits on a steep slope of a potential energy curve U(x), which way does the net force point?',
  kind: 'mcq',
  answer_given: 'Downhill, opposite to the slope of U(x)',
  correct: true,
  at: '2026-11-28T17:25:00Z'
});
CREATE (:Check {
  id: 'chk-002',
  prompt: 'For f(x) = x^2 at x = 2, what is the derivative f\'(2)?',
  kind: 'numeric',
  answer_given: '4 (said because the curve is at height 4)',
  correct: false,
  at: '2026-12-03T18:20:00Z'
});
CREATE (:Check {
  id: 'chk-003',
  prompt: 'What happens if you double the learning rate on a steep quadratic loss?',
  kind: 'predict',
  answer_given: 'It always reaches the bottom twice as fast',
  correct: false,
  at: '2026-12-03T19:05:00Z'
});

MATCH (k:Check {id: 'chk-001'}), (c:Concept {id: 'potential-energy'}) CREATE (k)-[:TESTED]->(c);
MATCH (k:Check {id: 'chk-002'}), (c:Concept {id: 'derivative'}) CREATE (k)-[:TESTED]->(c);
MATCH (k:Check {id: 'chk-002'}), (m:Misconception {id: 'misc-deriv-value'}) CREATE (k)-[:REVEALED]->(m);
MATCH (k:Check {id: 'chk-003'}), (c:Concept {id: 'learning-rate'}) CREATE (k)-[:TESTED]->(c);
MATCH (k:Check {id: 'chk-003'}), (m:Misconception {id: 'misc-lr-bigger'}) CREATE (k)-[:REVEALED]->(m);

// --- Interactive Components (2) ---------------------------------------------
CREATE (:Component {id: 'function_plotter', title: 'Function Plotter'});
CREATE (:Component {id: 'gradient_descent', title: 'Gradient Descent Visualizer'});

MATCH (p:Component {id: 'function_plotter'}), (c:Concept {id: 'function'}) CREATE (p)-[:TEACHES]->(c);
MATCH (p:Component {id: 'function_plotter'}), (c:Concept {id: 'slope'}) CREATE (p)-[:TEACHES]->(c);
MATCH (p:Component {id: 'function_plotter'}), (c:Concept {id: 'tangent-line'}) CREATE (p)-[:TEACHES]->(c);
MATCH (p:Component {id: 'function_plotter'}), (c:Concept {id: 'derivative'}) CREATE (p)-[:TEACHES]->(c);

MATCH (p:Component {id: 'gradient_descent'}), (c:Concept {id: 'loss-function'}) CREATE (p)-[:TEACHES]->(c);
MATCH (p:Component {id: 'gradient_descent'}), (c:Concept {id: 'gradient-descent'}) CREATE (p)-[:TEACHES]->(c);
MATCH (p:Component {id: 'gradient_descent'}), (c:Concept {id: 'learning-rate'}) CREATE (p)-[:TEACHES]->(c);
MATCH (p:Component {id: 'gradient_descent'}), (c:Concept {id: 'local-minima'}) CREATE (p)-[:TEACHES]->(c);
