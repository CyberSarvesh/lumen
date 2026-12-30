# How to write a drawing

What the tutor is told about each kind of drawing. `src-tauri/src/agent/drawing.rs` reads this file. The tutor always sees the first line of every kind, and looks the rest up when it wants to draw one.

Each kind is a heading with its `type`, one line on when to use it, then how to write it, with examples it can copy. Every example is tested (`src/lib/__tests__/drawings.test.ts`), so it must be a whole drawing. Keep it short: a free or local model has to read this.

## function
Graph of one or more formulas y = f(x), with sliders, a tangent or a shaded area

Expressions use x, + - * / ^, sin cos tan sqrt ln log exp abs, pi, e; "sin 2x" means sin(2x). Slider names become parameters.

```json
{"type":"function","title":"Wave","functions":["a*sin(b*x)"],"x":[-6.28,6.28],"sliders":[{"name":"a","min":0.5,"max":3,"value":1},{"name":"b","min":0.5,"max":4,"value":1}],"tangent":0,"shade":[0,3],"points":[{"x":1,"label":"A"}]}
```

## chart
Bars, lines or dots from numbers you have

kind is line, bar or scatter. Scatter takes "points":[[x,y],...] in place of data.

```json
{"type":"chart","kind":"bar","labels":["Mon","Tue"],"series":[{"label":"Hours","data":[2,3]}]}
```

## diagram
Boxes joined by arrows: a flow, a cycle, a family of ideas

Each edge is [from, to, label]. direction is right or down.

```json
{"type":"diagram","direction":"right","edges":[["Atom","Molecule","bonds into"],["Molecule","Cell"]]}
```

## vectors
Arrows on a flat plane, and their sum

```json
{"type":"vectors","vectors":[{"x":3,"y":1,"label":"a"},{"x":1,"y":2,"label":"b"}],"sum":true}
```

## parametric
A curve traced by x(t) and y(t), or a polar curve r(theta)

For a polar curve the type is polar.

```json
{"type":"parametric","curves":[{"x":"a*sin(3t)","y":"sin(2t)"}],"t":[0,6.28],"sliders":[{"name":"a","min":0.5,"max":2,"value":1}]}
```

```json
{"type":"polar","functions":["1+cos(theta)"]}
```

## geometry
Points, lines, polygons, circles and angles, measured live as the learner drags

```json
{"type":"geometry","points":{"A":[0,0],"B":[4,0],"C":[1,3]},"shapes":[{"polygon":["A","B","C"]},{"segment":["A","B"],"label":"c"},{"angle":["B","A","C"]},{"circle":{"center":"A","through":"B"}},{"line":["B","C"]}],"draggable":["C"]}
```

## simulation
Anything that changes over time by a rule: motion, waves, populations, reactions, decay

The learner watches it run and moves the sliders. "vars" are the numbers that change (with start values), and "rules" gives the rate of change of each (d name / dt), in terms of vars, params and t (time). "derived" names extra values such as {"energy":"0.5*m*v^2"}, usable in draw, plot and "readouts". "walls":[{"var":"y","min":0,"vel":"vy","bounce":0.8}] bounces. "stopWhen" ends the run when its value is above 0.
Shapes: circle (x,y,r), line and arrow (x1,y1,x2,y2), spring (x1,y1,x2,y2,coils), rect (x,y,w,h), text (x,y,text,value). Every number in a shape can be an expression of vars, so shapes move.
Choose "view" so the whole motion fits. Names are letters, digits and _, and never t, e, pi or a function name. For second-order laws use two vars (position and velocity). Pick sensible numbers so it looks right at 1x speed.

```json
{"type":"simulation","title":"Pendulum","view":{"x":[-2.2,2.2],"y":[-2.4,0.4]},"vars":{"a":0.8,"w":0},"rules":{"a":"w","w":"-9.8/L*sin(a)"},"params":[{"name":"L","min":0.5,"max":2,"value":1.5,"label":"length"}],"draw":[{"shape":"line","x1":0,"y1":0,"x2":"L*sin(a)","y2":"-L*cos(a)"},{"shape":"circle","x":"L*sin(a)","y":"-L*cos(a)","r":0.15}]}
```

```json
{"type":"simulation","title":"Thrown ball","axes":true,"view":{"x":[0,45],"y":[-1,22]},"vars":{"x":0,"y":0,"vx":"v*cos(a)","vy":"v*sin(a)"},"rules":{"x":"vx","y":"vy","vy":"-g"},"params":[{"name":"v","min":5,"max":30,"value":20,"label":"speed"},{"name":"a","min":0.1,"max":1.5,"value":0.8,"label":"angle"},{"name":"g","min":2,"max":20,"value":9.8}],"stopWhen":"-y","draw":[{"shape":"circle","x":"x","y":"y","r":0.6,"trail":true,"color":"orange"}],"plot":["y","vy"]}
```

## particles
Many particles at once: gas, heat, collisions, diffusion, planets round a star

Slider names are temperature, gravity, drag and pull. Up to 300 particles.

```json
{"type":"particles","box":[10,6],"groups":[{"n":70,"speed":2,"color":"blue"}],"sliders":[{"name":"temperature","min":0.3,"max":3,"value":1}]}
```

```json
{"type":"particles","box":[20,12],"central":{"x":10,"y":6,"m":40},"walls":false,"groups":[{"n":8,"speed":1,"ring":[2,5]}]}
```

## grid
A sheet of cells with a local rule: life, heat, wave, fire or epidemic

The learner can click the sheet to poke it. Sliders per rule: heat diffusion/cooling, wave speed/damping, fire grow/lightning, epidemic infect/recover.

```json
{"type":"grid","rule":"epidemic","size":[56,32]}
```

## field
Field arrows: electric charges, a vector field, or a slope field

```json
{"type":"field","charges":[{"x":-2,"y":0,"q":1},{"x":2,"y":0,"q":-1}],"x":[-6,6],"y":[-4,4]}
```

```json
{"type":"field","fx":"-y","fy":"x"}
```

```json
{"type":"field","dy":"x-y","start":[[-3,3]]}
```

## trials
Chance, tried many times, with the exact answer beside it

Experiments: coin (n, p), dice (n, sides), mean (n; a bell curve from averages), walk (n), birthday (n), monty, pi, custom ("expr" of u, v, w random 0-1 numbers and z a bell-curve number).

```json
{"type":"trials","experiment":"dice","n":2}
```

## steps
A process one step at a time: sorting, searching, a graph algorithm, or your own frames

Algorithms: bubble, insertion, selection, merge, quick, binary (with "target"); bfs, dfs, dijkstra on "nodes" and "edges":[["A","B",4]] with "start" and "goal". For any other process write your own frames, or for a network add "nodes" and "edges" and use frames like {"note":"...","nodes":{"A":"current"},"labels":{"A":"0.7"}} (states: current, visited, frontier, path, goal). One short, plain note per step.

```json
{"type":"steps","algorithm":"quick","values":[7,3,9,1,5]}
```

```json
{"type":"steps","frames":[{"note":"Compare the first two","values":[3,1,2],"marks":{"0":"compare","1":"compare"}},{"note":"Swap them","values":[1,3,2]}]}
```

## circuit
An electric circuit that solves itself, with switches to press

The battery plus side is its "a" end. Parts: battery (v), resistor (r), bulb (r), switch, capacitor (c, farads), wire. Every loop must be closed with parts or wires (use a "wire" part to join two junctions). Lay junctions out as a rectangle with "nodes" positions. For capacitors pick R and C so R times C is about 1 to 3 seconds.

```json
{"type":"circuit","nodes":{"a":[0,0],"b":[4,0],"c":[4,2.5],"d":[0,2.5]},"parts":[{"kind":"battery","a":"d","b":"a","v":9},{"kind":"resistor","a":"a","b":"b","r":"R"},{"kind":"bulb","a":"b","b":"c","r":40},{"kind":"switch","a":"c","b":"d","closed":true}],"ground":"a","params":[{"name":"R","min":1,"max":200,"value":20}]}
```

## matrix
What a 2 by 2 matrix does to the plane: the grid moves, with areas and eigenvectors

"matrix" is given by rows. The app works out the determinant and the eigenvectors, and the learner can drag where the basis arrows land. "eigen": true shows the directions that keep their line. "vector": [1,2] is followed through it. "then" is a second matrix applied after the first, to show a product.

```json
{"type":"matrix","matrix":[[2,1],[1,2]],"eigen":true}
```

```json
{"type":"matrix","matrix":[[1,1],[0,1]],"then":[[0,-1],[1,0]],"vector":[1,1]}
```

## forces
The forces on one object: a block on a slope or floor, something hanging, or your own list

Give the setting, not the forces: the app works out weight, the push of the surface, friction, the total and the acceleration, and gives sliders. setup is slope (angle, mass, mu, push up the slope), flat (mass, mu, push, pushAngle above level) or hanging (mass, ropes: one or two angles above level). mu is the friction coefficient, 0 to 1. g defaults to 9.8. For anything else give "forces" with sizes in newtons and angles in degrees (0 right, 90 up).

```json
{"type":"forces","setup":"slope","object":"block","angle":30,"mass":2,"mu":0.3}
```

```json
{"type":"forces","setup":"flat","object":"crate","mass":10,"mu":0.3,"push":40}
```

```json
{"type":"forces","setup":"hanging","object":"sign","mass":5,"ropes":[30,60]}
```

```json
{"type":"forces","object":"plane","mass":1000,"forces":[{"name":"Lift","size":9800,"angle":90},{"name":"Weight","size":9800,"angle":270},{"name":"Thrust","size":5000,"angle":0},{"name":"Drag","size":2000,"angle":180}]}
```

## surface
A 3D graph to turn: z from x and y, arrows in space, or a curve through it

"z" is a formula in x and y. "point" puts a dot on it with the slope along x, the slope along y and the gradient, all worked out by the app; the learner can move it. In place of z you can give "vectors":[[1,2,0],[0,1,3]] ("cross": true adds their cross product), or "curve":{"x":"cos(t)","y":"sin(t)","z":"t/4"} with "t":[0,12].

```json
{"type":"surface","z":"x^2-y^2","x":[-2,2],"y":[-2,2],"point":[1,0.5]}
```

```json
{"type":"surface","z":"a*exp(-x^2-y^2)","sliders":[{"name":"a","min":0.5,"max":3,"value":2}]}
```

```json
{"type":"surface","vectors":[{"to":[1,2,0],"label":"a"},{"to":[0,1,3],"label":"b"}],"cross":true}
```

## molecule
A molecule as balls and sticks to turn, with its shape, angles, lone pairs and polarity

Give "smiles", its one-line notation, with "formula" and "name" so a slip is caught. The app adds the hydrogens and works out the shape, the angles and the polarity itself: never give coordinates. "smiles" can be left out for common ones such as water, ethanol, benzene, glucose or caffeine. Up to 30 atoms besides hydrogen, no metals. A salt such as NaCl is not a molecule: draw it with particles or a diagram. It does not show cis from trans or left from right-handed, and refuses molecules with an odd electron, such as NO2.

```json
{"type":"molecule","name":"ethanol","smiles":"CCO","formula":"C2H6O"}
```

```json
{"type":"molecule","name":"ammonia","smiles":"N","formula":"NH3"}
```
