"""
Théâtre Graslin (#665), Mathurin Crucy, 1788, rouvert en 1813 après l'incendie de 1796 : perron de granit, péristyle de huit
colonnes corinthiennes devant un mur percé de hautes portes, entablement portant huit Muses, attique en retrait, flancs presque nus.

Emprise : IGN. Hauteurs relevées sur la photographie de face (`graslin-face`), à l'échelle des 23,5 m du péristyle : colonnes de
8,5 m, entablement et attique de 2,3 et 2,6 m. Ordre des Muses : celui de la source (Uranie manque), attributs non dessinés.
"""
import math

import formes as f
import ordonnance as o

TEXTURES = {'taille': o.dessin_taille, 'croisee': o.dessin_croisee, 'ardoise': o.dessin_ardoise, 'modillons': o.dessin_modillons}
TUFFEAU, CLAIRE, GRANIT, STATUE, OMBRE, BOIS, ARDOISE = '#f3ecdb', '#f7f1e3', '#b7ada0', '#e6dcc8', '#3f3d3b', '#6b5540', '#7d848c'
COLONNES, DEGRES, MARCHE, GIRON = 8, 13, 0.16, 0.31
ORDRE, ENTABLEMENT, ATTIQUE, MUSE = 8.5, 2.3, 2.6, 2.2     # m


def construire(a):
    corps, portique, perron = (f.orienter(p['emprise']) for p in a.monument['pieces'])

    def sud(poly):  # face du sud : la plus grande somme des z de ses deux bouts
        k = max(range(4), key=lambda i: poly[i][1] + poly[(i + 1) % 4][1])
        poly = poly[k:] + poly[:k]
        return poly, o.Face(a, poly[0], poly[1])
    corps, mur = sud(corps)
    portique, face = sud(portique)
    pierre, claire, granit, ardoise = a.rgb(TUFFEAU), a.rgb(CLAIRE), a.rgb(GRANIT), a.rgb(ARDOISE)
    lg = face.lg
    bas = min(a.sol(x, z) for x, z in corps + perron) - 0.8
    place = max(a.sol(*face.xz(lg * t, DEGRES * GIRON)) for t in (0, 0.5, 1))
    y0 = place + DEGRES * MARCHE
    y1, y2 = y0 + ORDRE, y0 + ORDRE + ENTABLEMENT
    y3 = y2 + ATTIQUE
    fond = f.decaler(corps, -2.0)
    if not a.detail:
        f.prisme(a, 'couleurs', granit, perron, bas, place + 1.0)
        f.prisme(a, 'couleurs', granit, portique, bas, y0)
        f.prisme(a, 'couleurs', pierre, corps, bas, y2)
        f.prisme(a, 'couleurs', claire, portique, y1, y2)
        for i in range(COLONNES):
            x, z = face.xz(0.9 + (lg - 1.8) * i / (COLONNES - 1), -0.9)
            f.cylindre(a, 'couleurs', claire, x, z, 0.5, y0, y1, 5, False)
        f.prisme(a, 'couleurs', pierre, fond, y2, y3)
        f.toit_croupe(a, 'couleurs', ardoise, fond, y3, 3.4)
        return
    for i in range(DEGRES):
        e = (DEGRES - 1 - i) * GIRON
        f.prisme(a, 'couleurs', a.rgb(GRANIT, 1.0 if i % 2 else 0.94),
                 [face.xz(-0.1, -1), face.xz(-0.1, e + 0.02), face.xz(lg + 0.1, e + 0.02), face.xz(lg + 0.1, -1)],
                 bas, place + (i + 1) * MARCHE - (0.005 if i == DEGRES - 1 else 0))
    f.prisme(a, 'taille', granit, portique, bas, y0)
    # Corps : murs, soubassement, bandeaux ; sur les flancs, quelques croisées
    u = 0.0
    for i, (p, q) in enumerate(zip(corps, corps[1:] + corps[:1])):
        f.paroi(a, 'taille', pierre, p, q, bas, y2, u)
        u += math.dist(p, q)
        cote = o.Face(a, p, q)
        cote.bloc(granit, 0, cote.lg, bas, y0, 0.15)
        cote.bloc(claire, 0, cote.lg, y0 + 4.6, y0 + 4.85, 0.12, dessous=True)
        if i:
            n = round(cote.lg / 4.4)
            for k in range(n):
                v = cote.lg * (k + 0.5) / n
                cote.image('croisee', v - 0.7, v + 0.7, y0 + 5.6, y0 + 7.8)
                cote.baie(a.rgb(OMBRE), v, 0.7, y0 + 0.9, y0 + 3.0, 0.05, 6)
    # Mur du fond du péristyle : cinq hautes baies, trois portes
    travee = (lg - 1.8) / (COLONNES - 1)
    debut = (mur.lg - lg) / 2
    for k in range(COLONNES - 1):
        v = debut + 0.9 + travee * (k + 0.5)
        if 1 <= k <= 5:
            mur.plaque(claire, v - 1.05, v + 1.05, y0, y0 + 5.3, 0.05)
            mur.plaque(a.rgb(OMBRE), v - 0.85, v + 0.85, y0, y0 + 5.1, 0.08)
            if 2 <= k <= 4:
                mur.plaque(a.rgb(BOIS), v - 0.85, v + 0.85, y0, y0 + 3.4, 0.1)
                mur.plaque(a.rgb(OMBRE), v - 0.03, v + 0.03, y0, y0 + 3.4, 0.12)
        mur.image('croisee', v - 0.6, v + 0.6, y0 + 6.0, y0 + 7.8)
    for i in range(COLONNES):
        x, z = face.xz(0.9 + travee * i, -0.9)
        o.colonne(a, claire, x, z, y0, y1, 0.52, face.angle)
        mur.bloc(claire, debut + 0.4 + travee * i, debut + 1.4 + travee * i, y0, y1, 0.22, 'taille', dessus=False)
    a.ajouter('couleurs', a.rgb('#bdb4a2'), [(x, y1, z) for x, z in portique[::-1]], [(0, 1, 2, 3)], None)
    # Entablement qui fait le tour, Muses à l'aplomb des colonnes
    for poly in (portique, corps):
        f.prisme(a, 'taille', claire, f.decaler(poly, 0.03), y1, y2 - 0.7, couvrir=False)
        f.prisme(a, 'couleurs', claire, f.decaler(poly, 0.12), y1 + 0.72, y1 + 0.84)
        o.corniche(a, claire, poly, y2 - 0.7, 0.7, 0.75)
    for i in range(COLONNES):
        x, z = face.xz(0.9 + travee * i, -0.35)
        f.boite(a, 'couleurs', claire, x, z, 0.8, 0.8, y2, y2 + 0.5, face.angle)
        o.statue(a, a.rgb(STATUE), x, z, y2 + 0.5, MUSE, math.atan2(face.nx, face.nz) + (0.25, -0.2, 0.1, -0.3)[i % 4],
                 ('plie', 'baisses', 'plie', 'tendu')[i % 4])
    u = 0.0
    for p, q in zip(fond, fond[1:] + fond[:1]):
        f.paroi(a, 'taille', pierre, p, q, y2, y3, u)
        u += math.dist(p, q)
    f.prisme(a, 'couleurs', claire, f.decaler(fond, 0.3), y3 - 0.3, y3)
    f.toit_croupe(a, 'ardoise', ardoise, fond, y3, 3.4)
