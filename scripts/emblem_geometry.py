# Geometry for the KAYARD.KE emblem. Palette = the repository's canonical brand tokens (navy #0A3340, Classic Teal #13B8A6, hub blue #176B87)
# plus the red already used by the official logo (#FF0000, extracted from public/branding/kayard-ke-logo.png).
import math
NAVY, TEAL, RED, WHITE, HUB = '#0A3340', '#13B8A6', '#FF0000', '#FFFFFF', '#176B87'
def bez(p,t):
    (x0,y0),(x1,y1),(x2,y2),(x3,y3)=p; u=1-t
    x=u**3*x0+3*u*u*t*x1+3*u*t*t*x2+t**3*x3; y=u**3*y0+3*u*u*t*y1+3*u*t*t*y2+t**3*y3
    dx=3*u*u*(x1-x0)+6*u*t*(x2-x1)+3*t*t*(x3-x2); dy=3*u*u*(y1-y0)+6*u*t*(y2-y1)+3*t*t*(y3-y2)
    return x,y,math.degrees(math.atan2(dy,dx))
CEN=[(250,436),(262,360),(300,290),(372,222)]
def dashes(fill):
    out=[]
    for t,w,l in [(.16,13,30),(.42,10,24),(.66,7.5,18)]:
        x,y,a=bez(CEN,t)
        out.append(f'<rect x="{-w/2:.1f}" y="{-l/2:.1f}" width="{w}" height="{l}" rx="1.5" fill="{fill}" transform="translate({x:.1f} {y:.1f}) rotate({a+90:.1f})"/>')
    return ''.join(out)
def emblem(navy=NAVY, teal=TEAL, red=RED, white=WHITE, bg=None, title='KAYARD.KE emblem', mono=False, gap=WHITE, sep=None, hub=None):
    t = teal if not mono else navy; r = red if not mono else navy
    # Road: left boundary L and right boundary R (cubic curves); teal and red are bands that hug each boundary.
    road = f'M118 466L128 440C176 352 232 282 322 214L404 214C348 262 330 304 346 354C352 380 362 408 392 466Z'
    teal_band = f'M118 466L128 440C176 352 232 282 322 214L350 214C262 286 214 352 172 466Z'
    red_band = f'M404 214C350 262 330 304 346 354C352 380 362 408 392 466L356 466C340 420 318 384 312 346C304 296 336 252 376 214Z'
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-labelledby="t"><title id="t">{title}</title>
<defs><clipPath id="inner"><circle cx="256" cy="256" r="196"/></clipPath></defs>
{f'<rect width="512" height="512" fill="{bg}"/>' if bg else ''}
<circle cx="256" cy="256" r="213" fill="none" stroke="{navy}" stroke-width="42"/>
<g clip-path="url(#inner)">
 <path d="{road}" fill="{navy}"/>
 <path d="{teal_band}" fill="{t}"{f' stroke="{sep}" stroke-width="5"' if sep else ''}/>
 <path d="{red_band}" fill="{r}"{f' stroke="{sep}" stroke-width="5"' if sep else ''}/>
 <g>{dashes(white)}</g>
</g>
<path d="M60 232C112 190 184 174 256 174s144 16 196 58v26c-48-30-120-44-196-44S108 228 60 258z" fill="{navy}" clip-path="url(#inner)"/>
<circle cx="256" cy="200" r="34" fill="{hub or navy}" stroke="{gap}" stroke-width="10"/>
<circle cx="256" cy="200" r="13" fill="{gap}"/>
</svg>'''
if __name__=='__main__': print(emblem())


def reversed_emblem(title='KAYARD.KE emblem, white reversed', fill='#FFFFFF', hubfill=None):
    """All-white artwork on a transparent canvas for dark backgrounds. Lane dashes, band separators and the hub gap are true transparent cut-outs."""
    road = 'M118 466L128 440C176 352 232 282 322 214L404 214C348 262 330 304 346 354C352 380 362 408 392 466Z'
    teal_band = 'M118 466L128 440C176 352 232 282 322 214L350 214C262 286 214 352 172 466Z'
    red_band = 'M404 214C350 262 330 304 346 354C352 380 362 408 392 466L356 466C340 420 318 384 312 346C304 296 336 252 376 214Z'
    cross = 'M60 232C112 190 184 174 256 174s144 16 196 58v26c-48-30-120-44-196-44S108 228 60 258z'
    cut = ('<rect width="512" height="512" fill="#fff"/>' + dashes('#000')
           + f'<path d="{teal_band}" fill="none" stroke="#000" stroke-width="6"/><path d="{red_band}" fill="none" stroke="#000" stroke-width="6"/>'
           + '<circle cx="256" cy="200" r="44" fill="#000"/>')
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-labelledby="t"><title id="t">{title}</title>
<defs><clipPath id="inner"><circle cx="256" cy="256" r="196"/></clipPath>
<mask id="cut" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512">{cut}</mask>
<mask id="hubdot" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512"><rect width="512" height="512" fill="#fff"/><circle cx="256" cy="200" r="13" fill="#000"/></mask></defs>
<g mask="url(#cut)" fill="{fill}">
<circle cx="256" cy="256" r="213" fill="none" stroke="{fill}" stroke-width="42"/>
<g clip-path="url(#inner)"><path d="{road}"/><path d="{cross}"/></g>
</g>
<circle cx="256" cy="200" r="34" fill="{hubfill or fill}" mask="url(#hubdot)"/>
</svg>'''
