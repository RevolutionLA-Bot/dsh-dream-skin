const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { extractSheets } = require('../scripts/craft-audit.cjs');
const { runChrome } = require('../scripts/wash-cascade.cjs');

test('plugin surfaces follow the body palette', (t) => {
	const bundle = fs.readFileSync(path.join(__dirname, '..', 'lib', 'client.js'), 'utf8');
	const sheets = extractSheets(bundle);
	const material = sheets.find((sheet) => sheet.id === 'material');
	assert.ok(material, 'the shipped material stylesheet must be available');
	const html = `<!doctype html><html><head><meta charset="utf-8"><style>
		body { --dsw-alias-bg-layer-1: rgb(26, 28, 33); --dsw-alias-bg-layer-2: rgb(42, 44, 50); --dsw-alias-bg-layer-3: rgb(55, 57, 63); --dsw-alias-label-primary: rgb(237, 240, 247); --dsh-dream-skin-page-fill: 92%; }
		.scope { --surface: var(--dsw-alias-bg-layer-1, white); --control: var(--dsw-alias-bg-layer-2, #f3f4f6); color: var(--dsw-alias-label-primary); background: var(--surface); }
		.scope input { color: inherit; background: var(--control); }
		${material.css}
	</style></head><body>
		<section data-plugin-panel><div class="scope" id="detail"><input value="detail"></div></section>
		<section data-install-registry><div class="scope" id="registry"><input value="registry"></div></section>
		<section><div class="scope" id="sidebar"><input value="sidebar"></div></section>
	<script>
	const read = id => { const el = document.getElementById(id); const style = getComputedStyle(el); return { bg: style.backgroundColor, color: style.color, input: getComputedStyle(el.querySelector('input')).backgroundColor }; };
	const sample = () => ({ detail: read('detail'), registry: read('registry'), sidebar: read('sidebar') });
	const plain = sample();
	document.documentElement.setAttribute('data-dsh-dream-skin-wash', '');
	const dark = sample();
	document.body.style.setProperty('--dsw-alias-bg-layer-1', 'rgb(246, 242, 234)');
	document.body.style.setProperty('--dsw-alias-bg-layer-2', 'rgb(250, 248, 240)');
	document.body.style.setProperty('--dsw-alias-label-primary', 'rgb(39, 38, 35)');
	const light = sample();
	document.documentElement.removeAttribute('data-dsh-dream-skin-wash');
	const removed = sample();
	document.title = 'DSH_RESULTS' + JSON.stringify({ plain, dark, light, removed });
	</script></body></html>`;
	const result = runChrome(html);
	if (!result.ran) return t.skip(result.why);
	assert.ifError(result.error);
	const r = result.readings;
	assert.equal(r.plain.detail.bg, 'rgb(26, 28, 33)');
	assert.equal(r.dark.detail.bg, r.dark.registry.bg);
	assert.notEqual(r.dark.detail.bg, 'rgb(255, 255, 255)');
	assert.notEqual(r.dark.detail.input, 'rgb(243, 244, 246)');
	assert.equal(r.dark.sidebar.bg, r.plain.sidebar.bg);
	assert.equal(r.dark.detail.color, 'rgb(237, 240, 247)');
	assert.notEqual(r.light.detail.bg, r.dark.detail.bg);
	assert.equal(r.light.detail.color, 'rgb(39, 38, 35)');
	assert.equal(r.removed.detail.bg, 'rgb(246, 242, 234)');
});
