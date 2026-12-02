import React, { useRef, useState } from 'react';
import { actionTouche, pointDuClic } from './logique/viseur.js';

/**
 * Une image de la partie avec ses repères : différences trouvées (cercle plein + numéro : jamais la couleur seule),
 * indice (cercle en pointillés), mauvais clic (croix). Les coordonnées sont celles de l'image de référence
 * (`largeur` × `hauteur`), quelle que soit la taille affichée ou le zoom.
 *
 * Au clavier (#233) : l'image prend le focus, les flèches déplacent un viseur (commun aux deux images), Entrée ou
 * Espace désigne le point visé ; la position est annoncée par le parent (`onViseur`).
 */
export default function Scene({ image, alt, scene, trouvees, rate, indice, onPoint, desactive, viseur, onViseur, aide }) {
    const ref = useRef(null);
    const [focus, setFocus] = useState(false);
    const { largeur, hauteur } = scene;

    const toucher = (e) => {
        if (desactive) return;
        onPoint(pointDuClic(e.clientX, e.clientY, ref.current.getBoundingClientRect(), scene));
    };

    const clavier = (e) => {
        if (desactive || e.altKey || e.ctrlKey || e.metaKey) return;
        const action = actionTouche(e.key, { maj: e.shiftKey }, viseur, scene);
        if (!action) return;
        e.preventDefault(); // pas de défilement de la page aux flèches ni à Espace
        setFocus(true);
        if (action.type === 'deplacer') onViseur(action.viseur);
        else if (!e.repeat) onPoint(action.point);
    };

    return (
        <figure className="sd-scene">
            <div ref={ref} className="sd-cadre" onClick={toucher} onKeyDown={clavier}
                tabIndex={desactive ? -1 : 0} role="application" aria-label={alt} aria-describedby={aide}
                onFocus={(e) => setFocus(e.currentTarget.matches(':focus-visible'))} onBlur={() => setFocus(false)}
                style={{ aspectRatio: `${largeur} / ${hauteur}`, '--sd-ratio': largeur / hauteur }}>
                <img src={image} alt="" draggable="false" />
                <svg viewBox={`0 0 ${largeur} ${hauteur}`} aria-hidden="true" focusable="false">
                    {indice && <circle className="sd-indice" cx={indice.x} cy={indice.y} r={indice.r} />}
                    {trouvees.map((t, n) => (
                        <g key={t.index} className="sd-trouvee">
                            <circle cx={t.revele.x} cy={t.revele.y} r={t.revele.r} />
                            <circle className="sd-numero" cx={t.revele.x + t.revele.r * 0.71} cy={t.revele.y - t.revele.r * 0.71} r="26" />
                            <text x={t.revele.x + t.revele.r * 0.71} y={t.revele.y - t.revele.r * 0.71} textAnchor="middle" dominantBaseline="central">{n + 1}</text>
                        </g>
                    ))}
                    {rate && (
                        <g key={rate.cle} className="sd-rate">
                            <path d={`M${rate.x - 18} ${rate.y - 18} L${rate.x + 18} ${rate.y + 18} M${rate.x + 18} ${rate.y - 18} L${rate.x - 18} ${rate.y + 18}`} />
                        </g>
                    )}
                    {focus && !desactive && (
                        <g className="sd-viseur">
                            {['fond', 'trait'].map((couche) => (
                                <g key={couche} className={`sd-viseur__${couche}`}>
                                    <circle cx={viseur.x} cy={viseur.y} r="34" />
                                    <path d={`M${viseur.x - 52} ${viseur.y} H${viseur.x - 16} M${viseur.x + 16} ${viseur.y} H${viseur.x + 52} M${viseur.x} ${viseur.y - 52} V${viseur.y - 16} M${viseur.x} ${viseur.y + 16} V${viseur.y + 52}`} />
                                </g>
                            ))}
                        </g>
                    )}
                </svg>
            </div>
        </figure>
    );
}
