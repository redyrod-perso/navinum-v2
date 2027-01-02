<?php

/**
 * Importmap d'AssetMapper (Symfony UX) : modules JavaScript des pages de Navinum (portail, admin), servis par
 * Navinum lui-même (aucun CDN au chargement : fonctionne sur un réseau local).
 *
 * Ajouter un paquet : bin/console importmap:require <paquet>
 * Admin (#224) : Bootstrap 5.3.3 (CSS et JS, avec Popper), Bootstrap Icons 1.11.3 (polices comprises) et json-editor
 * 2.15.1, téléchargés par importmap:install dans assets/vendor/ (point d'entrée assets/admin.js).
 * Admin (#777) : SortableJS 1.15.7 (licence MIT), chargé seulement par les pages « Le musée », d'un parcours et du portail.
 * Admin (#580) : Tiptap 3.35.3 (licence MIT), éditeur des textes mis en forme, avec les modules ProseMirror dont il
 * dépend ; chargé seulement par un formulaire qui a un tel champ (assets/admin/texte-editeur.js). Toutes ses versions
 * vont ensemble : les changer d'un bloc. `importmap:require` réécrit ce fichier : remettre ses commentaires et son ordre.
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
    // Page d'une exposition en carte (#876) : son code est annoncé dans la page, pour ne pas attendre celui du portail
    'portail-carte' => [
        'path' => './assets/controllers/portail/carte_controller.js',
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
    // Formulaire de la scène du portail (#604), importé par templates/admin/scene/_formulaire.html.twig
    'admin/scene' => [
        'path' => './assets/admin/scene.js',
    ],
    // Fiche du portail d'une étape (#705), importé par templates/admin/parcours/fiche.html.twig
    'admin/fiche' => [
        'path' => './assets/admin/fiche.js',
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
    // Police de l'admin (#621) : Atkinson Hyperlegible Next, licence OFL 1.1, dessinée pour être lisible par tous
    '@fontsource-variable/atkinson-hyperlegible-next/index.css' => [
        'version' => '5.3.1',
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
    // Glisser-déposer des pages « Le musée » (#777), d'un parcours (#819) et du portail (#820), importé par assets/admin.js sur ces pages seulement
    'sortablejs' => [
        'version' => '1.15.7',
    ],
    // Éditeur des textes mis en forme (#580)
    '@tiptap/core' => [
        'version' => '3.35.3',
    ],
    '@tiptap/core/jsx-runtime' => [
        'version' => '3.35.3',
    ],
    '@tiptap/extension-document' => [
        'version' => '3.35.3',
    ],
    '@tiptap/extension-paragraph' => [
        'version' => '3.35.3',
    ],
    '@tiptap/extension-text' => [
        'version' => '3.35.3',
    ],
    '@tiptap/extension-bold' => [
        'version' => '3.35.3',
    ],
    '@tiptap/extension-italic' => [
        'version' => '3.35.3',
    ],
    '@tiptap/extension-hard-break' => [
        'version' => '3.35.3',
    ],
    '@tiptap/extension-list' => [
        'version' => '3.35.3',
    ],
    '@tiptap/extensions/undo-redo' => [
        'version' => '3.35.3',
    ],
    '@tiptap/pm/commands' => [
        'version' => '3.35.3',
    ],
    '@tiptap/pm/history' => [
        'version' => '3.35.3',
    ],
    '@tiptap/pm/keymap' => [
        'version' => '3.35.3',
    ],
    '@tiptap/pm/model' => [
        'version' => '3.35.3',
    ],
    '@tiptap/pm/schema-list' => [
        'version' => '3.35.3',
    ],
    '@tiptap/pm/state' => [
        'version' => '3.35.3',
    ],
    '@tiptap/pm/transform' => [
        'version' => '3.35.3',
    ],
    '@tiptap/pm/view' => [
        'version' => '3.35.3',
    ],
    'prosemirror-commands' => [
        'version' => '1.7.2',
    ],
    'prosemirror-history' => [
        'version' => '1.5.3',
    ],
    'prosemirror-keymap' => [
        'version' => '1.2.3',
    ],
    'prosemirror-model' => [
        'version' => '1.25.13',
    ],
    'prosemirror-schema-list' => [
        'version' => '1.6.1',
    ],
    'prosemirror-state' => [
        'version' => '1.4.4',
    ],
    'prosemirror-transform' => [
        'version' => '1.13.0',
    ],
    'prosemirror-view' => [
        'version' => '1.44.4',
    ],
    'orderedmap' => [
        'version' => '2.1.1',
    ],
    'rope-sequence' => [
        'version' => '1.3.4',
    ],
    'w3c-keyname' => [
        'version' => '2.2.8',
    ],
];
