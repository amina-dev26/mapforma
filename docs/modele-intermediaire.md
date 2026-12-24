# Modèle intermédiaire

Toute conversion passe par ce modèle : objets, tableaux, chaînes, nombres, booléens et `null`.
`parse()` renvoie un `ParsedDocument` : `{ model, notices }`.

## Conventions XML

- `@nom` : attribut.
- `#text` : texte d’un élément.
- Tableau : éléments répétés.
- `#mixed` : tableau ordonné de chaînes et d’objets représentant un seul élément.
- Préfixes et déclarations `xmlns` conservés, URI non résolues.

## Règles JSON vers XML 

| Cas | JSON | XML |
|---|---|---|
| Objet à une clé | `{"user":{"name":"Amina"}}` | `<user><name>Amina</name></user>` |
| Objet à plusieurs clés | `{"a":1,"b":true}` | `<root><a>1</a><b>true</b></root>` |
| Une clé, valeur tableau | `{"user":["A","B"]}` | `<root><user>A</user><user>B</user></root>` |
| Tableau à la racine | `[1,2]` | `<root><item>1</item><item>2</item></root>` |
| Valeur simple | `25` | `<root>25</root>` |
| `null`, `{}` ou `[]` | `null` | `<root/>` |
| Attribut et texte | `{"p":{"@id":1,"#text":"Oui"}}` | `<p id="1">Oui</p>` |
| Contenu mixte | `{"p":{"#mixed":["Salut ",{"b":"A"}," !"]}}` | `<p>Salut <b>A</b> !</p>` |

- La clé unique devient la racine seulement si c’est un nom XML valide, sans `@` ni `#`, et si sa valeur n’est pas un tableau.
- Un tableau imbriqué directement dans un tableau utilise `<item>`.
- Les valeurs lues en XML restent des chaînes.
- `<root>` est conservé au retour.
- `null` produit un élément vide : perte à signaler.
- Une propriété valant `[]` hors racine ne produit rien : perte à signaler.
- Une clé impossible en XML est refusée.
- `@nom` et `#text` n’acceptent qu’une valeur simple ; `@nom: null` est refusé.
- `#text` ne se combine pas avec des éléments enfants.
- `#mixed` accepte des attributs, mais ni `#text` ni enfants hors du tableau.

## JsonAdapter

- Commun aux méthodes manuelle et par bibliothèques.
- BOM retiré à l’analyse.
- Objets sans prototype : `__proto__`, `constructor` et `prototype` sont de simples données. Les modules suivants doivent respecter cette règle.
- 100 niveaux d’objets et de tableaux au maximum.
- Nombres non finis refusés par `parse()` et `serialize()`.
- `serialize()` refuse aussi `undefined`, les fonctions, les dates et les cases vides.

## Limites JSON

- Clé en double : seule la dernière valeur est conservée, sans avertissement.
- Grands nombres : précision possiblement perdue.
- `-0` est écrit `0`.
- Les clés numériques sont réordonnées par JavaScript.

## FormatError

Erreur commune à tous les adaptateurs. L’API (à venir) répondra 400 pour `parse` et 422 pour `serialize`.
Elle est distincte de `ValidationError` (validation XSD).

```plantuml
@startuml
class Error
class FormatError {
  format : JSON | XML | YAML
  operation : parse | serialize
  message : string
}
Error <|-- FormatError
FormatAdapter ..> FormatError : lève
@enduml
```

## Analyseur XML manuel

`ManualXmlAdapter.parse()` renvoie `{ model, notices }`. Le générateur est décrit ci-dessous.

| Construction | Comportement |
|---|---|
| Déclaration XML | Acceptée, non conservée ; `encoding` n’est pas interprété |
| Commentaires | Ignorés, avec une notice |
| Instructions de traitement | Ignorées, avec une notice |
| CDATA | Lu comme du texte, avec une notice |
| Entités | Les cinq standards et les références numériques ; les autres sont refusées |
| DOCTYPE et DTD | Refusés (protection XXE) |
| Élément vide | Chaîne vide `""` |
| Fins de ligne | Converties en `\n` |
| Profondeur | 100 niveaux du modèle au maximum |
| Erreurs | `FormatError`, avec ligne et colonne pour les erreurs de syntaxe |

### Limites

- Les valeurs restent des chaînes.
- Un `null` écrit en `<a/>` sera relu `""`.
- Les blancs entre éléments sont traités comme de l’indentation s’il n’y a aucun autre texte. Ainsi, l’espace dans `<p><b>A</b> <i>B</i></p>` est perdu, sans notice.
- L’attribut `xml:space` n’est pas interprété.
- Des éléments répétés non contigus sont regroupés : leur ordre est perdu, avec une notice.
- Les préfixes d’espaces de noms non déclarés ne sont pas détectés.

## Générateur XML manuel

`ManualXmlAdapter.serialize(model)` renvoie un document XML ou lève une `FormatError`.

- En-tête `<?xml version="1.0" encoding="UTF-8"?>`, indentation de 2 espaces.
- Aucune indentation ajoutée dans le contenu mixte.
- Caractères spéciaux échappés ; retours à la ligne et tabulations des attributs écrits en références.
- Chaîne vide ou `null` : élément vide.
- Dans `#mixed`, les blancs seuls sont écrits avec une référence, et la chaîne vide avec `<![CDATA[]]>`.
- Noms, caractères et combinaisons interdits : refusés.
- Types, nombres et profondeur : mêmes règles que `JsonAdapter`.
- Le document généré est relu avant d’être renvoyé : un XML illisible par l’analyseur est refusé.

### Aller-retour

Un modèle issu de l’analyseur XML est retrouvé à l’identique (testé sur des exemples).
Un modèle issu de JSON peut changer :

- les nombres et les booléens reviennent en chaînes ;
- `null` revient en `""` ;
- un tableau d’un seul élément n’est plus un tableau ;
- une propriété valant `[]` disparaît ;
- `<root>` et `<item>` ajoutés restent dans le modèle ;
- dans `#mixed`, les chaînes voisines sont fusionnées ;
- un `#mixed` sans élément revient en texte, et un `#mixed` sans texte en éléments ordinaires ;
- `#text` vide disparaît, et `#text` sans attribut revient en simple chaîne.


## Analyseur YAML manuel

`ManualYamlAdapter.parse()` renvoie `{ model, notices }` pour un sous-ensemble de YAML. Le générateur est décrit ci-dessous.

### Accepté

- Objets et listes en blocs, indentés avec des espaces, y compris les listes d’objets.
- `[]` et `{}` vides.
- Chaînes simples, `'...'` et `"..."`, sur une seule ligne.
- `true`, `false`, `null`, `~` et valeur absente.
- Nombres décimaux (`25`, `-3.5`, `1e3`).
- `001`, `yes`, `on` et les dates restent des chaînes.
- Un seul document, avec `---` facultatif au début.
- Commentaires ignorés, avec une notice.

### Refusé (`FormatError`)

- Autres collections en ligne, ancres, alias, étiquettes, directives.
- Blocs littéraux et repliés, clé de fusion `<<`.
- Tabulations en indentation, clés en double, document vide.
- `.inf`, `.nan` et les nombres non finis.
- Valeurs ambiguës comme `True`, `NULL`, `0x1A`, `+5` ou `.5` : les mettre entre guillemets.
- Plus de 100 niveaux d’objets et de listes.

### Limites

- Les clés sont toujours des chaînes.
- La précision des grands nombres peut être perdue.
- Les clés numériques sont réordonnées par JavaScript.
- Certaines valeurs diffèrent d’autres lecteurs : `001` reste une chaîne ici, alors que `js-yaml` le lit comme un nombre.

## Générateur YAML manuel

`ManualYamlAdapter.serialize(model)` renvoie un document YAML ou lève une `FormatError`.

- Objets et listes en blocs, indentation de 2 espaces, sans `---`.
- Objet et tableau vides écrits `{}` et `[]`.
- `null`, booléens et nombres écrits tels quels ; `-0` devient `0`.
- Sans guillemets : uniquement les chaînes sans risque, commençant par une lettre ou `_`.
- Toutes les autres chaînes, dont `true`, `yes`, `001` et les dates, sont entre guillemets doubles, avec échappements.
- Les clés suivent les mêmes règles que les chaînes.
- Types, nombres et profondeur : mêmes règles que `JsonAdapter`. Les surrogates isolés sont refusés.
- Le document produit est relu et comparé au modèle avant d’être renvoyé.

### Aller-retour

Un modèle accepté, écrit en YAML puis relu, conserve ses données et ses types, sauf `-0` (testé sur des exemples).
