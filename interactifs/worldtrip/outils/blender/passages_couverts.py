"""
Intérieur des passages couverts (#864), d'après outils/ign/passages.py : sol, murs, plafond à poutres, lanternes, et ce que leurs cours ont de plus
(galeries, escalier à vis). Un modèle à part, <ville>-passages.glb, que le jeu ne dessine que de près ; les maisons percées restent dans la ville.

La caméra recule dans l'épaisseur des maisons (src/logique/passage.js) : tout est donc à **une seule face**. De dos, un mur ou un plafond ne se voit pas ;
sous les maisons voisines le sol est noir, et leurs façades sont noires de dedans. La lumière est cuite dans les couleurs (passages.lumiere()).
"""
import math

import immeubles_hauts
import passages
import portes

MURS, SOL, PLAFOND, POUTRE, NOIR = '#d8cab0', '#c4bcae', '#6f5238', '#4a3424', '#000000'
FEU = (1.0, 0.66, 0.34)
MOTIF = 2.4
COLONNE, RANG = 0.6, 0.7                        # m : pas des sommets qui portent la lumière
SEUIL = 0.05                                    # m : sol d'un couloir au-dessus du sol noir, lui-même à 2 cm de celui de la ville
AUTOUR = 14.0                                   # m : maisons dont le sol et l'envers sont noirs, autour d'un couloir


class Dessin:
    def __init__(self, v, lots, passage):
        self.v, self.lots, self.p, self.cle = v, lots, passage, f"passage-{passage['id']}"
        self.vus = {}

    def teinte(self, couleur, x, h, z, n):
        cle = (round(x, 2), round(h, 2), round(z, 2), n)
        if cle not in self.vus:
            ciel, feu = passages.lumiere(self.p, (x, h, z), n)
            c = passages.clarte(ciel)
            self.vus[cle] = [c + feu * f for f in FEU]
        # Lumière linéaire, couleurs de l'écran : la moitié de la lumière n'est pas la moitié de la couleur
        return tuple(min(1.0, a * b ** (1 / 2.2)) for a, b in zip(couleur, self.vus[cle])) + (1.0,)

    def face(self, matiere, couleur, pts, n, uv=None):
        """Quadrilatère éclairé ; `pts` : (x, hauteur depuis le sol, z) ; `n` : normale."""
        sol = self.v.dessus_du_sol
        s = [(x, sol(x, z) + h, z) for x, h, z in pts]
        teintes = [self.teinte(couleur, *p, n) for p in pts]
        self.poser(matiere, teintes, s, n, uv)

    def poser(self, matiere, teintes, s, n, uv=None):
        """Face tournée vers `n` ; `teintes` : une couleur, ou une par sommet."""
        ordre = list(range(len(s)))
        if sum(a * b for a, b in zip(normale(s), n)) < 0:
            ordre.reverse()
        self.lots.ajouter(self.cle, matiere, [teintes[k] for k in ordre] if isinstance(teintes, list) else teintes, [s[k] for k in ordre],
                          [tuple(range(len(s)))], [[uv[k] for k in ordre]] if uv else None)

    def boite(self, couleur, cx, cz, u, a, b, h0, h1, matiere='couleurs', eclaire=True, sans=()):
        """Boîte de ±a le long de u et ±b en travers, de h0 à h1 m du sol."""
        w = (-u[1], u[0])
        coins = [(cx + u[0] * i * a + w[0] * j * b, cz + u[1] * i * a + w[1] * j * b) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        cotes = [((-w[0], 0, -w[1]), 0, 1), ((u[0], 0, u[1]), 1, 2), ((w[0], 0, w[1]), 2, 3), ((-u[0], 0, -u[1]), 3, 0)]
        y = self.v.dessus_du_sol(cx, cz)
        faces = [(n, [(*coins[i], h0), (*coins[j], h0), (*coins[j], h1), (*coins[i], h1)]) for n, i, j in cotes]
        faces += [((0, 1, 0), [(*c, h1) for c in coins]), ((0, -1, 0), [(*c, h0) for c in coins])]
        for k, (n, pts) in enumerate(faces):
            if k in sans:
                continue
            teintes = [self.teinte(couleur, x, h, z, n) for x, z, h in pts] if eclaire else (*couleur[:3], 1.0)
            self.poser(matiere, teintes, [(x, y + h, z) for x, z, h in pts], n)


def normale(s):
    (ax, ay, az), (bx, by, bz), (cx, cy, cz) = s[0], s[1], s[2]
    p, q = (bx - ax, by - ay, bz - az), (cx - ax, cy - ay, cz - az)
    return p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]


def pas(t0, t1, voulu):
    n = max(1, math.ceil((t1 - t0) / voulu - 1e-6))
    return [t0 + (t1 - t0) * k / n for k in range(n + 1)]


def couloir(d, vide):
    """Sol, plafond et murs d'un vide ; là où un autre vide le touche, le mur ne commence qu'au-dessus de lui."""
    v, (ux, uz) = vide, vide['u']
    murs, sol_, plafond, bois = (d.v.rgb(c) for c in (MURS, SOL, PLAFOND, POUTRE))
    demi, haut = v['demi'], v['haut']

    def au(t, w):
        return v['de'][0] + ux * t - uz * w, v['de'][1] + uz * t + ux * w
    ts, ws = pas(v['t0'], v['t1'], COLONNE), pas(-demi, demi, RANG)
    for t0, t1 in zip(ts, ts[1:]):
        for w0, w1 in zip(ws, ws[1:]):
            coins = [(t0, w0), (t1, w0), (t1, w1), (t0, w1)]
            for h, n, matiere, c in ((SEUIL, (0, 1, 0), 'paves', sol_), (haut, (0, -1, 0), 'couleurs', plafond)):
                pts = [(au(t, w)[0], h, au(t, w)[1]) for t, w in coins]
                d.face(matiere, c, pts, n, [(t / MOTIF, w / MOTIF) for t, w in coins] if matiere == 'paves' else None)
    autres = [o for o in d.p['vides'] if o is not vide]
    for long, t_w in ((True, -demi), (True, demi), (False, v['t0']), (False, v['t1'])):
        # Un côté : paramètre s le long du mur, normale vers le dedans
        a, b = (v['t0'], v['t1']) if long else (-demi, demi)
        if long:
            n = (-uz * (-1 if t_w > 0 else 1), 0, ux * (-1 if t_w > 0 else 1))
        else:
            sens = 1 if t_w == v['t0'] else -1
            n = (ux * sens, 0, uz * sens)
            if v['porte'] and sens == -v['porte']:
                continue                          # donne sur l'air libre

        def place(s, t_w=t_w, long=long):
            return au(s, t_w) if long else au(t_w, s)
        coupes = set(pas(a, b, COLONNE))
        for o in autres:                          # un mur s'arrête au bord du vide voisin
            for x, z in o['poly']:
                dx, dz = x - v['de'][0], z - v['de'][1]
                s = dx * ux + dz * uz if long else -dx * uz + dz * ux
                e = (-dx * uz + dz * ux if long else dx * ux + dz * uz) - t_w
                if abs(e) < 0.1 and a < s < b:
                    coupes.add(s)
        coupes = sorted(coupes)
        for s0, s1 in zip(coupes, coupes[1:]):
            if s1 - s0 < 0.01:
                continue
            x, z = place((s0 + s1) / 2)
            voisin = next((o['haut'] for o in autres if passages.dans((x - n[0] * 0.05, z - n[2] * 0.05), o['poly'])), 0.0)
            if voisin >= haut:
                continue
            hs = pas(voisin, haut, RANG)
            for h0, h1 in zip(hs, hs[1:]):
                (x0, z0), (x1, z1) = place(s0), place(s1)
                d.face('pierre', murs, [(x0, h0, z0), (x1, h0, z1), (x1, h1, z1), (x0, h1, z0)], n,
                       [(s0 / MOTIF, h0 / MOTIF), (s1 / MOTIF, h0 / MOTIF), (s1 / MOTIF, h1 / MOTIF), (s0 / MOTIF, h1 / MOTIF)])
    if not v['porte']:
        for t in pas(v['t0'] + 0.5, v['t1'] - 0.3, 1.1)[:-1] if v['t1'] - v['t0'] > 2 else []:   # poutres, sans dessus : vues d'en haut, elles disparaissent
            d.boite(bois, *au(t, 0), (ux, uz), 0.09, demi, haut - 0.18, haut, sans=(0, 2, 4))


def lanternes(d):
    fer = d.v.rgb('#15130f')
    for x, h, z in d.p['lanternes']:
        u = (1.0, 0.0)
        d.boite((1.0, 0.72, 0.36), x, z, u, 0.07, 0.07, h - 0.12, h + 0.1, 'flamme', False)
        d.boite(fer, x, z, u, 0.1, 0.1, h + 0.1, h + 0.16, eclaire=False)
        d.boite(fer, x, z, u, 0.1, 0.1, h - 0.16, h - 0.12, eclaire=False)


def selon_le_relief(relief, poly):
    """Le polygone convexe, coupé le long des cases du relief et de leurs diagonales : posé à plat sur chacune, il ne laisse rien percer."""
    morceaux, cote = [poly], relief['pas']
    for a, b in ((1, 0), (0, 1), (1, 1), (1, -1)):         # a·x + b·z = un multiple du pas
        rangs = [(a * (x - relief['x0']) + b * (z - relief['z0'])) / cote for x, z in poly]
        for k in range(math.ceil(min(rangs)), math.floor(max(rangs)) + 1):
            p = (relief['x0'] + (k * cote if a else 0), relief['z0'] + (0 if a else k * cote))
            morceaux = [m for poly_ in morceaux for m in passages.couper(poly_, p, (p[0] - b, p[1] + a)) if m]
    return morceaux


def noirs(d, batiments):
    """Sol noir sous les maisons voisines, et envers noir de leurs façades sur l'air libre : depuis la masse, ni relief, ni ciel, ni rue."""
    boites = [(min(p[0] for p in v['poly']) - AUTOUR, min(p[1] for p in v['poly']) - AUTOUR, max(p[0] for p in v['poly']) + AUTOUR, max(p[1] for p in v['poly']) + AUTOUR)
              for v in d.p['vides']]

    def pres(pts):
        return any(min(p[0] for p in pts) < b[2] and max(p[0] for p in pts) > b[0] and min(p[1] for p in pts) < b[3] and max(p[1] for p in pts) > b[1] for b in boites)
    noir = d.v.rgb(NOIR)
    for b in batiments:
        if not pres(b['emprise']):
            continue
        for m in passages.trianguler(b['emprise']):     # sous les couloirs aussi : aucun jour au pied de leurs murs
            for c in selon_le_relief(d.v.R, m):
                d.poser('couleurs', noir, [(x, d.v.dessus_du_sol(x, z) + 0.02, z) for x, z in c], (0, 1, 0))
    for (xa, za), (xb, zb), bas, haut, ouvertures in immeubles_hauts.MURS:
        if not pres([(xa, za), (xb, zb)]):
            continue
        lg = math.dist((xa, za), (xb, zb))
        n = ((zb - za) / lg, 0, -(xb - xa) / lg)     # vers le dedans : l'opposé de Voisins.cache()
        for t0, t1, y0, y1 in immeubles_hauts.autour(ouvertures, bas - 0.3, haut):
            pts = [(xa + (xb - xa) * t + n[0] * 0.04, y, za + (zb - za) * t + n[2] * 0.04) for t, y in ((t0, y0), (t1, y0), (t1, y1), (t0, y1))]
            d.poser('couleurs', noir, pts, n)


def escalier(d, e):
    """Escalier à vis ouvert sur la cour : noyau, marches, garde-corps plein et minces colonnes, petit toit."""
    pierre, sombre = d.v.rgb('#d9cbb0'), d.v.rgb('#a89a80')
    x, z, r, haut = e['x'], e['z'], e['rayon'], e['haut']
    y = d.v.dessus_du_sol(x, z)
    marches, tours = 40, haut / 3.4

    def au(a, q, h):
        return x + q * math.cos(a), y + h, z + q * math.sin(a)
    for k in range(marches):
        a, b = 2 * math.pi * tours * k / marches, 2 * math.pi * tours * (k + 1.1) / marches
        h = haut * (k + 1) / marches
        d.poser('couleurs', pierre, [au(a, 0, h), au(a, r, h), au(b, r, h)], (0, 1, 0))
        d.poser('couleurs', sombre, [au(a, 0, h - 0.3), au(a, r, h - 0.3), au(b, r, h - 0.3)], (0, -1, 0))
        m = ((math.cos((a + b) / 2), 0, math.sin((a + b) / 2)))
        for s, c in ((1, pierre), (-1, sombre)):
            d.poser('couleurs', c, [au(a, r, h - 0.3), au(b, r, h - 0.3), au(b, r, h + 0.85), au(a, r, h + 0.85)], tuple(s * q for q in m))
    for k in range(5):
        a = 2 * math.pi * k / 5
        cx, _, cz = au(a, r, 0)
        d.boite(pierre, cx, cz, (math.cos(a), math.sin(a)), 0.09, 0.09, 0, haut + 2.2, eclaire=False, sans=(4, 5))
    d.boite(pierre, x, z, (1, 0), 0.14, 0.14, 0, haut + 2.2, eclaire=False, sans=(4, 5))
    n = 10
    for k in range(n):
        a, b = 2 * math.pi * k / n, 2 * math.pi * (k + 1) / n
        d.poser('couleurs', d.v.rgb('#a8836a'), [au(a, r + 0.25, haut + 2.2), au(b, r + 0.25, haut + 2.2), (x, y + haut + 3.1, z)], (math.cos(a), 1, math.sin(a)))
        d.poser('couleurs', sombre, [au(a, r + 0.25, haut + 2.2), au(b, r + 0.25, haut + 2.2), (x, y + haut + 2.2, z)], (0, -1, 0))


def galerie(d, g):
    """Coursives de pierre le long d'un mur de la cour, à chaque étage, portées par des consoles : rien au sol."""
    pierre, sombre = d.v.rgb('#dccfb4'), d.v.rgb('#9c8e76')
    (xa, za), (xb, zb) = g['de'], g['a']
    lg = math.dist(g['de'], g['a'])
    u = ((xb - xa) / lg, (zb - za) / lg)
    w = (-u[1], u[0])
    cx, cz = (xa + xb) / 2, (za + zb) / 2
    y = d.v.dessus_du_sol(cx, cz)
    large = g['large']

    def boite(t0, t1, w0, w1, h0, h1, c, sans=()):
        t, m = (t0 + t1) / 2, (w0 + w1) / 2
        d.boite(c, xa + u[0] * t + w[0] * m, za + u[1] * t + w[1] * m, u, (t1 - t0) / 2, (w1 - w0) / 2, h0 - d.v.dessus_du_sol(xa + u[0] * t + w[0] * m, za + u[1] * t + w[1] * m) + y,
                h1 - d.v.dessus_du_sol(xa + u[0] * t + w[0] * m, za + u[1] * t + w[1] * m) + y, eclaire=False, sans=sans)
    for k in range(g['etages']):
        h = immeubles_hauts.NIVEAUX[k + 1]
        boite(0, lg, 0, large, h - 0.25, h, pierre, (0,))
        boite(0, lg, large - 0.16, large, h, h + 0.95, pierre)
        n = max(2, round(lg / 2.4))
        for i in range(n + 1):
            t = min(max(lg * i / n, 0.12), lg - 0.12)
            boite(t - 0.1, t + 0.1, 0, large * 0.8, h - 0.6, h - 0.25, sombre, (0,))
            boite(t - 0.1, t + 0.1, large - 0.18, large, h + 0.95, h + immeubles_hauts.ETAGES[k] - 0.25, pierre)
    h = immeubles_hauts.NIVEAUX[g['etages'] + 1]
    boite(0, lg, 0, large + 0.2, h - 0.25, h, pierre, (0,))


def dessiner(v, lots, lus, batiments):
    """Dessine chaque passage dans ses propres lots ; rend leur nombre."""
    for p in lus:
        d = Dessin(v, lots, p)
        for vide in p['vides']:
            couloir(d, vide)
        lanternes(d)
        noirs(d, batiments)
        portes.dessiner(v, lots, [], batiments, [(q['x'] + q['nx'] * 0.4, q['z'] + q['nz'] * 0.4) for q in p['portes']], d.cle)
        for e in p['escaliers']:
            escalier(d, e)
        for g in p['galeries']:
            galerie(d, g)
    return len(lus)
