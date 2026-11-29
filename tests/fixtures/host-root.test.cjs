'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { hostRootCandidates, findHostRoot } = require('./host-root.cjs');

function fakeHost(t) {
	const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-host-root-'));
	t.after(() => fs.rmSync(home, { recursive: true, force: true }));
	const appData = path.join(home, 'AppData', 'Roaming');
	const standard = path.join(appData, 'npm', 'node_modules', '@deepseek-ai', 'dsh', 'node_modules', '@deepseek-ai');
	fs.mkdirSync(path.join(standard, 'dsh-client-ui-sidebar', 'lib'), { recursive: true });
	fs.writeFileSync(path.join(standard, 'dsh-client-ui-sidebar', 'lib', 'client.js'), '// host');
	return { home, appData, standard };
}

test('host discovery: the standard Windows npm prefix wins without asking the PATH npm', (t) => {
	const { home, appData, standard } = fakeHost(t);
	const root = findHostRoot({ env: { HOME: home, APPDATA: appData }, fallbackToNpm: false });
	assert.equal(root, standard);
});

test('host discovery: an explicitly wrong DSH_HOST_ROOT is a refusal, never a silent fallback', (t) => {
	const { home, appData } = fakeHost(t);
	const root = findHostRoot({ env: { HOME: home, APPDATA: appData, DSH_HOST_ROOT: path.join(home, 'wrong') }, fallbackToNpm: false });
	assert.equal(root, null, 'an explicit typo must remain visible to the caller, not select some other host');
});

test('host discovery: the hoisted profile store is a real candidate', (t) => {
	const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-hoisted-host-'));
	t.after(() => fs.rmSync(home, { recursive: true, force: true }));
	const root = path.join(home, '.dsh', 'profiles', 'node_modules', '@deepseek-ai');
	fs.mkdirSync(path.join(root, 'dsh-client-ui-sidebar', 'lib'), { recursive: true });
	fs.writeFileSync(path.join(root, 'dsh-client-ui-sidebar', 'lib', 'client.js'), '// host');
	assert.equal(findHostRoot({ env: { HOME: home }, fallbackToNpm: false }), root);
});

test('host discovery: candidates keep the explicit root first and include the launcher-independent stores', () => {
	const env = { HOME: '/home/u', APPDATA: 'A', LOCALAPPDATA: 'L', DSH_HOST_ROOT: 'explicit' };
	const roots = hostRootCandidates(env);
	assert.equal(roots[0], 'explicit');
	assert.ok(roots.some((p) => p.includes(path.join('profiles', 'node_modules', '@deepseek-ai'))));
	assert.ok(roots.some((p) => p.startsWith('A')));
	assert.equal(new Set(roots).size, roots.length, 'no duplicate candidates');
});
