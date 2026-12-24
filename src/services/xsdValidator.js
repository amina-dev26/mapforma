'use strict';

const { ManualXmlAdapter } = require('../converters/manualXmlAdapter');

const parser = new ManualXmlAdapter();
const failure = (errors) => ({ valid: false, errors });

async function validateXsd(xml, xsd) {
    // Nos contrôles passent en premier (DTD et entités refusées).
    for (const [source, text] of [['xsd', xsd], ['xml', xml]]) {
        try {
            parser.parse(text);
        } catch (error) {
            if (!error.format) throw error;
            return failure([{ source, message: error.message, line: null }]);
        }
    }

    // Module ES : chargement dynamique depuis CommonJS.
    const { XmlDocument, XsdValidator } = await import('libxml2-wasm');
    let schemaDocument;
    let validator;
    let document;
    let source = 'xsd';
    try {
        schemaDocument = XmlDocument.fromString(xsd);
        validator = XsdValidator.fromDoc(schemaDocument);
        source = 'xml';
        document = XmlDocument.fromString(xml);
        validator.validate(document);
        return { valid: true, errors: [] };
    } catch (error) {
        if (!error.details) throw error; // erreur inattendue : ne pas la masquer
        return failure(error.details.map((detail) => (
            { source, message: detail.message.trim(), line: detail.line || null }
        )));
    } finally {
        // La mémoire WebAssembly doit être libérée explicitement.
        document?.dispose();
        validator?.dispose();
        schemaDocument?.dispose();
    }
}

module.exports = { validateXsd };