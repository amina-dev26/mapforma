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
