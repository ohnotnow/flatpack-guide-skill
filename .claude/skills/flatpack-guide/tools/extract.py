"""Pull the drawn lines out of a flat-pack manual PDF. Standard library only.
usage: python3 -I extract.py manual.pdf lines.json
Coordinates are page points x2 with y down. Each path: {w: line width, pts: [[x,y],...], closed, fill, dash}
"""
import json, re, sys, zlib
d = open(sys.argv[1], 'rb').read()
objs = {}
for m in re.finditer(rb'(\d+) 0 obj\b', d):
    objs[int(m[1])] = m.end()
def body(n):
    s = objs[n]; e = d.find(b'endobj', s); return d[s:e]
def stream(b):
    m = re.search(rb'stream\r?\n', b); return zlib.decompressobj().decompress(b[m.end():])
# object streams hold compressed page dictionaries
packed = {}
for n in list(objs):
    b = body(n)
    if b'/ObjStm' in b[:400]:
        x = stream(b); N = int(re.search(rb'/N (\d+)', b)[1]); F = int(re.search(rb'/First (\d+)', b)[1])
        h = list(map(int, x[:F].split()[:2*N])); offs = h[1::2] + [len(x) - F]
        for i in range(N): packed[h[2*i]] = x[F+h[2*i+1]:F+offs[i+1]]
def get(n): return packed.get(n) or body(n)
root = next(v for v in list(packed.values()) + [body(n) for n in objs] if re.search(rb'/Type\s*/Catalog', v))
def kids(n):
    b = get(n)
    if re.search(rb'/Type\s*/Pages', b):
        out = []
        for k in re.findall(rb'(\d+) 0 R', re.search(rb'/Kids\s*\[(.*?)\]', b, re.S)[1]): out += kids(int(k))
        return out
    return [n]
pages = kids(int(re.search(rb'/Pages (\d+) 0 R', root)[1]))
def mul(a, b): return (a[0]*b[0]+a[1]*b[2], a[0]*b[1]+a[1]*b[3], a[2]*b[0]+a[3]*b[2], a[2]*b[1]+a[3]*b[3], a[4]*b[0]+a[5]*b[2]+b[4], a[4]*b[1]+a[5]*b[3]+b[5])
tok = re.compile(rb'\((?:\\.|[^\\)])*\)|<[^<>]*>|\[[^\]]*\]|<<|>>|/[^\s/\[\]()<>]+|[^\s/\[\]()<>]+')
def parse(x, H):
    out, st, ctm, w, dash = [], [], (1,0,0,1,0,0), 1.0, False
    cur, subs, args = [], [], []
    def P(a, b): return (round(2*(a*ctm[0]+b*ctm[2]+ctm[4]), 2), round(2*(H-(a*ctm[1]+b*ctm[3]+ctm[5])), 2))
    for t in tok.findall(x):
        try: args.append(float(t)); continue
        except ValueError: pass
        n = args
        if t == b'q': st.append((ctm, w, dash))
        elif t == b'Q': ctm, w, dash = st.pop() if st else (ctm, w, dash)
        elif t == b'cm': ctm = mul(tuple(n[-6:]), ctm)
        elif t == b'w': w = n[-1]
        elif t == b'd': dash = dashed
        elif t[:1] == b'[': dashed = len(t.strip(b'[] ')) > 0; continue
        elif t == b'm': cur = [P(*n[-2:])]; subs.append([cur, False])
        elif t == b'l': cur.append(P(*n[-2:]))
        elif t in (b'c', b'v', b'y'):
            p = [P(n[i], n[i+1]) for i in range(0, len(n)-1, 2)]; a = cur[-1]
            q = [a]+p if t == b'c' else [a, a]+p if t == b'v' else [a]+p+[p[-1]]
            for i in range(1, 9):
                s = i/8; k = ((1-s)**3, 3*s*(1-s)**2, 3*s*s*(1-s), s**3)
                cur.append((round(sum(k[j]*q[j][0] for j in range(4)), 2), round(sum(k[j]*q[j][1] for j in range(4)), 2)))
        elif t == b're':
            X, Y, W, Hh = n[-4:]; cur = [P(X,Y), P(X+W,Y), P(X+W,Y+Hh), P(X,Y+Hh)]; subs.append([cur, True])
        elif t == b'h' and subs: subs[-1][1] = True
        elif t in (b'S', b's', b'f', b'F', b'f*', b'B', b'B*', b'b', b'b*', b'n'):
            if t != b'n':
                sc = abs(ctm[0]*ctm[3]-ctm[1]*ctm[2])**.5
                for p, c in subs: out.append(dict(w=0 if t[:1] in b'fF' else round(w*sc, 3), fill=t[:1] in b'fFBb', closed=c or t in (b's', b'b', b'b*'), dash=dash, pts=p))
            subs = []
        args = []
    return out
result = []
for n in pages:
    b = get(n); box = re.search(rb'/(?:CropBox|MediaBox)\s*\[([^\]]*)\]', b)
    H = float(box[1].split()[3]) if box else 841.89
    m = re.search(rb'/Contents\s*(\[[^\]]*\]|\d+ 0 R)', b)
    x = b'\n'.join(stream(body(int(k))) for k in re.findall(rb'(\d+) 0 R', m[1]))
    result.append(parse(x, H))
json.dump(result, open(sys.argv[2], 'w'))
for i, r in enumerate(result, 1):
    ws = {}
    for p in r: ws[p['w']] = ws.get(p['w'], 0) + 1
    print(i, len(r), 'paths; widths', dict(sorted(ws.items(), key=lambda k: -k[1])[:7]), 'dashed', sum(p['dash'] for p in r))
