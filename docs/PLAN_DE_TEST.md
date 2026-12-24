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
| M2 | Lancer `docker compose up --build`, connecter un client | Le client rejoint le salon | À faire |
| M3 | Connecter 2 joueurs, lancer la partie | Les deux voient la même carte | À faire |
| M4 | Garder une flèche enfoncée | Le personnage avance sans à-coups | À faire |
| M5 | Poser une bombe, puis une autre avant l'explosion | La seconde est refusée | À faire |
| M6 | Fermer un client en pleine partie | L'autre joueur gagne la partie | À faire |
| M7 | Ouvrir l'exécutable Windows et jouer une partie | Polices, images et connexion fonctionnent | À faire |
| M8 | Finir une partie, puis cliquer sur « Rejouer » | Le vainqueur et les scores s'affichent, puis une nouvelle partie démarre | À faire |
| M9 | Rejoindre pendant une partie | Un message explique le refus sur l'écran de connexion | À faire |

## Pas encore couvert

- Bonus : non développés.
- Taux de couverture : non mesuré.
