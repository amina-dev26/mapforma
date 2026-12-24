# Modèle intermédiaire

Toute conversion passe par ce modèle : objets, tableaux, chaînes, nombres, booléens et `null`.
`parse()` renvoie un `ParsedDocument` : `{ model, notices }`.

## Conventions XML

- `@nom` : attribut.
- `#text` : texte d’un élément.
- Tableau : éléments répétés.
- `#mixed` : tableau ordonné de chaînes et d’objets représentant un seul élément.
- Préfixes et déclarations `xmlns` conservés, URI non résolues.

## Règles JSON vers XML (prévues, étapes 6.2 et 6.3)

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

`ManualXmlAdapter.parse()` renvoie `{ model, notices }`. Le générateur est prévu à l’étape 6.3.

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
