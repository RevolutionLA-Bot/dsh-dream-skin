'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { extractColourTokens } = require('../scripts/lib/host-colour-tokens.cjs');

test('host palette reader: legacy variable and 0.2.3 resource-table forms agree', () => {
	const css = 'body{--dsw-alias-bg-layer-2:#112233;--dsw-alias-bg-mask-1:rgba(0,0,0,.2);--dsw-layout-space:4px}';
	const legacy = `const design_platform_css_default = \`${css}\`;`;
	const resource = `"src/styles/design-platform.css":{text:context=>\`${css}\`}`;
	const a = extractColourTokens(legacy);
	const b = extractColourTokens(resource);
	assert.deepEqual([...a.keys()], [...b.keys()]);
	assert.equal(a.get('--dsw-alias-bg-layer-2').values[0], '#112233');
	assert.equal(a.get('--dsw-alias-bg-mask-1').values[0], 'rgba(0,0,0,.2)');
	assert.ok(!a.has('--dsw-layout-space'));
});

test('host palette reader: an unknown or empty form fails loudly, never reports zero gaps', () => {
	assert.throws(() => extractColourTokens('const other = `body{color:red}`'), /not found/);
	assert.throws(() => extractColourTokens('"src/styles/design-platform.css":{text:()=>`body{margin:0}`}'), /no colour declaration/);
});
