
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { detect, apply, invert } = require('../src/services/mappingEngine');

test('propose une règle « conserver » par chemin', () => {
    const rules = detect(
        { commande: { '@id': '7', ligne: [{ ref: 'a' }, { ref: 'b' }] } },
        'xml',
        'json'
    );

    assert.deepEqual(rules.map((rule) => [rule.sourcePath, rule.type]), [
        [['commande'], 'element'],
        [['commande', '@id'], 'attribute'],
        [['commande', 'ligne'], 'array'],
        [['commande', 'ligne', 'ref'], 'element'],
    ]);

    assert.ok(rules.every((rule) => rule.action === 'keep'));
    assert.deepEqual(rules[1].targetPath, rules[1].sourcePath);
});

test('avertit des pertes et des noms invalides vers XML', () => {
    const [age, name, list] = detect(
        { age: 25, 'a b': 'x', t: ['y'] },
        'json',
        'xml'
    );

    assert.match(age.explanation, /type de la valeur sera perdu/);
    assert.match(name.explanation, /pas un nom XML valide/);
    assert.match(list.explanation, /ne restera pas une liste/);
    assert.match(age.explanation, /une seule racine/);
});

test('ne descend pas dans le contenu mixte', () => {
    const rules = detect(
        { p: { '#mixed': ['a ', { b: 'c' }] } },
        'xml',
        'yaml'
    );

    assert.deepEqual(rules.map((rule) => rule.type), ['element', 'mixed']);
});

test('refuse un format inconnu', () => {
    assert.throws(() => detect({}, 'csv', 'json'), /Format inconnu/);
});

const plain = (value) => JSON.parse(JSON.stringify(value));

function edit(model, changes) {
    return detect(model, 'json', 'json').map((rule) => {
        const change = changes[rule.sourcePath.join('.')];

        if (!change) return rule;

        const { name, ...rest } = change;
        const targetPath = name
            ? [...rule.sourcePath.slice(0, -1), name]
            : rule.targetPath;

        return { ...rule, ...rest, targetPath };
    });
}

test('applique les règles sans modifier la source', () => {
    const model = {
        c: {
            '@id': '7',
            'a b': 'x',
            ligne: { qte: '2', ok: 'true' },
            secret: 's',
        },
    };

    const before = plain(model);

    const result = apply(model, edit(model, {
        c: { name: 'commande' },
        'c.@id': { name: 'id', action: 'convert', targetType: 'nombre' },
        'c.a b': { name: 'a_b' },
        'c.ligne': { action: 'toArray' },
        'c.ligne.qte': { action: 'convert', targetType: 'nombre' },
        'c.ligne.ok': {
            name: '@ok',
            action: 'convert',
            targetType: 'booléen',
        },
        'c.secret': { action: 'exclude' },
    }));

    assert.deepEqual(plain(result), {
        commande: {
            id: 7,
            a_b: 'x',
            ligne: [{ qte: 2, '@ok': true }],
        },
    });

    assert.deepEqual(model, before);
});

test('refuse une conversion qui changerait la valeur', () => {
    for (const value of ['007', '1.0', 'abc', '', 'Infinity', null]) {
        const model = { n: value };
        const rules = edit(model, {
            n: { action: 'convert', targetType: 'nombre' },
        });

        assert.throws(
            () => apply(model, rules),
            { name: 'MappingError' },
            String(value)
        );
    }
});

test('refuse les règles contradictoires', () => {
    const model = { a: 1, b: { c: 2 } };

    assert.throws(
        () => apply(model, edit(model, { a: { name: 'b' } })),
        /Deux champs/
    );

    assert.throws(
        () => apply(model, edit(model, { b: { name: '@b' } })),
        /valeur simple/
    );

    const move = {
        sourcePath: ['b', 'c'],
        targetPath: ['c'],
        action: 'keep',
    };

    assert.throws(() => apply(model, [move]), /Déplacement/);

    const unknown = {
        sourcePath: ['z'],
        targetPath: ['z'],
        action: 'keep',
    };

    assert.throws(() => apply(model, [unknown]), /Aucun champ/);
});

test('échange deux noms et conserve le contenu mixte', () => {
    const model = {
        a: 1,
        b: 2,
        p: { '#mixed': ['t ', { i: 'u' }] },
    };

    const result = apply(
        model,
        edit(model, {
            a: { name: 'b' },
            b: { name: 'a' },
        })
    );

    assert.deepEqual(plain(result), {
        b: 1,
        a: 2,
        p: { '#mixed': ['t ', { i: 'u' }] },
    });
});

test('conserve les clés spéciales dans le contenu mixte', () => {
    const { JsonAdapter } = require('../src/converters/jsonAdapter');
    const json = new JsonAdapter();

    const model = json.parse('{"#mixed":[{"__proto__":"x"}]}').model;

    assert.equal(
        json.serialize(apply(model, [])),
        json.serialize(model)
    );
});

test('conserve les clés « @ » non modifiées venant de JSON', () => {
    const model = { '@context': { nom: 'x' }, '@id': null };

    const result = apply(model, detect(model, 'json', 'json'));

    assert.deepEqual(plain(result), model);
});

test('refuse « convert » sans type cible valide', () => {
    const model = { n: [] };

    for (const targetType of [undefined, 'date']) {
        const rules = edit(model, {
            n: { action: 'convert', targetType },
        });

        assert.throws(
            () => apply(model, rules),
            { name: 'MappingError', message: /Type cible/ }
        );
    }
});

test('ignore les règles placées sous un champ exclu', () => {
    const model = { s: { n: 'abc' }, a: 1 };

    const rules = edit(model, {
        s: { action: 'exclude' },
        's.n': { action: 'convert', targetType: 'nombre' },
    });

    assert.deepEqual(plain(apply(model, rules)), { a: 1 });
});

test('refuse les règles mal formées avec une MappingError', () => {
    const badRules = [
        null,
        { action: 'keep' },
        { sourcePath: 'a', targetPath: ['a'], action: 'keep' },
        { sourcePath: ['a'], targetPath: [5], action: 'keep' },
    ];

    for (const rule of badRules) {
        assert.throws(
            () => apply({ a: 1 }, [rule]),
            { name: 'MappingError', message: /Règle mal formée/ }
        );
    }
});

test('invert permet de revenir au modèle de départ', () => {
    const model = {
        c: { id: '7', qte: 2, secret: 's' },
    };

    const rules = edit(model, {
        c: { name: 'commande' },
        'c.id': {
            name: 'ref',
            action: 'convert',
            targetType: 'nombre',
        },
        'c.qte': {
            action: 'convert',
            targetType: 'chaîne',
        },
        'c.secret': { action: 'exclude' },
    });

    const back = invert(rules);

    assert.deepEqual(
        plain(apply(apply(model, rules), back.rules)),
        { c: { id: '7', qte: 2 } }
    );

    assert.deepEqual(
        back.irreversible.map((item) => item.sourcePath),
        [['c', 'secret']]
    );
});

test('invert signale une mise en liste irréversible', () => {
    const rules = edit({ a: 1 }, {
        a: { action: 'toArray' },
    });

    assert.equal(invert(rules).irreversible.length, 1);
});
