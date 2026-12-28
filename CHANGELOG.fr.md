# Changelog

Cette page est la traduction de CHANGELOG.md, qui reste la source.

Une version par changement que l’on peut remarquer, la plus récente en premier. Une nouveauté augmente la version mineure (0.x.0), une correction la version de correctif (0.x.y). La documentation, la CI et les autres changements internes n’ont pas de version. La version en haut est celle de `package.json` ; l’application l’affiche en bas du menu Réglages, où elle ouvre cette liste sous le nom « Nouveautés ».

Les versions antérieures à 0.20.0 ont été numérotées après coup, à partir de l’historique des commits : `package.json` indiquait 0.1.0 jusque-là.

## 0.23.0 - 2026-12-28

### Minor Changes

- Le panneau Nouveautés affiche les changements dans la langue de l’application : anglais, français ou allemand.

## 0.22.1 - 2026-12-28

### Patch Changes

- Les jeux avec un chrono se mettent en pause et masquent le plateau pendant que le panneau Nouveautés est ouvert.

## 0.22.0 - 2026-12-28

### Minor Changes

- La version ouvre le panneau Nouveautés, avec les changements de chaque version.

## 0.21.0 - 2026-12-27

### Minor Changes

- Nouveau jeu pour tous les sports, Mémoire photo : mémoriser l’ordre des images, puis les remettre dans l’ordre. 20 manches, de 6 à 30 images, et une seule erreur met fin à la partie.

## 0.20.0 - 2026-12-27

### Minor Changes

- La version de l’application s’affiche en bas du menu Réglages.

## 0.19.0 - 2026-12-24

### Minor Changes

- Menu Réglages : le lien vers le Hub est supprimé. (`ba07ed0`)

## 0.18.1 - 2026-12-23

### Patch Changes

- Menu Réglages : l’interrupteur du mode hors ligne reste à côté de son libellé sur téléphone. (`3c2e0c8`)

## 0.18.0 - 2026-12-23

### Minor Changes

- Le site s’installe comme une application, avec un mode hors ligne : chaque jeu fonctionne sans internet. (`e35443c`)

## 0.17.0 - 2026-12-23

### Minor Changes

- Menu Réglages pour la langue et le thème, partagé avec le Hub et ses applications. (`851e1df`)

## 0.16.2 - 2026-12-23

### Patch Changes

- Grille logique : le chrono s’arrête quand la page n’est pas visible. (`734bff6`)

## 0.16.1 - 2026-12-23

### Patch Changes

- Une page restée ouverte après minuit propose le nouveau jeu du jour. (`1f87304`, `8d78332`)

## 0.16.0 - 2026-12-21

### Minor Changes

- Grille logique : des indices à combiner, une liste des équipes de la grille, et une grille NBA 6x5 avec les 30 équipes. (`467ce97`)

## 0.15.0 - 2026-12-21

### Minor Changes

- Les pages vues sont comptées avec Stats. (`cb9432e`)

## 0.14.0 - 2026-12-21

### Minor Changes

- Carte de carrière : les JO affichent le sport dès le début, et le 4e indice est la date de naissance. (`5930c52`)

## 0.13.2 - 2026-12-21

### Patch Changes

- Joueur mystère : la liste des essais ne rend plus la page trop large. (`1baba54`)

## 0.13.1 - 2026-12-21

### Patch Changes

- Grille logique : un indice n’affiche plus où se trouve une équipe pas encore trouvée. (`d43f270`)

## 0.13.0 - 2026-12-21

### Minor Changes

- Les liens partagés affichent un aperçu avec une bannière et une description ; le site a sa propre icône. (`943effa`)

## 0.12.0 - 2026-12-21

### Minor Changes

- Carte de carrière : chaque indice montre l’étoile et le numéro de son étape sur la carte. (`68cbb12`)

## 0.11.0 - 2026-12-21

### Minor Changes

- Les pages de jeu ont un fond aux couleurs de leur sport, sous l’en-tête. (`8d7003f`)

## 0.10.0 - 2026-12-21

### Minor Changes

- Carte de carrière : les indices sont des listes verticales, avec les saisons en étiquettes et une étoile pour chaque club. (`c90f665`)

## 0.9.0 - 2026-12-21

### Minor Changes

- Carte de carrière : double-clic ou double-touche pour zoomer sur un point. (`0bedadd`)

## 0.8.1 - 2026-12-21

### Patch Changes

- Carte de carrière : glisser déplace la carte zoomée au lieu de la sélectionner. (`4874f63`)

## 0.8.0 - 2026-12-21

### Minor Changes

- Carte de carrière : la carte peut être zoomée et déplacée. (`c53e60c`)

## 0.7.1 - 2026-12-21

### Patch Changes

- Grille logique : les indices sur des équipes de la même ligne ou colonne mettent toute la ligne en évidence. (`8bb4483`)

## 0.7.0 - 2026-12-21

### Minor Changes

- Grille logique : une nouvelle grille chaque jour, comme les autres jeux, au lieu de chaque semaine. (`3a240ba`)

## 0.6.0 - 2026-12-21

### Minor Changes

- Nouvelle liste déroulante pour la langue et les listes d’entraînement. (`d709f6d`)

## 0.5.2 - 2026-12-21

### Patch Changes

- Grille logique : les indices de ligne mettent toute la ligne en évidence, et chaque grille a moins d’indices. (`2ded514`)

## 0.5.1 - 2026-12-21

### Patch Changes

- Lequel ? : chaque ligue a sa couleur fixe. (`ef64d09`)

## 0.5.0 - 2026-12-21

### Minor Changes

- Plus ou moins : saisons, postes et clubs sur chaque carte, avec le drapeau avant le pays. (`dd09750`)

## 0.4.0 - 2026-12-21

### Minor Changes

- Carte de carrière : zoom sur les étapes, étoiles plus petites, étiquettes de saisons et drapeaux, et le sport pour les JO. (`aa81c85`)

## 0.3.2 - 2026-12-21

### Patch Changes

- Grille croisée : le chiffre de rareté est retiré des cases, du résumé, du texte partagé et du classement. (`51faf95`)

## 0.3.1 - 2026-12-21

### Patch Changes

- Joueur mystère : noms de joueurs plus simples, une liste d’essais plus étroite et une barre de défilement qui suit le thème. (`f5047aa`)

## 0.3.0 - 2026-12-21

### Minor Changes

- Page d’accueil illustrée avec des onglets par sport, des aperçus des jeux et un bouton pour jouer ensuite. (`02a1e5a`)

## 0.2.0 - 2026-12-19

### Minor Changes

- Grille logique : touchez pour deviner, avec des indices qui s’enchaînent.
- Joueur mystère : essais illimités avec un bouton Abandonner, jusqu’à 3 indices, et des colonnes de titres.
- Complétez la liste : suggestions pendant la saisie.
- LoL Esport : seulement les équipes et les joueurs des grandes ligues (LCK, LPL, LEC, LCS). (`2e9bbcc`)

## 0.1.0 - 2026-12-18

### Minor Changes

- Première version : 8 jeux du jour et d’entraînement pour la NBA, le football, les JO et LoL Esport, en anglais, en français et en allemand. (`6efa447`)
