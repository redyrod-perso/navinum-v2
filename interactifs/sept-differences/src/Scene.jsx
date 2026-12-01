import React, { useRef } from 'react';

/**
 * Une image de la partie avec ses repères : différences trouvées (cercle plein + numéro : jamais la couleur seule),
 * indice (cercle en pointillés), mauvais clic (croix). Les coordonnées sont celles de l'image de référence
 * (`largeur` × `hauteur`), quelle que soit la taille affichée ou le zoom.
 */
export default function Scene({ image, alt, scene, trouvees, rate, indice, onPoint, desactive }) {
    const ref = useRef(null);
    const { largeur, hauteur } = scene;

    const toucher = (e) => {
        if (desactive) return;
        const r = ref.current.getBoundingClientRect();
        onPoint({
            x: Math.round(((e.clientX - r.left) / r.width) * largeur),
            y: Math.round(((e.clientY - r.top) / r.height) * hauteur),
        });
    };

    return (
        <figure className="sd-scene">
            <div ref={ref} className="sd-cadre" onClick={toucher} style={{ aspectRatio: `${largeur} / ${hauteur}`, '--sd-ratio': largeur / hauteur }}>
                <img src={image} alt={alt} draggable="false" />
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
                </svg>
            </div>
        </figure>
    );
}
