"""
Les deux textures de l'essai (#883), dessinées ici : grès rose (répétée) et dentelle (atlas découpé : transparence tout ou rien).
Sommets, colonnettes et rose sont dessinés d'après les proportions de photographies anciennes, pas copiés.
"""
import math
import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

T = 1024
S = 4  # dessin quatre fois plus grand, puis réduit : des bords nets
# Cases de l'atlas (x, y, largeur, hauteur) en pixels
CASES = {
    'harpe': (0, 0, 512, 512), 'rose': (512, 0, 512, 512),
    'baie': (0, 512, 128, 512), 'fleche': (128, 512, 128, 256), 'escalier': (128, 768, 128, 256),
    'fenetre': (256, 512, 128, 512), 'gable': (384, 512, 256, 256), 'portail': (640, 512, 256, 256),
    'jumelle': (896, 512, 128, 256), 'balustrade': (384, 768, 640, 64), 'galerie': (384, 832, 640, 160), 'frise': (384, 992, 640, 32),
}
PIERRE = (196, 142, 122)
CLAIR = (222, 172, 148)
OMBRE = (118, 78, 68)
NOIR = (46, 34, 36)


# Teinte « rose ancien », choisie par le porteur (02/01/2027) : couleur finale de la pierre, une fois multipliée par celle du modèle (cathedrale.PIERRE)
ROSE = np.array([176., 134., 117.])
MODELE = np.array([.80, .70, .67])
DESSIN = np.array([163., 109., 94.])  # couleur finale des pierres telles que la dentelle est dessinée plus bas


def bruit(rng, l, h):
    """Bruit qui se répète sans couture."""
    g = np.tile(rng.normal(size=(h, l)), (3, 3)).astype('f4')
    return np.asarray(Image.fromarray(g).resize((3 * T, 3 * T), Image.BICUBIC))[T:2 * T, T:2 * T]


def gres(chemin):
    """Grès des Vosges en assises : pierres roses, quelques-unes ocre, grises ou plus rouges, et légères coulures de pluie. 1 024 px = 8 m."""
    rng = np.random.default_rng(7)
    im = Image.new('RGB', (T, T))
    d = ImageDraw.Draw(im)
    y, clarte = 0, ROSE.mean()
    hauteurs = [51, 47, 55, 50, 53, 48, 52, 50, 54, 49, 51, 52, 47, 53, 50, 49, 52, 51, 50]
    for h in hauteurs + [T - sum(hauteurs)]:
        x = premier = int(rng.integers(-120, 0))
        while x < T + premier:
            l = int(rng.integers(75, 165))
            if T + premier - (x + l) < 70:
                l = T + premier - x
            r, teinte = rng.random(), ROSE
            if r < .14:
                teinte = ROSE * .72 + np.array([1.16, 1, .80]) * clarte * .28
            elif r < .22:
                teinte = ROSE * .68 + np.array([1.08, 1, .93]) * clarte * .29
            elif r < .32:
                teinte = ROSE * np.array([1, .945, .93])
            teinte = np.clip(teinte * rng.normal(1, .045) / MODELE, 0, 255)
            ton = lambda k: tuple(int(min(255, c * k)) for c in teinte)
            for dx in (0, T):
                d.rectangle([x + dx, y, x + dx + l, y + h], fill=ton(1))
                d.line([(x + dx, y), (x + dx + l, y)], fill=ton(1.05), width=2)
                d.line([(x + dx, y + h - 2), (x + dx + l, y + h - 2)], fill=ton(.80), width=3)
                d.line([(x + dx, y), (x + dx, y + h)], fill=ton(.84), width=2)
            x += l
        y += h
    grain = sum(bruit(rng, n, n) * p for n, p in ((32, 3), (128, 4), (512, 5)))
    coulures = bruit(rng, 48, 4) * .6 + bruit(rng, 8, 6) * .4
    a = (np.asarray(im).astype(float) + grain[..., None]) * (1 - .10 * np.clip(coulures, 0, 1.6))[..., None]
    Image.fromarray(np.clip(a, 0, 255).astype('u1')).save(chemin, quality=80, optimize=True)


def rosir(rgb):
    """Pierres de la dentelle à la teinte du grès ; ni les verrières, ni les creux noirs."""
    k = rgb.astype('f4')
    pierre = np.clip((k[..., 0] - k[..., 2] - 12) / 25, 0, 1) * np.clip((k.mean(2) - 55) / 30, 0, 1)
    return k + (k * (ROSE / DESSIN * .97) - k) * pierre[..., None]


class Case:
    """Dessin dans une case : coordonnées de 0 à 1, (0, 0) en bas à gauche. Pleins (`masque`) et relief (`haut`) à part."""
    def __init__(self, nom, plein=False):
        self.nom = nom
        _, _, l, h = CASES[nom]
        self.l, self.h = l * S, h * S
        self.masque = Image.new('L', (self.l, self.h), 255 if plein else 0)
        self.couleur = Image.new('RGB', (self.l, self.h), PIERRE)
        self.dm, self.dc = ImageDraw.Draw(self.masque), ImageDraw.Draw(self.couleur)

    def p(self, x, y):
        return (x * self.l, (1 - y) * self.h)

    def trait(self, pts, e, c=CLAIR, perce=False):
        """Ligne d'épaisseur `e` (part de la largeur), avec un bord d'ombre."""
        q = [self.p(*a) for a in pts]
        w = max(1, int(e * self.l))
        self.dm.line(q, fill=255, width=w, joint='curve')
        self.dc.line(q, fill=OMBRE, width=w, joint='curve')
        self.dc.line([(a - w * .14, b - w * .1) for a, b in q], fill=c, width=max(1, int(w * .56)), joint='curve')

    def aplat(self, pts, c, m=255):
        q = [self.p(*a) for a in pts]
        self.dm.polygon(q, fill=m)
        self.dc.polygon(q, fill=c)

    def rect(self, x0, y0, x1, y1, c, m=255):
        self.aplat([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], c, m)

    def cercle(self, x, y, r, e, c=CLAIR):
        k = self.l / self.h
        self.trait([(x + r * math.cos(t / 20 * math.pi), y + k * r * math.sin(t / 20 * math.pi)) for t in range(42)], e, c)

    def ogive(self, x0, x1, y):
        """Arc brisé posé à `y` entre x0 et x1 : points, de gauche à droite."""
        k = self.l / self.h
        r = x1 - x0
        g = [(x1 - r * math.cos(t), y + k * r * math.sin(t)) for t in np.linspace(0, math.pi / 3, 9)]
        return g + [(x0 + x1 - a, b) for a, b in g[-2::-1]]

    def figure(self, x, y, h, c=CLAIR):
        """Statue vue de loin : robe, épaules, tête. Aucune n'est un portrait."""
        k = self.h / self.l
        l = h * k * .17
        self.aplat([(x - l, y), (x + l, y), (x + l * .9, y + h * .7), (x + l * .5, y + h * .8), (x - l * .5, y + h * .8), (x - l * .9, y + h * .7)], c)
        self.aplat([(x + l * .25, y), (x + l, y), (x + l * .9, y + h * .7), (x + l * .4, y + h * .7)], PIERRE)
        self.aplat([(x + l * .42 * math.cos(t), y + h * .89 + l * .55 / k * math.sin(t)) for t in np.linspace(0, 6.3, 12)], c)


def harpe():
    c = Case('harpe')
    n = 8
    for i in range(n + 1):
        x = min(max(i / n, .008), .992)
        c.trait([(x, 0), (x, .86)], .018)
        c.trait([(x, 0), (x, .05)], .03)
        c.trait([(x, .44), (x, .455)], .03)
    for i in range(n):
        a, b = i / n, (i + 1) / n
        c.trait(c.ogive(a, b, .78), .016)
        c.trait([(a, .88), ((a + b) / 2, .975), (b, .88)], .011)
        c.cercle((a + b) / 2, .905, .022, .009)
        c.trait([((a + b) / 2, .95), ((a + b) / 2, 1)], .012)
        c.trait([(a, .88), (a, .99)], .014)
    c.trait([(0, .872), (1, .872)], .012)
    return c


def rose():
    c = Case('rose', plein=True)
    c.rect(0, 0, 1, 1, (150, 104, 92))
    for x in (.085, .915):
        for y in (.085, .915):
            c.aplat([(x + .075 * math.cos(t), y + .075 * math.sin(t)) for t in np.linspace(0, 6.3, 20)], NOIR)
            c.cercle(x, y, .075, .016)
            for a in range(4):
                c.cercle(x + .034 * math.cos(a * math.pi / 2), y + .034 * math.sin(a * math.pi / 2), .03, .007)
    disque = lambda r, t=(0, 6.2832): [(.5 + r * math.cos(a), .5 + r * math.sin(a)) for a in np.linspace(*t, 60)]
    c.aplat(disque(.485), PIERRE)
    c.aplat(disque(.452), (58, 46, 52))
    # Verrière vue du dehors : sombre, à peine colorée
    teintes = [(62, 62, 92), (84, 58, 50), (58, 76, 70), (92, 76, 48)]
    for i in range(32):
        a = (i + .5) * math.pi / 16
        for r0, r1, k in ((.13, .25, 0), (.25, .35, 1), (.35, .44, 2)):
            d = math.pi / 32 * .8
            c.aplat([(.5 + r * math.cos(t), .5 + r * math.sin(t)) for r, t in ((r0, a - d), (r1, a - d), (r1, a + d), (r0, a + d))], teintes[(i + k) % 4])
    for i in range(16):  # seize pétales doubles
        a = i * math.pi / 8
        pol = lambda r, t: (.5 + r * math.cos(t), .5 + r * math.sin(t))
        c.trait([pol(.07, a), pol(.375, a)], .012)
        c.trait([pol(.07, a + math.pi / 16), pol(.33, a + math.pi / 16)], .007)
        arc = [pol(.375 + .065 * math.sin(t) ** .7, a + math.pi / 8 * t / math.pi) for t in np.linspace(0, math.pi, 12)]
        c.trait(arc, .012)
    c.cercle(.5, .5, .46, .016)
    c.cercle(.5, .5, .487, .014)
    c.cercle(.5, .5, .068, .018)
    c.trait([(0, .008), (1, .008), (.992, 1), (0, .992), (.008, 0)], .016)
    return c


def baie(nom, lances, fond):
    """Grande baie en arc brisé : `lances` lancettes, un cercle au sommet. `fond` : vitre sombre (plein) ou vide (ciel)."""
    c = Case(nom)
    k = c.l / c.h
    naissance = 1 - .87 * k - .02
    arc = c.ogive(.06, .94, naissance)
    if fond:
        c.aplat([(.06, 0)] + arc + [(.94, 0)], fond)
    e = .062 if lances > 2 else .075
    c.trait([(.06, 0)] + arc + [(.94, 0)], .09)
    for i in range(1, lances):
        x = .06 + .88 * i / lances
        c.trait([(x, 0), (x, naissance)], e)
    for i in range(lances):
        c.trait(c.ogive(.06 + .88 * i / lances, .06 + .88 * (i + 1) / lances, naissance - .12 * k), e * .8)
    c.cercle(.5, naissance + .36 * k, .19, e * .8)
    if fond:
        for j in range(1, 9):
            c.dc.line([c.p(.06, j * naissance / 9), c.p(.94, j * naissance / 9)], fill=(84, 64, 60), width=S)
    else:
        for y in (naissance * .33, naissance * .66):
            c.trait([(.06, y), (.94, y)], .05)
    return c


def fleche():
    """Un étage de la flèche : lancettes ajourées, bandeau et pinacles."""
    c = Case('fleche')
    for i in range(4):
        x = [.045, .35, .65, .955][i]
        c.trait([(x, 0), (x, .8)], .085)
        c.trait([(x, .78), (x, .99)], .05)
    for a, b in ((.045, .35), (.35, .65), (.65, .955)):
        c.trait(c.ogive(a, b, .5), .06)
        c.trait([(a, .7), ((a + b) / 2, .86), (b, .7)], .05)
    c.trait([(0, .035), (1, .035)], .13)
    c.trait([(0, .7), (1, .7)], .07)
    return c


def escalier():
    """Tourelle d'escalier ajourée : montants, et marches qui montent de biais."""
    c = Case('escalier')
    for x in (.06, .5, .94):
        c.trait([(x, 0), (x, 1)], .17 if x != .5 else .12)
    for j in range(3):
        y = j / 3
        c.trait([(0, y + .02), (1, y + .07)], .12, PIERRE)
        c.trait(c.ogive(.06, .5, y + .22), .09)
        c.trait(c.ogive(.5, .94, y + .22), .09)
    return c


def gable():
    c = Case('gable')
    for e, h in ((.05, 1), (.028, .8)):
        c.trait([(.5 - .48 * h, .01), (.5, .97 * h), (.5 + .48 * h, .01)], e)
    for x in (.14, .26, .38, .5, .62, .74, .86):
        c.trait([(x, 0), (x, .95 * (1 - abs(x - .5) / .5))], .024)
    c.cercle(.5, .42, .13, .028)
    c.cercle(.5, .42, .07, .02)
    for i in range(1, 8):
        for s in (-1, 1):
            x, y = .5 + s * .48 * i / 8, .97 * (1 - i / 8)
            c.aplat([(x, y), (x + s * .035, y + .055), (x - s * .01, y + .05)], CLAIR)
    return c


def portail():
    """Tympan en registres, trumeau et deux portes : plaque pleine au fond du porche."""
    c = Case('portail', plein=True)
    c.rect(0, 0, 1, 1, (134, 94, 84))
    for x0, x1 in ((.06, .46), (.54, .94)):
        c.rect(x0, 0, x1, .5, (70, 48, 38))
        for i in range(1, 4):
            c.trait([(x0 + (x1 - x0) * i / 4, 0), (x0 + (x1 - x0) * i / 4, .5)], .006, (104, 76, 56))
    c.rect(.46, 0, .54, .52, PIERRE)
    c.figure(.5, .2, .28)
    for y, n in ((.53, 13), (.68, 10), (.83, 5)):
        c.trait([(0, y), (1, y)], .012)
        m = (1 - (y - .5) * 1.5) / 2
        for i in range(n):
            c.figure(.5 + m * (2 * (i + .5) / n - 1), y + .01, .125, CLAIR if i % 2 else (204, 152, 132))
    return c


def balustrade():
    c = Case('balustrade')
    n = 20
    for y, e in ((.07, .014), (.92, .016)):
        c.trait([(0, y), (1, y)], e)
    for i in range(n):
        c.trait([(i / n, 0), (i / n, 1)], .006)
        c.cercle((i + .5) / n, .5, .018, .007)
    c.trait([(.999, 0), (.999, 1)], .006)
    return c


def galerie():
    """Galerie des apôtres : onze arcades, une figure dans chacune, et les pignons au-dessus."""
    c = Case('galerie', plein=True)
    c.rect(0, 0, 1, 1, NOIR)
    n = 11
    for i in range(n):
        a, b = i / n, (i + 1) / n
        c.figure((a + b) / 2, .05, .52)
        arc = c.ogive(a, b, .55)
        c.aplat(arc + [(b, 1), (a, 1)], PIERRE)
        c.trait(arc, .009)
        c.trait([(a, .74), ((a + b) / 2, .97), (b, .74)], .007)
    for i in range(n + 1):
        c.trait([(i / n, 0), (i / n, 1)], .01)
    c.trait([(0, .03), (1, .03)], .014)
    return c


def frise():
    c = Case('frise', plein=True)
    c.rect(0, 0, 1, 1, (160, 112, 98))
    for i in range(40):
        c.trait([((i + .1) / 40, .1), ((i + .5) / 40, .9), ((i + .9) / 40, .1)], .004)
    return c


def dentelle(chemin):
    rgb = np.zeros((T, T, 3), 'f4')
    alpha = np.zeros((T, T), 'f4')
    for c in (harpe(), rose(), baie('baie', 2, None), baie('fenetre', 4, NOIR), baie('jumelle', 3, NOIR), fleche(), escalier(), gable(), portail(), balustrade(), galerie(), frise()):
        x, y, l, h = CASES[c.nom]
        m = np.asarray(c.masque, 'f4') / 255
        k = np.asarray(c.couleur, 'f4')
        bloc = lambda a: a.reshape(h, S, l, S, -1).mean((1, 3))
        poids = bloc(m)
        rgb[y:y + h, x:x + l] = np.where(poids > .02, bloc(k * m[..., None]) / np.maximum(poids, .02), PIERRE)
        alpha[y:y + h, x:x + l] = poids[..., 0]
    a = np.dstack([rosir(rgb), alpha * 255]).clip(0, 255).astype('u1')
    # 255 teintes : deux fois plus léger, sans différence visible
    Image.fromarray(a, 'RGBA').quantize(255, method=Image.Quantize.FASTOCTREE).save(chemin, optimize=True)
    reduites(a.astype('f4'), chemin.replace('.png', '-reduites.png'))


def reduites(a, chemin, niveaux=6):
    """
    Versions réduites (512, 256… 16 px), côte à côte. Une moyenne simple ferait disparaître les colonnettes puis les ferait réapparaître
    d'un pas à l'autre : ici chaque case garde, à chaque taille, la même part de pierre que l'originale.
    """
    bande = np.zeros((T // 2, T, 4), 'f4')
    x0, n = 0, a
    for k in range(1, niveaux + 1):
        h, l, _ = n.shape
        poids = np.maximum(n[..., 3:], 1)
        q = lambda b: b.reshape(h // 2, 2, l // 2, 2, -1).mean((1, 3))
        n = np.dstack([q(n[..., :3] * poids) / q(poids), q(n[..., 3:])])
        sortie = n.copy()
        for x, y, w, e in CASES.values():
            f = 2 ** k
            zone = (slice(y // f, max((y + e) // f, y // f + 1)), slice(x // f, max((x + w) // f, x // f + 1)))
            part = (a[y:y + e, x:x + w, 3] > 127).mean()
            if part > .98:
                continue
            bas, haut = .2, 12.
            for _ in range(18):
                m = (bas + haut) / 2
                bas, haut = (m, haut) if (n[zone][..., 3] * m > 127).mean() < part else (bas, m)
            sortie[zone[0], zone[1], 3] = np.clip(n[zone][..., 3] * haut, 0, 255)
        c = T >> k
        bande[:c, x0:x0 + c] = sortie
        x0 += c
    Image.fromarray(bande.clip(0, 255).astype('u1'), 'RGBA').save(chemin, optimize=True)


if __name__ == '__main__':
    import os
    ici = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'modeles')
    gres(f'{ici}/gres.jpg')
    dentelle(f'{ici}/dentelle.png')
