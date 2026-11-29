'use strict';
/**
 * Shared host discovery for corpus-backed tests.
 *
 * Do not infer the host from `npm root -g`: WorkBuddy and similar launchers put their
 * own Node first on PATH, while DSH remains in the user's normal npm prefix. Profiles
 * may also hoist host packages to ~/.dsh/profiles/node_modules. A wrong answer here is
 * not an environment skip — it is a blind test, so keep every known layout in one list.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

function hostRootCandidates(env = process.env) {
	const home = env.HOME || env.USERPROFILE || os.homedir();
	const out = [];
	const add = (p) => { if (p && !out.includes(p)) out.push(p); };
	if (env.DSH_HOST_ROOT) add(env.DSH_HOST_ROOT);
	for (const base of [env.APPDATA, env.LOCALAPPDATA]) {
		if (!base) continue;
		add(path.join(base, 'npm', 'node_modules', '@deepseek-ai', 'dsh', 'node_modules', '@deepseek-ai'));
		add(path.join(base, 'npm', 'node_modules', '@deepseek-ai'));
	}
	const profiles = path.join(home, '.dsh', 'profiles');
	add(path.join(profiles, 'web', 'node_modules', '@deepseek-ai', 'dsh', 'node_modules', '@deepseek-ai'));
	add(path.join(profiles, 'web', 'node_modules', '@deepseek-ai'));
	add(path.join(profiles, 'node_modules', '@deepseek-ai'));
	add(path.join(home, '.npm-global', 'lib', 'node_modules', '@deepseek-ai', 'dsh', 'node_modules', '@deepseek-ai'));
	add(path.join('/usr/local/lib/node_modules', '@deepseek-ai', 'dsh', 'node_modules', '@deepseek-ai'));
	return out;
}

function usableHostRoot(root, packageName = 'dsh-client-ui-sidebar') {
	try { return fs.statSync(path.join(root, packageName, 'lib', 'client.js')).isFile(); }
	catch { return false; }
}

function findHostRoot({ packageName = 'dsh-client-ui-sidebar', env = process.env, fallbackToNpm = true } = {}) {
	if (env.DSH_HOST_ROOT) return usableHostRoot(env.DSH_HOST_ROOT, packageName) ? env.DSH_HOST_ROOT : null;
	for (const root of hostRootCandidates(env)) if (usableHostRoot(root, packageName)) return root;
	if (!fallbackToNpm) return null;
	// Last resort only. The command may name a launcher's private Node, never DSH.
	try {
		const globalRoot = execFileSync('npm', ['root', '-g'], {
			encoding: 'utf8', timeout: 30000, shell: process.platform === 'win32',
			stdio: ['ignore', 'pipe', 'ignore']
		}).trim();
		const root = path.join(globalRoot, '@deepseek-ai', 'dsh', 'node_modules', '@deepseek-ai');
		if (usableHostRoot(root, packageName)) return root;
	} catch {}
	return null;
}

module.exports = { hostRootCandidates, usableHostRoot, findHostRoot };
