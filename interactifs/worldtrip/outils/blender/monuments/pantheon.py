"""
Le Panthéon (Soufflot, 1764-1790), en juillet 1880 l'église Sainte-Geneviève, vu de l'île de la Cité, des quais et du bateau (#836).

Un décor : il est à 830 m du parvis, et on ne va pas sur la rive gauche. Ce qu'on en voit dépasse des toits : la colonnade, la coupole de plomb, la
lanterne et la croix de pierre de 4 m remise en juillet 1873. 83 m publiés, croix comprise ; coupole, lanterne et colonnade relevées sur les
coupes de Viollet-le-Duc (1881), le reste sur la photographie des frères Bisson ; emprise et sol de l'IGN. Aucun drapeau : rien ne le dit. L'église
elle-même, cachée par les maisons de la montagne Sainte-Geneviève, n'a que ses masses, ses frontons et ses corniches. Maisons d'alentour : dessin plausible.

Même dessin dans les deux versions du modèle ; la silhouette, prise au-delà d'un kilomètre, garde les colonnes et perd les petits détails.
Repère : u vers le chevet, v vers le sud, 0 à l'axe de la coupole ; hauteurs au-dessus de la place.
"""
import math

import formes as f
import gothique as go
import ordonnance as o
import palais_du_trocadero as pt

TEXTURES = {}
PIERRE, CLAIRE, OMBRE, PLOMB, NERVURE, VITRE = '#dccdae', '#eadfc6', '#857660', '#a3a9a6', '#bcc1bc', '#5d6469'
FACADES, TOIT, ZINC = ('#d9cdb6', '#cfc2aa', '#e0d6c2'), '#8d959a', '#a5acaf'
SOL = 32.5                                 # place du Panthéon : 58,4 m d'altitude, la Seine à 26
SOMMET = 83.0
COLONNADE, TAMBOUR, COUPOLE = 15.6, 12.3, 11.9   # rayons
# Coupole : (rayon, hauteur)
PROFIL = ((11.9, 54.6), (11.7, 57.2), (10.9, 60.2), (9.4, 63.2), (7.2, 65.8), (4.4, 67.7))
# Îlots serrés autour de la place : (u, v, long, large, toit au-dessus de la Seine), leurs toits suivent la pente de la montagne
MAISONS = ((-10, -92, 88, 34, 48), (-88, -88, 52, 36, 47), (72, -84, 56, 36, 50), (-20, -138, 96, 34, 42), (76, -134, 70, 32, 43), (-104, -138, 54, 34, 40),
           (-112, -36, 40, 48, 48), (-116, 38, 42, 52, 49), (-166, -58, 40, 90, 42), (-168, 46, 40, 84, 43), (104, -28, 44, 56, 52), (104, 44, 44, 60, 53),
           (156, -60, 38, 92, 45), (-20, -180, 104, 30, 35), (88, -178, 84, 30, 35), (-122, -180, 70, 30, 34))


class Plan(pt.Plan):
    """Hauteurs comptées du pied du monument ; `fin` : version des quartiers, faux pour la silhouette."""

    def __init__(self, a, sol, cle):
        super().__init__(a)
        self.g, self.fin = sol, not (a.cle or '').startswith('lointain-')
        if self.fin:
            a.cle, a.reparti = cle, False   # d'un seul tenant, avec le décor

    def tourner(self, couleur, profil, cotes, u=0.0, v=0.0):
        """Solide de révolution, fermé en haut."""
        x, z = self.xz(u, v)
        o.revolution(self.a, 'couleurs', couleur, x, z, [(r, self.g + y) for r, y in profil], cotes, 1.0, math.atan2(self.uz, self.ux))

    def croix(self, couleur, y0, y1, demi, r, y_bras):
        """Croix à deux faces, tournée vers les deux bouts de l'axe."""
        self.boite(-r, r, -r, r, y0, y1, 'couleurs', couleur)
        self.boite(-r, r, -demi, demi, y_bras - r, y_bras + r, 'couleurs', couleur)

    def croupe(self, couleur, u0, u1, v0, v1, y, montee, debord=0.0):
        f.toit_croupe(self.a, 'couleurs', couleur, self.poly([(u0, v0), (u1, v0), (u1, v1), (u0, v1)]), self.g + y, montee, debord)

    def fronton(self, u, demi, y0, montee, fond, s):
        """Fronton à un bout de la croix (u constant, tourné vers s) : tympan dans l'ombre, rampants clairs."""
        self.pan(self.ombre, [(u, -demi, y0), (u, demi, y0), (u, 0, y0 + montee)], (s, 0, 0))
        for w in (-1, 1):
            self.pan(self.claire, [(u + s * 0.5, w * (demi + 0.6), y0), (u + s * 0.5, w * (demi - 2.6), y0), (u + s * 0.5, 0, y0 + montee - 1.0), (u + s * 0.5, 0, y0 + montee + 0.3)], (s, 0, 0))
            self.pan(self.plomb, [(u + s * 0.5, w * (demi + 0.6), y0), (u + s * 0.5, 0, y0 + montee + 0.3), (fond, 0, y0 + montee + 0.3), (fond, w * (demi + 0.6), y0)], (0, w * montee, demi))


def construire(a):
    c = Plan(a, SOL, 'q1-pantheon-loin')
    c.plomb = a.rgb(PLOMB)
    c.pierre, c.claire, c.ombre, c.verre = (a.rgb(x) for x in (PIERRE, CLAIRE, OMBRE, VITRE))
    eglise(c)
    colonnade(c)
    coupole(c)
    maisons(c)


def eglise(c):
    """Croix grecque aux murs sans fenêtres, portique et fronton à l'ouest."""
    for u0, u1, demi in ((-40.0, -18.0, 18.0), (-19.0, 19.0, 40.3), (18.0, 43.0, 18.0), (43.0, 51.0, 13.0)):
        c.corps(c.pierre, u0, u1, -demi, demi, 0, 25.0, c.plomb)
        c.corps(c.claire, u0 - 0.8, u1 + 0.8, -demi - 0.8, demi + 0.8, 24.2, 26.4, c.plomb)
    if c.fin:                              # guirlandes sous la corniche, d'un trait
        for s in (-1, 1):
            c.pan(c.ombre, [(-17, s * 40.5, 20.6), (17, s * 40.5, 20.6), (17, s * 40.5, 22.2), (-17, s * 40.5, 22.2)], (0, s, 0))
    # Portique : vingt-deux colonnes, dont six de front ; entablement et fronton
    c.corps(c.ombre, -42.0, -40.0, -17.5, 17.5, 0, 21.8)
    c.corps(c.claire, -62.0, -40.0, -21.0, 21.0, -1.0, 1.6)
    c.corps(c.claire, -60.6, -40.0, -19.4, 19.4, 21.6, 26.0)
    c.fronton(-60.6, 19.4, 26.0, 7.0, -14.0, -1)
    if c.fin:
        places = [(-59.4, -17.8 + 7.1 * k) for k in range(6)] + [(u, s * 17.8) for u in (-53.4, -47.4) for s in (-1, 1)]
        for u, v in places:
            c.tourner(c.claire, [(1.05, 1.6), (0.9, 19.6), (1.35, 21.6)], 6, u, v)


def colonnade(c):
    """Tambour : trente-deux colonnes devant un mur percé de baies, entablement et balustrade."""
    n = 32
    tours = n if c.fin else 16
    c.tourner(c.pierre, [(18.2, 25.0), (18.2, 28.6), (17.2, 28.7), (17.2, 32.0)], tours)
    c.tourner(c.ombre, [(TAMBOUR, 32.0), (TAMBOUR, 44.4)], tours)
    for k in range(n):
        t = 2 * math.pi * (k + 0.5) / n
        cu, cv = math.cos(t), math.sin(t)
        if c.fin:
            c.tourner(c.claire, [(0.78, 32.0), (0.66, 42.6), (0.98, 44.2)], 6, COLONNADE * cu, COLONNADE * cv)
        else:                              # une planche tournée vers le dehors
            c.pan(c.claire, [(COLONNADE * cu - w * 0.72 * cv, COLONNADE * cv + w * 0.72 * cu, y) for w, y in ((-1, 32.0), (1, 32.0), (1, 44.2), (-1, 44.2))], (cu, cv, 0))
        if c.fin and k % 2:                # une baie toutes les deux travées
            mur(c, c.verre, TAMBOUR * math.cos(math.pi / n) + 0.25, t + math.pi / n, 0.85, 34.0, 41.5)
    # Dessous de l'entablement, puis ses trois ressauts
    c.anneau(c.ombre, 17.0, 44.2, TAMBOUR, 44.21, -math.pi, math.pi, tours)
    c.tourner(c.claire, [(16.5, 44.0), (16.5, 45.4), (17.7, 45.9), (17.7, 46.4), (16.9, 46.5), (16.9, 47.9), (16.3, 47.95)], tours)
    if c.fin:                              # jour de la balustrade
        c.anneau(c.ombre, 16.98, 46.75, 16.98, 47.45, -math.pi, math.pi, tours)


def mur(c, couleur, r, t, demi, y0, y1, cintre=0.0):
    """Rectangle, cintré si demandé, devant un mur rond, dans la direction t."""
    cu, cv = math.cos(t), math.sin(t)
    pts = [(-demi, y0), (demi, y0), (demi, y1)] + ([(demi * 0.7, y1 + cintre * 0.7), (0, y1 + cintre), (-demi * 0.7, y1 + cintre * 0.7)] if cintre else []) + [(-demi, y1)]
    c.pan(couleur, [(r * cu - w * cv, r * cv + w * cu, y) for w, y in pts], (cu, cv, 0))


def coupole(c):
    """Attique à seize fenêtres cintrées, coupole de plomb à nervures, lanterne, croix de pierre."""
    n = 32 if c.fin else 16
    c.tourner(c.pierre, [(TAMBOUR, 47.0), (TAMBOUR, 53.0), (13.1, 53.4), (13.1, 54.2), (COUPOLE + 0.2, 54.6)], n)
    for k in range(16):
        t = 2 * math.pi * (k + 0.5) / 16
        if c.fin:
            mur(c, c.claire, TAMBOUR + 0.12, t, 1.35, 48.4, 51.0, 1.35)
        mur(c, c.verre, TAMBOUR + 0.32, t, 0.95, 48.6, 51.0, 0.95)
    c.tourner(c.plomb, PROFIL, n)
    nervure = c.a.rgb(NERVURE)
    for k in range(16 if c.fin else 0):    # une bande posée sur le plomb : deux triangles par tronçon
        t = 2 * math.pi * k / 16
        cu, cv = math.cos(t), math.sin(t)
        for (r0, y0), (r1, y1) in zip(PROFIL, PROFIL[1:]):
            d0, d1 = 0.34 * r0 / COUPOLE + 0.1, 0.34 * r1 / COUPOLE + 0.1
            r0, r1 = r0 + 0.18, r1 + 0.18
            c.pan(nervure, [(r0 * cu - d0 * cv, r0 * cv + d0 * cu, y0), (r0 * cu + d0 * cv, r0 * cv - d0 * cu, y0),
                            (r1 * cu + d1 * cv, r1 * cv - d1 * cu, y1), (r1 * cu - d1 * cv, r1 * cv + d1 * cu, y1)], (cu, cv, (r0 - r1) / (y1 - y0)))
    # Lanterne : console, balcon, huit colonnes devant un noyau d'ombre, calotte
    m = 16 if c.fin else 8
    c.tourner(c.claire, [(3.4, 67.4), (3.4, 68.4), (4.2, 69.2), (4.2, 70.4), (3.0, 70.5), (3.0, 71.8)], m)
    c.tourner(c.ombre, [(2.0, 71.6), (2.0, 75.8)], 8)
    for k in range(8):
        t = 2 * math.pi * (k + 0.5) / 8
        c.tourner(c.claire, [(0.36, 71.8), (0.36, 75.6)], 4, 2.6 * math.cos(t), 2.6 * math.sin(t))
    c.tourner(c.claire, [(2.9, 75.5), (3.3, 76.2), (3.3, 76.5)], m)
    c.tourner(c.plomb, [(2.8, 76.4), (2.3, 77.6), (1.2, 78.4), (0.7, 78.6)], m)
    c.tourner(c.claire, [(0.7, 78.5), (0.55, 79.3), (0.2, 79.6)], 6)
    c.croix(c.claire, 79.2, SOMMET, 1.15, 0.24, 81.6)


def maisons(c):
    """La montagne Sainte-Geneviève : ses îlots montent jusqu'à la place et cachent le bas de l'église."""
    for k, (u, v, lu, lv, haut) in enumerate(MAISONS):
        y0, y1 = 6.0 - SOL, haut - SOL - 3.5
        rect = (u - lu / 2, u + lu / 2, v - lv / 2, v + lv / 2)
        c.boite(*rect, y0, y1, 'couleurs', go.ombrer(c.a.rgb(FACADES[k % 3]), 0.8), False)
        base = c.poly([(rect[0], rect[2]), (rect[1], rect[2]), (rect[1], rect[3]), (rect[0], rect[3])])
        haute = f.decaler(base, -3.5)
        go.tronc(c.a, 'couleurs', c.a.rgb(TOIT), base, SOL + y1, haute, SOL + y1 + 3.5)
        f.dessus(c.a, 'couleurs', c.a.rgb(ZINC), haute, SOL + y1 + 3.5)
        if not c.fin or k > 5:
            continue
        for y in (2.0, 5.2, 8.4):          # rangs de fenêtres, d'un trait, côté Seine
            c.pan(go.ombrer(c.verre, 1.1), [(rect[0] + 1, rect[2] - 0.2, y1 - y - 1.6), (rect[1] - 1, rect[2] - 0.2, y1 - y - 1.6),
                                          (rect[1] - 1, rect[2] - 0.2, y1 - y), (rect[0] + 1, rect[2] - 0.2, y1 - y)], (0, -1, 0))
