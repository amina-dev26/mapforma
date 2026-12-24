'use strict';

const { AdapterFactory } = require('../converters/adapterFactory');
const { chooseRoot } = require('../converters/xmlModel');

const factory = new AdapterFactory();

function typeName(value) {
    if (value === null) return 'null';
    if (Array.isArray(value)) return 'liste';
    return { object: 'objet', string: 'chaîne', number: 'nombre', boolean: 'booléen' }[typeof value];
}

function compareModels(before, after, path = '$', differences = []) {
    const type = typeName(before);
    if (type !== typeName(after)) {
        differences.push({ path, kind: 'type', before: type, after: typeName(after) });
    } else if (type === 'objet' || type === 'liste') {
        const beforeKeys = Object.keys(before);
        const afterKeys = Object.keys(after);
        const child = (key) => (type === 'liste' ? `${path}[${key}]` : `${path}.${key}`);

        for (const key of beforeKeys) {
            if (Object.hasOwn(after, key)) {
                compareModels(before[key], after[key], child(key), differences);
            } else {
                differences.push({ path: child(key), kind: 'absent' });
            }
        }
        for (const key of afterKeys) {
            if (!Object.hasOwn(before, key)) differences.push({ path: child(key), kind: 'ajouté' });
        }
        const sameKeys = beforeKeys.length === afterKeys.length
            && beforeKeys.every((key) => Object.hasOwn(after, key));
        if (sameKeys && beforeKeys.some((key, index) => key !== afterKeys[index])) {
            differences.push({ path, kind: 'ordre' });
        }
    } else if (before !== after) {
        differences.push({ path, kind: 'valeur', before, after });
    }
    return differences;
}

const report = (before, after) => {
    const differences = compareModels(before, after);
    return { equal: differences.length === 0, differences };
};

const tag = (origin, notices) => notices.map((message) => ({ origin, message }));

function checkQuality(text, source, target, method) {
    const reader = factory.get(source, method);
    const writer = factory.get(target, method);
    try {
        const parsed = reader.parse(text);
        const original = parsed.model;
        const output = writer.serialize(original);
        const reread = writer.parse(output);
        const converted = reread.model;
        const notices = [...tag('source', parsed.notices), ...tag('résultat', reread.notices)];
        // chooseRoot renvoie le modèle lui-même lorsqu’il doit l’envelopper dans « root ».
        if (target === 'xml' && chooseRoot(original)[1] === original) {
            notices.push(...tag('conversion', ['Ajout d’un élément « root ».']));
        }
        const returned = reader.parse(reader.serialize(converted)).model;
        return {
            success: true,
            output,
            notices,
            semantic: report(original, converted),
            roundTrip: report(original, returned),
        };
    } catch (error) {
        if (!error.format) throw error; // erreur inattendue : ne pas la masquer
        return { success: false, error: error.message };
    }
}

module.exports = { checkQuality, compareModels };