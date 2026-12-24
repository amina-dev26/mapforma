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

- Les six conversions (JSON, XML, YAML) utilisent pour l’instant la méthode manuelle.
- Entre JSON et YAML, les données et les types sont conservés pour les modèles acceptés, sauf `-0`.
- Un passage par XML peut les changer : les nombres et les booléens deviennent des chaînes, `null` devient `""`, un tableau d’un seul élément n’est plus un tableau et un tableau vide hors racine disparaît.
- Un élément `<root>` ou `<item>` ajouté reste dans les données.
- Les commentaires ne sont pas conservés.
- XML et YAML ne sont pris en charge que dans les limites décrites dans la documentation.

Le détail figure dans `docs/modele-intermediaire.md`. Des exemples sont dans `examples/`.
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
