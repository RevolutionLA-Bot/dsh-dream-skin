'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { cssResourceLiterals } = require('../scripts/wash-cascade.cjs');

test('0.2.3 CSS resources: read complete module bodies, not the next resource key', () => {
	const source = 'const assets={' +
		'"src/a.module.css":{text:context=>`.a_fadeTop{mask-image:linear-gradient(#0000 0,#000 24px 100%)}`},' +
		'"src/b.module.css":{text:context=>`.b_root{color:red}`}};';
	const bodies = cssResourceLiterals(source);
	assert.equal(bodies.length, 2);
	assert.ok(bodies[0].includes('_fadeTop'));
	assert.ok(bodies[0].includes('mask-image'));
	assert.ok(bodies[1].includes('.b_root'));
});

test('0.3 CSS resources: interpolation and unterminated templates are refused', () => {
	assert.throws(() => cssResourceLiterals('text:context=>`.a{color:${color}}`'), /interpolation/);
	assert.throws(() => cssResourceLiterals('text:context=>`.a{color:red}'), /unterminated/);
});
