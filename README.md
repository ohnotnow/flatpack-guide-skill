# Flat-pack guide

Turns a flat-pack furniture manual into a 3D guide you can play, spin round and zoom in on. Tap the screw in your hand and it shows you where it goes.

![An example stool with four numbered screws going into the seat](.claude/skills/flatpack-guide/example/stool.png)

It is a skill for [Claude Code](https://claude.com/claude-code) or other agents. Claude reads the pictures and works out what goes where. Deterministic scripts measure the drawings, so the 3D version matches the manual closely, and check the result: every fitting used, every hole filled.

## Use it

You need Claude Code (codex, gemini - whatever), Node and Python 3. Clone this repository, then:

```bash
cd flatpack-guide-skill
claude
```

Give it a manual, or a link to an IKEA(TM) product page:

> Can you make me a 3D guide from this manual? ~/Downloads/sideboard.pdf

> Could you make a 3D guide from this page?  https://www.ikea.com/some/product-page-393234234

A product page gives better results as it will have exact measurements for the dimensions on it.

Your manuals and guides go in the gitignored `work/` folder. The skill itself is in `.claude/skills/flatpack-guide/`.

## Try the example

```bash
python3 -m http.server 8123 --directory .claude/skills/flatpack-guide/viewer
```

Open http://localhost:8123 to build a small made-up stool. The guides load [three.js](https://threejs.org) from the web, so they need a connection.

## What it is not good at

- Manuals that are just scans rather than actual 'lines drawn in a pdf'.
- Carved or padded parts.
- Being perfect. If the guide and the paper disagree, trust the paper.

Manuals belong to the companies that make the furniture, so think before publishing a guide made from one.

**Note**: This project has no connection with IKEA, which is a trademark of Inter IKEA Systems B.V.

## Licence

[MIT](LICENSE)
