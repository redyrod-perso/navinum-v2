<?php

/**
 * Importmap d'AssetMapper (Symfony UX) : modules JavaScript des pages de Navinum (portail, admin), servis par
 * Navinum lui-même (aucun CDN au chargement : fonctionne sur un réseau local).
 *
 * Ajouter un paquet : bin/console importmap:require <paquet>
 */
return [
    'app' => [
        'path' => './assets/app.js',
        'entrypoint' => true,
    ],
    'portail' => [
        'path' => './assets/portail.js',
        'entrypoint' => true,
    ],
    '@hotwired/stimulus' => [
        'version' => '3.2.2',
    ],
    '@symfony/stimulus-bundle' => [
        'path' => './vendor/symfony/stimulus-bundle/assets/dist/loader.js',
    ],
];
