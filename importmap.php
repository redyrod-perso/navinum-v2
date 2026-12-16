<?php

/**
 * Importmap d'AssetMapper (Symfony UX) : modules JavaScript des pages de Navinum (portail, admin), servis par
 * Navinum lui-même (aucun CDN au chargement : fonctionne sur un réseau local).
 *
 * Ajouter un paquet : bin/console importmap:require <paquet>
 * Admin (#224) : Bootstrap 5.3.3 (CSS et JS, avec Popper), Bootstrap Icons 1.11.3 (polices comprises) et json-editor
 * 2.15.1, téléchargés par importmap:install dans assets/vendor/ (point d'entrée assets/admin.js).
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
    'admin' => [
        'path' => './assets/admin.js',
        'entrypoint' => true,
    ],
    // Formulaire de configuration en onglets (#410), importé par templates/admin/_config_script.html.twig
    'admin/configuration' => [
        'path' => './assets/admin/configuration.js',
    ],
    '@hotwired/stimulus' => [
        'version' => '3.2.2',
    ],
    '@symfony/stimulus-bundle' => [
        'path' => './vendor/symfony/stimulus-bundle/assets/dist/loader.js',
    ],
    'bootstrap/dist/css/bootstrap.min.css' => [
        'version' => '5.3.3',
        'type' => 'css',
    ],
    'bootstrap-icons/font/bootstrap-icons.min.css' => [
        'version' => '1.11.3',
        'type' => 'css',
    ],
    '@json-editor/json-editor' => [
        'version' => '2.15.1',
    ],
    'bootstrap' => [
        'version' => '5.3.3',
    ],
    '@popperjs/core' => [
        'version' => '2.11.8',
    ],
];
