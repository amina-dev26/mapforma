# Mapforma — Diagrammes UML

## 1. Cas d'utilisation

```mermaid
flowchart LR
    U([Utilisateur])
    subgraph Formatrix
        A([Importer un document])
        B([Convertir])
        C([Détecter le format])
        D([Modifier les correspondances])
        E([Valider avec un XSD])
        F([Exporter le résultat])
        G([Consulter l'historique])
    end
    U --- A
    U --- B
    U --- D
    U --- E
    U --- F
    U --- G
    B -. "«extend»" .-> C
    D -. "«extend»" .-> B
```

## 2. Classes et modules

```mermaid
classDiagram
    class AdapterFactory {
        +get(format, method) Adapter
    }
    class Adapter {
        <<interface>>
        +parse(text) ParsedDocument
        +serialize(model) string
    }
    class ParsedDocument {
        +model
        +notices
    }
    class ConversionService {
        <<module>>
        +convert(request)
    }
    class MappingEngine {
        <<module>>
        +detect(model, source, target)
        +apply(model, rules)
        +invert(rules)
    }
    class QualityChecker {
        <<module>>
        +checkQuality(text, source, target, method)
        +compareModels(before, after)
    }
    class FormatDetector {
        <<module>>
        +detectFormat(text, method)
    }
    class XsdValidator {
        <<module>>
        +validateXsd(xml, xsd)
    }
    class Server {
        <<Express>>
        POST /api/convert
        POST /api/validate-xsd
    }
    Adapter <|.. JsonAdapter
    Adapter <|.. ManualXmlAdapter
    Adapter <|.. ManualYamlAdapter
    Adapter <|.. LibraryXmlAdapter
    Adapter <|.. LibraryYamlAdapter
    AdapterFactory ..> Adapter : crée
    Adapter ..> ParsedDocument
    Server ..> ConversionService
    Server ..> FormatDetector
    Server ..> XsdValidator
    ConversionService ..> AdapterFactory
    ConversionService ..> MappingEngine
    ConversionService ..> QualityChecker
    QualityChecker ..> AdapterFactory
    FormatDetector ..> AdapterFactory
    XsdValidator ..> ManualXmlAdapter
```

## 3. Séquence d'une conversion

```mermaid
sequenceDiagram
    actor U as Utilisateur
    participant I as Interface
    participant S as Serveur
    participant C as ConversionService
    participant M as MappingEngine
    participant A as Adaptateurs
    U->>I: Convertir
    I->>S: POST /api/convert
    opt format source automatique
        S->>S: detectFormat()
    end
    S->>C: convert()
    C->>A: parse(source)
    alt règles fournies
        C->>M: apply(model, rules)
    end
    C->>A: serialize(model)
    C->>A: parse(résultat)
    alt sans règles
        C->>M: detect()
    else avec règles
        C->>M: invert(rules)
    end
    C-->>S: résultat, règles, différences, pertes
    S-->>I: réponse JSON
    I-->>U: résultat et rapport
```
