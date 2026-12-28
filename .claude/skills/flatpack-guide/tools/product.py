"""Fetch the manuals and published measurements from an IKEA product page. Standard library only.

    python3 -I tools/product.py <product page address> [folder]

Saves <product>.page.json, with the measurements exactly as the page labels them, each assembly manual
as a PDF, and the picture that shows the measurements if there is one. Look at the picture: it often has more
sizes on it than the page lists. A combination, such as a wardrobe with doors, can have several manuals.
"""
import json, re, sys, urllib.parse, urllib.request
from pathlib import Path

address = sys.argv[1]
folder = Path(sys.argv[2] if len(sys.argv) > 2 else '.')
if not re.match(r'https://www\.ikea\.com/[a-z]{2}/[a-z]{2}/p/[^/?#]*-s?\d+/?$', address):
    sys.exit('Expected an address like https://www.ikea.com/gb/en/p/name-12345678/')


def fetch(url):
    if urllib.parse.urlparse(url).netloc != 'www.ikea.com':
        sys.exit(f'Not fetching {url}: not on www.ikea.com')
    request = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (compatible; manual-reader)'})
    with urllib.request.urlopen(request, timeout=60) as reply:
        return reply.read()


def find(data, key):
    """The first value stored under this key, however deep it is."""
    if isinstance(data, dict):
        if key in data:
            return data[key]
        data = list(data.values())
    if isinstance(data, list):
        for item in data:
            found = find(item, key)
            if found is not None:
                return found


def page_for(data, item):
    """The part of the page about this item. A page can arrive with other products' data in it, even ahead of its own."""
    if isinstance(data, dict):
        if 'productInformationSectionProps' in data and str((data.get('product') or {}).get('itemNo')) == item:
            return data
        data = list(data.values())
    if isinstance(data, list):
        for part in data:
            found = page_for(part, item)
            if found is not None:
                return found


html = fetch(address).decode('utf-8')
item = re.search(r'(\d+)/?$', address)[1]
# The page carries its own data as JSON, so there is nothing to click and no layout to depend on.
data = [json.loads(m) for m in re.findall(r'<script[^>]*type="text/hydrate"[^>]*>(.*?)</script>', html, re.S)]
section = (page_for(data, item) or {}).get('productInformationSectionProps')
if not section:
    sys.exit(f'Could not find item {item} on this page. Open it in a browser and look for "Weight & measurements".')
sizes = section.get('measurementsProps') or {}
documents = find(section, 'assemblyAndDocuments') or {}
manuals = (find(documents, 'assembly') or {}).get('attachments', [])

page = {
    'page': address,
    'name': re.sub(r'\s+-\s+IKEA.*', '', re.search(r'<title>(.*?)</title>', html, re.S)[1].strip()),
    'measurements': {m['name']: m['measure'] for m in sizes.get('measurements', [])},
    'pictures': [],
    'videos': [v['url'] for v in find(documents, 'assemblyVideos') or []],
    # Box sizes are kept apart, as they are easy to mistake for the size of the product.
    'boxes': [{'for': p.get('name', '') + ' ' + p.get('typeName', ''), 'howMany': (p.get('quantity') or {}).get('value'),
               'sizes': [{m['label']: m['text'] for m in g['measurements']} for g in p['measurementGroups']]}
              for p in find(sizes, 'packages') or [] if p.get('measurementGroups')],
    'manuals': [],
}
folder.mkdir(parents=True, exist_ok=True)
slug = address.rstrip('/').rsplit('/', 1)[-1]
for i, image in enumerate(i for i in sizes.get('images', []) if i.get('type') == 'MEASUREMENT_ILLUSTRATION'):
    picture = folder / f'{slug}.measurements{i + 1 if i else ""}.jpg'
    if not picture.exists():
        picture.write_bytes(fetch(image['url']))
    page['pictures'].append(picture.name)
for m in manuals:
    target = folder / re.sub(r'[^\w.-]', '_', urllib.parse.urlparse(m['url']).path.rsplit('/', 1)[-1])
    if not target.exists():
        content = fetch(m['url'])
        if not content.startswith(b'%PDF'):
            print(f'Skipped {m["url"]}: not a PDF')
            continue
        target.write_bytes(content)
    page['manuals'].append({'for': m['label'], 'article': m['id'], 'url': m['url'], 'file': target.name})
out = folder / f'{slug}.page.json'
out.write_text(json.dumps(page, indent=2, ensure_ascii=False) + '\n')
print(page['name'])
print('  measurements:', ', '.join(f'{k} {v}' for k, v in page['measurements'].items()) or 'none')
for m in page['manuals']:
    print('  manual:', m['for'], '->', m['file'])
for name in page['pictures']:
    print('  measurement picture:', name)
print('  saved', out)
