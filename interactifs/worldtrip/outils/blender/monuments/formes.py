"""
Formes des monuments faits à la main des grandes scènes (Marseille, #490 ; Bordeaux, #553, #554), partagées par les scripts de
ce dossier ; l'architecture classique (ordres, frontons, balustrades, statues) est dans ordonnance.py, la gothique dans gothique.py.

Chaque script de monument (`<script>.py`, nommé par `script` dans la section `monuments` du 1880.json de sa ville)
expose :

- `TEXTURES` : { nom de matière : dessin(x, y) → (r, g, b) } ; ville.py en fait des textures de 128 × 128 px
  (domaine public, dessinées ici), multipliées par la couleur des sommets, comme les façades ;
- `construire(a)` : dessine le monument avec l'atelier `a` de ville.py : `a.monument` (entrée de l'extrait
  retouché : `pieces`, `murs`), `a.detail` (faux : version allégée, sans texture ni petits détails), `a.sol(x, z)`,
  `a.rgb('#rrggbb')`, `a.ajouter(matiere, couleur, sommets, faces, uvs)`. Monument « lointain » (hors de la zone :
  pas de sol, `a.monument['lointain']` donne { x, z, sol }) : la matière « or » est émissive (statue qui brille).
  Monument qui est un pont (`pont`, #553) : `a.pont` (son entrée de `ponts`), `a.terrain` et `a.relief`.
  Monument à `silhouette` (#554) : `construire` est rappelé en allégé pour le modèle lointain ; il ne doit rien garder d'un
  appel à l'autre.

Coordonnées du jeu (m, x vers l'est, y vers le haut, z vers le sud). Une face (p0, q0, q1, p1) d'un mur de p à q
regarde vers (-dz, dx) ; un polygone horizontal d'aire signée négative (somme de x0·z1 − x1·z0) regarde vers le haut :
mêmes conventions que les bâtiments de ville.py. Python pur (pas de bpy) : testable sans Blender.
"""
import math

MOTIF = 2.0  # m couverts par une texture de 128 px (pierre, bossages, tuiles)


def aire(poly):
    return sum(x0 * z1 - x1 * z0 for (x0, z0), (x1, z1) in zip(poly, poly[1:] + poly[:1])) / 2


def orienter(poly):
    """Polygone d'aire signée négative (dessus vers le haut, murs vers l'extérieur)."""
    poly = [tuple(p) for p in poly]
    return poly if aire(poly) < 0 else poly[::-1]


def centre(poly):
    return sum(p[0] for p in poly) / len(poly), sum(p[1] for p in poly) / len(poly)


def exterieure(p, q):
    """Normale extérieure du côté p → q d'un polygone orienté."""
    dx, dz = q[0] - p[0], q[1] - p[1]
    lg = math.hypot(dx, dz) or 1.0
    return -dz / lg, dx / lg


def decaler(poly, d):
    """Polygone orienté décalé de d (d > 0 : vers l'extérieur), angles droits ou presque."""
    n = len(poly)
    res = []
    for i in range(n):
        a = exterieure(poly[i - 1], poly[i])
        b = exterieure(poly[i], poly[(i + 1) % n])
        mx, mz = a[0] + b[0], a[1] + b[1]
        lg = math.hypot(mx, mz) or 1.0
        mx, mz = mx / lg, mz / lg
        k = d / max(0.35, mx * a[0] + mz * a[1])
        res.append((poly[i][0] + mx * k, poly[i][1] + mz * k))
    return res


def paroi(a, matiere, couleur, p, q, bas, haut, u0=0.0):
    """Mur vertical de p à q (x, z), regardant vers (-dz, dx). `bas` et `haut` : nombre ou (en p, en q).
    Coordonnées de texture : u le long du mur, v en hauteur absolue (assises alignées d'un mur à l'autre)."""
    bp, bq = bas if isinstance(bas, tuple) else (bas, bas)
    hp, hq = haut if isinstance(haut, tuple) else (haut, haut)
    lg = math.hypot(q[0] - p[0], q[1] - p[1])
    s = [(p[0], bp, p[1]), (q[0], bq, q[1]), (q[0], hq, q[1]), (p[0], hp, p[1])]
    uv = [(u0 / MOTIF, bp / MOTIF), ((u0 + lg) / MOTIF, bq / MOTIF), ((u0 + lg) / MOTIF, hq / MOTIF),
          (u0 / MOTIF, hp / MOTIF)]
    a.ajouter(matiere, couleur, s, [(0, 1, 2, 3)], [uv])


def dessus(a, matiere, couleur, poly, y):
    """Polygone horizontal orienté à la hauteur y (texture posée à plat)."""
    poly = orienter(poly)
    s = [(x, y, z) for x, z in poly]
    a.ajouter(matiere, couleur, s, [tuple(range(len(poly)))], [[(x / MOTIF, -z / MOTIF) for x, z in poly]])


def prisme(a, matiere, couleur, poly, bas, haut, couvrir=True, couleur_dessus=None, matiere_dessus=None):
    """Volume vertical sur le polygone : murs de `bas` (nombre, ou fonction (x, z)) à `haut`, et dessus."""
    poly = orienter(poly)
    u = 0.0
    for i, p in enumerate(poly):
        q = poly[(i + 1) % len(poly)]
        b = (bas(*p), bas(*q)) if callable(bas) else bas
        paroi(a, matiere, couleur, p, q, b, haut, u)
        u += math.hypot(q[0] - p[0], q[1] - p[1])
    if couvrir:
        dessus(a, matiere_dessus or matiere, couleur_dessus or couleur, poly, haut)


def rectangle(cx, cz, lu, lv, angle=0.0):
    """Rectangle centré en (cx, cz), de lu (le long de l'angle) sur lv, orienté."""
    ca, sa = math.cos(angle), math.sin(angle)
    hu, hv = lu / 2, lv / 2
    return orienter([(cx + u * ca - v * sa, cz + u * sa + v * ca) for u, v in
                     ((-hu, -hv), (hu, -hv), (hu, hv), (-hu, hv))])


def boite(a, matiere, couleur, cx, cz, lu, lv, bas, haut, angle=0.0):
    prisme(a, matiere, couleur, rectangle(cx, cz, lu, lv, angle), bas, haut)


def cercle(cx, cz, r, cotes):
    return orienter([(cx + r * math.cos(2 * math.pi * i / cotes), cz + r * math.sin(2 * math.pi * i / cotes))
                     for i in range(cotes)])


def cylindre(a, matiere, couleur, cx, cz, r, bas, haut, cotes=12, couvrir=True):
    prisme(a, matiere, couleur, cercle(cx, cz, r, cotes), bas, haut, couvrir)


def cone(a, matiere, couleur, poly, y0, sommet):
    """Pans de la base (polygone orienté, à y0) jusqu'au point `sommet` (x, y, z) : toit en pavillon, coupole."""
    poly = orienter(poly)
    n = len(poly)
    s = [(x, y0, z) for x, z in poly] + [sommet]
    faces = [(i, (i + 1) % n, n) for i in range(n)]
    uvs = []
    for i in range(n):
        p, q = poly[i], poly[(i + 1) % n]
        lg = math.hypot(q[0] - p[0], q[1] - p[1])
        mx, mz = (p[0] + q[0]) / 2, (p[1] + q[1]) / 2
        h = math.hypot(sommet[0] - mx, sommet[2] - mz, sommet[1] - y0)
        uvs.append([(0, 0), (lg / MOTIF, 0), (lg / 2 / MOTIF, h / MOTIF)])
    a.ajouter(matiere, couleur, s, faces, uvs)


def toit_croupe(a, matiere, couleur, rect, y0, montee, debord=0.0):
    """Toit à quatre pans sur un rectangle orienté (4 sommets) : faîtage le long du grand côté, à y0 + montee."""
    rect = orienter(rect)
    if debord:
        rect = decaler(rect, debord)
    (x0, z0), (x1, z1), (x2, z2), (x3, z3) = rect
    l01 = math.hypot(x1 - x0, z1 - z0)
    l12 = math.hypot(x2 - x1, z2 - z1)
    if l01 < l12:  # le grand côté devient 0 → 1
        rect = rect[1:] + rect[:1]
        (x0, z0), (x1, z1), (x2, z2), (x3, z3) = rect
        l01, l12 = l12, l01
    ux, uz = (x1 - x0) / l01, (z1 - z0) / l01
    cx, cz = centre(rect)
    demi = max(0.0, l01 / 2 - l12 / 2)
    f0 = (cx - ux * demi, y0 + montee, cz - uz * demi)
    f1 = (cx + ux * demi, y0 + montee, cz + uz * demi)
    s = [(x, y0, z) for x, z in rect] + [f0, f1]
    faces = [(0, 1, 5, 4), (1, 2, 5), (2, 3, 4, 5), (3, 0, 4)]
    pente = math.hypot(l12 / 2, montee)
    uvs = [[(0, 0), (l01 / MOTIF, 0), ((l01 / 2 + demi) / MOTIF, pente / MOTIF), ((l01 / 2 - demi) / MOTIF, pente / MOTIF)],
           [(0, 0), (l12 / MOTIF, 0), (l12 / 2 / MOTIF, pente / MOTIF)],
           [(0, 0), (l01 / MOTIF, 0), ((l01 / 2 + demi) / MOTIF, pente / MOTIF), ((l01 / 2 - demi) / MOTIF, pente / MOTIF)],
           [(0, 0), (l12 / MOTIF, 0), (l12 / 2 / MOTIF, pente / MOTIF)]]
    a.ajouter(matiere, couleur, s, faces, uvs)


def plaque(a, couleur, p, q, u0, u1, y0, y1, ecart=0.04, matiere='couleurs'):
    """Rectangle posé devant le mur p → q (fenêtre, porte, meurtrière) : de u0 à u1 m le long du mur, de y0 à y1,
    à `ecart` m devant la face (côté (-dz, dx))."""
    lg = math.hypot(q[0] - p[0], q[1] - p[1])
    ux, uz = (q[0] - p[0]) / lg, (q[1] - p[1]) / lg
    nx, nz = -uz, ux

    def pt(u, y):
        return (p[0] + ux * u + nx * ecart, y, p[1] + uz * u + nz * ecart)
    s = [pt(u0, y0), pt(u1, y0), pt(u1, y1), pt(u0, y1)]
    a.ajouter(matiere, couleur, s, [(0, 1, 2, 3)], [[(0, 0), (1, 0), (1, 1), (0, 1)]])


def arc(a, couleur, p, q, u0, u1, y0, y1, ecart=0.04, cotes=6):
    """Baie cintrée devant le mur p → q : rectangle de y0 à y1, puis demi-cercle de diamètre u1 − u0 au-dessus."""
    plaque(a, couleur, p, q, u0, u1, y0, y1, ecart)
    lg = math.hypot(q[0] - p[0], q[1] - p[1])
    ux, uz = (q[0] - p[0]) / lg, (q[1] - p[1]) / lg
    nx, nz = -uz, ux
    r = (u1 - u0) / 2
    um = (u0 + u1) / 2
    s = [(p[0] + ux * um + nx * ecart, y1, p[1] + uz * um + nz * ecart)]
    for i in range(cotes + 1):
        t = math.pi * i / cotes
        u, y = um + r * math.cos(t), y1 + r * math.sin(t)
        s.append((p[0] + ux * u + nx * ecart, y, p[1] + uz * u + nz * ecart))
    a.ajouter('couleurs', couleur, s, [(0, i + 1, i + 2) for i in range(cotes)], None)


def figure(a, couleur, p, q, points, ecart=0.05):
    """Polygone convexe posé devant le mur p → q, donné en (u, y) (u le long du mur), sommets dans le sens
    trigonométrique vu de face : blason, fronton, couronne."""
    lg = math.hypot(q[0] - p[0], q[1] - p[1])
    ux, uz = (q[0] - p[0]) / lg, (q[1] - p[1]) / lg
    nx, nz = -uz, ux
    s = [(p[0] + ux * u + nx * ecart, y, p[1] + uz * u + nz * ecart) for u, y in points]
    a.ajouter('couleurs', couleur, s, [tuple(range(len(s)))], None)


def creneaux(a, matiere, couleur, p, q, y, haut=1.1, plein=1.6, vide=1.0, epaisseur=0.6, cote=1.0, retrait=0.0):
    """Merlons sur le haut du mur p → q (à y), du côté `cote` (+1 : côté (-dz, dx), -1 : l'autre), à `retrait` m de
    l'axe de la ligne."""
    lg = math.hypot(q[0] - p[0], q[1] - p[1])
    if lg < plein:
        return
    ux, uz = (q[0] - p[0]) / lg, (q[1] - p[1]) / lg
    nx, nz = -uz * cote, ux * cote
    n = max(1, int((lg + vide) // (plein + vide)))
    marge = (lg - n * plein - (n - 1) * vide) / 2
    angle = math.atan2(uz, ux)
    for k in range(n):
        u = marge + k * (plein + vide) + plein / 2
        cx = p[0] + ux * u + nx * (retrait + epaisseur / 2)
        cz = p[1] + uz * u + nz * (retrait + epaisseur / 2)
        boite(a, matiere, couleur, cx, cz, plein, epaisseur, y, y + haut, angle)


# ---------- textures (128 × 128 px pour MOTIF m, dessinées ici, domaine public) ----------

def _bruit(i, j, graine=0):
    """Bruit déterministe entre 0 et 1 (mêmes entrées → mêmes octets)."""
    n = (i * 73856093) ^ (j * 19349663) ^ (graine * 83492791)
    n = (n ^ (n >> 13)) * 1274126177
    return ((n ^ (n >> 16)) & 0xffff) / 0xffff


def dessin_pierre(x, y):
    """Pierre de taille : assises de 50 cm (32 px), blocs de 1 m décalés d'une assise à l'autre, joints clairs,
    teinte un peu différente d'un bloc à l'autre et grain fin."""
    assise = y // 32
    dx = (x + (32 if assise % 2 else 0)) % 128
    bloc = dx // 64
    if y % 32 in (0, 31) or dx % 64 in (0, 63):
        return (214, 206, 190)
    base = 236 + int(14 * _bruit(bloc, assise, 1)) - 7
    grain = int(8 * _bruit(x, y, 2)) - 4
    v = max(0, min(255, base + grain))
    return (v, v - 3, v - 8)


def dessin_bossages(x, y):
    """Bossages : assises de 50 cm séparées par de profondes refends horizontaux (ombre en dessous, lumière au-dessus),
    joints verticaux discrets, blocs de 1 m décalés."""
    assise = y // 32
    r = y % 32
    if r < 3:
        return (150, 140, 124)  # refend dans l'ombre
    if r < 5:
        return (186, 176, 160)
    if r > 29:
        return (252, 248, 238)  # arête éclairée du bloc
    dx = (x + (32 if assise % 2 else 0)) % 128
    if dx % 64 in (0, 1):
        return (176, 166, 150)
    base = 232 + int(12 * _bruit(dx // 64, assise, 3)) - 6 - (r - 5) // 3
    grain = int(6 * _bruit(x, y, 4)) - 3
    v = max(0, min(255, base + grain))
    return (v, v - 3, v - 8)


def dessin_tuiles(x, y):
    """Tuiles canal : rangs de 50 cm (32 px), tuiles de 25 cm (16 px) arrondies (ombrées sur les bords), recouvrement
    sombre en bas de chaque rang, tuiles un peu plus ou moins cuites."""
    rang = y // 32
    col = (x + (8 if rang % 2 else 0)) // 16
    t = ((x + (8 if rang % 2 else 0)) % 16) / 15
    bombe = math.sin(math.pi * t)
    if y % 32 > 28:
        return (120, 104, 96)
    v = 150 + int(95 * bombe) + int(16 * _bruit(col, rang, 5)) - 8
    v = max(0, min(255, v))
    return (v, v, v)


def poutre(a, matiere, couleur, p, q, section=0.2):
    """Pièce de section carrée `section` m entre les points 3D p et q (x, y, z) : mât, flèche de grue, étai,
    câble (section fine), nervure de coupole."""
    dx, dy, dz = q[0] - p[0], q[1] - p[1], q[2] - p[2]
    lg = math.sqrt(dx * dx + dy * dy + dz * dz) or 1.0
    d = (dx / lg, dy / lg, dz / lg)
    ref = (0.0, 1.0, 0.0) if abs(d[1]) < 0.9 else (1.0, 0.0, 0.0)
    # e1 = d × ref, e2 = d × e1 : deux directions perpendiculaires à la pièce
    e1 = (d[1] * ref[2] - d[2] * ref[1], d[2] * ref[0] - d[0] * ref[2], d[0] * ref[1] - d[1] * ref[0])
    n1 = math.sqrt(sum(c * c for c in e1)) or 1.0
    e1 = tuple(c / n1 for c in e1)
    e2 = (d[1] * e1[2] - d[2] * e1[1], d[2] * e1[0] - d[0] * e1[2], d[0] * e1[1] - d[1] * e1[0])
    h = section / 2
    coins = [(-h, -h), (h, -h), (h, h), (-h, h)]
    s = [tuple(o[k] + e1[k] * u + e2[k] * v for k in range(3)) for o in (p, q) for u, v in coins]
    # Côtés tournés vers l'extérieur (sens fixé par e1, e2, d), puis les deux bouts
    # (normale d'une face (v0, v1, …, v3) : (v1 − v0) × (v3 − v0), comme les murs : e1 × d = −e2, etc.)
    faces = [(i, (i + 1) % 4, (i + 1) % 4 + 4, i + 4) for i in range(4)] + [(3, 2, 1, 0), (4, 5, 6, 7)]
    a.ajouter(matiere, couleur, s, faces, None if matiere == 'couleurs' else [[(0, 0), (section / MOTIF, 0),
                                                                              (section / MOTIF, lg / MOTIF), (0, lg / MOTIF)]] * 6)


def calotte(a, matiere, couleur, cx, cy, cz, r, haut=1.0, cotes=16, anneaux=6, bas=0.0):
    """Coupole (demi-sphère de rayon r centrée en (cx, cy, cz)), de la fraction `bas` à la fraction `haut` de sa
    montée (1 : fermée au sommet ; moins : coupole en chantier, ouverte en haut). Faces vers l'extérieur."""
    def pt(i, j):
        t = (bas + (haut - bas) * j / anneaux) * math.pi / 2
        ang = 2 * math.pi * i / cotes
        return (cx + r * math.cos(t) * math.cos(ang), cy + r * math.sin(t), cz + r * math.cos(t) * math.sin(ang))
    s = [pt(i, j) for j in range(anneaux + 1) for i in range(cotes)]
    faces = []
    uvs = []
    for j in range(anneaux):
        for i in range(cotes):
            k0, k1 = j * cotes + i, j * cotes + (i + 1) % cotes
            faces.append((k0, k0 + cotes, k1 + cotes, k1))
            u0, v0 = 2 * math.pi * r * i / cotes / MOTIF, r * math.pi / 2 * j / anneaux / MOTIF
            du, dv = 2 * math.pi * r / cotes / MOTIF, r * math.pi / 2 / anneaux / MOTIF
            uvs.append([(u0, v0), (u0, v0 + dv), (u0 + du, v0 + dv), (u0 + du, v0)])
    a.ajouter(matiere, couleur, s, faces, uvs)


def echafaudage(a, couleur, p, q, bas, haut, ecart=0.4, largeur=1.2, travee=2.5, niveau=2.0, matiere='couleurs'):
    """Échafaudage de bois devant le mur p → q (côté (-dz, dx)) : deux rangs de perches tous les `travee` m (à
    `ecart` et `ecart` + `largeur` m du mur), lisses tous les `niveau` m sur le rang extérieur, planchers tous les
    deux niveaux, écharpes en diagonale. `bas`, `haut` : hauteurs."""
    lg = math.hypot(q[0] - p[0], q[1] - p[1])
    if lg < 1:
        return
    ux, uz = (q[0] - p[0]) / lg, (q[1] - p[1]) / lg
    nx, nz = -uz, ux
    n = max(1, round(lg / travee))
    ang = math.atan2(uz, ux)

    def pt(u, d, y):
        return (p[0] + ux * u + nx * d, y, p[1] + uz * u + nz * d)
    for k in range(n + 1):
        u = k * lg / n
        for d in (ecart, ecart + largeur):
            poutre(a, matiere, couleur, pt(u, d, bas), pt(u, d, haut + 1.0), 0.14)
    y = bas + niveau
    etage = 0
    while y <= haut + 0.01:
        poutre(a, matiere, couleur, pt(0, ecart + largeur, y), pt(lg, ecart + largeur, y), 0.1)
        if etage % 2 == 1:
            cx, cz = p[0] + ux * lg / 2 + nx * (ecart + largeur / 2), p[1] + uz * lg / 2 + nz * (ecart + largeur / 2)
            boite(a, matiere, couleur, cx, cz, lg, largeur, y - 0.06, y, ang)
        etage += 1
        y += niveau
    for k in range(n):  # écharpes, une travée sur deux
        if k % 2 == 0:
            poutre(a, matiere, couleur, pt(k * lg / n, ecart + largeur + 0.1, bas),
                   pt((k + 1) * lg / n, ecart + largeur + 0.1, min(haut, bas + 2 * niveau)), 0.08)


def dessin_rayures(x, y):
    """Appareil à bandes de la Major : assises de 50 cm (32 px), alternativement de pierre blanche de Cassis et de
    pierre verte de Florence, blocs de 1 m décalés, joints fins."""
    assise = y // 32
    dx = (x + (32 if assise % 2 else 0)) % 128
    if y % 32 in (0, 31) or dx % 64 in (0, 63):
        return (196, 192, 178)
    grain = int(8 * _bruit(x, y, 6)) - 4 + int(10 * _bruit(dx // 64, assise, 7)) - 5
    if assise % 2:
        return (max(0, 118 + grain), max(0, 146 + grain), max(0, 120 + grain))  # pierre verte
    v = max(0, min(255, 240 + grain))
    return (v, v - 2, v - 8)
