"""
Cathédrale Saint-André (#554) : nef unique du XIIe et du XIIIe siècle, chœur et transept du XIVe. Façade nord à deux flèches de
81 m, façade sud à deux tours sans flèches, chevet à déambulatoire, chapelles couvertes de tuiles et arcs-boutants ; à l'ouest,
un pignon presque nu, longtemps contre le rempart. Le cloître a été démoli au XIXe siècle ; à sa place, au sud de la nef, les
sacristies d'Abadie.

Emprise : IGN, simplifiée (repère : la croisée, l'est vers le chevet). Hauteurs : flèches 81 m, voûtes de 23 m (nef) et 29 m
(chœur) ; le reste est relevé sur la photographie du chevet envoyée aux inspecteurs en 1888, sur la lithographie de Mercereau et
sur des photographies de l'état actuel. Façade ouest, flanc sud de la nef et sacristies : dessin plausible.
"""
import math

import formes as f
import gothique as go
import ordonnance as o

TEXTURES = {'taille': o.dessin_taille, 'ardoise': o.dessin_ardoise, 'tuiles': f.dessin_tuiles, 'ajours': go.dessin_ajours,
            'quadrilobes': go.dessin_quadrilobes, 'abat-sons': go.dessin_abat_sons, 'verriere': go.dessin_verriere, 'rose': go.dessin_rose}

PIERRE = '#cfc0a0'
CLAIRE = '#dccfb0'
SOMBRE = '#4a4640'
ARDOISE = '#868d95'
TUILE = '#b87f5c'
PORTE = '#59463a'

AXE = 1.5                               # m : axe de la nef et du chœur, au sud de celui du repère
FACADES = ((-1, -23.4), (1, 25.6))      # façades du transept : sens (nord, sud) et place de leur mur
TOURS = (-11.5, 4.7)                    # axes des deux tours de chaque façade, d'ouest en est
DEMI_TOUR = 3.7
MILIEU = sum(TOURS) / 2
NEF, CHOEUR, CROISILLON = 26.0, 32.5, 31.0  # m : hauteurs des murs
CHAPELLES, TOUR, FLECHE = 13.5, 43.0, 81.0


def construire(a):
    cx, cz = a.monument['repere']['centre']
    ux, uz = a.monument['repere']['axe']
    lg = math.hypot(ux, uz)
    ux, uz = ux / lg, uz / lg

    def monde(u, v):
        """u vers l'est (le chevet), v vers le sud."""
        return cx + ux * u - uz * v, cz + uz * u + ux * v

    def poly(points):
        return f.orienter([monde(u, v) for u, v in points])

    def rect(u0, u1, v0, v1):
        return poly([(u0, v0), (u1, v0), (u1, v1), (u0, v1)])
    pierre, claire = a.rgb(PIERRE), a.rgb(CLAIRE)
    ardoise, tuile = a.rgb(ARDOISE), a.rgb(TUILE)
    sols = [a.sol(*monde(u, v)) for u in (-70, -35, 0, 30, 57) for v in (-22, 0, 24)]
    g, bas = max(sols), min(sols) - 0.8
    c = dict(a=a, g=g, bas=bas, monde=monde, poly=poly, rect=rect, pierre=pierre, claire=claire, ardoise=ardoise, tuile=tuile,
             angle=math.atan2(uz, ux), est=(ux, uz), sud=(-uz, ux))
    nef(c)
    transept(c)
    choeur(c)


def toit(c, murs, y, haut, retrait=0.6):
    """Toit d'ardoise à deux versants le long du grand côté d'un rectangle [u0, u1, v0, v1], pignons droits."""
    a, monde = c['a'], c['monde']
    u0, u1, v0, v1 = murs
    v0, v1 = v0 + retrait, v1 - retrait
    m = (v0 + v1) / 2

    def pt(u, v, h):
        x, z = monde(u, v)
        return x, h, z
    sx, sz = c['sud']
    for v, s in ((v0, -1), (v1, 1)):
        go.pan(a, 'ardoise', c['ardoise'], [pt(u0, v, y), pt(u1, v, y), pt(u1, m, haut), pt(u0, m, haut)], (sx * s, 1, sz * s))
    for u, s in ((u0, -1), (u1, 1)):
        go.pan(a, 'taille', c['pierre'], [pt(u, v0, y), pt(u, v1, y), pt(u, m, haut)], (c['est'][0] * s, 0, c['est'][1] * s))


def mur(c, u0, v0, u1, v1):
    """Mur de (u0, v0) à (u1, v1) dans le repère de l'église, tourné vers la droite de ce chemin (nord : d'est en ouest)."""
    return o.Face(c['a'], c['monde'](u0, v0), c['monde'](u1, v1))


def nef(c):
    a, g, bas, pierre, claire = c['a'], c['g'], c['bas'], c['pierre'], c['claire']
    u0, u1, v0, v1 = -69.5, -13.0, AXE - 10.3, AXE + 10.3
    f.prisme(a, 'taille', pierre, c['rect'](u0, u1, v0, v1), bas, g + NEF, couvrir=False)
    toit(c, (u0, u1 + 8, v0, v1), g + NEF, g + 32.5)
    # Chapelle au nord de la nef, contre le transept ; sacristies d'Abadie au sud
    f.prisme(a, 'taille', pierre, c['rect'](-27.8, -15.0, -21.8, v0 + 0.3), bas, g + 13.0, couvrir=False)
    f.toit_croupe(a, 'ardoise', c['ardoise'], c['rect'](-27.8, -15.0, -21.8, v0), g + 13.0, 3.6, 0.2)
    f.prisme(a, 'taille', claire, c['rect'](-66.5, -15.6, v1 - 0.3, 28.6), bas, g + 5.6, couvrir=False)
    f.toit_croupe(a, 'ardoise', c['ardoise'], c['rect'](-66.5, -15.6, v1, 28.6), g + 5.6, 2.6, 0.2)
    sx, sz = c['sud']
    travees = [-64.8, -53.6, -44.5, -36.2]
    for u in travees + [-28.4]:
        for s, v in ((-1, v0), (1, v1)):
            if s > 0 or u < -30:
                x, z = c['monde'](u, v)
                go.contrefort(a, pierre, x, z, sx * s, sz * s, 2.2, [(bas, g + 11.0, 3.2), (g + 13.0, g + 19.0, 2.2), (g + 20.5, g + NEF - 2.5, 1.2)],
                              'taille' if a.detail else 'couleurs')
                if a.detail:
                    x, z = c['monde'](u, v + s * 2.4)
                    go.pinacle(a, claire, x, z, g + 12.6, 1.1, 3.4, 9.5, c['angle'], 3)
    if not a.detail:
        return
    f.prisme(a, 'couleurs', claire, c['rect'](u0 - 0.2, u1, v0 - 0.35, v1 + 0.35), g + NEF - 0.5, g + NEF, couvrir=False)
    go.galerie(a, claire, c['rect'](u0 - 0.1, u1, v0 - 0.25, v1 + 0.25), g + NEF, 1.0)
    nord, sud = mur(c, u1, v0, u0, v0), mur(c, u0, v1, u1, v1)
    for m in (nord, sud):
        assert (m.nx * sx + m.nz * sz) * (1 if m is sud else -1) > 0.9
    milieux = [(p + q) / 2 for p, q in zip(travees, travees[1:] + [-28.4])]
    for u in milieux:
        for m, t in ((nord, u1 - u), (sud, u - u0)):
            for d in (-1.55, 1.55):
                go.baie(m, claire, t + d, 1.05, g + 14.5, g + 20.4, 1.9, 'verriere')
            m.bloc(claire, t - 3.4, t + 3.4, g + 12.6, g + 12.9, 0.3, dessous=True)
        if u < -30:
            nord.baie(claire, u1 - u, 1.7, g + 5.2, g + 8.6, 0.06, 8)
            nord.baie(go.ombrer(pierre, 0.82), u1 - u, 1.35, g + 5.4, g + 8.6, 0.1, 8)
    for k in range(9):  # sacristies : une baie géminée par travée
        m = mur(c, -66.5, 28.6, -15.6, 28.6)
        go.baie(m, claire, m.lg * (k + 0.5) / 9, 0.95, g + 1.4, g + 3.2, 1.3, 'verriere', cadre=0.2)
    chapelle = mur(c, -15.0, -21.8, -27.8, -21.8)
    for t in (3.6, 9.2):
        go.baie(chapelle, claire, t, 1.6, g + 3.4, g + 8.4, 2.4)
    x, z = c['monde'](-21.4, -21.8)
    go.contrefort(a, pierre, x, z, -sx, -sz, 1.4, [(bas, g + 7, 1.7), (g + 7.8, g + 12.2, 1.1)])
    go.pinacle(a, claire, *c['monde'](-21.4, -22.6), g + 11.5, 0.9, 2.6, 7.0, c['angle'])
    # Façade ouest : presque nue, une baie haute et deux tourelles
    ouest = mur(c, u0, v0, u0, v1)
    m = ouest.lg / 2
    go.baie(ouest, claire, m, 2.6, g + 13.0, g + 19.0, 3.6)
    go.archivolte(ouest, claire, m, 1.3, g + 0.1, g + 2.6, 1.9, 2, 0.35)
    ouest.poly(a.rgb(PORTE), go.contour_brise(m, 1.3, g, g + 2.6, 1.9), 0.05)
    for v in (v0, v1):
        x, z = c['monde'](u0, v)
        f.cylindre(a, 'taille', pierre, x, z, 1.7, bas, g + 28.0, 8)
        f.cone(a, 'ardoise', c['ardoise'], f.cercle(x, z, 1.9, 8), g + 28.0, (x, g + 33.0, z))


def transept(c):
    a, g, bas, pierre, claire = c['a'], c['g'], c['bas'], c['pierre'], c['claire']
    monde, angle, (sx, sz), (ex, ez) = c['monde'], c['angle'], c['sud'], c['est']
    # Croisillon : murs et toit entre les deux façades
    f.prisme(a, 'taille', pierre, c['rect'](-11.0, 4.2, -17.0, 19.0), bas, g + CROISILLON, couvrir=False)

    def pt(u, v, h):
        x, z = monde(u, v)
        return x, h, z
    for u, s in ((-10.4, -1), (3.6, 1)):
        go.pan(a, 'ardoise', c['ardoise'], [pt(u, -22.6, g + CROISILLON), pt(u, 24.8, g + CROISILLON), pt(MILIEU, 24.8, g + 36.4), pt(MILIEU, -22.6, g + 36.4)], (ex * s, 1, ez * s))
    for sens, v in FACADES:
        fond = v - sens * 2 * DEMI_TOUR
        nord = sens < 0
        # Corps de façade entre les tours, couronné d'un mur ajouré
        f.prisme(a, 'taille', pierre, c['rect'](TOURS[0], TOURS[1], min(v - sens * 1.2, fond), max(v - sens * 1.2, fond)), bas, g + 35.0)
        face = mur(c, TOURS[1], v - sens * 1.2, TOURS[0], v - sens * 1.2) if nord else mur(c, TOURS[0], v - sens * 1.2, TOURS[1], v - sens * 1.2)
        for t in TOURS:
            tour(c, t, v - sens * DEMI_TOUR, sens, v)
        if not a.detail:
            continue
        m = face.lg / 2
        portail(c, face, m, nord)
        # Triforium de lancettes, rose, galeries
        for k in range(4 if not nord else 3):
            d = (k - (1.5 if not nord else 1)) * (1.5 if not nord else 2.0)
            go.baie(face, claire, m + d, 0.45, g + 17.0, g + 19.8, 0.9, None, unie='#565d66', cadre=0.16)
        face.bloc(claire, m - 4.6, m + 4.6, g + 15.6, g + 15.9, 0.6, dessous=True)
        face.plaque(claire, m - 4.5, m + 4.5, g + 15.9, g + 16.9, 0.55, 'quadrilobes')
        face.bloc(claire, m - 4.6, m + 4.6, g + 21.3, g + 21.6, 0.35, dessous=True)
        go.rose(face, claire, m, g + 26.4, 3.9)
        for y in (31.2, 35.0):
            face.bloc(claire, m - 4.6, m + 4.6, g + y - 0.3, g + y, 0.45, dessous=True)
            face.plaque(claire, m - 4.5, m + 4.5, g + y, g + y + 1.0, 0.42, 'quadrilobes')
            face.plaque(claire, m - 4.5, m + 4.5, g + y + 0.98, g + y + 1.08, 0.44)


def portail(c, face, m, nord):
    """Portail à voussures : tympan, trumeau, statues des ébrasements ; au sud, sous un gâble à jour."""
    a, g, claire = c['a'], c['g'], c['claire']
    demi, naissance, montee = (2.5, 5.0, 4.4) if nord else (2.0, 5.0, 3.4)
    face.poly(go.ombrer(claire, 0.92), go.contour_brise(m, demi, g, g + naissance, montee), 0.05)
    face.plaque(a.rgb(PORTE), m - demi + 0.15, m + demi - 0.15, g, g + 4.6, 0.08)
    face.bloc(claire, m - 0.28, m + 0.28, g, g + 4.6, 0.3)
    for k, (y, large) in enumerate(((5.0, 0.86), (6.3, 0.72), (7.5, 0.44))):    # registres du tympan
        if y + 0.9 < naissance + montee:
            face.bloc(claire, m - demi * large, m + demi * large, g + y - 0.12, g + y, 0.2)
            n = 9 - 3 * k
            for i in range(n):
                u = m + demi * large * 0.9 * (2 * (i + 0.5) / n - 1)
                face.poly(go.ombrer(claire, 0.72), [(u - 0.14, g + y), (u + 0.14, g + y), (u + 0.16, g + y + 0.6), (u, g + y + 0.95), (u - 0.16, g + y + 0.6)], 0.12)
    go.archivolte(face, claire, m, demi, g + 0.6, g + naissance, montee, 4 if nord else 3, 0.42, 0.1, 0.16)
    cap = math.atan2(face.nx, face.nz)
    for s in (-1, 1):
        for i in range(3 if nord else 2):
            x, z = face.xz(m + s * (demi + 0.4 + 0.5 * i), 0.55 + 0.2 * i)
            o.statue(a, claire, x, z, g + 1.6, 2.3, cap, 'plie')
            f.boite(a, 'couleurs', claire, x, z, 0.5, 0.5, g, g + 1.6, face.angle)
            f.boite(a, 'couleurs', claire, x, z, 0.55, 0.55, g + 4.05, g + 4.45, face.angle)
    x, z = face.xz(m, 0.5)
    o.statue(a, claire, x, z, g + 1.5, 2.4, cap, 'plie')    # trumeau
    f.boite(a, 'couleurs', claire, x, z, 0.5, 0.5, g, g + 1.5, face.angle)
    if not nord:
        go.gable(face, claire, m, demi + 1.7, g + 7.4, 8.4, 0.8, 0.4, plein=False)


def tour(c, u, v, sens, mur_v):
    """Tour carrée d'une façade du transept ; au nord, avec sa flèche à huit pans et ses quatre pinacles."""
    a, g, bas, pierre, claire, angle = c['a'], c['g'], c['bas'], c['pierre'], c['claire'], c['angle']
    monde, (sx, sz), (ex, ez) = c['monde'], c['sud'], c['est']
    x, z = monde(u, v)
    nord = sens < 0
    haut = TOUR if nord else TOUR - 1.5
    d = DEMI_TOUR
    f.prisme(a, 'taille', pierre, f.rectangle(x, z, 2 * d, 2 * d, angle), bas, g + 30.0, couvrir=False)
    f.prisme(a, 'taille', pierre, f.rectangle(x, z, 2 * d - 0.6, 2 * d - 0.6, angle), g + 30.0, g + haut)
    if nord:
        r = 3.35
        go.fleche(a, claire, x, z, r, g + haut, g + FLECHE - 2.2, 8, angle + math.pi / 8, 12, 24, 0.36)
    if not a.detail:
        for i in (-1, 1):
            for dx, dz in ((sx * sens, sz * sens),):
                qx, qz = x + ex * i * (d - 0.9) + dx * (d - 0.2), z + ez * i * (d - 0.9) + dz * (d - 0.2)
                go.contrefort(a, pierre, qx, qz, dx, dz, 1.8, [(bas, g + 20.0, 1.7), (g + 21.0, g + 36.0, 1.0)], 'couleurs')
        return
    # Deux contreforts par face libre (façade et dehors), pinacles à chaque ressaut
    dehors = -1 if u < MILIEU else 1
    for dx, dz, tx, tz in ((sx * sens, sz * sens, ex, ez), (ex * dehors, ez * dehors, sx, sz)):
        for i in (-1, 1):
            qx, qz = x + tx * i * (d - 0.95) + dx * (d - 0.05), z + tz * i * (d - 0.95) + dz * (d - 0.05)
            go.contrefort(a, pierre, qx, qz, dx, dz, 1.75, [(bas, g + 2.0, 1.75), (g + 2.3, g + 11.5, 1.55), (g + 12.2, g + 20.5, 1.3),
                                                          (g + 21.2, g + 30.0, 1.0), (g + 30.6, g + haut - 2.0, 0.6)])
            for y, e, h in ((11.0, 1.35, 7.5), (20.2, 1.1, 8.5), (29.6, 0.85, 7.0)):
                go.pinacle(a, claire, qx + dx * e, qz + dz * e, g + y, 0.7, h * 0.42, h, angle, 3)
    rect = f.rectangle(x, z, 2 * d, 2 * d, angle)
    for p, q in zip(rect, rect[1:] + rect[:1]):
        face = o.Face(a, p, q)
        m = face.lg / 2
        libre = face.nx * sx * sens + face.nz * sz * sens > 0.5 or (face.nx * ex + face.nz * ez) * dehors > 0.5
        for y in (12.0, 21.0, 30.0):
            face.bloc(claire, 0, face.lg, g + y - 0.15, g + y + 0.15, 0.2, dessous=True)
        if libre:
            go.baie(face, claire, m, 1.15, g + 5.0, g + 8.4, 1.8)
            go.baie(face, claire, m, 1.15, g + 23.0, g + 27.0, 1.9, 'verriere')
        n = 2 if nord else 3
        for k in range(n):  # baies du beffroi, sur les quatre faces
            t = m + (k - (n - 1) / 2) * (1.7 if nord else 1.45)
            go.baie(face, claire, t, 0.55, g + 32.0, g + 38.4, 1.1, None, unie=SOMBRE, e=-0.25, cadre=0.14)
    couronne = f.rectangle(x, z, 2 * d + 0.3, 2 * d + 0.3, angle)
    f.prisme(a, 'couleurs', claire, couronne, g + haut - 0.5, g + haut)
    go.galerie(a, claire, couronne, g + haut, 1.1)
    for px, pz in f.rectangle(x, z, 2 * d - 0.3, 2 * d - 0.3, angle):
        go.pinacle(a, claire, px, pz, g + haut - 2.5, 1.0, 5.2 if nord else 3.6, 12.5 if nord else 5.6, angle, 5 if nord else 2)
    if nord:
        go.fleuron(a, claire, x, g + FLECHE - 1.6, z, 0.75)
        go.croix(a, a.rgb('#4b4b4a'), x, z, g + FLECHE - 1.4, g + FLECHE, 0.4, ex, ez, 0.08)


def choeur(c):
    a, g, bas, pierre, claire = c['a'], c['g'], c['bas'], c['pierre'], c['claire']
    monde, poly = c['monde'], c['poly']
    u0, u1, demi = 3.0, 33.0, 8.4
    abside = [(u1 + demi * 0.98 * math.sin(math.radians(t)), AXE + demi * math.cos(math.radians(t))) for t in (90 - 26, 90 + 26)]
    haut = [(u0, AXE - demi), (u0, AXE + demi), (u1, AXE + demi), (u1 + demi * 0.62, AXE + demi * 0.72), abside[0], abside[1], (u1 + demi * 0.62, AXE - demi * 0.72), (u1, AXE - demi)]
    murs = poly(haut)
    f.prisme(a, 'taille', pierre, murs, bas, g + CHOEUR, couvrir=False)
    # Comble du chœur : deux versants et une croupe à pans
    def pt(p, h):
        x, z = monde(*p)
        return x, h, z
    faite = g + 38.0
    pointe = pt((u1 - 1.0, AXE), faite)
    for p, q in zip(haut[2:-1], haut[3:]):
        mx, mz = monde((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)
        go.pan(a, 'ardoise', c['ardoise'], [pt(p, g + CHOEUR), pt(q, g + CHOEUR), pointe], (mx - pointe[0], 3, mz - pointe[2]))
    for s in (-1, 1):
        go.pan(a, 'ardoise', c['ardoise'], [pt((u0, AXE + s * demi), g + CHOEUR), pt((u1, AXE + s * demi), g + CHOEUR), pointe, pt((u0, AXE), faite)],
               (c['sud'][0] * s, 1, c['sud'][1] * s))
    # Couronne des chapelles : bas-côtés droits, puis cinq chapelles à pans autour de l'abside
    nord, sud = -22.0, 24.8
    f.prisme(a, 'taille', pierre, poly([(7.0, nord), (28.0, nord), (28.0, sud), (7.0, sud)]), bas, g + CHAPELLES, couvrir=False)
    for s, v in ((-1, nord), (1, sud)):
        go.pan(a, 'tuiles', c['tuile'], [pt((7.0, v), g + CHAPELLES), pt((28.0, v), g + CHAPELLES), pt((28.0, AXE + s * demi), g + 18.0), pt((7.0, AXE + s * demi), g + 18.0)],
               (c['sud'][0] * s, 2, c['sud'][1] * s))
    centre = (30.0, AXE)
    rayons = []
    for k, (t, dist, r) in enumerate(((-72, 17.0, 6.6), (-36, 17.6, 6.4), (0, 20.2, 7.0), (36, 17.6, 6.4), (72, 17.0, 6.6))):
        t = math.radians(t)
        p = (centre[0] + dist * math.cos(t), centre[1] + dist * math.sin(t))
        rayons.append((t, p, r))
        # Chapelle : cinq pans dehors, deux côtés vers le déambulatoire
        pans = [(p[0] + r * math.cos(t + math.radians(b)), p[1] + r * math.sin(t + math.radians(b))) for b in (-100, -60, -20, 20, 60, 100)]
        plan = poly([centre] + pans)
        f.prisme(a, 'taille', pierre, plan, bas, g + CHAPELLES, couvrir=False)
        sommet = pt((p[0] - 1.0 * math.cos(t), p[1] - 1.0 * math.sin(t)), g + 17.6)
        for q0, q1 in zip(pans, pans[1:]):
            mx, mz = monde((q0[0] + q1[0]) / 2, (q0[1] + q1[1]) / 2)
            go.pan(a, 'tuiles', c['tuile'], [pt(q0, g + CHAPELLES), pt(q1, g + CHAPELLES), sommet], (mx - sommet[0], 6, mz - sommet[2]))
            if a.detail:
                chapelle_pan(c, q0, q1, p)
        for q in (pans[0], pans[-1]):   # du toit de la chapelle au mur du chœur
            go.pan(a, 'tuiles', c['tuile'], [pt(q, g + CHAPELLES), sommet, pt((centre[0] + 4 * math.cos(t), centre[1] + 4 * math.sin(t)), g + 19.0)], (0, 1, 0))
    # Culées à pinacles et arcs-boutants
    culees = [((u, v), (u, AXE + s * demi)) for u in (12.0, 20.0, 28.0) for s, v in ((-1, nord + 0.4), (1, sud - 0.4))]
    for t in (-54, -18, 18, 54):
        t = math.radians(t)
        culees.append(((centre[0] + 19.0 * math.cos(t), centre[1] + 19.0 * math.sin(t)),
                       (u1 + demi * 0.9 * math.cos(t) - 0.2, AXE + demi * 0.92 * math.sin(t))))
    for (cu, cv), (hu, hv) in culees:
        x, z = monde(cu, cv)
        hx, hz = monde(hu, hv)
        lg = math.hypot(x - hx, z - hz)
        dx, dz = (x - hx) / lg, (z - hz) / lg
        ang = math.atan2(dz, dx)
        f.boite(a, 'taille', pierre, x, z, 3.6, 1.5, bas, g + 20.0, ang)
        go.pinacle(a, claire, x - dx * 0.4, z - dz * 0.4, g + 20.0, 1.5, 4.0, 11.5, ang, 5)
        for y0, y1 in ((29.5, 20.6), (24.0, 17.6)):
            if a.detail or y0 > 25:
                go.arc_boutant(a, pierre, (hx, hz), g + y0, (x - dx * 1.4, z - dz * 1.4), g + y1, 0.8, 0.9, 6 if a.detail else 1)
        if a.detail:
            go.pinacle(a, claire, x + dx * 1.35, z + dz * 1.35, g + 14.5, 0.9, 3.0, 8.0, ang, 3)
    if not a.detail:
        return
    for p, q in zip(murs, murs[1:] + murs[:1]):
        face = o.Face(a, p, q)
        if face.lg > 20:
            for k in range(4):
                go.baie(face, claire, face.lg * (k + 0.62) / 4.4, 1.7, g + 20.4, g + 27.0, 2.6)
        elif face.lg < 10:
            go.baie(face, claire, face.lg / 2, min(1.6, face.lg * 0.28), g + 20.4, g + 27.4, 2.4)
    f.prisme(a, 'couleurs', claire, f.decaler(murs, 0.3), g + CHOEUR - 0.5, g + CHOEUR, couvrir=False)
    go.galerie(a, claire, f.decaler(murs, 0.25), g + CHOEUR - 0.05, 1.0)
    for v, ordre in ((nord, 1), (sud, -1)):     # chapelles des bas-côtés
        face = mur(c, 28.0, v, 7.0, v) if ordre > 0 else mur(c, 7.0, v, 28.0, v)
        for t in ((4.0, 12.0) if ordre > 0 else (9.0, 17.0)):
            go.baie(face, claire, t, 1.9, g + 4.0, g + 8.8, 2.7)
            go.gable(face, claire, t, 2.3, g + 11.6, 3.6, 0.25, 0.28, -0.3)
        face.bloc(claire, 0, face.lg, g + 3.3, g + 3.6, 0.3, dessous=True)
        face.bloc(claire, 0, face.lg, g + CHAPELLES - 0.4, g + CHAPELLES, 0.35, dessous=True)


def chapelle_pan(c, q0, q1, p):
    """Un pan de chapelle : grande baie, larmiers, balustrade, contrefort et pinacle à l'angle."""
    a, g, bas, claire = c['a'], c['g'], c['bas'], c['claire']
    (x0, z0), (x1, z1) = c['monde'](*q0), c['monde'](*q1)
    face = o.Face(a, (x0, z0), (x1, z1))
    px, pz = c['monde'](*p)
    if face.nx * (x0 - px) + face.nz * (z0 - pz) < 0:
        face = o.Face(a, (x1, z1), (x0, z0))
    go.baie(face, claire, face.lg / 2, 1.25, g + 4.0, g + 9.2, 2.1)
    face.bloc(claire, 0, face.lg, g + 3.3, g + 3.6, 0.3, dessous=True)
    face.bloc(claire, 0, face.lg, g + CHAPELLES - 0.4, g + CHAPELLES, 0.35, dessous=True)
    face.plaque(claire, 0, face.lg, g + CHAPELLES, g + CHAPELLES + 0.9, 0.3, 'quadrilobes')
    dx, dz = x1 - px, z1 - pz
    lg = math.hypot(dx, dz)
    dx, dz = dx / lg, dz / lg
    go.contrefort(a, c['pierre'], x1, z1, dx, dz, 0.95, [(bas, g + 6.5, 1.3), (g + 7.2, g + CHAPELLES - 1.5, 0.9)], depuis=-0.3)
    go.pinacle(a, claire, x1 + dx * 0.4, z1 + dz * 0.4, g + CHAPELLES - 1.2, 0.7, 2.6, 6.2, face.angle, 2)
