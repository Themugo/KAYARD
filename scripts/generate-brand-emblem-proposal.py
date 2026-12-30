#!/usr/bin/env python3
"""Generates the PROPOSED KAYARD.KE emblem asset family into public/branding/proposed/.
Palette is extracted from the official logo (public/branding/kayard-ke-logo.png). Nothing here is referenced by index.html,
the manifest or the service worker: adoption requires approval. Re-run: python3 scripts/generate-brand-emblem-proposal.py"""
import os, re, subprocess, sys
sys.path.insert(0, os.path.dirname(__file__))
from emblem_geometry import emblem, NAVY, TEAL, RED, WHITE
OUT = 'public/branding/proposed'
def w(name, text): open(f'{OUT}/{name}', 'w').write(text)
def png(svg_name, out_name, size):
    subprocess.run(['rsvg-convert', '-w', str(size), '-h', str(size), f'{OUT}/{svg_name}', '-o', f'{OUT}/{out_name}'], check=True)
os.makedirs(f'{OUT}/icons', exist_ok=True)
full = emblem()
w('kayard-emblem-master.svg', full)
w('kayard-emblem-flat.svg', full)  # the master is already flat (no gradients, no raster)
w('kayard-emblem-mono-navy.svg', emblem(mono=True, sep='#FFFFFF', title='KAYARD.KE emblem, single colour'))
w('kayard-emblem-black.svg', emblem(navy='#000000', mono=True, gap='#FFFFFF', sep='#FFFFFF', title='KAYARD.KE emblem, black'))
# White reversed: all-white artwork on transparent canvas; details are real cut-outs.
from emblem_geometry import reversed_emblem
rev = reversed_emblem()
w('kayard-emblem-white-reversed.svg', rev)
# Lockups use live text in the official wordmark style; outline it once the final typeface file is approved.
def lock(kind):
    em = full.replace('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-labelledby="t">', '<g>').replace('</svg>', '</g>').replace('<title id="t">KAYARD.KE emblem</title>', '').replace('id="inner"', f'id="inner-{kind}"').replace('url(#inner)', f'url(#inner-{kind})')
    word = lambda x, y, size, anchor: f'<text x="{x}" y="{y}" font-family="Outfit, \'Plus Jakarta Sans\', Arial, sans-serif" font-weight="800" font-style="italic" font-size="{size}" text-anchor="{anchor}" fill="{NAVY}">KAYARD<tspan fill="{TEAL}">.KE</tspan></text>'
    slog = lambda x, y, size, anchor: f'<text x="{x}" y="{y}" font-family="Outfit, \'Plus Jakarta Sans\', Arial, sans-serif" font-weight="700" font-size="{size}" letter-spacing="{size*0.22:.1f}" text-anchor="{anchor}" fill="{NAVY}">DRIVE YOUR DREAM TODAY.</text>'
    if kind == 'horizontal':
        body = f'<g transform="translate(0 0) scale(1)">{em}</g>{word(560, 330, 190, "start")}'; vb = '0 0 2000 512'
    elif kind == 'stacked':
        body = f'<g transform="translate(394 0)">{em}</g>{word(650, 700, 190, "middle")}'; vb = '0 0 1300 780'
    else:
        body = f'<g transform="translate(0 0)">{em}</g>{word(560, 290, 190, "start")}{slog(566, 400, 46, "start")}'; vb = '0 0 2000 512'
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" role="img"><title>KAYARD.KE</title>{body}</svg>'
w('kayard-logo-horizontal.svg', lock('horizontal')); w('kayard-logo-stacked.svg', lock('stacked')); w('kayard-logo-full-slogan.svg', lock('slogan'))
png('kayard-emblem-master.svg', 'kayard-emblem-master-2048.png', 2048)
png('kayard-emblem-master.svg', 'kayard-emblem-master-512.png', 512)
# Optical small-size variant: heavier ring, no lane dashes, solid hub.
small = full.replace('stroke-width="42"', 'stroke-width="58"').replace('r="213"', 'r="205"')
small = re.sub(r'<g><rect.*?</g>\n</g>', '</g>', small, flags=re.S) if False else small
small = re.sub(r'<rect x="-?[\d.]+" y="-?[\d.]+" width="[\d.]+" height="[\d.]+" rx="1.5"[^>]*/>', '', small)
small = small.replace('<circle cx="256" cy="200" r="13" fill="#FFFFFF"/>', '')
w('kayard-emblem-small.svg', small)
for s in (16, 32, 48): png('kayard-emblem-small.svg', f'favicon-{s}.png', s)
# App icons: white full-bleed tile (maskable) / rounded tile (any). Emblem scaled into the platform safe zone.
def tile(emb, scale, bg, radius=0):
    inner = emb.replace('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-labelledby="t">', '').replace('</svg>', '').replace('<title id="t">KAYARD.KE emblem</title>', '')
    o = 256 * (1 - scale)
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="{radius}" fill="{bg}"/><g transform="translate({o:.1f} {o:.1f}) scale({scale})">{inner}</g></svg>'
w('icons/maskable.svg', tile(full, 0.62, WHITE))      # safe zone: central 80% circle; emblem diameter = 62% of the canvas
w('icons/any.svg', tile(full, 0.84, WHITE, 112))
w('icons/apple.svg', tile(full, 0.80, WHITE))
for n, s in (('maskable-192', 192), ('maskable-512', 512), ('any-192', 192), ('any-512', 512), ('apple-touch-180', 180)):
    src = 'maskable' if n.startswith('maskable') else 'any' if n.startswith('any') else 'apple'
    subprocess.run(['rsvg-convert', '-w', str(s), '-h', str(s), f'{OUT}/icons/{src}.svg', '-o', f'{OUT}/icons/{n}.png'], check=True)
# Notification badge: monochrome alpha silhouette (white where opaque), road detail cut out.
badge = rev.replace('fill="#FFFFFF"', 'fill="#FFFFFF"')
w('icons/badge-source.svg', badge)
subprocess.run(['rsvg-convert', '-w', '96', '-h', '96', f'{OUT}/kayard-emblem-white-reversed.svg', '-o', f'{OUT}/icons/badge-96.png'], check=True)
print('ok')
