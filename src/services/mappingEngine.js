'use strict';

const { isObject, isXmlName } = require('../converters/xmlModel');

const FORMATS = ['json', 'xml', 'yaml'];

function valueType(value) {
    if (value === null) return 'null';
    if (isObject(value)) return 'objet';
    return { string: 'chaîne', number: 'nombre', boolean: 'booléen' }[typeof value];
}

// Regroupe les champs par chemin. Les listes sont transparentes : une règle vaut pour chaque élément.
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
            fields.set(id, { path: childPath, key, isList: false, shortList: false, types: new Set() });
        }
        const field = fields.get(id);
        if (Array.isArray(child)) {
            field.isList = true;
            if (child.length < 2) field.shortList = true;
        }
        for (const item of Array.isArray(child) ? child.flat(Infinity) : [child]) field.types.add(valueType(item));
        // Le contenu mixte forme un seul bloc : pas de règle à l'intérieur.
        if (key !== '#mixed') collect(child, childPath, fields);
    }
}

function ruleType({ key, isList }) {
    if (key === '#mixed') return 'mixed';
    if (key === '#text') return 'text';
    if (key.startsWith('@')) return 'attribute';
    return isList ? 'array' : 'element';
}

function explain(field, type, target) {
    const toXml = target === 'xml';
    const name = type === 'attribute' ? field.key.slice(1) : field.key;
    const sentences = [{
        mixed: toXml ? 'Contenu mixte, ordre conservé.' : 'Contenu mixte conservé dans la liste « #mixed ».',
        text: toXml ? 'Texte de l’élément XML.' : 'Texte conservé sous la clé « #text ».',
        attribute: toXml ? `Écrit comme attribut XML « ${name} ».` : `Attribut « ${name} » conservé sous la clé « ${field.key} ».`,
        array: toXml ? 'Liste : un élément XML répété par valeur.' : 'Liste conservée.',
        element: toXml ? 'Écrit comme élément XML.' : 'Champ conservé.',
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

// Propose une règle « conserver » par chemin, sans modifier le modèle.
function detect(model, sourceFormat, targetFormat) {
    for (const format of [sourceFormat, targetFormat]) {
        if (!FORMATS.includes(format)) throw new Error(`Format inconnu : ${format}`);
    }
    const fields = new Map();
    collect(model, [], fields);
    return [...fields.values()].map((field) => {
        const type = ruleType(field);
        return {
            sourcePath: field.path,
            targetPath: [...field.path],
            type,
            valueTypes: [...field.types],
            action: 'keep',
            explanation: explain(field, type, targetFormat),
        };
    });
}

module.exports = { detect };