# The model: what fit.mjs needs

A JavaScript file saying which boards there are and how they join, in terms of named sizes. `fit.mjs` changes the sizes until the model lines up with the drawings. `example/stool-model.mjs` is a complete one.

## Directions

Pick these once and use them in the guide as well. All sizes are in centimetres.

- **x** runs up from the feet to the top
- **y** runs along the length, from the first end to the second
- **z** runs from the back to the front, with 0 down the middle if the two halves match

Describe the furniture as it stands when finished, even if the manual builds it on its side.

## What the file exports

```js
export const start = { height: 42, width: 32, railUp: 22, ... };
```
Every size, guessed by eye. Within 20% is usually near enough. Prefer sizes that mean something ("how far up the rail is") to raw positions. If two boards are the same thickness, use one size for both: fewer sizes make a better answer.

```js
export const fixed = ['height'];
```
Sizes not to change. Always fix one of the main ones, as drawings only show proportions. The published measurements set the real scale afterwards.

```js
export const published = { Height: (s) => s.height + s.seatThick };
```
Optional. The label on the product page, exactly, and what it means in your sizes. Think about what a label covers: the total depth may be set by the feet and not the seat. Leave out any label you are not sure of, and if one is a few percent out when the others are not, suspect the meaning before the measuring: something may stick out further than you thought.

```js
export const stands = { upright: [['z', 90]], onEnd: [] };
```
The ways up the furniture is drawn. Each is a list of turns in degrees, one after another, about fixed directions in the room: x to the right, y up, z towards the viewer. The useful ones:

| Turns | Result |
|---|---|
| `[]` | standing on its first end, feet to the left |
| `[['z', 90]]` | the right way up, first end on the right |
| `[['z', -90]]` | upside down, first end on the left |
| `[['z', 90], ['x', -180]]` | upside down, first end on the right |
| `[['x', -90]]` | lying on its back, feet to the left |

```js
export const everything = ['firstSide', 'secondSide', 'rail', 'seat'];
export const views = {
  step4: { page: 5, box: [600, 60, 1140, 760], stand: 'upright', shows: ['firstSide', 'secondSide', 'rail'] }
};
```
The drawings to use. `everything` names all the groups of boards. For each drawing, give the page, the box round it, which way up it is, and which boards are in it. Get the numbers for the box from `look.mjs`: left, top, right, bottom.

- Use three to five large drawings, in more than one position, showing different sides.
- A line is only used if both of its ends are inside the box, so leave some room round the furniture. Keep arrows, hands and insets out as far as you can.
- Choose drawings where the boards are joined. One floating above its place is in the wrong position as far as the model knows. Leave it out of the box, or use another step.
- The camera is looked for above and to the left of the front, which is how most manuals draw. The nearest long side has to be the front (z towards you) for that to work.

```js
export function boards(s, shows) { return [ ...pieces ]; }
```
The boards for these sizes, only the ones in `shows`. Each is a piece.

## Pieces

The same format is used in guides.

```js
{ from: [x, y, z], to: [x, y, z] }                          // a plain box
{ outline: [[x, z], ...], along: 'y', span: [start, end] }  // an outline with a length
```

An outline is a flat shape and `span` is how far it goes in the direction `along`. Points use the other two directions, in x, y, z order: `[y, z]` along x, `[x, z]` along y (the default) and `[x, y]` along z. Outlines handle slopes, tapers, arches, grooves and notches.

`smooth: true` hides the lines between the short straight parts of a curve. A list such as `smooth: [2, 4]` hides the lines at those points of the outline, counting from 0.

`skew` makes a piece lean, slope or splay: `skew: [['z', 'x', -0.2, 45]]` adds `-0.2 * (x - 45)` to z, so the piece leans back above x = 45 and forwards below it. List several and they happen in order. Describe the piece as if it were straight, then slant it. A chair needs this in three places: a back that leans, a seat that slopes, and side rails that are closer together at the back.

Work the amount out from sizes, so the solver can change it: `(s.topFront - s.joinFront) / (s.height - s.joinHigh)`.

Model whatever makes a long line in the drawings, including the rounded edge of a board if its line is drawn. Leave out holes and fittings.

## What comes out

`measured.json` has:

- `size`: your sizes, measured
- `report`: how well each drawing fits
- `cameras`, `turns` and `middle`: what `onFace()` needs. The yaw and pitch in `report` make good `view` values for the guide
- `holes`: for each drawing, every small round shape on the page and where it lands on the model. Screw heads count, and some are not holes at all, so look near where you expect one. `hole()` in `tools/geometry.mjs` averages them over all the drawings.
