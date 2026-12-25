# Bombergréviste

Le jeu du projet Bomberman Arena.

Projet de **Qualité de Développement** (BUT 3 Informatique).  
Jeu multijoueur en réseau temps réel basé sur une architecture **Client-Serveur autoritaire** avec WebSockets.

---

## Architecture du Monorepo

Les schémas, les échanges entre client et serveur et des captures du jeu sont dans [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Le retour sur le projet est dans le [bilan qualitatif](docs/BILAN_QUALITATIF.md).

Le projet est structuré sous forme de monorepo npm avec trois workspaces distincts :

```text
├── .github/workflows/          # Pipelines CI/CD (build, tests, docker)
├── docker-compose.yml          # Configuration Docker Compose
├── package.json                 # Gestion des workspaces npm (client, server, shared)
├── shared/                     # Code et contrats partagés (Single Source of Truth)
│   ├── src/
│   │   ├── protocol/           # Définition stricte des messages réseau WebSocket
│   │   └── index.ts
│   ├── package.json
│   └── tsconfig.json
├── server/                     # Backend Node.js (Serveur autoritaire)
│   ├── Dockerfile              # Image Docker du serveur
│   ├── src/
│   │   ├── game/               # Moteur de jeu (GameEngine, Grille, Collisions)
│   │   │   ├── GameEngine.ts   # Logique autoritaire, spawns, détonations, scores
│   │   │   ├── BonusField.ts   # Bonus laissés par les briques détruites
│   │   │   └── grid.ts         # Génération de la carte et calcul des collisions
│   │   ├── network/            # Gestion des sockets et du lobby
│   │   │   ├── connectionManager.ts
│   │   │   ├── roomManager.ts  # Parties publiques et privées, retrouvées par leur code
│   │   │   ├── staticPage.ts   # Sert la page du jeu et /sante
│   │   │   └── lanAddress.ts   # Adresse du PC à donner aux invités
│   │   └── index.ts            # Point d'entrée du serveur
│   └── tests/                  # Tests unitaires du moteur de jeu et serveur
├── client/                     # Frontend de bureau hybride (Vite / PixiJS / Tauri)
│   ├── src/
│   │   ├── core/               # Bus d'événements (EventBus, catalogue AppEvents)
│   │   ├── network/            # WebSocketClient, MockServerAdapter, connectionBridge
│   │   ├── render/             # Moteur de rendu PixiJS 8 (GameScene, GridLayout)
│   │   ├── ui/                 # Interface utilisateur (Menus, Lobby, HUD)
│   │   └── main.ts             # Point d'entrée du client
│   └── tests/                  # Tests unitaires et d'intégration
├── docs/                       # Architecture (schémas, captures) et plan de test
├── start.bat                   # Script de lancement tout-en-un (Windows)
├── CONTRIBUTING.md             # Règles de contribution et GitFlow
└── README.md
```

---

## Démarrage Rapide (Windows)

Pour lancer le jeu complet (Serveur + Client) en un seul clic sous Windows :
- Double-cliquez sur **`start.bat`** à la racine, ou exécutez dans un terminal :
  ```cmd
  .\start.bat
  ```
Le script installe les dépendances si nécessaire (`npm ci`), compile le projet, démarre le serveur (port `3000`), qui sert aussi la page du jeu, puis ouvre `http://localhost:3000` dans votre navigateur.

### Jouer à plusieurs sur le même réseau

La partie tourne sur le PC de celui qui lance `start.bat`. Les autres joueurs n'installent rien : un navigateur suffit, ou l'application de bureau.

1. Le créateur choisit **Héberger une partie**, publique ou privée, puis copie le lien affiché dans le salon.
2. Les autres ouvrent ce lien. Ils peuvent aussi ouvrir l'adresse affichée dans la fenêtre du serveur et choisir **Rejoindre une partie** : dans la liste si elle est publique, avec son code si elle est privée.
3. Dans l'application de bureau, coller le lien à la place du code. On peut aussi donner l'adresse du serveur en dépliant **Serveur** sur l'écran de connexion : elle est retenue pour la fois suivante.

Si personne n'arrive à se connecter :

- **Pare-feu Windows** : autoriser Node.js sur les réseaux publics et privés, quand Windows le demande au premier lancement.
- **Plusieurs réseaux** : le lien utilise le Wi-Fi en priorité. Les autres adresses du PC sont affichées dans la fenêtre du serveur. Pour en imposer une : `set PUBLIC_URL=http://<adresse>:3000` avant de lancer `start.bat`.
- **Wi-Fi qui isole les appareils** (fréquent dans une école) : activer le partage de connexion d'un téléphone, y connecter tous les PC, puis créer une nouvelle partie.

---

## Démarrer le Serveur Manuellement

### Prérequis
- **Node.js** 22.12 ou plus récent
- **Docker Desktop** (si vous lancez via conteneur)

### Option A : Avec Docker (Recommandé)
Depuis la **racine du projet** :
```bash
docker compose up --build
```
Le conteneur ne contient que le serveur, sur `ws://localhost:3000` : lancez le client à part (voir « Démarrer le Client »). Pour jouer à plusieurs depuis un navigateur, utilisez plutôt `start.bat`. `PORT_HTTP` change le port publié.

L'image reprend les principes de celle de Fumovolution : construction en deux étapes, utilisateur sans privilège, système de fichiers en lecture seule et contrôle de santé sur `/sante`.

Ou sans Docker Compose :

```bash
# 1. Construction de l'image (le contexte racine est requis pour le workspace shared)
docker build -f server/Dockerfile -t bomberman-server .

# 2. Lancement du conteneur
docker run -d -p 3000:3000 --name bomberman-server-instance bomberman-server
```

Vérifier les logs :
```bash
docker logs bomberman-server-instance
```
> Le serveur affiche : `Serveur démarré, en écoute sur le port 3000`

### Option B : Sans Docker (En local avec Node.js)
Depuis la **racine du projet** :
```bash
npm ci
npm run build --workspaces
npm run start --workspace=@bomberman-area/server
```
Le jeu s'ouvre sur `http://localhost:3000`.

---

## Démarrer le Client (développement)

Le client se lance depuis le dossier `client/` :
```bash
cd client
npm run dev
```
Ouvrez l'URL affichée (par défaut `http://localhost:5173`) :
1. Entrez un pseudo, puis hébergez ou rejoignez une partie.
2. Le statut des joueurs connectés s'actualise en temps réel.
3. Cliquez sur **Lancer la partie** (ou attendez que 4 joueurs rejoignent pour un lancement automatique).
4. Utilisez les flèches du clavier pour vous déplacer et la barre **Espace** pour poser des bombes.

> [!TIP]
> Le client se connecte par défaut au serveur réel (`ws://localhost:3000`). Pour l'essayer sans serveur, avec une partie simulée : `npm run dev:mock`. Tout le détail est dans le [README du client](client/README.md).

---

## Protocole WebSocket (`@bomberman-area/shared`)

Toutes les communications passent par des messages JSON typés sous `shared/src/protocol/messages.ts`.

### Messages Client → Serveur

| Type | Paramètres | Rôle |
| :--- | :--- | :--- |
| `CREATE_ROOM` | `{ playerName: string, visibility: 'public'\|'private' }` | Crée une partie et y entre |
| `LIST_ROOMS` | `{}` | Demande la liste des parties publiques |
| `JOIN_LOBBY` | `{ playerName: string, code: string }` | Demande d'entrée dans la partie qui a ce code |
| `MOVE` | `{ playerId: string, direction: 'up'\|'down'\|'left'\|'right' }` | Intention de déplacement |
| `PLACE_BOMB` | `{ playerId: string }` | Intention de poser une bombe |
| `START_GAME` | `{}` | Demande de lancement ou de relance, refusée à moins de 2 joueurs |

### Messages Serveur → Client

| Type | Données | Rôle |
| :--- | :--- | :--- |
| `ROOM_LIST` | `{ rooms: [{ code, hostName, playerCount, maxPlayers }] }` | Parties publiques à rejoindre |
| `ROOM_JOINED` | `{ playerId, code, visibility, inviteUrl }` | Entrée acceptée, envoyé au seul joueur concerné ; `inviteUrl` peut valoir `null` |
| `PLAYER_JOINED` | `{ playerId, playerName }` | Notifie l'arrivée d'un joueur |
| `LOBBY_STATUS` | `{ players: [...] }` | Liste complète des joueurs en attente |
| `GAME_STARTED` | `{ players: [...] }` | Déclenche le passage en jeu pour tous les clients |
| `GAME_STATE` | `{ players, grid, map, bonuses }` | Synchronisation de la carte (murs, briques, bonus) et des joueurs |
| `POSITION_UPDATED` | `{ playerId, col, row, direction }` | Position autoritaire validée, diffusée à tous |
| `BOMB_PLACED` | `{ bombId, playerId, col, row }` | Diffuse la pose d'une bombe sur la grille |
| `BOMB_EXPLODED` | `{ bombId, affectedCells, destroyedBricks, eliminatedPlayers, scores }` | Résultat de l'explosion, briques détruites et éliminations |
| `BONUS_SPAWNED` | `{ bonusId, kind: 'bomb'\|'range', col, row }` | Une brique détruite a laissé un bonus |
| `BONUS_COLLECTED` | `{ bonusId, playerId }` | Un joueur a ramassé un bonus : une bombe de plus, ou une case de portée de plus |
| `GAME_OVER` | `{ winnerId, scores }` | Fin de partie décidée par le serveur ; `winnerId` vaut `null` en cas d'égalité |
| `JOIN_REJECTED` | `{ reason: 'lobby_full'\|'game_in_progress'\|'room_not_found'\|'server_full' }` | Entrée refusée, envoyé au seul client concerné |

### Tester manuellement avec `wscat`
Dans un terminal séparé :
```bash
npm install -g wscat
wscat -c ws://localhost:3000
```
Puis envoyez :
```json
{"type":"CREATE_ROOM","playerName":"Agent007","visibility":"public"}
```
Le serveur répond immédiatement avec `ROOM_JOINED`, `PLAYER_JOINED`, `LOBBY_STATUS` et `GAME_STATE`.

---

## Qualité & Tests

Le projet applique une politique stricte de tests automatisés et de vérification des types :

```bash
# Lancer les tests sur tous les workspaces
npm test

# Vérification TypeScript sans émission
npm run typecheck

# Compilation de l'ensemble du monorepo
npm run build

# Analyse statique (ESLint) et format (Prettier) de tous les workspaces
npm run lint
npm run format:check
```

---

## Contribution & GitFlow

Le projet suit des règles de contribution et de qualité de code strictes. Merci de consulter le guide complet **[CONTRIBUTING.md](CONTRIBUTING.md)** avant toute intervention.

### Points clés à respecter :
- **`main` et `develop`** : il est **interdit** d'y pousser directement. GitHub ne le bloque pas encore : la règle de protection du dépôt existe, mais elle est désactivée.
- **Nommage des branches** : Créez vos branches depuis `develop` avec un préfixe de type (`feature/*` ou `feat/*`, `fix/*`, `docs/*`, `test/*`, `refactor/*`, `ci/*`, `chore/*`).
- **Commits conventionnels** : Format obligatoire `<type>: <description>` (`feat:`, `fix:`, `chore:`, `refactor:`, `ci:`, `docs:`, `test:`).
- **Processus de Pull Request** :
  1. Toute PR doit cibler la branche **`develop`**.
  2. Elle doit être **approuvée par au moins 2 personnes** (dont au moins un membre du pôle DevOps & Qualité).
  3. L'ensemble des pipelines CI GitHub Actions doivent passer avec succès.
- **Validation locale obligatoire avant soumission** :
  ```bash
  npm run typecheck
  npm test
  npm run build
  npm run lint
  npm run format:check
  ```
- **Releases** : quand `develop` est stable, on crée une branche `release/X.Y.Z`, on ouvre une PR vers `main`, puis on pose un **tag Git** `vX.Y.Z` sur `main`. Le tag publie l'application Windows et l'image du serveur.
