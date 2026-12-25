'use strict';

const { AdapterFactory } = require('../converters/adapterFactory');
const { chooseRoot } = require('../converters/xmlModel');
const { detect, apply, invert } = require('./mappingEngine');
const { checkQuality, compareModels } = require('./qualityChecker');

const factory = new AdapterFactory();

// Sans règles : conversion directe et règles proposées. Avec règles : mapping puis conversion.
function convert({ text, source, target, method = 'manual', rules }) {
    const reader = factory.get(source, method);
    const writer = factory.get(target, method);
    const parsed = reader.parse(text);
    const model = rules ? apply(parsed.model, rules) : parsed.model;
    const output = writer.serialize(model);
    const reread = writer.parse(output);
    const notices = [...parsed.notices, ...reread.notices];
    if (target === 'xml' && chooseRoot(model)[1] === model) notices.push('Ajout d’un élément « root ».');
    return {
        output,
        notices,
        rules: rules ?? detect(parsed.model, source, target),
        differences: compareModels(model, reread.model),
        losses: rules ? invert(rules).irreversible : [],
        roundTrip: rules ? null : checkQuality(text, source, target, method).roundTrip ?? null,
    };
}

module.exports = { convert };