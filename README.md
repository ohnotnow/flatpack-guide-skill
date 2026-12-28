# Flat-pack guide

Turns a flat-pack furniture manual into a 3D guide you can play, spin round and zoom in on. Tap the screw in your hand and it shows you where it goes.

![An example stool with four numbered screws going into the seat](.claude/skills/flatpack-guide/example/stool.png)

It is a skill for [Claude Code](https://claude.com/claude-code). Claude reads the pictures and works out what goes where. Scripts measure the drawings, so the 3D version matches the manual closely, and check the result: every fitting used, every hole filled, nothing passing through anything else.

## Use it

You need Claude Code, Node and Python 3. Clone this repository, then:

```bash
cd flatpack-guide
claude
```

Give it a manual, or a link to an IKEA product page:

> Can you make me a 3D guide from this manual? ~/Downloads/sideboard.pdf

A product page gives better results, because the measurements on it are used to check the ones from the drawings.

Your manuals and guides go in `work/`, which git ignores. The skill itself is in `.claude/skills/flatpack-guide/`, a hidden folder. It is only loaded when you run Claude in here. If you want it everywhere, copy that folder into `~/.claude/skills/`.

## Try the example

```bash
python3 -m http.server 8123 --directory .claude/skills/flatpack-guide/viewer
```

Open http://localhost:8123 to build a small made-up stool. The guides load [three.js](https://threejs.org) from the web, so they need a connection.

## What it is not good at

- Manuals that are scans. It needs real lines to measure.
- Carved or padded parts. Everything is made from flat boards.
- Being right every time. If the guide and the paper disagree, trust the paper.

Manuals belong to the companies that make the furniture, so think before publishing a guide made from one.

This project has no connection with IKEA, which is a trademark of Inter IKEA Systems B.V.

## Licence

[MIT](LICENSE)
