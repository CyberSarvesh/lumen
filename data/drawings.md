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
