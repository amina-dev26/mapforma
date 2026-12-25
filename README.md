# Mapforma — Data Conversion & Mapping Studio

Application Web locale (Formatrix) de conversion entre XML, JSON et YAML,
avec correspondances modifiables (Smart Mapping) et contrôle qualité.

Projet de Master Informatique — module Échange de données et interopérabilité.

## Fonctionnalités

- Six conversions, par une méthode manuelle (`manual`) ou par bibliothèques (`library`)
- Détection automatique du format source
- Smart Mapping Assistant : détection, modification et application des correspondances
- Validation XML avec un schéma XSD
- Contrôle qualité : différences, pertes et vérification aller-retour
- Importation et exportation de fichiers
- Historique des 50 dernières conversions

## Prérequis

- Node.js 26 ou plus

## Installation et lancement

Sous Windows (PowerShell) :

```powershell
npm.cmd install
npm.cmd start
```

Ouvrir ensuite `http://127.0.0.1:3000`. Le serveur n'écoute que sur la machine locale.

Tests :

```powershell
npm.cmd test
```

## Utilisation

1. Coller un document ou importer un fichier `.json`, `.xml`, `.yaml` ou `.yml` (20 Mo maximum).
2. Choisir le format cible et la méthode, puis cliquer sur **Convertir**.
3. Au besoin, modifier les correspondances, puis cliquer sur **Appliquer les correspondances**.
4. Consulter le résultat et le rapport, puis cliquer sur **Exporter**.

La détection automatique reconnaît un document commençant par `<` comme XML, puis essaie JSON, puis YAML.
Le format source peut aussi être choisi manuellement.

## Smart Mapping Assistant

Une règle est proposée pour chaque champ, avec son type et une explication.

| Action | Effet | Retour possible |
|---|---|---|
| Conserver | Garde le champ, éventuellement renommé | Oui |
| Convertir | Change le type en nombre, booléen ou chaîne | Si le type d'origine est unique et connu |
| Mettre en liste | Place la valeur dans une liste | Non |
| Exclure | Retire le champ et son contenu | Non |

- Une conversion qui changerait la valeur est refusée (ex. `"007"` en nombre).
- Seul le dernier nom d'un champ peut changer ; les déplacements de branche ne sont pas pris en charge.
- `#text` et `#mixed` ne se renomment pas, et aucune règle n'est proposée à l'intérieur du contenu mixte.
- Deux champs ne peuvent pas aboutir au même nom.
- Une liste partage une seule règle pour tous ses éléments.
- Modifier le texte source, le format source ou le format cible réinitialise les correspondances.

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

## Limites des conversions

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
- Une clé qui n'est pas un nom XML valide (ex. `a b`) fait échouer la conversion, sauf si elle est renommée.
- Les commentaires et instructions de traitement sont ignorés, les sections CDATA lues comme du texte.
- L'ordre entre éléments répétés et autres éléments peut être perdu (hors contenu mixte).
- Les préfixes et déclarations `xmlns` sont conservés, sans résolution des URI. Un préfixe non déclaré est refusé.
- Les DTD et les entités personnalisées sont refusées.

### YAML

- Les deux méthodes refusent les documents multiples et les clés en double.
- La méthode manual refuse aussi les ancres, alias, étiquettes, clés de fusion `<<`, blocs `|` et `>`, valeurs sur plusieurs lignes et collections en ligne (sauf `[]` et `{}`).
- La méthode library accepte ces constructions. Les alias sont développés, et `<<` reste une clé ordinaire.
- Les commentaires sont perdus ; les deux méthodes le signalent.

## Contrôle qualité

Après chaque conversion, l'application affiche :

- les notices de lecture et de conversion (ex. ajout de `root`) ;
- les différences entre les données à écrire et celles relues dans le résultat (type, valeur, élément absent, élément ajouté ou ordre) ;
- sans correspondances appliquées, la vérification aller-retour vers le format d'origine ;
- avec correspondances appliquées, la liste des règles irréversibles.

Limites : une perte survenue à la lecture de la source n'apparaît que si une notice la signale. La différence entre `-0` et `0` n'est pas détectée.

## Validation XSD

Choisir un fichier `.xsd`, puis cliquer sur **Valider le XML**. Le XML validé est le résultat s'il est en XML, sinon le document source.

La validation utilise `libxml2-wasm` et suit la norme XSD 1.0 (XSD 1.1 non pris en charge).
Les DTD sont refusées. Les fichiers externes référencés par `xsd:include` ou
`xsd:import` ne sont pas chargés.

## Historique

L'historique est conservé dans le navigateur (`localStorage`), avec la date, les formats, la méthode et le document source.
Un clic restaure la source et les réglages, sans les correspondances. Les documents de plus de 50 000 caractères
ne sont pas conservés et leur entrée ne peut pas être restaurée.

## Documentation

- Modèle intermédiaire : `docs/modele-intermediaire.md`
- Exemples : `examples/`