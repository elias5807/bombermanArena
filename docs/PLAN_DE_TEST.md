# Plan de test

## Tests automatisés

La CI les lance sur chaque PR, puis de nouveau après la fusion dans `develop` ou `main`.

| Domaine | Ce qui est vérifié | Fichier |
|---|---|---|
| Déplacements | Murs, bombes, délai minimal entre deux déplacements | `server/tests/GameEngine.test.ts` |
| Bombes | Limite par joueur, durée de la mèche, remise à zéro entre deux parties | `server/tests/GameEngine.test.ts` |
| Phases de la partie | Lancement à 2 joueurs minimum, refus d'entrer en cours de partie ou à plus de 4, relance | `server/tests/GameEngine.test.ts` |
| Fin de partie | Victoire, égalité, départ d'un joueur, scores, résultat figé | `server/tests/GameEngine.test.ts` |
| Explosions | Portée, murs, briques, éliminations, score | `server/tests/GameEngine.test.ts` |
| Réseau (intégration WebSocket) | Messages invalides ou trop gros, salon, identité des joueurs | `server/tests/connectionManager.test.ts` |
| Démarrage | Le serveur écoute sur son port | `server/tests/server_starts.test.ts` |
| Client | Écrans, clavier, rendu, réseau | `client/tests/` |
| Protocole | Format des messages partagés | `shared/tests/Protocol.test.ts` |

Lancer tous les tests depuis la racine :

```bash
npm ci
npm run build --workspaces
npm test --workspaces
```

## Tests manuels

À refaire avant chaque version. Noter la date, la version et le nom du testeur.

| N° | Étapes | Résultat attendu | Résultat |
|---|---|---|---|
| M1 | Cloner le projet, lancer `start.bat` | Le serveur démarre et le client s'ouvre | À faire |
| M2 | Lancer `docker compose up --build`, connecter un client | Le client rejoint le salon | OK (A) |
| M3 | Connecter 2 joueurs, lancer la partie | Les deux voient la même carte | OK (A) |
| M4 | Garder une flèche enfoncée | Le personnage avance sans à-coups | OK (A) |
| M5 | Poser une bombe, puis une autre avant l'explosion | La seconde est refusée | OK (A) |
| M6 | Fermer un client en pleine partie | L'autre joueur gagne la partie | OK (A) |
| M7 | Ouvrir l'exécutable Windows et jouer une partie | Polices, images et connexion fonctionnent | OK (B) |
| M8 | Finir une partie, puis cliquer sur « Rejouer » | Le vainqueur et les scores s'affichent, puis une nouvelle partie démarre | OK (A) |
| M9 | Rejoindre pendant une partie | Un message explique le refus sur l'écran de connexion | OK (A) |
| M10 | Quitter une partie, revenir à la connexion, redimensionner la fenêtre, rejouer | La carte est entière et centrée | OK (B) |

Campagne du 24/12/2026, avec des clients pilotés par script :

- **A** : `develop` à `791ef2d`, serveur Docker, jusqu'à 4 clients dans un navigateur.
- **B** : interface Bombergréviste (`c91ffb8`). M7 : exécutable en 800x600 contre un joueur automatique.
  M10 : navigateur, en mode hors ligne, sur `e9cb54a`.

## Pas encore couvert

- Bonus : non développés.
- Taux de couverture : non mesuré.
