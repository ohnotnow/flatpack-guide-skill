---
name: flatpack-guide
description: Turn a flat-pack furniture manual into an interactive 3D guide that plays each assembly step and answers "where does this screw go?". Use this skill whenever someone has assembly instructions (a PDF, or an IKEA product page link) and wants to see, animate, model or make sense of how the furniture goes together, is stuck on a step or a mystery fitting, or wants the real measurements out of a manual's line drawings, even if they never say "3D" or "guide".
---

# Flat-pack guide

The result is a web page. It plays each step of the manual in 3D, can be turned round and zoomed, and shows where any fitting goes when someone taps it. Picture the reader as sitting on the floor with an Allen key in one hand and a phone in the other.

The work splits in two. You read the pictures: which boards there are, how they join, what moves when. Scripts do the measuring, because they are far better at it than reading points off a page.

`SKILL` below means the folder this file is in. Keep that folder clean, and put everything you make in `work/` at the root of the project, which git ignores. Give each piece of furniture its own folder there, such as `work/sideboard/`, and run the commands from inside it. All the guides share one viewer in `work/viewer/`. You need Node and Python 3, with nothing to install. To look at the pages you make, use whatever browser tool you have, such as `playwright-cli`.

## 1. Get the manual

With an IKEA product page:

```bash
python3 -I SKILL/tools/product.py <page address> .
```

This saves each manual, a `.page.json` with the published measurements, and a picture showing them if there is one. Open the picture, as it often has sizes the page does not list. Add any you can use to the `measurements` in the `.page.json`, under labels of your own. A product made of several items has several manuals, and some items may have none, so check that you have what you need before going on. With only a PDF, carry on without the measurements. Proportions will still be right, but the overall size will be a guess, so ask the user for one real measurement if they can take it.

## 2. Read all of it first

Read the whole PDF before writing anything. Then take out the lines:

```bash
python3 -I SKILL/tools/extract.py manual.pdf lines.json
```

This only works on manuals drawn with real lines, which most are. If it finds next to nothing on the pages with drawings, the manual is probably a scan. Stop and tell the user.

To look closely at part of a page, with positions marked along the edges:

```bash
node SKILL/tools/look.mjs lines.json <page> look.html [left top right bottom]
```

Make notes as you go:

- **Each board**, and which others it touches. Which face is outside, and what shows that: a groove, a rounded edge, a row of holes.
- **Each fitting**: its number, how many are in the box, and how many each step uses. The totals must match. When they do not, you have misread something. A circled "4x" can mean four *pairs*.
- **What each step moves**, from where, and which way up the furniture is. Arrows show turns.
- **The insets.** A crossed-out picture is a mistake people make, and is often the most useful thing on the page.

## 3. Measure it

Write a model: a rough description of the boards, with sizes guessed by eye. Read `reference/model-format.md`, and start from `example/stool-model.mjs`. Then:

```bash
node SKILL/tools/fit.mjs model.mjs lines.json measured.json [product.page.json]
```

It keeps one processor core busy for anything from a few seconds to a few minutes. Run one at a time: several at once will have the user's fans screaming.

**Then open `measured.overlay.html` and look at it.** Blue is your model, red is the manual, and purple is a match. The score alone is not enough, because a wrong answer can still get a fairly good one. What to expect:

| | Good | Wrong, or suspect |
|---|---|---|
| Off by, for all drawings together | under about 1.6 px | over 2 px |
| Out from the published measurements | under about 3% | over 4% |
| Overlay | purple nearly everywhere | blue lines with no red near them |

If it is wrong:

- One drawing is bad and the rest are good: its box probably cuts off long lines or takes in something that is not furniture. Fix the box, or leave that drawing out.
- Red with no blue, but only on screws, hands and insets: ignore it. They push "drawn off by" up without meaning anything. Soft parts such as cushions do the same to "model off by".
- Two overlays are wrong in opposite ways, such as feet too low in one and too high in another: something you drew level or square is not. Look for a slope.
- They are all bad: a guess is too far out, or the model has a board missing or joined in the wrong place. Guesses within about 20% usually work.
- A size comes out negative or silly: nothing in the drawings shows it. Add it to `fixed` with your best guess.

The solver matches straight lines, so it copes with a big arch made of short ones, but not with small rounded corners. Judge those by eye. It carries on from `measured.json` if there is one, so small changes to the model are quick to try. If the new answer is worse, it says so and keeps the better one.

Keep one or two drawings out of the model's views to use as a test. Afterwards, copy the model, set `start` to the measured sizes, list them all in `fixed`, and use only the kept-out drawings as `views`. Then it can only move the camera. If drawings it has never seen line up, the sizes are right. This is the best evidence you can get.

## 4. Write the guide

If there is no `work/viewer/` yet, copy it from the skill. Then write a script that turns `measured.json` into a guide. Read `reference/guide-format.md`, and start from `example/make-guide.mjs`. Its two `import` lines point at files next to it, so change them to the full path of `SKILL/tools/geometry.mjs` and to your own model. Take sizes and holes from the measurements rather than typing them in, so that measuring again updates everything.

```bash
cp -R SKILL/viewer ../viewer          # first guide only
node make-guide.mjs measured.json ../viewer/guides/<name>.json
```

Add it to `../viewer/guides/list.json`. In a new copy, take the example stool out.

`hole()` only finds holes drawn as one round line. For the others, read the position off the page with `look.mjs`, and `onFace()` in `tools/geometry.mjs` works out where that is on the furniture. Some holes are never drawn, such as dowels in the end of a board that only an inset shows. Place those by eye from the inset, and keep a note of them for the user.

Use your own plain words. Manuals like these have none, and copying a layout or drawing is not what this is for. Each step has a short title, one to four actions, and a check: the one thing worth looking at before moving on. Good checks come from the insets. Say which way round something goes by pointing at something visible ("the wide holes face the feet"), not "correctly".

## 5. Check it

```bash
node SKILL/tools/check.mjs ../viewer/guides/<name>.json
```

This finds fittings left over, empty holes, boards passing through each other and misspelt names. Every complaint is worth understanding. Do not quieten one without knowing why it is there.

Then serve `work/` and look at every step, because a guide can pass every check and still show the wrong thing:

```bash
python3 -m http.server 8123 --bind 0.0.0.0 --directory ..
```

- `http://localhost:8123/viewer/?guide=<name>&sheet` shows all the steps at once. Go through it next to the manual, step by step. To see one picture properly, take a screenshot of `.sheet figure:nth-of-type(3)`. Look for parts tilting the wrong way and close-ups with a leg in front of them, as no script will spot those.
- `http://localhost:8123/viewer/?guide=<name>#3` opens step 3. Play a few steps, tap a fitting, and try it at the width of a phone.

If the port is taken, use another. `0.0.0.0` lets the user open it on a phone on the same network.

## 6. Hand it over

Give the user the address, and be straight about what is solid and what is not:

- how closely the model matched the drawings, and the published measurements if there were any
- what you placed by eye
- which checks are your own advice and not from the manual
- anything simplified, such as a curved part drawn straight

If the guide and the paper disagree, the paper is right. The page says so too.

## What it cannot do

- Every board is a flat outline with a thickness, which can lean or slope. That covers bent legs and curved rails, but carved or padded parts have to be simplified. Tell the user where you did this.
- Fittings are drawn from a small set of shapes in `viewer/viewer.js`. If none is close, add one there, in the copy in `work/`.
- Manuals belong to whoever made the furniture, and a guide made from one is based on their work. Keep both out of anything public unless the user has permission.
