"""
Moulins bâtis sur les canaux (#887) : grands bâtiments enduits à plusieurs étages, toits de tuiles brisés ou en croupe, hangar de planches au ras de
l'eau. Un monument par moulin ; chaque pièce (`pieces` de 1880.json) a sa `forme`, et `repere` donne le point que regarde sa façade.

- `corps` : étages réguliers, toit à deux pans, brisé ou en croupe (`toit`), pignon éventuel ; `pavillon` : toit brisé à quatre pans ; `hangar`.
- `arches` d'une pièce : bouches sombres dans le mur, au ras de l'eau ; `passe` : arche ouverte au pied d'une tour, où tourne une roue (elle n'est pas
  ici : `roues` du plan de la scène, src/logique/vie.js). Aucune roue contre une façade.
Aspect d'après des photographies de 1865 à 1899 (sources `moulins-1865`, `moulins-1897`, `moulins-1899`) ; hauteurs de l'IGN ; places des fenêtres et
côtés que l'on ne voit sur aucune image : plausibles.
"""
import math

import charpente as c
import formes as f

TEXTURES = {}
PIERRE, EAU, FOND = '#b8a891', '#3f5048', '#2b2a26'
RIVE = 0.09                                              # m : enduit devant le mur de quai, au-dessus de l'eau
TOITS = {
    'pans': lambda w: [(0, 0), (w * 0.28, w * 0.28), (w / 2, w * 0.38)],
    'haut': lambda w: [(0, 0), (w / 2, w * 0.68)],
    'brise': lambda w: [(0, 0), (1.1, 2.9), (w / 2, 2.9 + w * 0.22)],
}


def passe(a, m, g, teinte, arche):
    """Mur percé d'une arche au ras de l'eau : piédroits, tympan, et la chambre voûtée derrière."""
    u0, u1, cle, prof = m.lg / 2 - arche['large'] / 2, m.lg / 2 + arche['large'] / 2, arche['haut'], arche['profond']
    pied, montee = 0.7, cle - 0.7
    arc = [(u0 + (u1 - u0) * (1 - math.cos(math.pi * k / 8)) / 2, pied + montee * math.sin(math.pi * k / 8)) for k in range(9)]
    pierre, e = a.rgb(PIERRE), 0.02
    for v0, v1 in ((0, u0), (u1, m.lg)):
        m.pan(pierre, v0, v1, -1.5, pied, e)
        m.pan(teinte, v0, v1, pied, g + 0.2, e)
    for (ua, ya), (ub, yb) in zip(arc, arc[1:]):
        m.poly(teinte, [(ua, ya), (ub, yb), (ub, g + 0.2), (ua, g + 0.2)], e)
        if a.detail:                                     # claveaux, puis voûte de la chambre
            m.poly(pierre, [(ua, ya), (ub, yb), (ub, yb + 0.35), (ua, ya + 0.35)], e + 0.05)
        c.quad(a, 'couleurs', a.rgb(FOND, 1.5), [m.pt(ub, yb, e), m.pt(ua, ya, e), m.pt(ua, ya, -prof), m.pt(ub, yb, -prof)][::-1])
    fond = a.rgb(FOND)
    m.pan(fond, u0, u1, -0.5, cle, -prof)
    for u, sens in ((u0, 1), (u1, -1)):
        pts = [m.pt(u, -0.5, e), m.pt(u, -0.5, -prof), m.pt(u, pied, -prof), m.pt(u, pied, e)]
        c.quad(a, 'couleurs', a.rgb(PIERRE, 0.55), pts[::sens])
    c.quad(a, 'couleurs', a.rgb(EAU), [m.pt(u0, 0.03, e), m.pt(u1, 0.03, e), m.pt(u1, 0.03, -prof), m.pt(u0, 0.03, -prof)])


def baies(m, g, n, rangs, etage, large=0.95, haut=1.35):
    """Fenêtres sans volets, `n` par rang."""
    for r in range(rangs):
        for k in range(n):
            m.fenetre(m.lg * (k + 0.5) / n, g + 0.95 + r * etage, large, haut)


def ressaut(a, m, teinte, y):
    """Petit glacis entre l'enduit de la rive et le mur, plus haut que le quai : sans lui, une fente sombre clignote de loin."""
    c.quad(a, 'couleurs', teinte, [m.pt(0, y, RIVE), m.pt(m.lg, y, RIVE), m.pt(m.lg, y + 0.06), m.pt(0, y + 0.06)])


def piece(a, p):
    vers = a.monument['repere'][p['id']]
    rang = 0 if p.get('egout', True) else 1              # la façade nommée est un long pan, ou un pignon
    q = c.tourner(p['emprise'], vers, rang)
    g = max(a.sol(*s) for s in q)                        # au bord de l'eau, le relief descend déjà vers elle
    haut, teinte = g + p['egouts'], a.rgb(p['enduit'])
    eau, etage = set(p.get('eau', [])), p['egouts'] / p['etages']

    def cote(m, k):
        k = (k - rang) % 4                               # 0 : le côté que `repere` regarde, puis dans l'ordre
        if p['forme'] == 'hangar':
            bas = p.get('pied', 1.1) if k in eau else g - 1.2
            m.pan(teinte, 0, m.lg, bas, haut, RIVE)
            if a.detail:
                for i in range(1, round(m.lg / 1.3)):
                    u = i * m.lg / round(m.lg / 1.3)
                    m.pan(a.rgb(c.BOIS), u - 0.07, u + 0.07, bas, haut, RIVE + 0.04)
            return
        if k == 0 and p.get('passe'):
            passe(a, m, g, teinte, p['passe'])
        elif k in eau:                                   # le mur plonge dans l'eau : un pied de pierre, puis l'enduit
            m.pan(teinte, 0, m.lg, p.get('pied', 1.1), g + 0.3, RIVE)
            ressaut(a, m, teinte, g + 0.3)
        baies_ = p.get('baies', {}).get(str(k))
        if baies_ and a.detail:
            # L'ombre est cuite aux sommets : un mur d'un seul tenant prend partout celle de ses angles
            us, ys = (0, 0.9, m.lg - 0.9, m.lg), (g - 1.2, g + 0.7, haut - 1.2, haut)
            for u0, u1 in zip(us, us[1:]):
                for y0, y1 in zip(ys, ys[1:]):
                    m.pan(teinte, u0, u1, y0, y1)
            baies(m, g, baies_, p['etages'], etage)
        else:
            m.pan(teinte, 0, m.lg, g - 1.2, g + 0.3)
            m.facade('enduit', teinte, g + 0.3, haut, min(3, p['etages']))
        if p.get('arches') and k == p['arches']['cote']:
            n, y = p['arches']['nombre'], p['arches']['eau']
            pas = p['arches']['pas']
            for i in range(n):
                u = m.lg / 2 + (i - (n - 1) / 2) * pas
                r = pas * 0.34
                arc = [(u + r * math.cos(math.pi * j / 6), y + 0.65 + r * 0.9 * math.sin(math.pi * j / 6)) for j in range(7)]
                if a.detail:
                    m.poly(a.rgb(PIERRE, 1.15), [(u - r - 0.25, y - 0.4), (u + r + 0.25, y - 0.4)]
                           + [(u + (r + 0.25) * math.cos(math.pi * j / 6), y + 0.65 + (r * 0.9 + 0.25) * math.sin(math.pi * j / 6)) for j in range(7)], RIVE + 0.04)
                m.poly(a.rgb(FOND), [(u - r, y - 0.4), (u + r, y - 0.4)] + arc, RIVE + 0.09)
        if a.detail:
            m.pan(a.rgb(c.CADRE), 0, m.lg, haut - 0.3, haut, 0.12)   # corniche
    c.murs(a, q, cote)
    bouts = [0.5 if b == 'croupe' else None for b in p.get('bouts', ['pignon', 'pignon'])]
    large = (math.dist(q[1], q[2]) + math.dist(q[0], q[3])) / 2
    if p['forme'] == 'pavillon':
        bouts = [0.9, 0.9]
    profil = TOITS[p.get('toit', 'pans')](large)
    t = c.Toit(a, q, haut, profil, bouts, mur=p['enduit']).dessiner(0.45)
    for l in p.get('lucarnes', []):
        t.rang(l['cote'], l['nombre'], l['recul'], large=0.95, haut=0.95)
    if p.get('fenetres_pignon') and a.detail:            # pignon : de rares fenêtres, et le conduit de la cheminée au milieu
        m = c.Mur(a, q[1], q[2])
        for u, y in p['fenetres_pignon']:
            m.fenetre(m.lg / 2 + u, haut + y, 0.75, 1.1)
        if p.get('conduit'):
            m.pan(a.rgb(c.PLANCHE, 1.25), m.lg / 2 - 0.45, m.lg / 2 + 0.45, haut - 1, haut + profil[-1][1] + 0.9, 0.14)
    for s, e in p.get('souches', []):
        x, _, z = t.point(s, e, 0)
        c.souche(a, x, z, haut + 1, haut + profil[-1][1] + 1.1)
    if p['forme'] == 'pavillon' or p.get('epis'):
        t.epis()


def construire(a):
    for p in a.monument['pieces']:
        piece(a, p)
