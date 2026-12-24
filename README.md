# Mapforma — Data Conversion & Mapping Studio

Application Web locale de conversion entre XML, JSON et YAML,
avec correspondances modifiables (Smart Mapping) et contrôle qualité.

Projet de Master Informatique — en cours de développement.

## Fonctionnalités prévues

- Six conversions, par une méthode manuelle et par bibliothèques
- Smart Mapping Assistant
- Validation XSD, vérification aller-retour et détection des pertes

## Prérequis

- Node.js 26 ou plus

## Limites des conversions

- Les six conversions sont possibles avec les méthodes manual et library.
- Profondeur maximale : 100 niveaux. Les nombres non finis (NaN, Infinity) sont refusés.
- Entre JSON et YAML, les données et les types sont conservés pour les modèles acceptés, sauf `-0`.

### JSON

- Une clé en double ne garde que sa dernière valeur.
- Les entiers au-delà de 9007199254740991 perdent en précision.
- `1.0` devient `1`.

Ces pertes surviennent à la lecture ou à l'écriture, sans notice.

### XML

- Les nombres et les booléens deviennent des chaînes, `null` devient `""`.
- Un tableau d'un seul élément n'est plus un tableau ; un tableau vide hors racine disparaît.
- Un élément `<root>` ou `<item>` ajouté reste dans les données.
- Une clé qui n'est pas un nom XML valide (ex. `a b`) fait échouer la conversion.
- Les commentaires et instructions de traitement sont ignorés, les sections CDATA lues comme du texte.
- L'ordre entre éléments répétés et autres éléments peut être perdu (hors contenu mixte).
- Les préfixes et déclarations `xmlns` sont conservés, sans résolution des URI. Un préfixe non déclaré n'est pas détecté actuellement.
- Les DTD et les entités personnalisées sont refusées.

### YAML

- Les deux méthodes refusent les documents multiples et les clés en double.
- La méthode manual refuse aussi les ancres, alias, étiquettes, clés de fusion `<<`, blocs `|` et `>`, valeurs sur plusieurs lignes et collections en ligne (sauf `[]` et `{}`).
- La méthode library accepte ces constructions. Les alias sont développés, et `<<` reste une clé ordinaire.
- Les commentaires sont perdus. Seule la méthode manual le signale.

Le détail du modèle figure dans `docs/modele-intermediaire.md`. Des exemples sont dans `examples/`.
## Méthodes de conversion : manual et library

Le format JSON utilise le même adaptateur pour les deux méthodes.

### XML : différences de lecture

| Entrée | manual | library |
|---|---|---|
| `<constructor/>` | accepté | refusé |
| `<a constructor="1"/>` | accepté | refusé |
| `<__proto__/>` | accepté | refusé |

La méthode library n'accepte donc pas certains noms réservés en JavaScript. Pour un document qui les utilise, choisir la méthode manual.

Les deux méthodes refusent les DTD, les entités non définies, les balises mal fermées, les racines multiples, les attributs en double et les déclarations XML invalides testées.

### YAML : différences de lecture

| Entrée | manual | library |
|---|---|---|
| `a: True` | refusé | booléen `true` |
| `a: NULL` | refusé | `null` |
| `a: +5`, `a: .5` | refusé | nombres `5` et `0.5` |
| `a: 0x1F`, `a: 0o17` | refusé | nombres `31` et `15` |
| `<<: x` | refusé | clé ordinaire `"<<"` |
| `a: 007` | chaîne `"007"` | nombre `7` |

Avec `007`, aucune erreur n'est signalée, mais les données diffèrent. Mettre la valeur entre guillemets (`"007"`) pour la conserver comme texte.

Sur les valeurs YAML testées, chaque méthode relit correctement le YAML généré par l'autre.
## Validation XSD

La validation utilise `libxml2-wasm` et suit la norme XSD 1.0 (XSD 1.1 non pris en charge).
Les DTD sont refusées. Les fichiers externes référencés par `xsd:include` ou
`xsd:import` ne sont pas chargés.

## Contrôle qualité

Le contrôle est lancé à part de la conversion. Il produit :

- **Comparaison sémantique** : les données lues dans la source sont comparées à celles relues dans le résultat.
- **Aller-retour** : le résultat est reconverti vers le format d'origine, puis comparé à la source.
- **Notices**, avec leur origine : `source`, `résultat` ou `conversion` (ajout de `root`).

Chaque différence indique un chemin (ex. `$.a.n`) et sa nature : type, valeur, élément absent, élément ajouté ou ordre.

Limite : une perte survenue à la lecture de la source n'apparaît que si une notice la signale. La différence entre `-0` et `0` n'est pas détectée.
