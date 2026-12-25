
'use strict';

const path = require('node:path');
const express = require('express');
const { convert } = require('./services/conversionService');
const { detectFormat } = require('./services/formatDetector');
const { validateXsd } = require('./services/xsdValidator');

const MAX_BYTES = 20 * 1024 * 1024;
const app = express();

app.use(express.json({ limit: '45mb' }));
app.use(express.static(path.join(__dirname, '..', 'public')));

app.post('/api/convert', (req, res) => {
    const { text, source, target, method = 'manual', rules } = req.body ?? {};

    if (typeof text !== 'string' || Buffer.byteLength(text) > MAX_BYTES) {
        return res.status(400).json({
            error: 'Texte absent ou supérieur à 20 Mo.'
        });
    }

    if (rules !== undefined && !Array.isArray(rules)) {
        return res.status(400).json({
            error: 'Les règles doivent être une liste.'
        });
    }

    try {
        const format = source || detectFormat(text, method).format;

        if (!format) {
            return res.status(400).json({
                error: 'Format source non reconnu.'
            });
        }

        res.json({
            source: format,
            ...convert({ text, source: format, target, method, rules })
        });
    } catch (error) {
        const expected =
            error.format ||
            error.name === 'MappingError' ||
            error instanceof RangeError;

        if (!expected) console.error(error);

        res.status(expected ? 400 : 500).json({
            error: expected ? error.message : 'Erreur interne.'
        });
    }
});

app.post('/api/validate-xsd', async (req, res) => {
    const { xml, xsd } = req.body ?? {};

    const valid = (value) =>
        typeof value === 'string' &&
        Buffer.byteLength(value) <= MAX_BYTES;

    if (!valid(xml) || !valid(xsd)) {
        return res.status(400).json({
            error: 'XML ou XSD absent, ou supérieur à 20 Mo.'
        });
    }

    try {
        res.json(await validateXsd(xml, xsd));
    } catch (error) {
        console.error(error);
        res.status(500).json({
            error: 'Erreur pendant la validation XSD.'
        });
    }
});

app.use((error, req, res, next) => {
    res.status(error.status ?? 500).json({
        error: 'Requête invalide.'
    });
});

if (require.main === module) {
    app.listen(3000, '127.0.0.1', () => {
        console.log('Mapforma : http://127.0.0.1:3000');
    });
}

module.exports = { app };
