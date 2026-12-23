# Raccourcis iOS

Lancez des scènes Gladys depuis l'app **Raccourcis** de l'iPhone, de l'iPad, du Mac et de l'Apple
Watch, et donc avec **Siri** (« Dis Siri, Bonsoir »), depuis l'écran d'accueil, le centre de
contrôle ou une automatisation d'iOS (alarme arrêtée, connexion CarPlay, tag NFC…). Le raccourci
appelle Gladys avec l'action « Obtenir le contenu de l'URL » ; Gladys déclenche le déclencheur de
scène « Raccourci reçu », avec le nom du raccourci, un texte et un nombre. Une scène peut même
répondre : le raccourci reçoit le texte en retour, et Siri le dit.

> Développée sans le matériel : vos retours sont les bienvenus. L'intégration a été écrite et
> testée contre les requêtes qu'envoie l'app Raccourcis, sans iPhone sous la main. Dites-nous ce
> qu'il en est sur [GitHub](https://github.com/guim31/gladys-raccourcis-ios/issues).

## Ce qu'il vous faut

- Gladys 5.2 ou plus récent.
- Un iPhone, un iPad, un Mac ou une Apple Watch avec l'app Raccourcis (intégrée depuis iOS 13).
- À la maison : le téléphone sur le même réseau que Gladys (Wi-Fi de la maison). Hors de la
  maison : Gladys Plus, un VPN ou un reverse proxy (voir « Hors de la maison » plus bas).

## Premiers pas

### 1. Installer l'intégration

Intégrations → cherchez « iOS Shortcuts » → Installer. L'intégration lance un second petit
conteneur, `receiver`, qui écoute les raccourcis sur un port choisi par Gladys.

### 2. Choisir un jeton

Dans la configuration de l'intégration, choisissez un **jeton secret** de 12 caractères au moins
(lettres et chiffres, sans espace : il va dans une URL) et enregistrez. Chaque raccourci
l'envoie ; une requête sans lui est refusée.

### 3. Créer le raccourci

L'écran de configuration affiche l'URL à utiliser, avec l'adresse et le port de votre Gladys, par
exemple `http://192.168.1.20:41235/shortcut`. Dans l'app Raccourcis :

1. Touchez **+** (nouveau raccourci) et nommez-le, par exemple **Bonsoir**.
2. **Ajouter une action** → cherchez **Obtenir le contenu de l'URL** (Get Contents of URL).
3. Dans le champ URL, tapez l'URL de l'écran de configuration suivie de
   `?shortcut=Bonsoir&token=` et de votre jeton.

C'est un raccourci complet : lancez-le, et les scènes dont le déclencheur est « Raccourci reçu »
avec le nom `Bonsoir` démarrent. L'action affiche l'URL en bleu, et « Afficher plus » déplie
Méthode, En-têtes et Corps de la requête.

Pour envoyer un texte ou un nombre, dépliez **Afficher plus** :

1. **Méthode** : POST.
2. **Corps de la requête** : JSON.
3. **Ajouter un nouveau champ** → Texte, clé `shortcut`, valeur `Bonsoir` ; de même pour `text`
   (par exemple la variable d'une action « Dicter le texte » placée avant) et, en Nombre,
   `number`.

Le jeton peut alors rester dans l'URL (`?token=…`), ou aller dans un champ Texte `token`, ou dans
un en-tête `Authorization` de valeur `Bearer` suivi d'une espace et du jeton.

### 4. Demander à Siri

Siri lance un raccourci par son nom : « Dis Siri, Bonsoir ». Le raccourci apparaît aussi dans le
widget Raccourcis, sur l'Apple Watch et dans les automatisations de l'app Raccourcis (onglet
Automatisation → +), qui le lancent sur un événement du téléphone.

## Paramètres

| Paramètre  | Où                          | Quoi                                                             |
| ---------- | --------------------------- | ---------------------------------------------------------------- |
| `shortcut` | requête, JSON ou formulaire | Nom du raccourci, obligatoire, 100 caractères au plus            |
| `text`     | requête, JSON ou formulaire | Texte libre (une phrase dictée…), coupé à 1000 caractères        |
| `number`   | requête, JSON ou formulaire | Un nombre ; `21.5` et `21,5` sont lus tous les deux              |
| `sender`   | requête, JSON ou formulaire | Qui le lance (une personne, un téléphone), 64 caractères au plus |
| `wait`     | requête, JSON ou formulaire | Secondes d'attente de la réponse d'une scène : 0 (défaut) à 25   |
| `token`    | requête, JSON ou formulaire | Le jeton secret (ou l'en-tête `Authorization: Bearer <jeton>`)   |

Un nom avec des espaces ou des accents passe plus facilement dans le corps JSON que dans l'URL.

## La réponse

Gladys répond toujours en JSON, par exemple :

```json
{ "ok": true, "shortcut": "Bonsoir", "text": "Transmis à Gladys.", "answered": false }
```

`text` est ce que le raccourci peut afficher ou faire dire à Siri : ajoutez **Obtenir la valeur
du dictionnaire** (clé `text`), puis **Énoncer le texte** ou **Afficher le résultat**. Sans
`wait`, la réponse arrive aussitôt avec le texte par défaut. Avec `wait` (par exemple 5 dans le
JSON), Gladys garde la requête ouverte jusqu'à ce qu'une scène y réponde avec l'action « Répondre
au raccourci », et `text` est cette réponse (`answered` vaut alors `true`). Sans réponse dans les
`wait` secondes, le texte par défaut revient.

En cas d'erreur, `ok` vaut `false`, `error` donne le code et `text` l'explication, dans la langue
de la configuration : jeton absent (401), `shortcut` absent ou `number` illisible (400), trop de
raccourcis à la fois (429), intégration pas prête (503).

## Hors de la maison

L'URL de l'écran de configuration ne marche que sur le réseau de la maison.

- **Gladys Plus** : créez une clé Open API dans Gladys Plus (Paramètres → Open API) et collez-la dans le bloc « Webhooks Gladys Plus », en bas de l'écran de configuration. Le bloc affiche alors une URL publique (elle contient votre clé Open API de Gladys Plus : gardez-la pour vous).
  Utilisez-la dans le raccourci, suivie de `?token=` et de votre jeton. Les paramètres sont les
  mêmes ; Gladys y attend la réponse d'une scène 4 secondes au plus (`wait` est plafonné à 4). Une
  réponse que Gladys n'a pas pu donner revient avec le statut 424.
- **VPN** (WireGuard, Tailscale…) : l'URL de la maison marche telle quelle.
- **Reverse proxy** : exposez le port du récepteur en HTTPS seulement (le jeton voyage dans la requête). Toutes les requêtes viennent alors de l'adresse du proxy : des jetons faux qu'on y envoie (environ un par seconde) ralentissent aussi vos téléphones.

L'adresse affichée par l'écran de configuration est celle que votre navigateur utilise pour
joindre Gladys : ouvrez-le depuis le réseau de la maison pour obtenir l'adresse locale.

## L'appareil

L'intégration propose un appareil, **Raccourcis iOS**, dans l'onglet Découverte. Une fois ajouté
à Gladys, il affiche :

- **Dernier raccourci** : le nom du dernier raccourci reçu, avec son expéditeur s'il en envoie
  un ;
- **Dernier texte reçu** : le `text` du dernier raccourci qui en a envoyé un (coupé à 200
  caractères).

Les scènes n'ont pas besoin de l'appareil : le déclencheur porte tout.

## Tableau de bord

Le widget **Derniers raccourcis** liste les cinq derniers raccourcis reçus, du plus récent au plus
ancien : leur nom, leur heure et leur expéditeur, et une pastille verte quand une scène a répondu.
Toucher l'un d'eux affiche son texte et son nombre. Le réglage « Afficher le texte et le nombre »
les masque sur un tableau de bord que d'autres voient.

## Scènes

### Déclencheur

**Raccourci reçu** : un raccourci a appelé Gladys. Filtres : le nom du raccourci et l'expéditeur,
exacts (majuscules comprises), vides pour tous. Variables pour les actions : nom du raccourci,
texte reçu, nombre reçu, expéditeur et heure.

### Action

**Répondre au raccourci** : le texte que le raccourci reçoit en retour, pour que Siri le dise. Le
texte accepte les variables de la scène, par exemple `Il fait {{0.0.last_value}} °C dans le
salon` après une action qui lit le capteur de température. Elle répond au plus ancien raccourci
encore en attente, ou à celui dont le nom est donné : mettez dans ce champ la variable « Nom du raccourci » du déclencheur pour répondre exactement au raccourci qui a lancé la scène. Le raccourci doit envoyer `wait`, sinon
personne n'attend et l'action échoue.

### Idées de scènes

- « Dis Siri, Bonsoir » : éteindre les lumières, fermer les volets, armer l'alarme.
- « Dis Siri, température » : lire le capteur de température, puis « Répondre au raccourci » avec
  la valeur ; le raccourci la dit.
- Une automatisation iOS « quand j'arrête l'alarme » lance un raccourci `Réveil` : chauffage et
  cafetière.
- Un raccourci « Note pour la maison » dicte une phrase (Dicter le texte) et l'envoie en `text` :
  la scène l'envoie en message à la famille, avec la variable « Texte reçu ».

## Tester sans le téléphone

Dans la configuration de l'intégration, l'action **Simuler un raccourci** déclenche « Raccourci
reçu » comme si le téléphone l'avait envoyé (expéditeur « Gladys ») : de quoi tester une scène.
Depuis un ordinateur du réseau,
`curl "http://<gladys>:<port>/shortcut?shortcut=Test&token=<jeton>"` fait de même en passant par
le récepteur.

## Dépannage

- **Le raccourci affiche « Jeton absent ou incorrect. »** : le jeton de l'URL n'est pas celui de
  la configuration (majuscules comprises).
- **« L'intégration … n'est pas prête »** : l'intégration démarre ou est arrêtée ; vérifiez
  qu'elle tourne dans Intégrations.
- **Rien ne se passe et le raccourci attend** : le téléphone n'est pas sur le réseau de la maison,
  ou le port est faux (l'écran de configuration affiche le bon une fois l'intégration lancée).
- **La scène ne démarre pas** : le nom du déclencheur doit être exactement le `shortcut` envoyé ;
  regardez le widget, qui affiche le nom reçu.
- **Siri dit « Transmis à Gladys. » au lieu de la réponse** : ajoutez `wait` au raccourci, et
  vérifiez que la scène atteint « Répondre au raccourci » dans ce délai.

## Limites

- Deux raccourcis par seconde et par téléphone (dix à la fois au plus) ; 25 secondes d'attente au
  plus (4 via Gladys Plus).
- Le nom du raccourci est comparé à l'identique (majuscules et accents comptent).
- Rien n'est mis en file : si Gladys est injoignable, le raccourci reçoit une erreur, et ses
  scènes ne démarrent pas plus tard.
- L'intégration ne voit pas qui lance un raccourci : envoyez `sender` si cela compte.
- L'historique (20 derniers raccourcis, avec leur texte) est gardé dans `/data` de l'intégration.
