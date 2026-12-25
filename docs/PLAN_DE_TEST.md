# Plan de test

## Stratégie

Le serveur décide de tout, donc c'est lui qu'on teste le plus. Chaque niveau vérifie ce que le précédent ne peut pas voir :

1. **Tests unitaires** : les règles du jeu et chaque module du client, seuls. Le temps et le hasard sont fixés, donc un test donne toujours le même résultat.
2. **Tests d'intégration** : de vrais clients WebSocket parlent au vrai serveur. Côté client, une partie complète est rejouée sur la vraie page, sans serveur.
3. **Partie simulée** : le scénario hors ligne du client est vérifié par un arbitre qui applique les règles du serveur. Il ne peut donc pas raconter une partie impossible.
4. **Tests manuels** : ce qu'un test automatique voit mal, comme l'affichage, l'exécutable Windows, Docker et le jeu entre deux PC.

Quand un bug est trouvé, on ajoute avec la correction un test qui l'aurait vu.

La CI bloque une PR si un test échoue ou si la couverture passe sous un seuil.

| | Lignes | Branches | Seuil (lignes / branches) |
|---|---|---|---|
| Serveur | 98,7 % | 92,7 % | 90 % / 80 % |
| Client | 99,7 % | 96,0 % | 95 % / 90 % |

Mesure du 24/12/2026 avec `npm run test:coverage`. Le rapport détaillé est dans `server/coverage/` et `client/coverage/`.

## Tests automatisés

La CI les lance sur chaque PR, puis de nouveau après la fusion dans `develop` ou `main`.

| Domaine | Ce qui est vérifié | Fichier |
|---|---|---|
| Déplacements | Murs, bombes, délai minimal entre deux déplacements | `server/tests/GameEngine.test.ts` |
| Bombes | Limite par joueur, durée de la mèche, remise à zéro entre deux parties | `server/tests/GameEngine.test.ts` |
| Phases de la partie | Lancement à 2 joueurs minimum, refus d'entrer en cours de partie ou à plus de 4, relance | `server/tests/GameEngine.test.ts` |
| Fin de partie | Victoire, égalité, départ d'un joueur, scores, résultat figé | `server/tests/GameEngine.test.ts` |
| Explosions | Portée, murs, briques, éliminations, score, réaction en chaîne | `server/tests/GameEngine.test.ts` |
| Bonus | Tirage, ramassage, effets, maximum, remise à zéro entre deux parties | `server/tests/GameEngine.test.ts` |
| Carte | Murs, piliers, coins de départ dégagés | `server/tests/grid.test.ts` |
| Réseau (intégration WebSocket) | Messages invalides ou trop gros, salon, identité des joueurs | `server/tests/connectionManager.test.ts` |
| Parties publiques et privées | Code, liste, refus, séparation entre parties, client disparu | `server/tests/connectionManager.test.ts` |
| Page du jeu | Fichiers servis, chemins refusés, `/sante` | `server/tests/staticPage.test.ts` |
| Lien d'invitation | Choix de l'adresse réseau du PC | `server/tests/lanAddress.test.ts` |
| Démarrage | `index.ts` : port, adresses affichées, lien d'invitation, page absente, port déjà pris | `server/tests/server_starts.test.ts` |
| Client | Écrans, clavier, rendu, réseau | `client/tests/` |
| Protocole | Format des messages partagés | `shared/tests/Protocol.test.ts` |

Lancer tous les tests depuis la racine :

```bash
npm ci
npm run build --workspace=@bomberman-area/shared
npm test
```

## Tests manuels

À refaire avant chaque version. Noter la date, la version et le nom du testeur.

| N° | Étapes | Résultat attendu | Résultat |
|---|---|---|---|
| M1 | Cloner le projet, lancer `start.bat` | Le serveur démarre et le jeu s'ouvre sur `http://localhost:3000` | OK (D) |
| M2 | Lancer `docker compose up --build`, connecter un client | Le client rejoint une partie | OK (A) |
| M3 | Connecter 2 joueurs, lancer la partie | Les deux voient la même carte | OK (A) |
| M4 | Garder une flèche enfoncée | Le personnage avance sans à-coups | OK (A) |
| M5 | Poser une bombe, puis une autre avant l'explosion | La seconde est refusée | OK (A) |
| M6 | Fermer un client en pleine partie | L'autre joueur gagne la partie | OK (A) |
| M7 | Ouvrir l'exécutable Windows et jouer une partie | Polices, images et connexion fonctionnent | OK (B) |
| M8 | Finir une partie, puis cliquer sur « Rejouer » | Le vainqueur et les scores s'affichent, puis une nouvelle partie démarre | OK (A) |
| M9 | Rejoindre pendant une partie | Un message explique le refus sur l'écran de connexion | OK (A) |
| M10 | Quitter une partie, revenir à la connexion, redimensionner la fenêtre, rejouer | La carte est entière et centrée | OK (B) |
| M11 | Héberger une partie publique, la rejoindre depuis la liste, la lancer | Les deux joueurs sont dans la même partie | OK (C) |
| M12 | Héberger une partie privée, la rejoindre avec son code | Elle n'est pas dans la liste, et le code permet d'entrer | OK (C) |
| M13 | Entrer un code faux | Un message le dit, sans quitter l'écran | OK (C) |
| M14 | Ouvrir le lien d'invitation depuis un autre PC du même réseau | Le jeu s'ouvre sur la partie, il ne reste que le pseudo à donner | À faire |
| M15 | Détruire des briques, marcher sur un bonus | Le bonus apparaît, disparaît une fois ramassé, puis on pose plus de bombes ou elles portent plus loin | OK (D) |
| M16 | Ouvrir l'exécutable Windows, donner l'adresse du serveur, le fermer et le rouvrir | Le jeu rejoint ce serveur, et retient son adresse | OK (D) |
| M17 | Lancer le serveur alors qu'il tourne déjà | Un message dit que le port est déjà utilisé | OK (D) |

Campagne du 24/12/2026, avec des clients pilotés par script :

- **A** : `develop` à `791ef2d`, serveur Docker, jusqu'à 4 clients dans un navigateur.
- **B** : interface Bombergréviste (`c91ffb8`). M7 : exécutable en 800x600 contre un joueur automatique.
  M10 : navigateur, en mode hors ligne, sur `e9cb54a`.
- **C** : parties publiques et privées. M11 et M13 : deux onglets sur un même PC. M12 : clients
  pilotés par script, par l'adresse réseau du PC et avec l'image Docker.
- **D** : chaque test sur la branche de sa PR. M1 (#78) : clone neuf, sans l'ouverture automatique
  du navigateur. M15 (#72) : navigateur, contre un joueur automatique. M16 (#68) : serveur joint par
  l'adresse réseau du même PC. M17 (#73). Les PR #66 à #79 ont ensuite été fusionnées ensemble en
  local : tests automatisés, couverture et parties jouées par script sur l'image Docker.

## Pas encore couvert

- M14, le jeu entre deux PC : il demande deux machines sur le même réseau.
- Beaucoup de parties en même temps : le serveur en accepte 50, mais aucun test de charge ne le vérifie.
