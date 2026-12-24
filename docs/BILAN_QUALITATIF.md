# Bilan qualitatif

> **Brouillon.** Les faits viennent de l'historique du dépôt au 24/12/2026. Les passages « À compléter » demandent l'avis de l'équipe.

## Ce qui a bien marché

- **Le serveur décide de tout.** Le client n'affiche que ce que le serveur confirme, donc un client modifié ne peut pas tricher sur ses déplacements ou ses bombes.
- **Un seul contrat pour les messages.** Le paquet `shared` décrit le protocole. Si un message change, le client et le serveur ne compilent plus tant qu'ils ne sont pas adaptés.
- **Un client découplé.** Le bus d'événements a permis de développer l'affichage avec un serveur simulé, sans attendre le vrai. ESLint vérifie que les couches restent séparées.
- **Des tests utiles.** Plus de 600 tests automatisés, et plus de 90 % des lignes couvertes des deux côtés.

## Ce qui a posé problème

| Ce qui s'est passé | Pourquoi | Ce qu'on a changé |
|---|---|---|
| Le 13/11, dix PR sont fusionnées le même jour. La CI est verte, mais le client ne marche plus (réparé par la PR #51). | La CI ne vérifiait que le serveur. | La CI vérifie aussi le client : style, types, tests et compilation. |
| Un message invalide pouvait arrêter le serveur pour tout le monde (#57). | Les erreurs de connexion n'étaient pas écoutées. | Correction, et tests avec des messages invalides ou trop gros. |
| Un pseudo contenant du HTML s'exécutait chez les autres joueurs (#43). | Les pseudos étaient insérés comme du HTML. | Ils sont insérés comme du texte, et un test le vérifie. |
| Le test de démarrage du serveur passait sans exécuter notre code. | Il testait la bibliothèque, pas `index.ts`. | Il lance le vrai serveur, et il a trouvé un bug dès le premier essai (#73). |
| L'image Docker contenait le client, ce que le sujet interdit. | On voulait une seule adresse pour jouer. | L'image ne contient plus que le serveur (#66). |

## Ce qu'on n'a pas réussi

- **Les revues de code.** La règle demande deux approbations par PR. Sur les 61 PR fusionnées, deux seulement ont une approbation enregistrée sur GitHub.
- **La protection des branches.** La règle existe sur le dépôt, mais elle est restée désactivée.
- **SonarQube.** L'analyse n'est pas en place. ESLint et la mesure de couverture en remplacent une partie.
- **Le rythme.** La mesure de couverture et la création automatique de l'exécutable sont arrivées à la fin, alors qu'elles auraient aidé dès le début.

## Ce qu'on ferait autrement

- Vérifier le client **et** le serveur dans la CI dès la première semaine.
- Activer la protection des branches avant la première PR, pour que la règle ne dépende pas de notre discipline.
- Fusionner les PR au fur et à mesure, plutôt que dix le même jour.

## À compléter par l'équipe

- **Organisation** : comment les pôles ont travaillé ensemble, et comment la répartition a évolué.
- **Revues** : pourquoi elles n'ont pas eu lieu sur GitHub (faites à l'oral ? manque de temps ?).
- **Ce que chacun a appris**, en une ou deux phrases par personne.
