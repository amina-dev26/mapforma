'use strict';

const { AdapterFactory } = require('../converters/adapterFactory');

const factory = new AdapterFactory();

function tryParse(format, method, text) {
    try {
        return { model: factory.get(format, method).parse(text).model, error: null };
    } catch (error) {
        if (!error.format) throw error; // erreur inattendue : ne pas la masquer
        return { model: undefined, error };
    }
}

function isJson(text) {
    try {
        JSON.parse(text.replace(/^\uFEFF/, ''));
        return true;
    } catch {
        return false;
    }
}

function detectFormat(text, method) {
    const trimmed = text.trim();
    if (trimmed === '') return { format: null, error: null };

    if (trimmed.startsWith('<') && !trimmed.startsWith('<<')) {
        return { format: 'xml', error: tryParse('xml', method, text).error };
    }
    if (isJson(text)) {
        return { format: 'json', error: tryParse('json', method, text).error };
    }

    const { model } = tryParse('yaml', method, text);
    const isStructure = typeof model === 'object' && model !== null;
    return { format: isStructure ? 'yaml' : null, error: null };
}

module.exports = { detectFormat };