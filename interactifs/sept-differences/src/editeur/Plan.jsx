import React, { useRef } from 'react';
import { pointDuClic } from '../logique/viseur.js';
import { placer, poser, redimensionner, zoneSous } from '../logique/editeur.js';

/**
 * Une image de la scène dans l'éditeur (#412), avec les zones posées (numérotées ; la zone choisie en trait épais et
 * une poignée pour son rayon).
 *
 * - Souris ou doigt : un appui hors des zones en pose une ; sur une zone, la choisit et la déplace ; sur la poignée
 *   (bord droit de la zone choisie), change son rayon.
 * - Clavier : traité par le parent (`onKeyDown`), le cadre prend le focus.
 * Coordonnées en pixels de l'image de référence, quelle que soit la taille affichée.
 */
export default function Plan({ image, alt, scene, zones, choisie, onZones, onChoisir, onFin, onKeyDown, aide }) {
    const ref = useRef(null);
    const geste = useRef(null);
    const { largeur, hauteur } = scene;
    const poignee = Math.max(10, Math.round(Math.min(largeur, hauteur) * 0.025));
    const chiffre = Math.max(14, Math.round(Math.min(largeur, hauteur) * 0.035));

    const point = (e) => pointDuClic(e.clientX, e.clientY, ref.current.getBoundingClientRect(), scene);

    const appui = (e) => {
        if (e.button !== undefined && e.button !== 0) return;
        const p = point(e);
        const z = zones[choisie];
        let i;
        if (z && Math.hypot(p.x - (z.x + z.r), p.y - z.y) <= poignee * 1.5) {
            geste.current = { i: choisie, rayon: true };
            i = choisie;
        } else {
            i = zoneSous(zones, p);
            if (i < 0) {
                const nouvelles = poser(zones, p, scene);
                i = nouvelles.length - 1;
                onZones(nouvelles, `Différence ${i + 1} posée.`);
            }
            const zone = i < zones.length ? zones[i] : { x: p.x, y: p.y };
            geste.current = { i, dx: zone.x - p.x, dy: zone.y - p.y };
        }
        onChoisir(i);
        ref.current.setPointerCapture?.(e.pointerId);
        e.preventDefault();
    };

    const glisse = (e) => {
        const g = geste.current;
        if (!g) return;
        const p = point(e);
        onZones((actuelles) => (g.rayon
            ? redimensionner(actuelles, g.i, Math.hypot(p.x - actuelles[g.i].x, p.y - actuelles[g.i].y), scene)
            : placer(actuelles, g.i, { x: p.x + g.dx, y: p.y + g.dy }, scene)));
    };

    const lache = () => {
        if (!geste.current) return;
        const { i } = geste.current;
        geste.current = null;
        onFin(i);
    };

    return (
        <figure className="sde-plan">
            <div ref={ref} className="sd-cadre sde-cadre" tabIndex={0} role="application" aria-label={alt} aria-describedby={aide}
                onPointerDown={appui} onPointerMove={glisse} onPointerUp={lache} onPointerCancel={lache} onKeyDown={onKeyDown}
                style={{ aspectRatio: `${largeur} / ${hauteur}` }}>
                {image ? <img src={image} alt="" draggable="false" /> : <span className="sde-vide nv-doux">Image à choisir</span>}
                <svg viewBox={`0 0 ${largeur} ${hauteur}`} aria-hidden="true" focusable="false">
                    {zones.map((z, i) => (
                        <g key={i} className={i === choisie ? 'sde-zone sde-zone--choisie' : 'sde-zone'}>
                            <circle cx={z.x} cy={z.y} r={z.r} />
                            <text x={z.x} y={z.y} textAnchor="middle" dominantBaseline="central" style={{ fontSize: chiffre }}>{i + 1}</text>
                            {i === choisie && <circle className="sde-poignee" cx={z.x + z.r} cy={z.y} r={poignee} />}
                        </g>
                    ))}
                </svg>
            </div>
        </figure>
    );
}
