"""Writes the small Marginalia icon (app icon, favicon, avatar): the page between two margin columns, simplified from the
large lockup (public/logo-citation.svg) so it stays legible at 16px. Run from frontend/: python3 ../scripts/build_brand.py"""
import re

BODY = '''<rect width="48" height="48" rx="14" fill="url(#{g}t)"/><rect width="48" height="48" rx="14" fill="url(#{g}g)"/>
  <rect x="8" y="9" width="5.5" height="30" rx="2" fill="#fff" fill-opacity=".92"/><rect x="34.5" y="9" width="5.5" height="30" rx="2" fill="#fff" fill-opacity=".92"/>
  <rect x="17" y="9" width="14" height="5.5" rx="1.8" fill="#fff"/>
  <circle cx="19.6" cy="21.5" r="2.9" fill="#ffc861"/><path d="M25.5 21.5h5" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>
  <path d="M17.5 28h13M17.5 34h13" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>'''
DEFS = '<defs><linearGradient id="{g}t" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a99cff"/><stop offset="1" stop-color="#5b4ae0"/></linearGradient><radialGradient id="{g}g" cx=".3" cy=".25" r=".9"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>'
mark = lambda g: (DEFS + '\n  ' + BODY).replace('{g}', g)
open('public/logo-mark.svg', 'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="256" height="256" role="img" aria-label="Marginalia">\n  {mark("m")}\n</svg>\n')
open('public/favicon.svg', 'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">\n  {mark("f")}\n</svg>\n')
# keep the React component in step
p = 'src/components/icons.tsx'; s = open(p).read()
inner = BODY.replace('{g}', 'mk-').replace('fill-opacity', 'fillOpacity').replace('stroke-width', 'strokeWidth').replace('stroke-linecap', 'strokeLinecap')
inner = inner.replace('<circle cx="19.6" cy="21.5" r="2.9" fill="#ffc861"/>', '<circle className="mark-find" cx="19.6" cy="21.5" r="2.9" fill="#ffc861"/>')
inner = re.sub(r'<(rect|circle|path)([^>]*)/>', lambda m: f'<{m.group(1)}{m.group(2)} />', inner)
s = re.sub(r'(<rect width="48" height="48" rx="14" fill="url\(#mk-t\)" />.*?)(\n    </svg>\n  \);\n\})', lambda m: '      ' + inner.strip().replace('\n  ', '\n      ') + m.group(2), s, count=1, flags=re.S)
open(p, 'w').write(s)
c = open('src/styles.css').read()
c = re.sub(r'\.mark-find\{transform-origin:[\d.]+px [\d.]+px;', '.mark-find{transform-origin:19.6px 21.5px;', c)
open('src/styles.css', 'w').write(c)
