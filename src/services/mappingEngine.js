
'use strict';

const { isObject, isXmlName } = require('../converters/xmlModel');

const FORMATS = ['json', 'xml', 'yaml'];

function valueType(value) {
    if (value === null) return 'null';
    if (isObject(value)) return 'objet';
    return {
        string: 'chaîne',
        number: 'nombre',
        boolean: 'booléen',
    }[typeof value];
}

// Regroupe les champs par chemin. Les listes sont transparentes.
function collect(value, path, fields) {
    if (Array.isArray(value)) {
        for (const item of value) collect(item, path, fields);
        return;
    }

    if (!isObject(value)) return;

    for (const [key, child] of Object.entries(value)) {
        const childPath = [...path, key];
        const id = JSON.stringify(childPath);

        if (!fields.has(id)) {
            fields.set(id, {
                path: childPath,
                key,
                isList: false,
                shortList: false,
                types: new Set(),
            });
        }

        const field = fields.get(id);

        if (Array.isArray(child)) {
            field.isList = true;
            if (child.length < 2) field.shortList = true;
        }

        for (const item of (Array.isArray(child) ? child.flat(Infinity) : [child])) {
            field.types.add(valueType(item));
        }

        // Le contenu mixte forme un seul bloc.
        if (key !== '#mixed') collect(child, childPath, fields);
    }
}

function ruleType({ key, isList }, sourceFormat) {
    if (key === '#mixed') return 'mixed';
    if (key === '#text') return 'text';
    if (sourceFormat === 'xml' && key.startsWith('@')) return 'attribute';
    return isList ? 'array' : 'element';
}

function explain(field, type, target) {
    const toXml = target === 'xml';
    const name = type === 'attribute' ? field.key.slice(1) : field.key;

    const sentences = [{
        mixed: toXml
            ? 'Contenu mixte, ordre conservé.'
            : 'Contenu mixte conservé dans la liste « #mixed ».',

        text: toXml
            ? 'Texte de l’élément XML.'
            : 'Texte conservé sous la clé « #text ».',

        attribute: toXml
            ? `Écrit comme attribut XML « ${name} ».`
            : `Attribut « ${name} » conservé sous la clé « ${field.key} ».`,

        array: toXml
            ? 'Liste : un élément XML répété par valeur.'
            : 'Liste conservée.',

        element: toXml
            ? 'Écrit comme élément XML.'
            : 'Champ conservé.',
    }[type]];

    if (toXml) {
        if (type !== 'mixed' && type !== 'text' && !isXmlName(name)) {
            sentences.push(`« ${name} » n’est pas un nom XML valide : renommez ce champ.`);
        }

        if (['nombre', 'booléen', 'null'].some((item) => field.types.has(item))) {
            sentences.push('Le type de la valeur sera perdu en XML.');
        }

        if (type === 'array' && field.shortList) {
            sentences.push('Une liste de moins de deux valeurs ne restera pas une liste.');
        }
    }

    return sentences.join(' ');
}

// Propose une règle « conserver » par chemin.
function detect(model, sourceFormat, targetFormat) {
    for (const format of [sourceFormat, targetFormat]) {
        if (!FORMATS.includes(format)) {
            throw new Error(`Format inconnu : ${format}`);
        }
    }

    const fields = new Map();
    collect(model, [], fields);

    return [...fields.values()].map((field) => {
        const type = ruleType(field, sourceFormat);

        return {
            sourcePath: field.path,
            targetPath: [...field.path],
            type,
            valueTypes: [...field.types],
            action: 'keep',
            explanation: explain(field, type, targetFormat) +
                (targetFormat === 'xml' &&
                field.path.length === 1 &&
                isObject(model) &&
                Object.keys(model).length > 1
                    ? ' XML n’accepte qu’une seule racine : ce document en a plusieurs.'
                    : ''),
        };
    });
}

const ACTIONS = ['keep', 'convert', 'toArray', 'exclude'];

class MappingError extends Error {
    constructor(path, message) {
        super(`${message} (champ : ${path.join(' > ')})`);
        this.name = 'MappingError';
        this.path = path;
    }
}

// Vérifie les règles et les range par chemin source.
function indexRules(rules) {
    const index = new Map();

    for (const rule of rules) {
        const isPath = (path) =>
            Array.isArray(path) &&
            path.length > 0 &&
            path.every((part) => typeof part === 'string');

        if (!isPath(rule?.sourcePath) || !isPath(rule.targetPath)) {
            throw new MappingError(
                isPath(rule?.sourcePath) ? rule.sourcePath : ['?'],
                'Règle mal formée'
            );
        }

        const { sourcePath, targetPath, action } = rule;

        const fail = (message) => {
            throw new MappingError(sourcePath, message);
        };

        if (!ACTIONS.includes(action)) {
            fail(`Action inconnue : ${action}`);
        }

        if (
            action === 'convert' &&
            !['nombre', 'booléen', 'chaîne'].includes(rule.targetType)
        ) {
            fail(`Type cible invalide : ${rule.targetType}`);
        }

        const parent = (path) => JSON.stringify(path.slice(0, -1));

        if (
            sourcePath.length !== targetPath.length ||
            parent(sourcePath) !== parent(targetPath)
        ) {
            fail('Déplacement non pris en charge : seul le dernier nom peut changer');
        }

        const before = sourcePath.at(-1);
        const after = targetPath.at(-1);

        if (before !== after) {
            if (action === 'exclude') {
                fail('Un champ exclu ne peut pas être renommé');
            }

            if (before.startsWith('#') || after.startsWith('#')) {
                fail('« #text » et « #mixed » ne se renomment pas');
            }

            if (after === '' || after === '@') {
                fail('Nouveau nom vide');
            }
        }

        const id = JSON.stringify(sourcePath);

        if (index.has(id)) {
            fail('Deux règles pour le même champ');
        }

        index.set(id, rule);
    }

    return index;
}

// Conversion refusée si la valeur ne peut pas être réécrite à l'identique.
function convertValue(value, targetType, path) {
    if (Array.isArray(value)) {
        return value.map((item) => convertValue(item, targetType, path));
    }

    const type = valueType(value);

    if (type === targetType) return value;

    if (targetType === 'nombre' && type === 'chaîne') {
        const number = Number(value);

        if (Number.isFinite(number) && String(number) === value) {
            return number;
        }
    }

    if (targetType === 'booléen' && (value === 'true' || value === 'false')) {
        return value === 'true';
    }

    if (targetType === 'chaîne' && (type === 'nombre' || type === 'booléen')) {
        return String(value);
    }

    throw new MappingError(
        path,
        `Impossible de convertir ${JSON.stringify(value)} en ${targetType}`
    );
}

function transform(value, path, index, used) {
    if (Array.isArray(value)) {
        return value.map((item) => transform(item, path, index, used));
    }

    if (!isObject(value)) return value;

    const result = Object.create(null);

    for (const [key, child] of Object.entries(value)) {
        const childPath = [...path, key];
        const id = JSON.stringify(childPath);
        const rule = index.get(id);

        if (rule) used.add(id);

        const action = rule ? rule.action : 'keep';

        // Un champ exclu n'est pas transformé.
        if (action === 'exclude') {
            const ignored = new Map();
            collect(child, childPath, ignored);
            for (const ignoredId of ignored.keys()) used.add(ignoredId);
            continue;
        }

        // Le contenu mixte est copié tel quel.
        let output = transform(
            child,
            childPath,
            key === '#mixed' ? new Map() : index,
            used
        );

        if (action === 'convert') {
            output = convertValue(output, rule.targetType, childPath);
        }

        if (action === 'toArray' && !Array.isArray(output)) {
            output = [output];
        }

        const name = rule ? rule.targetPath.at(-1) : key;

        if (Object.hasOwn(result, name)) {
            throw new MappingError(
                childPath,
                `Deux champs aboutissent au nom « ${name} »`
            );
        }

        // Vérification des attributs XML.
        if (
            (rule?.type === 'attribute' || (name.startsWith('@') && name !== key)) &&
            (output === null || typeof output === 'object')
        ) {
            throw new MappingError(
                childPath,
                'Un attribut n’accepte qu’une valeur simple'
            );
        }

        result[name] = output;
    }

    return result;
}

// Renvoie une copie transformée.
function apply(model, rules) {
    const index = indexRules(rules);
    const used = new Set();
    const result = transform(model, [], index, used);

    for (const [id, rule] of index) {
        if (!used.has(id)) {
            throw new MappingError(
                rule.sourcePath,
                'Aucun champ ne correspond à cette règle'
            );
        }
    }

    return result;
}

// Prépare les règles de retour et liste les pertes.
function invert(rules) {
    const index = indexRules(rules);
    const inverse = [];
    const irreversible = [];

    for (const rule of index.values()) {
        const { sourcePath, targetPath, action } = rule;

        const ancestors = sourcePath.slice(0, -1)
            .map((_, i) => index.get(JSON.stringify(sourcePath.slice(0, i + 1))));

        if (ancestors.some((parent) => parent?.action === 'exclude')) continue;

        const lose = (reason) => irreversible.push({ sourcePath, reason });

        if (action === 'exclude') {
            lose('Champ exclu : ses données sont perdues.');
            continue;
        }

        const newParent = ancestors.map((parent, i) =>
            parent ? parent.targetPath.at(-1) : sourcePath[i]
        );

        const back = {
            sourcePath: [...newParent, targetPath.at(-1)],
            targetPath: [...newParent, sourcePath.at(-1)],
            action: 'keep',
        };

        if (action === 'toArray') {
            lose('La mise en liste ne peut pas être annulée.');
        }

        if (action === 'convert') {
            const [original, ...others] = rule.valueTypes ?? [];

            if (others.length || !['nombre', 'booléen', 'chaîne'].includes(original)) {
                lose('Le type d’origine ne peut pas être rétabli.');
            } else if (original !== rule.targetType) {
                Object.assign(back, {
                    action: 'convert',
                    targetType: original,
                    valueTypes: [rule.targetType],
                });
            }
        }

        inverse.push(back);
    }

    return { rules: inverse, irreversible };
}

module.exports = { detect, apply, invert, MappingError };
