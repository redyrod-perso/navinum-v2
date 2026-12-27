"""
Porte de la Grosse Horloge de La Rochelle vers 1880 (#720), entre le port et la ville : ON PASSE DESSOUS, dans les deux sens.

Porte de l'enceinte médiévale : un corps carré entre deux tourelles rondes tournées vers le port, UNE SEULE grande arcade depuis 1672. Le haut est du
XVIIIe siècle : pavillon à colonnes et pilastres avec son horloge, dôme d'ardoise à quatre pans, lanternon et girouette en forme de navire ;
sur les tourelles, deux trophées avec leur globe. C'est le dôme de la gravure de 1868 (16FI 16) et de celle publiée en 1893.

Emprise et largeur du passage (près de 6 m) : IGN et plan de 1873 ; proportions : photographies de face, à l'échelle de l'emprise. `pieces` de 1880.json ne
compte que les deux piles. Dessin plausible : hauteurs exactes, place de chaque petite baie, sculptures simplifiées.

Repère : u le long de la façade (d'ouest en est), v vers le port.
"""
import math

import formes as f
import gothique as go
import ordonnance as o
import pierre_usee as pu

TEXTURES = {'calcaire': pu.dessin_calcaire}

ARDOISE, PLOMB, FER, BRONZE = '#5a5f67', '#858a8e', '#35332f', '#4d5a4c'
NOIR, CADRAN, BLANC, GIROUETTE = '#2f2d2a', '#59636b', '#e4dfd0', '#93a585'

DEMI, FOND, FRONT = 7.5, -4.45, 1.0             # corps : demi-largeur, face vers la ville, face vers le port
TOUR, RAYON = 5.55, 2.15                        # tourelles : écart à l'axe, rayon
PASSAGE, NAISSANCE, MONTEE = 2.95, 2.9, 3.75     # arcade : demi-largeur, naissance et montée de l'arc brisé
IMPOSTE, CORNICHE, PARAPET = 7.8, 20.5, 22.0
AXE_V, CORPS, ENTABLEMENT = -1.72, 2.6, 27.5    # pavillon : axe, demi-côté, bas de l'entablement
ATTIQUE, DOME, LANTERNON, SOMMET = 28.8, 30.3, 34.0, 42.3
# (u, appui, largeur, hauteur, couleur du fond) des deux façades, relevés sur les photographies
BAIES_PORT = [(-1.2, 18.6, 0.42, 1.0), (1.4, 18.7, 0.42, 1.0), (-2.2, 16.0, 0.42, 0.9), (2.3, 16.2, 0.42, 0.9), (0.3, 14.0, 1.0, 2.0, '#a98b62'),
              (0.4, 12.0, 0.4, 1.0), (3.1, 11.9, 0.36, 0.9), (-1.5, 8.3, 0.42, 0.9), (2.1, 8.3, 0.42, 0.9)]
BAIES_VILLE = [(-3.6, 18.6, 0.5, 0.6), (3.6, 18.6, 0.5, 0.6), (-2.6, 15.6, 0.6, 1.1), (-0.3, 11.7, 0.75, 1.3), (-2.8, 11.7, 0.7, 1.0), (2.6, 9.3, 0.7, 1.3)]


class Repere:
    def __init__(self, a):
        r = a.monument['repere']
        (self.cx, self.cz), (tx, tz) = r['centre'], r['axe']
        lg = math.hypot(tx, tz)
        self.t = tx / lg, tz / lg
        self.angle = math.atan2(tz, tx)

    def __call__(self, u, v):
        tx, tz = self.t
        return self.cx + tx * u - tz * v, self.cz + tz * u + tx * v

    def carre(self, demi, u=0.0, v=AXE_V):
        return f.orienter([self(u + i * demi, v + j * demi) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))])


def plan_du_corps(m, u0, u1, detail):
    """Corps entre u0 et u1 ; un angle avec tourelle quand u0 ou u1 est un bout de la façade."""
    def angle(u):
        if abs(u) < DEMI:
            return [m(u, FRONT)]
        return [m(u, FRONT) + m(math.copysign(TOUR, u), 0) + (RAYON,)]
    return pu.contour([m(u0, FOND)] + angle(u0) + angle(u1) + [m(u1, FOND)], 1.3 if detail else 30, 15 if detail else 32)


def construire(a):
    m = Repere(a)
    sols = [a.sol(*m(u, v)) for u in (-DEMI, 0, DEMI) for v in (FOND, FRONT)]
    g, bas = a.sol(*m(0, FRONT)), min(sols) - 0.6
    patine = pu.Patine(a, *pu.TEINTES, g, (g + IMPOSTE, g + CORNICHE), 127)
    corps(a, m, g, bas, patine)
    arcade(a, m, g, patine)
    for cote in (-1, 1):
        trophee(a, m, cote, g + PARAPET, patine)
    pavillon(a, m, g, patine)
    dome(a, m, g, patine)


def corps(a, m, g, bas, patine):
    fins = [0.3, 1.4, 2.6, NAISSANCE, 4.8, 6.3] if a.detail else [1.5]
    for u0, u1 in ((-DEMI, -PASSAGE), (PASSAGE, DEMI)):
        pile = pu.Murs(a, plan_du_corps(m, u0, u1, a.detail), [(bas, 0.0)], [bas] + [g + y for y in fins] + [g + IMPOSTE], patine)
        if a.detail:
            s = math.copysign(1, u0 + u1)
            pile.baie(*m(s * (TOUR - 0.3), RAYON), g + 4.6, 0.14, 0.9)
        pile.dessiner()
    rangs = [IMPOSTE, 9.2, 10.8, 12.4, 14, 15.6, 17.2, 18.9, CORNICHE] if a.detail else [IMPOSTE, 14, CORNICHE - 1.2, CORNICHE]
    haut = pu.Murs(a, plan_du_corps(m, -DEMI, DEMI, a.detail), [(g + IMPOSTE, 0.0)], [g + y for y in rangs], patine)
    if a.detail:
        for baies, v in ((BAIES_PORT, FRONT), (BAIES_VILLE, FOND)):
            for u, y, large, h, *fond in baies:
                haut.baie(*m(u, v), g + y, large, h, 0.25 if fond else 0.4, *fond)
        for s in (-1, 1):
            haut.baie(*m(s * (TOUR + 0.2), RAYON), g + 18.8, 0.42, 0.6)
            haut.baie(*m(s * (TOUR + 0.9), RAYON), g + 11.6, 0.16, 1.0)
            haut.baie(*m(s * (TOUR - 1.0), RAYON), g + 14.6, 0.5, 2.6, 0.12, '#b5a481')      # cadre sculpté
    haut.dessiner()
    face = o.Face(a, m(-DEMI, FRONT), m(DEMI, FRONT))
    clair = patine.unie(*face.pt(DEMI, g + IMPOSTE), 0.86)
    face.bloc(clair, DEMI - 3.7, DEMI + 3.7, g + IMPOSTE - 0.1, g + IMPOSTE + 0.12, 0.16, dessous=True)
    pu.cordon(haut, g + CORNICHE - 0.15, 0.42, 0.4)
    parapet = pu.Murs(a, f.decaler(haut.plan, 0.12) if a.detail else haut.plan, [(g + CORNICHE, 0.0)], [g + CORNICHE + 0.2, g + PARAPET], patine)
    parapet.dessiner()
    f.dessus(a, 'couleurs', patine.unie(*face.pt(DEMI, g + PARAPET), 0.8), parapet.plan, g + PARAPET)
    if a.detail:
        ornements(a, m, g, patine, face)


def ornements(a, m, g, patine, face):
    """Médaillons, tête sculptée et ancre de fer vers le port ; armes de la ville et cartouche vers la rue."""
    clair, ombre = patine.unie(*face.pt(DEMI, g + 12), 0.88), patine.unie(*face.pt(DEMI, g + 12), 0.6)
    for u in (-0.75, 1.55):
        face.bloc(clair, DEMI + u - 0.45, DEMI + u + 0.45, g + 11.9, g + 13.0, 0.09, dessous=True)
        disque(face, ombre, DEMI + u, g + 12.45, 0.33, 0.11)
        disque(face, clair, DEMI + u, g + 12.45, 0.2, 0.16, 8)
    face.bloc(clair, DEMI - 1.1, DEMI + 0.9, g + 8.3, g + 8.45, 0.14, dessous=True)
    face.bloc(clair, DEMI - 0.4, DEMI + 0.2, g + 8.7, g + 9.5, 0.2, dessous=True)
    fer = a.rgb(FER)
    f.poutre(a, 'couleurs', fer, face.pt(DEMI + 2.4, g + 10.0, 0.08), face.pt(DEMI + 2.4, g + 11.1, 0.08), 0.07)
    for s in (-1, 1):
        f.poutre(a, 'couleurs', fer, face.pt(DEMI + 2.4, g + 11.0, 0.08), face.pt(DEMI + 2.4 + s * 0.4, g + 11.35, 0.08), 0.07)
    rue = o.Face(a, m(DEMI, FOND), m(-DEMI, FOND))
    for y, r in ((14.6, 0.85), (8.9, 0.8)):
        clair = patine.unie(*rue.pt(DEMI, g + y), 0.88)
        rue.poly(clair, [(DEMI - r, g + y + 0.6), (DEMI - 0.6 * r, g + y - 0.7), (DEMI, g + y - 1.0), (DEMI + 0.6 * r, g + y - 0.7), (DEMI + r, g + y + 0.6), (DEMI, g + y + 0.95)], 0.12)
        rue.poly(patine.unie(*rue.pt(DEMI, g + y), 0.7), [(DEMI - 0.45, g + y + 0.4), (DEMI - 0.4, g + y - 0.35), (DEMI, g + y - 0.7), (DEMI + 0.4, g + y - 0.35), (DEMI + 0.45, g + y + 0.4)], 0.16)
        rue.bloc(clair, DEMI - 0.35, DEMI + 0.35, g + y + 0.45, g + y + 0.7, 0.24, dessous=True)


def disque(face, couleur, u, y, r, e, n=16):
    face.poly(couleur, [(u + r * math.cos(2 * math.pi * k / n), y + r * math.sin(2 * math.pi * k / n)) for k in range(n)], e)


def arcade(a, m, g, patine):
    """Les deux faces au-dessus de l'arc, la voûte et son bandeau de claveaux."""
    cotes = 8 if a.detail else 4
    demi_arc = [(x, g + NAISSANCE + y) for x, y in o.arc_brise(PASSAGE, MONTEE, cotes)]
    arc = [(-x, y) for x, y in demi_arc] + demi_arc[::-1][1:]
    y1 = g + IMPOSTE
    for v, sens in ((FRONT, 1), (FOND, -1)):
        for (ua, ya), (ub, yb) in zip(arc, arc[1:]):
            pts = [(*m(ua, v), ya), (*m(ub, v), yb), (*m(ub, v), y1), (*m(ua, v), y1)][::sens]
            uv = [(ua / pu.MOTIF, ya / pu.MOTIF), (ub / pu.MOTIF, yb / pu.MOTIF), (ub / pu.MOTIF, y1 / pu.MOTIF), (ua / pu.MOTIF, y1 / pu.MOTIF)][::sens]
            pts = [(x, y, z) for x, z, y in pts]
            a.ajouter('calcaire', [patine(*p) for p in pts], pts, [(0, 1, 2, 3)], [uv])
    n, lg = (4 if a.detail else 1), 0.0
    for (ua, ya), (ub, yb) in zip(arc, arc[1:]):
        pas = math.hypot(ub - ua, yb - ya)
        for k in range(n):
            v0, v1 = (FRONT + (FOND - FRONT) * t / n for t in (k, k + 1))
            pts = [(u, y, v) for u, y, v in ((ua, ya, v0), (ua, ya, v1), (ub, yb, v1), (ub, yb, v0))]
            monde = [(m(u, v)[0], y, m(u, v)[1]) for u, y, v in pts]
            uv = [(v0 / pu.MOTIF, lg / pu.MOTIF), (v1 / pu.MOTIF, lg / pu.MOTIF), (v1 / pu.MOTIF, (lg + pas) / pu.MOTIF), (v0 / pu.MOTIF, (lg + pas) / pu.MOTIF)]
            a.ajouter('calcaire', [patine(*p, 0.8) for p in monde], monde, [(0, 1, 2, 3)], [uv])
        lg += pas
    if a.detail:
        for face, teinte in ((o.Face(a, m(-DEMI, FRONT), m(DEMI, FRONT)), 1.04), (o.Face(a, m(DEMI, FOND), m(-DEMI, FOND)), 1.0)):
            claveaux(face, g, patine, teinte)


def claveaux(face, g, patine, teinte):
    """Rang de claveaux autour de l'arc : un quadrilatère par pierre, de teintes à peine différentes."""
    n = 9
    dedans, dehors = (o.arc_brise(PASSAGE + d, MONTEE + d, n) for d in (0.0, 0.72))
    for s in (-1, 1):
        for k in range(n):
            pts = [(DEMI + s * x, g + NAISSANCE + y) for x, y in (dedans[k], dehors[k], dehors[k + 1], dedans[k + 1])]
            x, y, z = face.pt(*pts[1])
            face.poly(patine.unie(x, y, z, teinte * (0.78 if k % 2 else 0.84)), pts if s > 0 else pts[::-1], 0.03)


def trophee(a, m, cote, y, patine):
    """Calotte de la tourelle, puis un trophée : armes et drapeaux autour d'un globe coiffé d'un casque."""
    x, z = m(cote * TOUR, 0)
    pierre, sombre = patine.unie(x, y, z, 0.86), patine.unie(x, y, z, 0.7)
    n = 18 if a.detail else 9
    o.revolution(a, 'couleurs', sombre, x, z, [(RAYON - 0.02, y), (RAYON - 0.3, y + 0.35), (1.35, y + 0.6)], n)
    o.revolution(a, 'couleurs', pierre, x, z, [(1.15, y + 0.55), (0.95, y + 1.3), (0.55, y + 1.7), (0.75, y + 2.1), (0.72, y + 2.55), (0.45, y + 2.85), (0.5, y + 2.95), (0.2, y + 3.3), (0.0, y + 3.45)],
                 10 if a.detail else 6)
    if not a.detail:
        return
    for k in range(9):                  # canons, hampes et boucliers en rayons, inégaux
        t = 2 * math.pi * (k + 0.3 * (k % 2)) / 9
        dx, dz = math.cos(t), math.sin(t)
        long, monte = (1.75, 0.9) if k % 3 == 0 else (1.45, 1.5) if k % 3 == 1 else (1.6, 0.35)
        f.poutre(a, 'couleurs', pierre if k % 2 else sombre, (x + dx * 0.5, y + 0.9, z + dz * 0.5), (x + dx * long, y + 0.9 + monte, z + dz * long), 0.26 - 0.03 * (k % 3))
        if k % 2:
            px, pz = x + dx * 1.15, z + dz * 1.15
            f.cone(a, 'couleurs', pierre, f.rectangle(px, pz, 0.35, 0.75, t), y + 0.6, (px + dx * 0.35, y + 1.9, pz + dz * 0.35))


def pavillon(a, m, g, patine):
    """Pavillon de l'horloge : quatre faces percées, pilastres, colonnes d'angle, entablement et vases."""
    c = m(0, AXE_V)
    pierre, claire, sombre = (patine.unie(c[0], g + 25, c[1], k) for k in (0.76, 0.84, 0.56))
    mur = patine(c[0], g + 25, c[1])
    y0, y1 = g + PARAPET, g + ENTABLEMENT
    poly, dedans = m.carre(CORPS), m.carre(CORPS - 0.55)
    f.prisme(a, 'couleurs', pierre, m.carre(CORPS + 1.0), y0 - 0.1, y0 + 0.35)
    for k, (p, q) in enumerate(zip(poly, poly[1:] + poly[:1])):
        face, arc = o.Face(a, p, q), (0.85, y0 + 3.9, 0.85)
        go.mur_perce(face, 'calcaire', mur, y0 + 0.3, y1, CORPS, *arc, y0=y0 + 0.6, cotes=4 if a.detail else 2)
        interieur = o.Face(a, dedans[(k + 1) % 4], dedans[k])
        go.mur_perce(interieur, 'couleurs', sombre, y0 + 0.3, y1, CORPS - 0.55, *arc, y0=y0 + 0.6, cotes=2)
        go.berceau(face, 'couleurs', sombre, CORPS, 0.85, y0 + 0.6, y0 + 3.9, 0.85, 0.0, -0.55, 4 if a.detail else 2)
        vers_l_horloge = abs(face.nx * -m.t[1] + face.nz * m.t[0]) > 0.7       # vers le port et vers la rue
        if vers_l_horloge:
            horloge(a, face, y0 + 4.15)
        if a.detail:
            for s in (-1, 1):
                for d in (1.35, 2.05):
                    u = CORPS + s * d
                    face.bloc(claire, u - 0.2, u + 0.2, y0 + 0.35, y1 - 0.35, 0.1)
                    face.bloc(claire, u - 0.28, u + 0.28, y1 - 0.35, y1, 0.2, dessous=True)
            grille(a, face, y0 + 0.6)
    for i in (-1, 1):
        for j in (-1, 1):
            x, z = m(i * (CORPS + 0.6), AXE_V + j * (CORPS + 0.6))
            if a.detail:
                f.boite(a, 'couleurs', pierre, x, z, 0.72, 0.72, y0 + 0.35, y0 + 0.7, m.angle)
                o.revolution(a, 'couleurs', claire, x, z, [(0.33, y0 + 0.7), (0.28, y0 + 0.9), (0.24, y1 - 0.45), (0.36, y1 - 0.2)], 10)
                f.boite(a, 'couleurs', claire, x, z, 0.72, 0.72, y1 - 0.2, y1, m.angle)
            else:
                f.boite(a, 'couleurs', claire, x, z, 0.5, 0.5, y0 + 0.35, y1, m.angle)
            o.revolution(a, 'couleurs', sombre, x, z, [(0.2, g + ATTIQUE), (0.14, g + ATTIQUE + 0.35), (0.3, g + ATTIQUE + 0.8), (0.12, g + ATTIQUE + 1.15), (0.16, g + ATTIQUE + 1.25), (0.0, g + ATTIQUE + 1.5)],
                         8 if a.detail else 4)
    plafond = m.carre(CORPS + 0.9)
    a.ajouter('couleurs', sombre, [(x, y1, z) for x, z in plafond[::-1]], [(0, 1, 2, 3)], None)
    f.prisme(a, 'couleurs', pierre, plafond, y1, g + ATTIQUE - 0.45)
    if a.detail:
        denticules(a, plafond, g + ATTIQUE - 0.62, claire)
    corniche = m.carre(CORPS + 1.25)
    a.ajouter('couleurs', sombre, [(x, g + ATTIQUE - 0.45, z) for x, z in corniche[::-1]], [(0, 1, 2, 3)], None)
    f.prisme(a, 'couleurs', claire, corniche, g + ATTIQUE - 0.45, g + ATTIQUE)
    if a.detail:                        # la cloche, sous sa poutre
        x, z = c
        o.revolution(a, 'couleurs', a.rgb(BRONZE), x, z, [(0.95, y0 + 1.75), (0.92, y0 + 1.9), (0.7, y0 + 2.4), (0.58, y0 + 3.0), (0.35, y0 + 3.3), (0.1, y0 + 3.4)], 14)
        a.ajouter('couleurs', a.rgb(NOIR), [(px, y0 + 1.76, pz) for px, pz in f.cercle(x, z, 0.93, 14)[::-1]], [tuple(range(14))], None)
        p, q = m(-CORPS + 0.5, AXE_V), m(CORPS - 0.5, AXE_V)
        f.poutre(a, 'couleurs', a.rgb('#5f5142'), (p[0], y0 + 3.55, p[1]), (q[0], y0 + 3.55, q[1]), 0.34)


def denticules(a, poly, y, couleur):
    for p, q in zip(poly, poly[1:] + poly[:1]):
        face = o.Face(a, p, q)
        n = 14
        for k in range(n):
            u = face.lg * (k + 0.5) / n
            face.plaque(couleur, u - 0.12, u + 0.12, y, y + 0.15, 0.08)


def grille(a, face, y):
    """Garde-corps de fer forgé de la baie."""
    fer = a.rgb(FER)
    for h in (0.1, 0.95):
        f.poutre(a, 'couleurs', fer, face.pt(CORPS - 0.85, y + h, -0.1), face.pt(CORPS + 0.85, y + h, -0.1), 0.05)
    for k in range(7):
        u = CORPS - 0.72 + 0.24 * k
        f.poutre(a, 'couleurs', fer, face.pt(u, y, -0.1), face.pt(u, y + 0.95 + 0.3 * math.sin(math.pi * k / 6), -0.1), 0.035)


def horloge(a, face, y):
    """Cadran dans le haut de la baie : disque clair, couronne des heures, aiguilles à dix heures dix."""
    u, n = CORPS, 24 if a.detail else 10
    disque(face, a.rgb('#8c8371'), u, y, 0.98, 0.06, n)
    disque(face, a.rgb(CADRAN), u, y, 0.86, 0.09, n)
    disque(face, a.rgb(BLANC), u, y, 0.52, 0.11, n)
    # Dos du cadran, vu d'en face à travers le pavillon
    pts = [face.pt(u + 0.98 * math.cos(2 * math.pi * k / n), y + 0.98 * math.sin(2 * math.pi * k / n), 0.05) for k in range(n)]
    a.ajouter('couleurs', a.rgb('#5f5142'), pts[::-1], [tuple(range(n))], None)
    if not a.detail:
        return
    for k in range(12):
        t = 2 * math.pi * k / 12
        c, s = math.cos(t), math.sin(t)
        face.poly(a.rgb('#f0ece0'), [(u + c * r - s * d, y + s * r + c * d) for r, d in ((0.58, -0.05), (0.8, -0.05), (0.8, 0.05), (0.58, 0.05))], 0.12)
    for t, long in ((math.radians(150), 0.42), (math.radians(30), 0.7)):
        c, s = math.cos(t), math.sin(t)
        face.poly(a.rgb(NOIR), [(u - c * 0.12 + s * 0.05, y - s * 0.12 - c * 0.05), (u + c * long, y + s * long), (u - c * 0.12 - s * 0.05, y - s * 0.12 + c * 0.05)], 0.14)


def dome(a, m, g, patine):
    """Attique à abat-son, dôme à quatre pans, lucarnes, lanternon, girouette en forme de navire."""
    c = m(0, AXE_V)
    pierre, claire, sombre = (patine.unie(c[0], g + 30, c[1], k) for k in (0.78, 0.86, 0.58))
    ardoise, plomb = a.rgb(ARDOISE), a.rgb(PLOMB)
    attique = m.carre(2.5)
    f.prisme(a, 'couleurs', pierre, attique, g + ATTIQUE, g + DOME)
    f.prisme(a, 'couleurs', claire, m.carre(2.62), g + DOME - 0.2, g + DOME)
    n = 12 if a.detail else 3                 # rangs d'ardoises de plus en plus couchés, deux teintes

    def profil(t):
        return 1.0 + 1.5 * math.cos(t * math.pi / 2) ** 0.8 if t < 1 else 1.0, g + DOME + (LANTERNON - DOME) * math.sin(t * math.pi / 2)
    for k in range(n):
        (r0, y0), (r1, y1) = profil(k / n), profil((k + 1) / n)
        go.tronc(a, 'couleurs', go.ombrer(ardoise, 1.0 if k % 2 or not a.detail else 0.88), m.carre(r0), y0, m.carre(r1), y1)
        if a.detail:
            for (x0, z0), (x1, z1) in zip(m.carre(r0), m.carre(r1)):
                f.poutre(a, 'couleurs', plomb, (x0, y0, z0), (x1, y1, z1), 0.16)
    base = g + LANTERNON
    f.prisme(a, 'couleurs', claire, m.carre(1.15), base - 0.1, base + 0.25)
    f.prisme(a, 'couleurs', pierre, m.carre(0.78), base + 0.25, base + 2.1)
    f.prisme(a, 'couleurs', claire, m.carre(1.0), base + 2.1, base + 2.35)
    if a.detail:
        a.ajouter('couleurs', sombre, [(x, base + 2.1, z) for x, z in m.carre(1.0)[::-1]], [(0, 1, 2, 3)], None)
    for p, q in zip(m.carre(2.5), m.carre(2.5)[1:] + m.carre(2.5)[:1]):
        face = o.Face(a, p, q)
        face.plaque(a.rgb(NOIR), 1.6, 3.4, g + ATTIQUE + 0.45, g + ATTIQUE + 1.05, 0.03)
        if a.detail:
            for h in (0.6, 0.8):
                face.bloc(sombre, 1.6, 3.4, g + ATTIQUE + h, g + ATTIQUE + h + 0.06, 0.08)
        lucarne(a, face, g, claire, sombre)
    for p, q in zip(m.carre(0.78), m.carre(0.78)[1:] + m.carre(0.78)[:1]):
        face = o.Face(a, p, q)
        if a.detail:
            face.baie(a.rgb(NOIR), 0.78, 0.33, base + 0.5, base + 1.45, 0.02)
            for h in (0.6, 0.85, 1.1, 1.35):
                face.bloc(sombre, 0.47, 1.09, base + h, base + h + 0.05, 0.07)
            face.poly(claire, [(-0.25, base + 2.3), (1.81, base + 2.3), (0.78, base + 2.85)], 0.22)
    go.tronc(a, 'couleurs', plomb, m.carre(0.95), base + 2.35, m.carre(0.4), base + 3.1)
    go.tronc(a, 'couleurs', plomb, m.carre(0.4), base + 3.1, m.carre(0.14), base + 4.0)
    o.revolution(a, 'couleurs', plomb, *c, [(0.14, base + 3.95), (0.3, base + 4.3), (0.1, base + 4.55), (0.2, base + 4.8), (0.0, base + 5.1)], 8 if a.detail else 4)
    f.poutre(a, 'couleurs', a.rgb(FER), (c[0], base + 4.9, c[1]), (c[0], g + SOMMET, c[1]), 0.08)
    navire(a, m, base + 6.0)


def lucarne(a, face, g, claire, sombre):
    """Petite lucarne de pierre au milieu d'un pan du dôme."""
    u, y = 2.5, g + DOME + 0.75
    face.bloc(claire, u - 0.55, u + 0.55, y, y + 1.0, 0.05, depuis=-1.2)
    face.poly(claire, [(u - 0.7, y + 1.0), (u + 0.7, y + 1.0), (u, y + 1.5)], 0.1)
    if a.detail:
        face.plaque(a.rgb(NOIR), u - 0.38, u + 0.38, y + 0.2, y + 0.85, 0.07)
        for h in (0.32, 0.52, 0.72):
            face.bloc(sombre, u - 0.38, u + 0.38, y + h, y + h + 0.05, 0.1, depuis=0.07)
        for s in (-1, 1):               # rampants du petit fronton, jusque dans le dôme
            go.pan(a, 'couleurs', claire, [face.pt(u + s * 0.7, y + 1.0, 0.1), face.pt(u, y + 1.5, 0.1), face.pt(u, y + 1.5, -1.3), face.pt(u + s * 0.7, y + 1.0, -1.3)], (s * face.ux, 1.0, s * face.uz))


def navire(a, m, y):
    """Girouette : un navire à trois voiles, découpé dans le métal, visible des deux côtés."""
    vert = a.rgb(GIROUETTE)

    def pt(u, h):
        x, z = m(u, AXE_V)
        return x, y + h, z
    formes = [[(-0.75, 0.25), (-0.5, 0.0), (0.45, 0.0), (0.85, 0.35), (-0.75, 0.35)]]
    formes += [[(c - 0.2, 0.45), (c + 0.24, 0.45), (c + 0.18, h), (c - 0.14, h)] for c, h in ((-0.48, 1.1), (0.0, 1.35), (0.46, 1.05))]
    for pts in formes if a.detail else [[(-0.7, 0.1), (0.75, 0.1), (0.3, 1.2), (-0.4, 1.2)]]:
        s = [pt(*p) for p in pts]
        for sens in (s, s[::-1]):
            a.ajouter('couleurs', vert, sens, [tuple(range(len(s)))], None)
