"""
Grand-Théâtre (#553), Victor Louis, 1773-1780 : péristyle de douze colonnes corinthiennes devant un mur percé d'arcades,
entablement, balustrade portant douze statues de 2,3 m (neuf muses, Junon, Vénus, Minerve, par Berruer), attique en retrait,
galeries latérales à arcades et pilastres colossaux, combles d'ardoise ; degrés de 1848 sur la place de la Comédie.

Emprise : IGN. Proportions relevées sur la photographie du fonds Bertrand (1865-1881, source `theatre-photo` de 1880.json), à
l'échelle des statues (2,3 m) : colonnes de 10,3 m, entablement de 2,4 m. Voir ordonnance.py.
"""
import math

import formes as f
import ordonnance as o

TEXTURES = {'taille': o.dessin_taille, 'croisee': o.dessin_croisee, 'refends': o.dessin_refends, 'ardoise': o.dessin_ardoise,
            'balustres': o.dessin_balustres, 'modillons': o.dessin_modillons}

PIERRE = '#eadab6'
CLAIRE = '#eee0c0'
STATUE = '#dfd0ac'
OMBRE = '#45433f'
BOIS = '#6d5a42'
FER = '#3a3d40'
ARDOISE = '#8b8e93'

COLONNES = 12
DEGRES, MARCHE = 10, 0.16
ORDRE, ENTABLEMENT, BALUSTRADE, ATTIQUE = 10.3, 2.4, 1.0, 3.4   # m
PORTIQUE = 5.6      # m : profondeur du péristyle
STATUES = 2.3


def baies(a, face, u, y, portail=False):
    """Arcade du rez-de-chaussée et fenêtre à balustrade du premier étage."""
    claire = a.rgb(CLAIRE)
    face.baie(claire, u, 1.3, y, y + 3.1, 0.05, 8)
    face.baie(a.rgb(BOIS if portail else OMBRE), u, 1.05, y, y + 3.1, 0.09, 8)
    face.plaque(claire, u - 1.05, u + 1.05, y + 3.0, y + 3.14, 0.11)
    if portail:
        face.plaque(a.rgb(OMBRE), u - 0.04, u + 0.04, y, y + 3.0, 0.11)
    face.image('croisee', u - 0.98, u + 0.98, y + 5.75, y + 9.0)
    face.plaque(claire, u - 1.05, u + 1.05, y + 5.1, y + 5.75, 0.16, 'balustres')
    face.bloc(claire, u - 1.15, u + 1.15, y + 5.75, y + 5.87, 0.24)
    face.bloc(claire, u - 1.15, u + 1.15, y + 9.0, y + 9.2, 0.26)


def pilastre(face, u, y0, y1, claire):
    face.bloc(claire, u - 0.48, u + 0.48, y0 + 0.9, y1 - 1.1, 0.2, 'taille', dessus=False)
    face.bloc(claire, u - 0.6, u + 0.6, y0, y0 + 0.9, 0.3)
    face.bloc(claire, u - 0.52, u + 0.52, y1 - 1.1, y1 - 0.55, 0.28, dessous=True)
    face.bloc(claire, u - 0.64, u + 0.64, y1 - 0.55, y1, 0.38, dessous=True)


def construire(a):
    piece = next(p for p in a.monument['pieces'] if p['id'] == 'corps')
    poly = f.orienter(piece['emprise'])
    k = min(range(4), key=lambda i: f.exterieure(poly[i], poly[(i + 1) % 4])[0])  # façade : la plus à l'ouest
    poly = poly[k:] + poly[:k]
    ouest = o.Face(a, poly[0], poly[1])
    pierre, claire, ardoise = a.rgb(PIERRE), a.rgb(CLAIRE), a.rgb(ARDOISE)
    bas = min(a.sol(x, z) for x, z in poly) - 0.6
    place = max(a.sol(*ouest.xz(ouest.lg * t, 4)) for t in (0, 0.5, 1))
    y0 = place + DEGRES * MARCHE            # sol du péristyle
    y1 = y0 + ORDRE                         # sous l'entablement
    y2 = y1 + ENTABLEMENT
    y3 = y2 + ATTIQUE
    lg = ouest.lg
    corps = [ouest.xz(0, -PORTIQUE), ouest.xz(lg, -PORTIQUE), poly[2], poly[3]]     # derrière le péristyle
    attique = [ouest.xz(0.6, -3.2), ouest.xz(lg - 0.6, -3.2)] + f.decaler(poly, -0.6)[2:]
    milieu = f.decaler(attique, -9)
    if not a.detail:
        f.prisme(a, 'couleurs', pierre, corps, bas, y1)
        f.prisme(a, 'couleurs', pierre, poly, bas, y0)
        for i in range(0, COLONNES, 1):
            x, z = ouest.xz(0.9 + (lg - 1.8) * i / (COLONNES - 1), -0.9)
            f.cylindre(a, 'couleurs', claire, x, z, 0.62, y0, y1, 5, False)
        f.prisme(a, 'couleurs', claire, poly, y1, y2)
        a.ajouter('couleurs', a.rgb(OMBRE), [(x, y1, z) for x, z in poly[::-1]], [(0, 1, 2, 3)], None)
        f.prisme(a, 'couleurs', pierre, attique, y2, y3)
        f.toit_croupe(a, 'couleurs', ardoise, attique, y3, 2.0)
        f.toit_croupe(a, 'couleurs', ardoise, milieu, y3 + 1.0, 4.0)
        return
    # Degrés de 1848, de plus en plus étroits, puis sol du péristyle
    for i in range(DEGRES):
        e = 0.3 + (DEGRES - 1 - i) * 0.34
        f.prisme(a, 'couleurs', claire if i % 2 else pierre,
                 [ouest.xz(-0.3, -1.5), ouest.xz(-0.3, e), ouest.xz(lg + 0.3, e), ouest.xz(lg + 0.3, -1.5)],
                 bas if i == 0 else place + i * MARCHE - 0.02, place + (i + 1) * MARCHE)
    f.prisme(a, 'taille', claire, poly, bas, y0 - 0.01)
    # Murs : soubassement à bossages, étage en pierre de taille
    u = 0.0
    for i, (p, q) in enumerate(zip(corps, corps[1:] + corps[:1])):
        f.paroi(a, 'refends', pierre, p, q, bas, y0 + 4.6, u)
        f.paroi(a, 'taille', pierre, p, q, y0 + 4.6, y1, u)
        u += math.hypot(q[0] - p[0], q[1] - p[1])
        face = o.Face(a, p, q)
        n = COLONNES - 1 if i == 0 else round(face.lg / 4.05)
        face.bloc(claire, 0, face.lg, y0 + 4.6, y0 + 4.9, 0.18)
        for v in range(n):
            baies(a, face, (v + 0.5) * face.lg / n, y0, i == 0)
        for v in range(n + 1):
            pilastre(face, min(max(v * face.lg / n, 0.64), face.lg - 0.64), y0, y1, claire)
        if i:  # galeries : soubassement sous les arcades, là où la rue descend
            face.bloc(claire, 0, face.lg, bas, y0, 0.3)
    # Péristyle : douze colonnes, une de retour à chaque bout, plafond à caissons dans l'ombre
    for i in range(COLONNES):
        x, z = ouest.xz(0.95 + (lg - 1.9) * i / (COLONNES - 1), -0.95)
        o.colonne(a, claire, x, z, y0, y1, 0.62, ouest.angle)
    a.ajouter('couleurs', a.rgb('#a89a7c'), [(x, y1, z) for x, z in poly[::-1]], [(0, 1, 2, 3)], None)
    for i in range(COLONNES):
        v = 0.95 + (lg - 1.9) * i / (COLONNES - 1)
        f.poutre(a, 'couleurs', pierre, ouest.pt(v, y1 - 0.12, -0.9), ouest.pt(v, y1 - 0.12, -PORTIQUE), 0.6)
    # Entablement : architrave, frise, corniche à modillons ; balustrade, dés et statues
    f.prisme(a, 'taille', claire, poly, y1, y1 + 0.85, couvrir=False)
    f.prisme(a, 'taille', pierre, f.decaler(poly, -0.06), y1 + 0.85, y2 - 0.75, couvrir=False)
    f.prisme(a, 'couleurs', claire, f.decaler(poly, 0.1), y1 + 0.8, y1 + 0.92)
    o.corniche(a, claire, poly, y2 - 0.75, 0.75, 0.95)
    terrasse = [ouest.xz(0, 0.1), ouest.xz(lg, 0.1), ouest.xz(lg, -3.2), ouest.xz(0, -3.2)]
    o.balustrade(a, claire, f.orienter(terrasse), y2, BALUSTRADE)
    for i in range(COLONNES):
        x, z = ouest.xz(0.95 + (lg - 1.9) * i / (COLONNES - 1), -0.15)
        f.boite(a, 'couleurs', claire, x, z, 1.0, 0.8, y2, y2 + BALUSTRADE + 0.1, ouest.angle)
        o.statue(a, a.rgb(STATUE), x, z, y2 + BALUSTRADE + 0.1, STATUES, math.atan2(ouest.nx, ouest.nz) + (0.35 if i % 3 == 0 else -0.25 if i % 3 == 1 else 0),
                 ('baisses', 'plie', 'baisses', 'tendu')[i % 4])
    # Attique à petites fenêtres, sa balustrade, combles
    u = 0.0
    for i, (p, q) in enumerate(zip(attique, attique[1:] + attique[:1])):
        f.paroi(a, 'taille', pierre, p, q, y2, y3, u)
        face = o.Face(a, p, q)
        n = COLONNES - 1 if i == 0 else round(face.lg / 4.05)
        for v in range(n):
            c = (v + 0.5) * face.lg / n
            face.image('croisee', c - 0.75, c + 0.75, y2 + 1.0, y2 + 2.75)
        u += face.lg
    f.prisme(a, 'couleurs', claire, f.decaler(attique, 0.35), y3 - 0.3, y3)
    o.balustrade(a, claire, attique, y3, BALUSTRADE)
    f.toit_croupe(a, 'ardoise', ardoise, f.decaler(attique, -1.4), y3, 2.6)
    f.prisme(a, 'taille', pierre, milieu, y3, y3 + 2.4, couvrir=False)
    f.toit_croupe(a, 'ardoise', ardoise, milieu, y3 + 2.4, 3.4, 0.4)
    for t in (0.25, 0.75):  # cheminées
        x, z = ouest.xz(lg * t, -26)
        f.boite(a, 'couleurs', pierre, x, z, 1.4, 0.8, y3, y3 + 5.2, ouest.angle)
    x, z = ouest.xz(lg / 2, -3.6)
    f.poutre(a, 'couleurs', a.rgb(FER), (x, y3, z), (x, y3 + 7, z), 0.1)  # mât de la façade
