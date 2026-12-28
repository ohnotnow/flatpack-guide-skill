# The guide: what the viewer plays

A JSON file in `work/viewer/guides/`. The skill's own `viewer/guides/stool.json` is a complete one, made by `example/make-guide.mjs`. Directions and pieces are the same as in `model-format.md`.

**Every position is where something ends up**, with the furniture finished. A step then says how far away things start. This keeps all the positions in one set of numbers, whichever way up the furniture is.

## The top level

| | |
|---|---|
| `title` | what it is |
| `manual` | the manual's own number, shown at the bottom of the page. Without one, `about` is shown instead |
| `axes` | a note on the directions, for whoever reads the file |
| `fittings` | everything in the bag except tools |
| `stands` | `{ upright: { turns: [['z', 90]], means: 'the right way up' } }` |
| `groups` | optional, for boards used more than once |
| `parts` | the boards |
| `steps` | the steps |

Add the guide to `work/viewer/guides/list.json` as `{ "file": "stool", "title": "Example stool" }`.

## Fittings

```json
{ "id": "D30", "name": "Dowel", "shape": "dowel", "length": 3, "inBox": 4, "colour": "#15803d" }
```

`id` is the number printed next to it, which is what people look for. The page prints it on the picture, so keep names short. Give each a different colour, dark enough to read white numbers on.

Fittings are often drawn life-size on the parts page, but larger than life in the steps. Do not use them to work out the size of the furniture.

| Shape | What it is | Its spot is |
|---|---|---|
| `dowel` | wooden peg. Takes `length` | its middle, so at the surface it is half in |
| `woodScrew` | 5 cm, level head, for joining boards | the top of the head |
| `flatScrew` | 3 cm, level head | the top of the head |
| `longScrew` | 7 cm with a wide flat head, for a nut | under the head |
| `shortBolt` | wide flat head, very short | under the head |
| `shortScrew` | 1.5 cm, cross head | under the head |
| `sleeve` | a tube with a head that a bolt screws into | under the head |
| `nut` | a small cylinder with a threaded hole through its side | the threaded hole |
| `camBolt` | a peg that a cam lock grips | the surface it is screwed into |
| `camLock` | a round lock turned with a screwdriver | its face |
| `capBolt` | a long bolt with a tall round head. Takes `length` | under the head |
| `crossBolt` | a short bolt with a wide cross head. Takes `length` | under the head |
| `curvedWasher` | a curved plate that slides under a bolt head, inside a round opening. Takes the `radius` of the opening | the middle of the opening |
| `bracket` | an L-shaped plate | the inside corner |
| `slotBracket` | the same but narrower, with a slot in the foot | the inside corner |

## Parts

```json
{ "id": "rail", "name": "rail", "pieces": [ ... ], "holes": [ ... ] }
```

As well as the settings in `model-format.md`, a piece can have:

- `tone`: `grey` or `metal`, to point out a painted edge or a plate
- `repeat` and `step`: `"repeat": 13, "step": [0, 9, 0]` for a row of slats
- `ridge`: a list of outline points that get a line along them, so a rounded edge does not fade away
- `seam`: `["z", 2.4]` hides the join at z = 2.4 when a board is made of two pieces
- `cut`: real round openings through an outline, `"cut": [{ "at": [38, 17], "radius": 2 }]`. For one that stops part way, use two pieces, only one of them cut, and hide the join with `seam`
- `factory`: `true` for a peg that is already fitted when you open the box. `check.mjs` makes sure it reaches a hole

A hole, or several alike:

```json
{ "for": "dowels, ends", "facing": "y", "at": [[25.6, 0], [30.4, 0]], "faces": [1.8, 34.2], "radius": 0.4 }
```

`facing` is the direction it is drilled in, `at` uses the other two directions, and `faces` lists each surface where it shows. A hole right through has two. Put them in *both* boards at a joint, as that is what `check.mjs` compares. Mark a hole `"factory": true` if a factory peg goes in it, or `"cut": true` if a `cut` already shows it.

For two boards alike, put `pieces` and `holes` in `groups` under a name, and use `{ "id": ..., "group": "shelf", "offset": [30, 0, 0] }`. `"mirrorY": 126` makes a mirror image: y becomes 126 - y.

## Steps

```json
{
  "number": 4, "page": 5, "title": "Stand it up and screw the sides on", "seconds": 10,
  "stand": "upright",
  "tip": { "about": "z", "degrees": 90, "start": 0.03, "end": 0.4 },
  "show": ["firstSide", "rail", "secondSide"],
  "watch": [1],
  "view": { "yaw": 41, "pitch": 19 },
  "close": [28, 36, 0], "closeSize": 22,
  "actions": [{ "from": 0, "text": "Turn it on to its feet." }, { "from": 0.42, "text": "Put a screw through each side." }],
  "check": "There are no gaps between the rail and the sides.",
  "moves": [ ... ],
  "fit": [ ... ]
}
```

Times run from 0 to 1 over the step. Five to ten seconds suits most steps.

- `stand`: which way up it is **by the end** of the step.
- `tip`: turns the whole thing. It is the turn that *ends* at `stand`, about a direction in the room. Boards and fittings being added stay hidden until it is over, so start them after `end`. `about` can be a direction such as `[1, -1, -1]`, which goes from lying on its back to upside down in one turn. Everything not moving turns too, so to turn something over on to a table, give the table a `path` with two entries and it appears once the turn is over.
- `show`: the parts in the picture. Leave out ones waiting on the floor unless the step is about them.
- `watch`: numbers of earlier steps whose fittings should show through the wood, for when dowels put in earlier have to find their holes.
- `view`: where the camera is. The page works out how far back to stand.
- `close`: what to look at close up, and `closeSize` how many centimetres fit across the picture. Pick the spot someone would lean in to see, on the side facing the camera. `closeView` gives the close-up its own angles. A negative pitch looks up from below.

### moves

```json
{ "part": "seat", "about": "z", "path": [{ "t": 0.05, "shift": [12, 0, 0], "turn": -180 }, { "t": 0.4, "shift": [0, 0, 0], "turn": 0 }] }
```

`shift` is how far the part is from where it ends up, in the same x, y and z as everything else, so x is still "towards the top" even when the furniture is lying down. `turn` is in degrees about the part's own middle, and `about` is `x`, `y`, `z` or a direction such as `[1, 0, 0.1]`. Leave both out for a straight move. End at shift 0, turn 0.

Moving parts are yellow. A path with one entry just puts the part somewhere, for steps that work on a board lying on the floor.

### fit

```json
{ "fitting": "S50", "on": "seat", "into": [-1, 0, 0], "spots": [[43, 0.9, 8]], "start": 0.5, "end": 0.95, "distance": 12, "spins": 7 }
```

- `on`: the part it stays with from now on. For a dowel, the board it is pushed into first.
- `into`: the direction it goes in. Down through a seat is `[-1, 0, 0]`.
- `distance`: how far out it starts. `spins`: turns as it goes in, for screws.
- `turn` and `turnFrom`: `"turn": [0.6, 0.9], "turnFrom": 180` turns it from 180 degrees to its final position between those times, for cam locks, and nuts that have to face a screw.
- `roll`: turns it about its own length for good, for brackets.
- `noHole`: for brackets and the screws that go through them, so that `check.mjs` does not look for a hole.
