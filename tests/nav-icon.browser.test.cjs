const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { extractSheets } = require('../scripts/craft-audit.cjs');
const { runChrome } = require('../scripts/wash-cascade.cjs');

test('legacy navigation fallback displays one icon without affecting other sections', (t) => {
	const bundle = fs.readFileSync(path.join(__dirname, '..', 'lib', 'client.js'), 'utf8');
	const sheet = extractSheets(bundle).find((item) => item.id === 'nav-icon');
	assert.ok(sheet, 'the shipped navigation stylesheet must be available');
	const html = `<!doctype html><html><head><style>${sheet.css}</style></head><body>
		<button id="wrapped" data-dsh-dream-skin-nav><span aria-hidden="true"><svg></svg></span><span>Theme</span></button>
		<button id="legacy" data-dsh-dream-skin-nav><svg></svg><span>Theme</span></button>
		<button id="nested" data-dsh-dream-skin-nav><span aria-hidden="true"><span class="host-icon-wrapper"><svg></svg></span></span><span>Theme</span></button>
		<button id="other"><span aria-hidden="true"><svg></svg></span><span>Other</span></button>
	<script>
	const icon = id => { const el = document.getElementById(id); return { original: getComputedStyle(el.firstElementChild).display, label: getComputedStyle(el.lastElementChild).display, replacement: getComputedStyle(el, '::before').content }; };
	document.title = 'DSH_RESULTS' + JSON.stringify({ wrapped: icon('wrapped'), legacy: icon('legacy'), nested: icon('nested'), other: icon('other') });
	</script></body></html>`;
	const result = runChrome(html);
	if (!result.ran) return t.skip(result.why);
	assert.ifError(result.error);
	for (const id of ['wrapped', 'legacy', 'nested']) {
		assert.equal(result.readings[id].original, 'none');
		assert.notEqual(result.readings[id].label, 'none');
		assert.notEqual(result.readings[id].replacement, 'none');
	}
	assert.notEqual(result.readings.other.original, 'none');
	assert.equal(result.readings.other.replacement, 'none');
});
