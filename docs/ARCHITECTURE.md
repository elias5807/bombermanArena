# Architecture

Le détail de chaque partie est dans le [README](../README.md) et le [README du client](../client/README.md).

## Vue d'ensemble

Le serveur décide de tout : déplacements, explosions, bonus, fin de partie. Les clients envoient des demandes et affichent ce que le serveur annonce.

```mermaid
flowchart LR
  subgraph PC1["PC du créateur"]
    S["Serveur Node.js<br/>port 3000"]
  end
  N1["Navigateur"] <-->|"page (HTTP)<br/>partie (WebSocket)"| S
  N2["Navigateur<br/>d'un invité"] <-->|"page (HTTP)<br/>partie (WebSocket)"| S
  A["Application Windows<br/>(Tauri)"] <-->|"partie (WebSocket)"| S
```

Le dépôt contient trois paquets npm. `shared` décrit les messages une seule fois : si un message change, le client et le serveur ne compilent plus tant qu'ils ne sont pas adaptés.

```mermaid
flowchart LR
  client["client<br/>affichage"] --> shared["shared<br/>messages du protocole"]
  server["server<br/>règles du jeu"] --> shared
```

## Serveur

```mermaid
flowchart TD
  index["index.ts<br/>démarrage"] --> CM["connectionManager<br/>messages reçus et envoyés"]
  index --> SP["staticPage<br/>page du jeu, /sante"]
  index --> LAN["lanAddress<br/>adresse pour les invités"]
  CM --> RM["roomManager<br/>parties et codes"]
  RM -->|"un moteur par partie"| GE["GameEngine<br/>règles du jeu"]
  GE --> G["grid<br/>carte et collisions"]
  GE --> B["BonusField<br/>bonus posés"]
```

`GameEngine` ne connaît pas le réseau. Il reçoit une fonction d'envoi pour chaque joueur, ce qui permet de tester toutes les règles sans connexion.

## Client

Les couches ne s'appellent pas entre elles : elles publient et écoutent des événements sur un bus. ESLint refuse un import qui contournerait cette règle.

```mermaid
flowchart TD
  WS["network<br/>WebSocket, ou serveur simulé"] <--> BUS(["EventBus"])
  IN["input<br/>clavier"] --> BUS
  BUS --> ST["state<br/>joueurs, issue de la partie"]
  ST -->|"state:gameOver"| BUS
  BUS --> R["render<br/>plateau PixiJS"]
  BUS <--> UI["ui<br/>écrans HTML"]
  ST -.->|"lecture"| UI
```

## Échanges

### Créer et rejoindre une partie

```mermaid
sequenceDiagram
  actor Alice
  participant S as Serveur
  actor Bob
  Alice->>S: CREATE_ROOM (pseudo, privée)
  S-->>Alice: ROOM_JOINED (identifiant, code, lien)
  S-->>Alice: PLAYER_JOINED, LOBBY_STATUS, GAME_STATE
  Note over Alice,Bob: Alice donne le lien à Bob
  Bob->>S: JOIN_LOBBY (pseudo, code)
  alt code faux, partie complète ou en cours
    S-->>Bob: JOIN_REJECTED (raison)
  else accepté
    S-->>Bob: ROOM_JOINED
    S-->>Alice: PLAYER_JOINED, LOBBY_STATUS
    S-->>Bob: PLAYER_JOINED, LOBBY_STATUS, GAME_STATE
  end
  Alice->>S: START_GAME
  S-->>Alice: GAME_STARTED, GAME_STATE
  S-->>Bob: GAME_STARTED, GAME_STATE
```

### Jouer jusqu'à la fin

Chaque réponse part à tous les joueurs de la partie.

```mermaid
sequenceDiagram
  actor J as Joueur
  participant S as Serveur
  participant T as Toute la partie
  J->>S: MOVE (direction)
  Note right of S: mur ou bombe : ignoré
  S-->>T: POSITION_UPDATED
  opt un bonus est sur la case
    S-->>T: BONUS_COLLECTED
  end
  J->>S: PLACE_BOMB
  S-->>T: BOMB_PLACED
  Note right of S: 2,5 secondes
  S-->>T: BOMB_EXPLODED (cases, briques, éliminés)
  alt il reste au moins deux joueurs
    S-->>T: BONUS_SPAWNED (parfois)
  else il en reste un ou aucun
    S-->>T: GAME_OVER (gagnant, scores)
  end
```

### Étapes d'une partie

```mermaid
stateDiagram-v2
  [*] --> lobby : création
  lobby --> playing : lancement à 2 joueurs ou plus
  playing --> over : un survivant au plus
  over --> playing : « Rejouer »
  over --> lobby : tout le monde est parti
  playing --> lobby : tout le monde est parti
```

On peut entrer dans une partie en attente ou finie, jamais dans une partie en cours. Une partie sans joueur est supprimée.

## Écrans

| Connexion | Salon |
|---|---|
| ![Écran de connexion](images/connexion.jpg) | ![Salon d'attente avec le lien d'invitation](images/salon.jpg) |

| Partie | Fin de partie |
|---|---|
| ![Partie en cours, avec un bonus](images/partie.jpg) | ![Résultat et scores](images/fin.jpg) |
