"""
L'Hôtel de Ville de Paris en chantier, juillet 1880 (#754), d'après Victor Dargaud, « L'Hôtel de Ville en reconstruction », tableau daté de
1880 (musée Carnavalet, P1238, CC0 : modèle seulement).

Ce que montre le tableau : murs de pierre neuve montés, baies encore vides, échafaudages de bois sur toute la façade de la place, tours de
charpente autour des souches de cheminée des deux pavillons, plus hautes que les toits, maison de bois devant l'horloge, charpentes de fer
rouge encore découvertes, comble déjà couvert à gauche. Les blocs de pierre de la place sont posés par paris.py (obstacles un à un).

Façade de 143 m, haute de 18,80 m, pavillons d'angle de 26,80 m (Wikipédia). Emprise de l'IGN : le bâtiment d'aujourd'hui a gardé celle-là.
Dessin plausible : hauteur des tours (rapportée aux pavillons du tableau), faces sur le quai, au nord et à l'est, cours, baies.

Repère : u le long de la façade, du quai vers le nord ; v vers l'est, la place est du côté v < 0. On ne passe pas sous les échafaudages :
leur emprise fait partie des `pieces`.
"""
import formes as f
import gothique as go
import notre_dame as nd
from repere import TEXTURES, Plan, croisee, perche, travees, vitre  # noqa: F401 (TEXTURES : lu par ville.py)

NEUVE, BOIS, BOIS_CLAIR, BOIS_SOMBRE, FER_ROUGE, ARDOISE = '#fff0cc', '#b08a55', '#c9a46a', '#8a6840', '#8e4a34', '#6c727a'
CORNICHE, PAVILLON, TOUR = 18.8, 26.8, 41.0
SAILLIE = 2.9                              # m entre le mur et le rang extérieur des perches
# corps : u0, u1, v0, v1, hauteur, toit (couvert, charpente, rien)
CORPS = (
    (0.0, 16.0, 0.0, 18.5, PAVILLON, 'charpente'), (127.0, 143.0, 0.0, 18.5, PAVILLON, 'couvert'),
    (0.0, 14.0, 65.0, 82.0, PAVILLON, 'couvert'), (129.0, 143.0, 65.0, 82.0, PAVILLON, 'couvert'),
    (16.0, 40.0, 2.6, 17.0, CORNICHE, 'charpente'), (103.0, 127.0, 2.6, 17.0, CORNICHE, 'couvert'),
    (40.0, 52.0, -3.0, 17.0, PAVILLON, 'charpente'), (91.0, 103.0, -3.0, 17.0, PAVILLON, 'charpente'),
    (52.0, 91.0, -2.4, 15.0, CORNICHE, 'charpente'),
    (5.5, 19.5, 18.5, 65.0, CORNICHE, 'couvert'), (123.5, 137.5, 18.5, 65.0, CORNICHE, 'couvert'),
    (14.0, 129.0, 66.5, 81.5, CORNICHE, 'couvert'), (48.0, 62.0, 15.0, 66.5, CORNICHE, 'couvert'), (81.0, 95.0, 15.0, 66.5, CORNICHE, 'couvert'),
)
TOURS = ((41.6, 46.0), (47.0, 51.4), (91.6, 96.0), (98.0, 102.4))


def construire(a):
    c = Plan(a, ARDOISE, NEUVE)
    c.bois = [a.rgb(BOIS), a.rgb(BOIS_CLAIR), a.rgb(BOIS_SOMBRE)]
    c.rouge = a.rgb(FER_ROUGE)
    for corps in CORPS:
        bloc(c, *corps)
    # Façade de la place, d'un ressaut à l'autre ; quai ; retour nord
    for u0, u1, v, haut in ((0, 16, 0, PAVILLON), (16, 40, 2.6, CORNICHE + 2), (40, 52, -3, PAVILLON), (52, 91, -2.4, CORNICHE + 4), (91, 103, -3, PAVILLON),
                            (103, 127, 2.6, CORNICHE), (127, 143, 0, PAVILLON - 5)):
        echafaudage(c, c.face(u1, v, u0, v), haut)
    echafaudage(c, c.face(0, 0, 0, 18.5), PAVILLON)
    for u0, u1 in TOURS:
        tour(c, u0, u1, -3.0 - SAILLIE, 1.6)
    maison_de_l_horloge(c)


def bloc(c, u0, u1, v0, v1, haut, toit):
    c.boite(u0, u1, v0, v1, c.bas, haut, couvrir=toit != 'couvert')
    rect = c.poly([(u0, v0), (u1, v0), (u1, v1), (u0, v1)])
    montee = 7.0 if haut > 20 else 5.0
    if toit == 'couvert':
        haut_ = f.decaler(rect, -3.0)
        go.tronc(c.a, 'couleurs', c.plomb, f.decaler(rect, 0.3), c.g + haut, haut_, c.g + haut + montee)
        f.dessus(c.a, 'couleurs', c.plomb, haut_, c.g + haut + montee)
    else:
        charpente(c, u0, u1, v0, v1, haut, montee)
    for k, m in enumerate(c.tour(u0, u1, v0, v1)):
        if cache(k, u0, u1, v0, v1):
            continue
        facade(c, m, haut, (k == 3 or k == 0 and u0 < 1) and v0 < 10)


def cache(k, u0, u1, v0, v1):
    """Vrai si ce côté est tout entier contre un autre corps, ou sur une cour qu'on ne voit pas de la rue."""
    u, v = [((u0, (v0 + v1) / 2)), ((u0 + u1) / 2, v1), (u1, (v0 + v1) / 2), ((u0 + u1) / 2, v0)][k]
    if 21 < u < 122 and 18 < v < 66:
        return True
    du, dv = ((-1, 0), (0, 1), (1, 0), (0, -1))[k]
    return any(a <= u + du * 0.5 <= b and p <= v + dv * 0.5 <= q for a, b, p, q, _, _ in CORPS)


def facade(c, m, haut, soignee):
    """Arcades au rez-de-chaussée, hautes baies à l'étage, petit étage : des trous sombres, les vitres ne sont pas posées."""
    for u in travees(m, 4.4):
        if not (soignee and c.detail):
            for demi, y0, y1 in ((1.0, 1.0, 5.5), (1.0, 7.6, 12.5), (0.75, 14.4, 16.6), (0.9, 20.2, 24.3)):
                if y1 < haut - 1:
                    vitre(c, m, u, demi, y0, y1)
            continue
        croisee(c, m, u, 1.0, 1.0, 4.6, True, True)
        croisee(c, m, u, 1.0, 7.6, 11.6, True, True)
        croisee(c, m, u, 0.75, 14.4, 16.6, True)
        if haut > 20:
            croisee(c, m, u, 0.9, 20.2, 23.6, True, True)
    for y in (6.4, 13.4) + ((CORNICHE,) if haut > 20 else ()):
        m.barre(c.claire, 0, m.lg, y - 0.4, y, 0.35)
    m.barre(c.claire, -0.3, m.lg + 0.3, haut - 0.7, haut, 0.6)


def charpente(c, u0, u1, v0, v1, haut, montee):
    """Fermes de fer rouge, pas encore couvertes."""
    n = max(2, round((u1 - u0) / 4)) if c.detail else 2
    vm = (v0 + v1) / 2
    fin = [c.pt(u, vm, haut + montee) for u in (u0 + 0.6, u1 - 0.6)]
    perche(c, c.rouge, *fin, 0.16)
    for k in range(n + 1):
        u = u0 + 0.6 + (u1 - u0 - 1.2) * k / n
        for s, v in ((-1, v0 + 0.6), (1, v1 - 0.6)):
            brisis = c.pt(u, v - s * 2.2, haut + montee * 0.72)
            perche(c, c.rouge, c.pt(u, v, haut), brisis, 0.13)
            perche(c, c.rouge, brisis, c.pt(u, vm, haut + montee), 0.13)
    for v, y in ((v0 + 2.8, 0.72), (v1 - 2.8, 0.72)):
        perche(c, c.rouge, c.pt(u0 + 0.6, v, haut + montee * y), c.pt(u1 - 0.6, v, haut + montee * y), 0.12)


def plancher(c, m, u0, u1, e0, e1, y):
    """Planches vues de dessus et de dessous."""
    pts = [(u0, y, e0), (u1, y, e0), (u1, y, e1), (u0, y, e1)]
    m.pan(c.bois[1], pts, (0, 1, 0))
    m.pan(c.bois[2], [(u, y - 0.06, e) for u, _, e in pts], (0, -1, 0))


def echafaudage(c, m, haut):
    """Deux rangs de perches, un plancher par étage, croix en façade."""
    travee, niveau = (3.2, 3.1) if c.detail else (8.0, 6.2)
    n, etages = max(1, round(m.lg / travee)), max(1, round((haut + 1.5) / niveau))
    niveau = (haut + 1.5) / etages
    pas = m.lg / n
    epais = 0.075 if c.detail else 0.13
    for k in range(n + 1):
        u = k * pas
        perche(c, c.bois[k % 2], m.pt(u, c.bas, SAILLIE), m.pt(u, haut + 2.6, SAILLIE), epais * 1.25)
        if c.detail:
            perche(c, c.bois[2], m.pt(u, c.bas, 0.5), m.pt(u, haut + 1.5, 0.5), epais)
    for j in range(1, etages + 1):
        y = j * niveau
        perche(c, c.bois[1], m.pt(0, y, SAILLIE), m.pt(m.lg, y, SAILLIE), epais)
        if not c.detail:
            continue
        plancher(c, m, 0, m.lg, 0.5, SAILLIE, y)
        perche(c, c.bois[0], m.pt(0, y + 1.0, SAILLIE), m.pt(m.lg, y + 1.0, SAILLIE), epais * 0.7)
        for k in range(n):
            u, v = (k, k + 1) if (j + k) % 2 else (k + 1, k)
            perche(c, c.bois[(j + k) % 3], m.pt(u * pas, y - niveau, SAILLIE), m.pt(v * pas, y, SAILLIE), epais * 0.8)
            if (j * 5 + k * 3) % 4 == 0:   # quelques croix entières : le tableau en est plein, sans régularité
                perche(c, c.bois[(j + k + 1) % 3], m.pt(v * pas, y - niveau, SAILLIE), m.pt(u * pas, y, SAILLIE), epais * 0.8)


def tour(c, u0, u1, v0, v1):
    """Tour de charpente autour d'une souche de cheminée déjà montée ; plate-forme et garde-corps au sommet."""
    base = PAVILLON - 2
    c.boite((u0 + u1) / 2 - 1.1, (u0 + u1) / 2 + 1.1, -0.9, 1.0, PAVILLON - 1, TOUR - 5.0)
    coins = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
    for k, (u, v) in enumerate(coins):
        perche(c, c.bois[k % 2], c.pt(u, v, base), c.pt(u, v, TOUR + 1.2), 0.13)
    etages = 5 if c.detail else 2
    pas = (TOUR - base) / etages
    for j in range(etages + 1):
        y = base + j * pas
        for k in range(4):
            p, q = coins[k], coins[(k + 1) % 4]
            perche(c, c.bois[1], c.pt(*p, y), c.pt(*q, y), 0.09)
            if j < etages and c.detail:
                p, q = (p, q) if (j + k) % 2 else (q, p)
                perche(c, c.bois[(j + k) % 3], c.pt(*p, y), c.pt(*q, y + pas), 0.075)
                if j % 2:
                    perche(c, c.bois[k % 3], c.pt(*q, y), c.pt(*p, y + pas), 0.075)
    for k in range(4):
        perche(c, c.bois[1], c.pt(*coins[k], TOUR + 1.1), c.pt(*coins[(k + 1) % 4], TOUR + 1.1), 0.07)
    for y in (TOUR, base + 2 * pas) if c.detail else (TOUR,):
        c.pan(c.bois[1], [(*p, y) for p in coins], (0, 0, 1))
        c.pan(c.bois[2], [(*p, y - 0.08) for p in coins], (0, 0, -1))


def maison_de_l_horloge(c):
    """Abri de planches à pignon, devant l'horloge, porté par l'échafaudage."""
    u0, u1, v0, v1, y0, y1, faite = 67.0, 76.0, -2.4 - SAILLIE - 0.4, 2.0, CORNICHE + 4.2, CORNICHE + 9.6, CORNICHE + 12.6
    c.boite(u0, u1, v0, v1, y0, y1, 'couleurs', c.bois[1], False)
    um = (u0 + u1) / 2
    for v, s in ((v0, -1), (v1, 1)):
        c.pan(c.bois[1], [(u0, v, y1), (u1, v, y1), (um, v, faite)], (0, s, 0))
    for u, s in ((u0 - 0.4, -1), (u1 + 0.4, 1)):
        c.pan(c.bois[0], [(u, v0 - 0.4, y1 - 0.2), (u, v1, y1 - 0.2), (um, v1, faite + 0.1), (um, v0 - 0.4, faite + 0.1)], (s, 0, 1))
        c.pan(c.bois[2], [(u, v0 - 0.4, y1 - 0.3), (u, v1, y1 - 0.3), (um, v1, faite), (um, v0 - 0.4, faite)], (-s, 0, -1))
    c.pan(c.noir, [(u0 + 1.6, v0 - 0.05, y0 + 1.0), (u1 - 1.6, v0 - 0.05, y0 + 1.0), (u1 - 1.6, v0 - 0.05, y1 + 0.3), (u0 + 1.6, v0 - 0.05, y1 + 0.3)], (0, -1, 0))
    if c.detail:
        for k in range(1, 5):              # barreaux de l'ouverture
            u = u0 + 1.6 + (u1 - u0 - 3.2) * k / 5
            c.pan(c.bois[1], [(u - 0.07, v0 - 0.08, y0 + 1.0), (u + 0.07, v0 - 0.08, y0 + 1.0), (u + 0.07, v0 - 0.08, y1 + 0.3), (u - 0.07, v0 - 0.08, y1 + 0.3)], (0, -1, 0))
