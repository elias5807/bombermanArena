# Bomberman Arena — Client

Application cliente du projet Bomberman Arena, développée par le pôle Frontend.
Le serveur est dans `../server` et n'est pas nécessaire pour lancer le client
(mode mock prévu, voir plus bas).

## Prérequis

- Node.js 22.12 ou plus récent

## Démarrer

Le client est un workspace npm du dépôt : ses dépendances s'installent à la **racine**,
ses scripts se lancent depuis `client/`.

```bash
npm ci            # à la racine du dépôt
cd client
npm run dev       # avec le serveur, lancé à part (ws://localhost:3000)
npm run dev:mock  # ou sans serveur, avec le serveur simulé
```

Un `npm install` lancé dans `client/` n'installe pas les outils communs (TypeScript, ESLint,
Vitest, Prettier), déclarés à la racine : les scripts échouent alors faute de `tsc`.

## Scripts

| Script                 | Rôle                                               |
| ---------------------- | -------------------------------------------------- |
| `npm run dev`          | Serveur de développement Vite                      |
| `npm run dev:mock`     | Le même, hors ligne : avec le serveur simulé       |
| `npm run build`        | Vérification des types puis build de production    |
| `npm run preview`      | Sert le build de production en local               |
| `npm run typecheck`    | Vérification des types seule                       |
| `npm test`             | Tests unitaires et d'intégration (Vitest)          |
| `npm run lint`         | ESLint                                             |
| `npm run format`       | Prettier : réécrit les fichiers                    |
| `npm run format:check` | Prettier : vérifie le formatage sans rien modifier |
| `npm run tauri dev`    | Lance l'application desktop (fenêtre Tauri)        |
| `npm run tauri build`  | Produit l'exécutable et les installeurs Windows    |

La CI (`.github/workflows/`) lance `lint`, `format:check`, `build` et les tests à chaque PR, et
construit l'application Windows. Les fins de ligne sont fixées à LF par le `.gitattributes` de la
racine, pour que `format:check` donne le même résultat sous Windows et sous Linux.

## Application desktop (Tauri)

Le client est livré comme application de bureau avec [Tauri 2](https://v2.tauri.app/)
(coquille native en Rust, interface en TypeScript). Il **n'est pas dockerisé** :
seul le serveur l'est.

Prérequis supplémentaires pour lancer ou construire l'application :

- Rust stable, via [rustup](https://rustup.rs/)
- Windows : Microsoft C++ Build Tools (charge « Développement Desktop en C++ ») et
  WebView2, déjà présent sur Windows 11

```bash
cd client
npm run tauri dev     # fenêtre native + rechargement à chaud
npm run tauri build   # exécutable + installeurs (MSI, NSIS)
```

Le premier `tauri build` compile toutes les dépendances Rust : compter plusieurs
minutes. Les fichiers produits se trouvent dans `src-tauri/target/release/` :

| Fichier                                 | Contenu         |
| --------------------------------------- | --------------- |
| `bomberman-arena.exe`                   | L'application   |
| `bundle/msi/*.msi`, `bundle/nsis/*.exe` | Les installeurs |

La CI les construit aussi (`.github/workflows/client-package.yml`) : ouvrir le dernier passage
« Construire l'application Windows » dans l'onglet Actions, et télécharger `bombergreviste-windows`.

Points à connaître :

- Le port de développement est fixé à `5173` (`vite.config.ts`, `strictPort`) :
  Tauri charge cette URL exacte, un autre port donnerait une fenêtre blanche.
- La politique de sécurité (`security.csp` dans `src-tauri/tauri.conf.json`) est stricte :
  scripts, styles, images et polices viennent du client lui-même, et seules les connexions
  WebSocket (`ws:`, `wss:`) sortent, vers n'importe quel serveur. Une ressource d'un autre site
  (police, image, script) y est bloquée : la servir depuis le client.
- Les polices (Black Ops One, Roboto) sont des dépendances du client (`@fontsource/*`),
  importées par `src/style.css` : rien n'est téléchargé au lancement.
- Les icônes (`src-tauri/icons/`) sont celles générées par défaut : à remplacer.
- L'application ne contient pas de serveur. Au premier lancement elle cherche `localhost:3000` ;
  sur un autre PC, le joueur ouvre « Serveur » sur l'écran de connexion et y colle l'adresse
  (`192.168.1.20:3000`) ou le lien d'invitation. L'adresse est retenue pour la fois suivante.
- Le Cargo.lock est versionné (`src-tauri/Cargo.lock`) : c'est une application,
  pas une bibliothèque, et la CI doit compiler les mêmes versions que nous.

## Rendu (PixiJS)

L'affichage est dessiné avec [PixiJS 8](https://pixijs.com/) (WebGL), dans `src/render/`.
Au lancement, le client affiche l'écran de connexion puis la salle d'attente, en HTML
(`index.html`) ; le plateau PixiJS n'apparaît qu'au début de la partie (`server:GAME_STARTED`).

| Fichier                  | Rôle                                                                                                             |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| `GameView.ts`            | Plateau : démarre le moteur à la première partie, puis une `GameScene` neuve à chaque `GAME_STARTED`             |
| `PixiRenderer.ts`        | Moteur : possède l'application PixiJS, affiche une scène à la fois et la prévient des changements de taille      |
| `scenes/Scene.ts`        | Interface d'un écran (`view`, `resize`, `destroy`) : le moteur ne connaît que celle-ci                           |
| `scenes/GameScene.ts`    | Scène de la partie : dessine murs, briques, bonus, bombes, explosions et joueurs d'après les messages du serveur |
| `sprites/loadSprites.ts` | Charge les images de `public/assets/sprites/` et rend les textures que la scène dessine                          |
| `GridLayout.ts`          | Géométrie de la grille, cases et pixels. Sans PixiJS, donc testable sans navigateur                              |

```ts
const renderer = await PixiRenderer.create(document.getElementById('canvas-container')!);
renderer.setScene(new GameScene({ columns: 15, rows: 13 }, await loadSprites(), app.bus));
```

Points à connaître :

- La grille tient dans la fenêtre avec une marge, en cases de taille entière, centrée, et
  elle est redessinée à chaque redimensionnement. `GridLayout` donne la position d'une case
  (`cellOrigin`), où `GameScene` place ses sprites, et la case sous un point (`cellAt`).
- Repère : une case est repérée par sa colonne (`col`) et sa ligne (`row`) à partir de 0, en
  haut à gauche ; les colonnes vont vers la droite, les lignes vers le bas, et la carte
  (`map`) est lue `map[row][col]`. C'est le repère du protocole partagé et du serveur. Les
  dimensions de la grille viennent du serveur (`grid` dans `GAME_STATE`) ; à défaut, `GameView`
  prend 15 × 13 (`DEFAULT_GRID`), les dimensions par défaut du serveur.
- Le rendu ne connaît pas le réseau (règle ESLint de `render/`) et ne lit pas `GameState` :
  `GameScene` dessine ce que disent les messages du serveur, reçus par le bus, sans rien
  décider.
- `GridLayout`, `GameScene` et `GameView` se testent sans navigateur : les objets PixiJS
  fonctionnent sans WebGL tant qu'on ne les affiche pas. Les images, elles, ne se chargent que
  dans un navigateur : `GameScene` reçoit donc ses textures de `loadSprites`, et les tests lui
  en donnent des vides. `PixiRenderer` se teste avec une fausse application PixiJS, `GameView`
  avec un faux moteur. Le rendu lui-même (couleurs, netteté) se contrôle à l'œil avec
  `npm run dev:mock`.
- Sans WebGL, ou si une image ne se charge pas, `GameView` affiche un message à la place du
  plateau, écrit l'erreur dans la console (« Impossible d'initialiser le rendu ») et réessaie à la
  partie suivante.
  PixiJS propose un moteur de repli Canvas 2D (`preference: ['webgl', 'canvas']`), non activé
  pour l'instant.
- La politique de sécurité de Tauri interdit `eval` : `PixiRenderer.ts` importe donc
  `pixi.js/unsafe-eval`, qui remplace le code que PixiJS génère (shaders, uniformes), et la CSP
  n'a pas besoin de `'unsafe-eval'`. Cet import doit rester avant tout démarrage de PixiJS.

## Architecture

Le client est découpé en couches qui communiquent **uniquement** par le bus
d'événements. Règle d'or : une couche publie sur le bus et s'abonne à ce qui
l'intéresse, sans jamais appeler une autre couche directement.

| Dossier        | Responsabilité                                                                   |
| -------------- | -------------------------------------------------------------------------------- |
| `src/core/`    | `EventBus` — publish/subscribe, aucune logique métier ; catalogue `AppEvents`    |
| `src/network/` | Connexion WebSocket réelle ou simulée, derrière `IGameConnection`                |
| `src/state/`   | État local du jeu, alimenté par les événements serveur                           |
| `src/input/`   | `KeyboardInput` : flèches et espace traduits en `input:move`, `input:bomb`       |
| `src/render/`  | Rendu PixiJS (`GameView`, `GameScene`) : dessine l'état reçu, ne décide rien     |
| `src/ui/`      | Écrans branchés sur le bus : choix de la partie, salon, HUD, fin de partie, aide |
| `src/mocks/`   | Scénarios de parties rejoués hors ligne                                          |

Seule lecture directe : les modules de `ui/` qui affichent les joueurs (salon, HUD, fin de
partie) consultent aussi `GameState` (`app.state`), sans jamais le modifier.

`src/App.ts` relie la connexion au bus, `src/mountClient.ts` y branche les autres couches sur la
page et `src/main.ts` l'appelle (voir « Assemblage » plus bas). `src/serverAddress.ts` retient
l'adresse du serveur, que le joueur peut changer.

Le client ne contient **aucune logique de jeu autoritaire** : collisions,
validation des déplacements et calcul des explosions appartiennent au serveur.
Le client affiche ce que le serveur confirme.

Ce découplage est vérifié automatiquement par la règle `no-restricted-imports`
configurée par dossier dans `.eslintrc.json` : `npm run lint` échoue si un fichier de
`render/` ou de `ui/` importe `network/`, si `network/` importe PixiJS, `render/` ou `ui/`, ou
si `input/` ou `state/` importe PixiJS, `network/` ou `render/`. Les règles de style et de
qualité proprement dites relèvent du pôle DevOps & Qualité, qui complètera ce fichier.

## Bus d'événements

`src/core/EventBus.ts` est le seul canal entre les couches. Il est générique : il
ne connaît ni les noms d'événements ni leur contenu, décrits par une carte
`nom → type de la donnée` que l'application lui fournit. Le compilateur vérifie
ainsi chaque publication et chaque abonnement.

```ts
interface ExampleEvents {
  'input:move': { direction: 'up' | 'down' | 'left' | 'right' };
  'input:bomb': undefined;
}

const bus = new EventBus<ExampleEvents>();

const unsubscribe = bus.on('input:move', ({ direction }) => console.log(direction));
bus.emit('input:move', { direction: 'up' });
bus.emit('input:bomb'); // pas de donnée à fournir
unsubscribe();
```

| Méthode                | Rôle                                                      |
| ---------------------- | --------------------------------------------------------- |
| `on(event, handler)`   | S'abonne ; retourne la fonction qui annule l'abonnement   |
| `once(event, handler)` | S'abonne pour une seule réception                         |
| `off(event, handler)`  | Retire un abonné                                          |
| `emit(event, payload)` | Publie l'événement : synchrone, dans l'ordre d'abonnement |

Points à connaître :

- Une seule instance, créée par `App.ts` (`app.bus`) et transmise aux couches : il n'y a
  pas de bus global, chaque test crée le sien.
- Une couche qui disparaît (changement de scène, par exemple) doit se désabonner,
  sinon elle continue de recevoir les événements.
- Un abonné qui lève une exception n'empêche pas les suivants de recevoir
  l'événement : l'erreur est écrite dans la console. Dans un test, passer au
  constructeur une fonction qui relance l'erreur pour qu'elle ne soit pas avalée :
  `new EventBus<Events>((error) => { throw error; })`.

### Catalogue des événements

Les événements de l'application sont décrits dans `src/core/AppEvents.ts` (`AppEvents`), et le
bus de l'application est un `EventBus<AppEvents>` (alias `AppEventBus`). Le préfixe dit d'où
vient l'information : `connection:` la liaison avec le serveur, `server:` ce que le serveur
annonce, `input:` ce que le joueur demande, `session:` ce que le client sait de lui-même,
`state:` ce qu'il déduit de l'état du jeu.

| Événement                 | Donnée                          | Publié par                                         | Écouté par                                                  |
| ------------------------- | ------------------------------- | -------------------------------------------------- | ----------------------------------------------------------- |
| `connection:opened`       | —                               | `App`, une fois la connexion ouverte               | `ui/` (`ConnectionStatus`, `RoomMenu`, `ServerAddressForm`) |
| `connection:closed`       | —                               | `App.stop()`, si la connexion était ouverte        | `state/`, `GameView`, `ui/` (les trois mêmes)               |
| `connection:lost`         | —                               | `App`, coupure venue du serveur                    | `state/`, `GameView`, `ui/` (retour à la connexion)         |
| `connection:error`        | `{ error }`                     | `App` (ouverture impossible), pont (envoi échoué)  | `ui/` (`ConnectionStatus`, `ServerAddressForm`)             |
| `server:ROOM_LIST`        | `RoomListMessage`               | pont, à la réception du message                    | `ui/` (`RoomMenu` : parties publiques)                      |
| `server:ROOM_JOINED`      | `RoomJoinedMessage`             | pont, à la réception du message                    | `ui/` (écran du salon, `InvitePanel` : code et lien)        |
| `server:JOIN_REJECTED`    | `JoinRejectedMessage`           | pont, à la réception du message                    | `ui/` (`ConnectionStatus` : raison du refus)                |
| `server:PLAYER_JOINED`    | `PlayerJoinedMessage`           | pont, à la réception du message                    | personne (`LOBBY_STATUS` suit toujours)                     |
| `server:LOBBY_STATUS`     | `LobbyStatusMessage`            | pont, à la réception du message                    | `ui/` (`LobbyView`, `GameOverPanel` : « Rejouer »)          |
| `server:GAME_STARTED`     | `GameStartedMessage`            | pont, à la réception du message                    | `GameView`, `state/`, `ui/` (écran, HUD, chrono, encart)    |
| `server:GAME_STATE`       | `GameStateMessage`              | pont, à la réception du message                    | `GameScene`, `GameView`, `state/`, `ui/` (`Hud`)            |
| `server:POSITION_UPDATED` | `PositionUpdatedMessage`        | pont, à la réception du message                    | `GameScene`                                                 |
| `server:BOMB_PLACED`      | `BombPlacedMessage`             | pont, à la réception du message                    | `GameScene`                                                 |
| `server:BOMB_EXPLODED`    | `BombExplodedMessage`           | pont, à la réception du message                    | `GameScene`, `state/` (éliminations), `ui/` (`Hud`)         |
| `server:BONUS_SPAWNED`    | `BonusSpawnedMessage`           | pont, à la réception du message                    | `GameScene`                                                 |
| `server:BONUS_COLLECTED`  | `BonusCollectedMessage`         | pont, à la réception du message                    | `GameScene`                                                 |
| `server:GAME_OVER`        | `GameOverMessage`               | pont, à la réception du message                    | `state/`, qui publie `state:gameOver`                       |
| `input:host`              | `{ playerName, visibility }`    | `ui/` (`RoomMenu`, « Créer la partie »)            | pont, qui envoie `CREATE_ROOM` ; `ConnectionStatus`         |
| `input:join`              | `{ playerName, code }`          | `ui/` (`RoomMenu`, partie choisie ou code)         | pont, qui envoie `JOIN_LOBBY` ; `ConnectionStatus`          |
| `input:listRooms`         | —                               | `ui/` (`RoomMenu`, tant que la liste est affichée) | pont, qui envoie `LIST_ROOMS`                               |
| `input:move`              | `{ direction }`                 | `input/` (`KeyboardInput`, flèches)                | pont, qui envoie `MOVE`                                     |
| `input:bomb`              | —                               | `input/` (`KeyboardInput`, barre d'espace)         | pont, qui envoie `PLACE_BOMB`                               |
| `input:start`             | —                               | `ui/` (`ScreenNavigator`, `GameOverPanel`)         | pont, qui envoie `START_GAME`                               |
| `session:joined`          | `{ playerId }`                  | pont, juste avant `server:ROOM_JOINED`             | `state/` (`GameState`), `ui/` (`LobbyView`)                 |
| `state:gameOver`          | `{ winnerId, outcome, scores }` | `state/` (`GameState`), une fois par partie        | `ui/` (`GameOverPanel`, `GameTimer`)                        |

Points à connaître :

- Les événements `server:*` ne sont pas écrits à la main : il y en a un par message de
  `ServerMessage` (`shared/`), nommé `server:<TYPE>`, avec le message tel quel pour donnée. Un
  message ajouté au protocole a donc aussitôt son événement.
- Une couche reçoit le bus sous le type `AppEventBus` et ne publie que les événements de sa
  ligne dans le tableau. Pour un nouvel événement, l'ajouter au catalogue : le compilateur
  refuse un nom ou une donnée qui n'y figure pas.
- `GameScene` n'écoute que les événements du plateau (`GAME_STATE`, `POSITION_UPDATED`, bombes et
  bonus) et dessine ce qu'ils disent, sans rien décider. `GameView` en crée une neuve à chaque
  `GAME_STARTED`. Si le `GAME_STATE` de la partie arrive avant elle (pendant le démarrage de PixiJS), il le garde et le lui donne une fois, à sa création ; l'état
  d'une partie précédente n'est jamais repris.
- Le serveur décide de tout ce qui compte : l'identifiant du joueur (`ROOM_JOINED`), la fin de la
  partie, le gagnant et les scores (`GAME_OVER`). `GameState` n'ajoute que l'issue vue par le
  joueur local : `victory`, `defeat` ou `draw`.

## Types partagés avec le serveur

Le protocole WebSocket est défini une seule fois, dans `../shared/src/protocol/`,
et importé par le client via l'alias `@shared` (voir `tsconfig.json`) :

```ts
import type { ServerMessage } from '@shared/protocol/messages';
```

Toujours écrire `import type { ... }` (et non `import { type ... }`) : l'import
est alors effacé à la compilation et ne dépend pas de `shared/` à l'exécution.
Si un import de **valeur** devient nécessaire (constantes de grille, par
exemple), il faudra déclarer le même alias dans `vite.config.ts`.

Le client est un workspace npm du dépôt, comme `server` et `shared` : ses dépendances
propres sont déclarées dans `client/package.json`, les outils communs (TypeScript, ESLint,
Vitest, Prettier) dans le `package.json` racine, et tout s'installe à la racine, avec un seul
`package-lock.json` (voir « Démarrer »). Il ne déclare pas le paquet `@bomberman-area/shared` :
l'alias `@shared` lit directement `../shared/src`.

## Mode mock (hors ligne)

Le client doit pouvoir tourner et être testé sans serveur. Toutes les couches
parlent à une `IGameConnection` (`src/network/IGameConnection.ts`) sans savoir si
elle est réelle ou simulée ; le choix se fait en un seul point, au démarrage
(`createConnection`, dans `src/App.ts`).

| Méthode              | Rôle                                                                             |
| -------------------- | -------------------------------------------------------------------------------- |
| `connect()`          | Ouvre la connexion (promesse) ; sans effet si elle est déjà ouverte              |
| `send(message)`      | Envoie un message au serveur ; lève une erreur si la connexion n'est pas ouverte |
| `onMessage(handler)` | S'abonne aux messages du serveur ; retourne la fonction qui annule l'abonnement  |
| `onClose(handler)`   | S'abonne aux coupures venues du serveur, jamais à celles de `disconnect()`       |
| `disconnect()`       | Ferme la connexion ; les abonnements sont conservés                              |

`MockServerAdapter` est l'implémentation simulée. Il rejoue un **scénario** : une liste
d'étapes `{ delayMs, message }`, où `delayMs` est l'attente après l'étape précédente. Il en
existe deux sortes :

| Sorte          | Le rejeu démarre                                           | Exemple        |
| -------------- | ---------------------------------------------------------- | -------------- |
| `Scenario`     | dès la connexion                                           | `lobby`        |
| `JoinScenario` | à chaque `CREATE_ROOM` ou `JOIN_LOBBY`, pour le nom envoyé | `game-session` |

```ts
const connection: IGameConnection = new MockServerAdapter(gameSessionScenario);
connection.onMessage((message) => console.log(message.type)); // avant connect()
await connection.connect();
connection.send({ type: 'JOIN_LOBBY', playerName: 'Louka', code: 'ABCDE' }); // lance le rejeu
```

### Lancer le client hors ligne

```bash
cd client
npm run dev:mock
```

`npm run dev:mock` lance Vite en mode `mock` (`vite --mode mock`), qui lit `.env.mock` :
`VITE_CONNECTION_MODE=mock`. Le client rejoue alors `game-session` : on rejoint le salon sous
son pseudo, trois joueurs fictifs arrivent, la partie démarre quand le salon est plein, puis
les autres joueurs se déplacent, posent des bombes qui cassent des briques et ramassent un bonus.
Ils sont éliminés l'un après l'autre, et le joueur local gagne.

Scénarios fournis (`src/mocks/fixtures/`) :

| Scénario       | Contenu                                                                                 |
| -------------- | --------------------------------------------------------------------------------------- |
| `lobby`        | Alice arrive, Bob et Chloé la rejoignent, puis Bob part ; la partie ne démarre pas      |
| `game-session` | Le joueur local rejoint le salon, qui se remplit ; la partie démarre, les autres jouent |

Ils sont construits avec `arrivalSteps` et `joinLobbySteps` (`src/mocks/lobbySteps.ts`, arrivées
dans le salon) et `gameStateMessage` (`src/mocks/mockArena.ts`, état du jeu sur un plateau fixe
de 15 × 13 cases, au format du serveur).

Points à connaître :

- Les scénarios sont écrits en TypeScript, pas en JSON : le protocole partagé les
  type, donc `npm run typecheck` signale ceux à corriger quand le Backend change un
  message.
- Ils suivent les règles du serveur : `tests/integration/mock-session.test.ts` rejoue chaque
  scénario et vérifie le salon, les cases de départ, les déplacements (une case, sur du sol),
  les bombes (posées sous le joueur, explosion 2,5 s plus tard, portée de 2 cases), les briques
  détruites, les bonus et les joueurs éliminés. Un scénario modifié qui ne les respecte plus échoue à ce
  test. `game-session` doit en plus contenir chaque message que reçoit un joueur en partie.
- Le mock ne réagit qu'à `CREATE_ROOM` et `JOIN_LOBBY` : il ne répond ni aux déplacements ni aux bombes du
  joueur local (il faudrait refaire les règles du serveur dans le client), et il ignore
  `START_GAME` : la partie démarre quand le salon est plein, comme sur le serveur. En test,
  `sentMessages` donne la liste de ce qui a été envoyé.
- Le plateau du mock est fixe, pour que les scénarios restent valables ; celui du serveur est
  tiré au hasard.
- Les messages sont livrés de façon asynchrone, en copie neuve : un abonné peut la
  modifier sans altérer le scénario. Après `disconnect()`, le rejeu s'arrête ; il reprend du
  début à la connexion suivante, ou à l'entrée suivante dans une partie.
- En test, les minuteurs simulés de Vitest (`vi.useFakeTimers()`) évitent d'attendre
  les délais : voir `tests/integration/mock-session.test.ts`.

## Assemblage (`App.ts`)

`src/App.ts` est le seul endroit qui crée le bus et qui choisit la connexion
(`createConnection`). `App` relie le bus à la connexion qu'il reçoit, dans les deux sens, puis
ouvre la connexion ; `src/mountClient.ts` y branche l'interface (voir « Interface » plus bas).

```ts
const app = new App(await createConnection()); // connexion choisie par la configuration
app.bus.on('server:LOBBY_STATUS', ({ players }) => console.log(players)); // avant start()
await app.start();
// ...
app.stop();
```

| Élément                    | Rôle                                                                         |
| -------------------------- | ---------------------------------------------------------------------------- |
| `app.bus`                  | Le bus de l'application, à transmettre aux couches                           |
| `app.state`                | `GameState` : joueur local, joueurs de la partie, fin de partie              |
| `app.start()`              | Pose le pont connexion ↔ bus, ouvre la connexion, publie `connection:opened` |
| `app.stop()`               | Défait le pont, ferme la connexion, publie `connection:closed`               |
| `createConnection(mode?)`  | Asynchrone : choisit le serveur simulé ou réel, `CONNECTION_MODE` par défaut |
| `network/connectionBridge` | Le pont : message reçu → `server:<TYPE>` ; `input:*` → message               |

La connexion se règle avec la variable `VITE_CONNECTION_MODE`, lue dans `src/config.ts` au
lancement de Vite (`npm run dev`, `npm run build`) :

| Valeur   | Connexion                                                                     | Utilisée par                                               |
| -------- | ----------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `server` | Par défaut : `WebSocketClient`, vers le serveur réel à l'adresse `SERVER_URL` | `npm run dev`, `npm run build`, Tauri                      |
| `mock`   | `MockServerAdapter`, qui rejoue le scénario `game-session` (hors ligne)       | `npm run dev:mock`, `vite build --mode mock` (`.env.mock`) |

Pour changer de mode sans modifier le dépôt : une variable du shell, ou un fichier
`client/.env.local` (ignoré par Git). Un fichier propre à un mode (`.env.mock`) passe avant
`.env.local` : `npm run dev:mock` reste donc en mock.

Points à connaître :

- `start()` ne rejette jamais sa promesse : si la connexion ne s'ouvre pas,
  `connection:error` est publié et l'application reste arrêtée ; un nouveau `start()` réessaie.
  Après `stop()`, `start()` rouvre la connexion (le mock rejoue son scénario depuis le début).
- Un envoi qui échoue (connexion fermée) est publié sur `connection:error` : la couche qui a
  publié la demande ne reçoit pas d'exception.
- `MOVE` et `PLACE_BOMB` portent l'identifiant du joueur local, reçu avec `ROOM_JOINED`. Avant ce
  message, le pont ne les envoie pas. Le serveur ne s'y fie pas : il connaît le joueur par sa
  connexion.
- Une coupure venue du serveur (`onClose`, appelé une fois par connexion ouverte, jamais après
  `disconnect()`) publie `connection:lost` ; `connection:closed` reste réservé à `stop()`.
  L'application revient à l'arrêt, et `start()` ouvre une connexion neuve. Le mock ne se coupe
  jamais de lui-même.
- Le mode par défaut est `server`, y compris dans l'exécutable produit par `npm run tauri build`.
- Le serveur simulé et ses scénarios ne sont chargés (`import()`) qu'en mode mock
  (`VITE_CONNECTION_MODE=mock`) : `npm run build` et l'exécutable ne les contiennent pas,
  `vite build --mode mock` les garde. `createConnection('mock')` dans un build qui ne les
  contient pas rejette sa promesse, avec un message qui renvoie à `npm run dev:mock`.
  `tests/integration/build.test.ts` construit le client dans les deux modes et le vérifie.
- Pour tester une couche, lui donner un `EventBus<AppEvents>` neuf ; pour tester l'assemblage,
  passer sa propre connexion : `new App(new MockServerAdapter(lobbyScenario))`. Voir
  `tests/integration/app-wiring.test.ts`.

### Interface (`mountClient.ts`)

`src/main.ts` se contente d'appeler `createConnection()`, puis
`mountClient(document, new App(connection))`, qui branche sur le bus les modules qui tiennent la
page à jour, puis appelle `app.start()` :

| Module                                 | Rôle                                                                                  |
| -------------------------------------- | ------------------------------------------------------------------------------------- |
| `ui/pageElements.ts`                   | Seul à connaître les `id` de `index.html` ; nomme un élément manquant au démarrage    |
| `ui/screenNavigator.ts`                | Écran visible (connexion, salon, partie) et boutons qui en changent                   |
| `ui/connectionStatus.ts`               | Message d'erreur de l'écran de connexion : serveur injoignable, coupure, refus        |
| `ui/roomMenu.ts`                       | « Héberger » (publique ou privée) et « Rejoindre » (liste, code ou lien d'invitation) |
| `ui/serverAddressForm.ts`              | Choix du serveur, dans l'application de bureau et en développement                    |
| `ui/lobbyList.ts`, `ui/invitePanel.ts` | Salon : joueurs présents, code et lien d'invitation à copier                          |
| `ui/hud.ts`, `ui/gameTimer.ts`         | Pendant la partie : joueurs en jeu ou éliminés, temps écoulé                          |
| `ui/gameOverMessage.ts`                | Fin de partie : gagnant, scores, « Rejouer »                                          |
| `ui/helpPanel.ts`                      | Panneau d'aide                                                                        |
| `render/GameView.ts`                   | Plateau : une `GameScene` neuve à chaque `GAME_STARTED`, PixiJS démarré une fois      |

Points à connaître :

- `ScreenNavigator` ne parle au serveur que par le bus, et ne change d'écran que sur son ordre :
  « Lancer la partie » envoie la demande, `GAME_STARTED` affiche l'écran de jeu chez tous les
  joueurs. Il reçoit la session (`App`) et les vues de la session : un retour à l'écran de
  connexion (« Quitter le cortège », « Quitter », coupure) recrée le salon, le HUD, le chrono et
  l'encart de fin de partie.
- `GameView` suit le serveur, pas l'écran : chaque `GAME_STARTED` lui fait afficher une scène
  neuve, même si la partie précédente est encore à l'écran (partie relancée pendant l'encart de
  fin). La scène neuve ne reprend rien de la partie précédente, sauf les dimensions du plateau :
  elle attend le `GAME_STATE` qui suit. `GameView` est créé après `ScreenNavigator` : l'écran de
  jeu est déjà visible quand PixiJS démarre et mesure son conteneur.
- Un `id` renommé dans `index.html` fait échouer `tests/unit/pageElements.test.ts` ; à
  l'exécution, le démarrage s'arrête sur un message qui le nomme.
- `tests/integration/client-ui.test.ts` monte le client sur le vrai `index.html`, avec une fausse
  connexion et un faux moteur de rendu : un parcours complet se teste sans navigateur.

## Limites connues

- le mock ne répond ni aux déplacements ni aux bombes du joueur local ;
- sans WebGL, le plateau ne s'affiche pas (pas de repli Canvas 2D) ;
- les icônes de l'application Tauri sont celles générées par défaut.
