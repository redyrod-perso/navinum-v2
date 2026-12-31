# n8n et webhooks

> Webhooks sortants, clés d'intégration, n8n local, idées d'automatisation. Index et règles communes : `CLAUDE.md`. À tenir à jour avec le code.

### n8n (automatisation, communication, IA)

**En sommeil depuis le 31/12/2026** : aucun besoin trouvé pour l'instant, Symfony (Messenger, Scheduler, Mailer) couvre
les usages actuels. Les **webhooks sortants et les clés d'intégration restent actifs et maintenus** : ils servent avec
n'importe quel outil (Make, Zapier, outil d'un musée). n8n ne sera pas installé en production sur le nouveau serveur
(#167). À réveiller le jour où un musée veut relier Navinum à ses propres outils.

- **Navinum → n8n (#10, fait)** : webhooks sortants (`Webhook`, journal `WebhookEnvoi`) déclarés dans **Admin ›
  Réglages › Intégrations** (adresse http(s), événements cochés, secret `whsec_…`, test, activer/désactiver, journal
  des 20 derniers envois). Événements : `medaille.obtenue` (règle, interactif ou intégration), `partie.terminee` (type
  `*.completed`, score contrôlé et gains ; `donnees` mêle valeurs déclarées par le jeu et valeurs contrôlées : un flux qui
  récompense ne se fie qu'aux `gains`, déjà jugés par le serveur, #477), `visiteur.inscrit` (compte e-mail ou OAuth) ; données visiteur : id, pseudo,
  compte, email, emailVerifie, **newsletter** (consentement à respecter par le destinataire). Envoi **asynchrone** :
  `App\Webhook\Webhooks::publier()` → message `EnvoyerWebhook` (transport `async`, doctrine) → conteneur **`worker`**
  (`messenger:consume async`, même image, défini dans `docker-compose.yaml`, réglages prod dans `docker-compose.prod.yml`)
  → POST JSON `{id, evenement, date, donnees}` signé : `X-Navinum-Signature: sha256=` HMAC-SHA256 de
  `<X-Navinum-Horodatage>.<corps>`. Réessais Messenger (3, délai doublé ; délais relus toutes les 60 s), puis statut
  « échec » (WebhookEchecSubscriber) et file `failed`. Tests : transport `in-memory://` (when@test). À venir :
  `visite.terminee`, `xp.palier`. **Déploiement** : le worker se redémarre avec l'application
  (`docker restart navinum_app navinum_worker`).
- **n8n → Navinum (#11, fait)** : clés d'intégration (`CleIntegration`, secret `nvk1.…` affiché une seule fois,
  empreinte SHA-256 en base, révocables) gérées dans **Admin › Réglages › Intégrations** ; droits par clé
  (`statistiques`, `medailles`). `IntegrationAuthenticator` sur le pare-feu `api` (strict : clé inconnue ou révoquée →
  401 `NON_IDENTIFIE`) → `IntegrationUser` (ROLE_INTEGRATION_<DROIT>). Routes : `GET /api/integration/moi`,
  `GET /api/integration/statistiques`, `POST /api/integration/medailles {visiteur, medaille}` (via
  `GamificationService::attribuer()`, sans doublon, origine `integration:<clé>` ; refus 400 `VALIDATION`,
  404 `MEDAILLE_INCONNUE` ou `INTROUVABLE` pour un visiteur inconnu, codes du catalogue des erreurs). À venir : écriture de configuration
  en brouillon. n8n peut ainsi porter des règles de gamification « intelligentes » en complément des règles JSON.
- Idées (en sommeil avec n8n) : mail de médaille ; **souvenir de visite** (récapitulatif, e-mail Twig envoyé par `EmailsCompte`/Messenger, consentement
  `has_newsletter`) ; récapitulatif de groupe pour l'enseignant ; rapport hebdomadaire aux organisateurs ;
  **questions de quiz générées par IA** (validées par le JSON Schema, déposées en brouillon) ; traduction ; surveillance
  et alertes.
- **Dev : n8n local (#16), en sommeil** : service `n8n` (2.44.6) commenté dans `docker-compose.dev.yaml` ; pour le
  réveiller, le décommenter avec le volume `n8n_data`, puis `docker compose -f docker-compose.yaml -f docker-compose.dev.yaml --profile n8n up -d`,
  interface http://localhost:5678. En local comme en prod, n8n joint Navinum à `http://app` (réseau Docker interne).
  Workflows versionnés en JSON sans secret dans `n8n/workflows/` (voir `n8n/README.md`).
