'use strict';
/**
 * dsh-dream-skin — EVERY host face that stacks a gradient of the sidebar fill must be
 * neutralisable under a wash (mirror issue #4).
 *
 * WHY THIS GATE EXISTS. Issue #97 neutralised the session-list foot fade with the hash-free
 * anchor `[class$="_fade"]`. DSH 0.2.2-rc.3 removed that face and the sidebar has since drawn
 * its own foot fade as `<hash>_scrollFade`, so the wash-gated rule stopped matching anything
 * while every string-level assertion in this repository stayed green: under a wash the column
 * already paints the translucent `--dsw-specific-sidebar-fill`, and the fade stacks a SECOND
 * layer of the same token — a dark band with a hard bottom edge. Nothing here could see it,
 * because nothing asked the HOST which faces paint that gradient.
 *
 * WHAT IS MEASURED, AND FROM WHERE. Three sources, none of them transcribed:
 *   1. the installed npm host (`scripts/host-consumers.cjs` finds the root, so `DSH_HOST_ROOT`
 *      keeps working) — every package's `lib/client.js`;
 *   2. the official desktop shell's `app.asar` (`scripts/lib/desktop-shell.cjs`);
 *   3. the plugin corpora of the installed profiles, for the "who else paints this" half.
 * A face is a class selector whose OWN declaration block paints a gradient whose argument text
 * mentions `--dsw-specific-sidebar-fill`. That is the defect shape, not a class-name list: the
 * face may be renamed again tomorrow, and the gate re-derives it instead of trusting a literal.
 *
 * WHAT MUST BE TRUE OF OUR SHEET. Some branch that
 *   - is wash-gated (per BRANCH — an ungated sibling erases the host fade on wallpaper-less
 *     profiles no matter what the other branch says), and
 *   - belongs to a rule that neutralises BOTH paths (`background: transparent` plus
 *     `mask-image: none` / `-webkit-mask-image: none`),
 * must be able to address an element whose class attribute is exactly the host token. Only a
 * class SUFFIX anchor (`[class$="V"]`) or an exact class token counts: a substring anchor
 * reaches renamed siblings it was never measured against, and the drift classifier in
 * `lib/client.js` can only grade `[class$=…]` / `[data-*]` forms — a substring rule would be
 * filed as drift on every healthy host.
 *
 * BOUNDARIES, stated so the gate cannot overstate itself:
 *   - it grades SELECTOR REACHABILITY against host bytes; it does not render. The cascade
 *     reading lives in `scripts/wash-cascade.cjs`, and that probe still measures the ARCHIVED
 *     0.2.2-rc.1 `_fade` sheet because the installed host has no live `.<base>_fade{` rule —
 *     the live `scrollFade` face is not yet in that probe (a named follow-up, not a claim).
 *   - "no host here" is a NAMED SKIP, never a pass and never a red (`tests/host.sidefoot.test.cjs`
 *     owns that distinction for the sibling anchor).
 *   - a corpus that exists but yields ZERO faces is a RED: a gate with nothing to grade is the
 *     fixture that cannot fail (issue #83's lesson), so the reader has to re-read the host and
 *     then retire this file on purpose.
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { extractSheets, parseBlocks } = require('../scripts/craft-audit.cjs');
const { pluginCorpora } = require('../scripts/host-consumers.cjs');
const { findHostRoot } = require('./fixtures/host-root.cjs');
const { readShellAsar } = require('../scripts/lib/desktop-shell.cjs');

const ROOT = path.join(__dirname, '..');
const SOURCE = fs.readFileSync(path.join(ROOT, 'lib', 'client.js'), 'utf8');
const SIDEBAR_FILL = '--dsw-specific-sidebar-fill';
const WASH_ATTR = 'data-dsh-dream-skin-wash';

/**
 * Faces this gate has measured and deliberately does NOT demand coverage for. An entry needs a
 * `why`; an entry without one is a wish, and the gate reddens on it.
 */
const HOST_FACE_DISPOSITIONS = {};
/** Same, for faces a THIRD-PARTY plugin paints — we cannot neutralise somebody else's surface. */
const PLUGIN_FACE_DISPOSITIONS = {};

// ── pure readers ───────────────────────────────────────────────────────────

/** True when a `gradient(…)` function's OWN argument text mentions the sidebar fill token. */
function gradientUsesSidebarFill(body) {
	const re = /(?:linear|radial|conic)-gradient\(/g;
	let m;
	while ((m = re.exec(body))) {
		let depth = 1;
		let i = m.index + m[0].length;
		const from = i;
		while (i < body.length && depth > 0) {
			if (body[i] === '(') depth += 1;
			else if (body[i] === ')') depth -= 1;
			i += 1;
		}
		if (body.slice(from, i).includes(SIDEBAR_FILL)) return true;
	}
	return false;
}

/**
 * Class tokens whose own rule paints a gradient of the sidebar fill.
 * @returns {Map<string, {token: string, body: string}>} keyed by token (+ any pseudo tail)
 */
function facesIn(text) {
	const out = new Map();
	const re = /\.([A-Za-z0-9_-]+)((?:[:\[][^{]*)?)\s*\{([^{}]*)\}/g;
	let m;
	while ((m = re.exec(text))) {
		const token = m[1];
		const tail = (m[2] || '').trim();
		const body = m[3];
		if (!gradientUsesSidebarFill(body)) continue;
		out.set(token + (tail ? ' ' + tail : ''), { token, body: body.replace(/\s+/g, ' ').slice(0, 160) });
	}
	return out;
}

/** Every rule of every injected sheet, flattened the way `scripts/craft-audit.cjs` reads them. */
function shippedRules(source = SOURCE) {
	const out = [];
	for (const sheet of extractSheets(source)) {
		for (const block of parseBlocks(sheet.css)) out.push({ sheet: sheet.id, selector: block.selector, decls: block.decls || [] });
	}
	return out;
}

/** `[class$=V]` → suffix, `[class*=V]` → substring, `[class^=V]` → prefix, `[class=V]` → exact. */
const ANCHOR_KINDS = { '': 'exact', '$': 'suffix', '*': 'substring', '^': 'prefix' };

/** The anchor forms a selector branch uses, so the "suffix only" rule can be graded. */
function anchorForms(branch) {
	const forms = [];
	for (const m of branch.matchAll(/\[class([*$^]?)=(?:"([^"]*)"|'([^']*)')\]/g)) {
		forms.push({ kind: ANCHOR_KINDS[m[1]] || 'unknown', value: m[2] !== undefined ? m[2] : m[3] });
	}
	for (const m of branch.matchAll(/\.([A-Za-z0-9_-]+)(?![\w-])/g)) forms.push({ kind: 'class', value: m[1] });
	return forms;
}

/** Can this branch address an element whose class attribute is exactly `token`? */
function reaches(branch, token) {
	for (const form of anchorForms(branch)) {
		if (form.kind === 'suffix' && form.value && token.endsWith(form.value)) return true;
		if (form.kind === 'class' && form.value === token) return true;
	}
	return false;
}

/**
 * Wash-gated branches whose rule neutralises BOTH the paint and the mask path.
 * Wash gating is read per BRANCH; the paint/mask requirement is read per RULE.
 */
function neutralisingBranches(rules = shippedRules()) {
	const out = [];
	for (const rule of rules) {
		const props = new Map(rule.decls.map((d) => [d.prop, d.value]));
		if (props.get('background') !== 'transparent') continue;
		if (props.get('mask-image') !== 'none' || props.get('-webkit-mask-image') !== 'none') continue;
		for (const branch of rule.selector.split(',')) {
			const s = branch.trim();
			if (!s.includes(WASH_ATTR)) continue;
			out.push({ sheet: rule.sheet, rule: rule.selector, branch: s });
		}
	}
	return out;
}

// ── corpora ────────────────────────────────────────────────────────────────
//
// Everything below is read INSIDE a test body, never at load time. `scripts/host-consumers.cjs`
// `findHostRoot()` THROWS when no host is installed, and a `skip:` option is evaluated at LOAD
// time — a throwing skip there takes the whole file down, which also costs `docs.numbers` its
// cases (it loads every test file to count them). That accident is already measured in
// `tests/hashes.test.cjs`, so this file uses the shared fixture that answers `null` instead of
// throwing, and takes the skip inside the body.

/** @returns {{label: string, text: string}[]} every readable host corpus on this machine. */
function hostCorpora() {
	const out = [];
	const root = findHostRoot({ packageName: 'dsh-client-ui-sidebar' });
	if (root) {
		for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
			if (!entry.isDirectory()) continue;
			const file = path.join(root, entry.name, 'lib', 'client.js');
			if (!fs.existsSync(file)) continue;
			out.push({ label: `npm ${entry.name}`, text: fs.readFileSync(file, 'utf8') });
		}
	}
	const shell = readShellAsar();
	if (shell) out.push({ label: 'desktop shell app.asar', text: shell });
	return out;
}

/** @returns {{label: string, text: string}[]} third-party plugin corpora, or [] when absent. */
function pluginCorpusFiles() {
	let scanned;
	try { scanned = pluginCorpora(null); } catch { return []; }
	const { files, labelOf, corpora } = scanned;
	if (!corpora.some((c) => c.exists)) return [];
	const out = [];
	for (const file of files) {
		let text;
		try { text = fs.readFileSync(file, 'utf8'); } catch { continue; }
		out.push({ label: labelOf.get(file) || path.basename(path.dirname(file)), text });
	}
	return out;
}

// ── the gate ───────────────────────────────────────────────────────────────

test('the reachability reader can say no, and only a suffix or an exact class reaches a face', () => {
	// A reader that can only say yes is not a reader. Both directions are pinned on synthetic
	// inputs, so a future edit that makes `reaches` permissive reddens here instead of turning
	// the host gate below into a rubber stamp.
	assert.equal(reaches('html[data-dsh-dream-skin-wash] [class$="_fade"]', 'hHd-Xa_scrollFade'), false,
		'a different suffix must not reach the live face');
	assert.equal(reaches('html[data-dsh-dream-skin-wash] [class$="scrollFade"]', 'hHd-Xa_scrollFade'), true,
		'the suffix anchor reaches the hashed token');
	assert.equal(reaches('html[data-dsh-dream-skin-wash] [class$="scrollFade"]', 'scrollFade'), true,
		'and the unhashed module source token');
	assert.equal(reaches('html[data-dsh-dream-skin-wash] .qDHVXG_fade', 'hHd-Xa_scrollFade'), false,
		'an exact class branch reaches only its own token');
	assert.equal(reaches('html[data-dsh-dream-skin-wash] .hHd-Xa_scrollFade', 'hHd-Xa_scrollFade'), true,
		'while an exact class branch that names the live token does reach it');
	assert.equal(reaches('html[data-dsh-dream-skin-wash] [class*="scrollFade"]', 'hHd-Xa_scrollFade'), false,
		'a substring anchor is not counted as coverage — it is graded separately below');
	assert.equal(reaches('html[data-dsh-dream-skin-wash] [class="hHd-Xa_scrollFade"]', 'hHd-Xa_scrollFade'), false,
		'nor is an exact attribute anchor: it dies on the next hash re-roll, which is the whole #97 lesson');
});

test('no wash-gated neutralising branch addresses a face through a substring, prefix or exact anchor', () => {
	const offenders = [];
	for (const { branch, sheet } of neutralisingBranches()) {
		for (const form of anchorForms(branch)) {
			if (form.kind === 'class' || form.kind === 'suffix') continue;
			offenders.push(`${sheet}: ${form.kind}="${form.value}" in ${branch.slice(0, 60)}`);
		}
	}
	assert.deepEqual(offenders, [],
		'a fade branch may address a face by class suffix or by exact class only — a substring/prefix anchor '
		+ 'reaches renamed siblings nobody measured, an exact attribute anchor dies on the next re-roll, and the '
		+ 'runtime drift classifier can grade none of the three');
	// …and the reader that produced that verdict recognises every rejected form instead of
	// skipping the ones it does not understand.
	assert.deepEqual(
		anchorForms('html[data-dsh-dream-skin-wash] [class*="a"],[class^="b"],[class="c"],[class$="d"],.e').map((f) => `${f.kind}=${f.value}`),
		['substring=a', 'prefix=b', 'exact=c', 'suffix=d', 'class=e']);
});

test('the shipped sheet carries a wash-gated, hash-free branch that neutralises the scrollFade face', () => {
	// The host-independent half of the coverage claim. The gate below only runs where a host
	// corpus exists, so a branch deleted on a machine with no host (CI) would slip through.
	// This leg reads the shipped sheet alone.
	//
	// It is a SHIPPED-CONTRACT pin, not a claim about any particular host: a host that draws no
	// such face is unaffected by the branch, and retiring the face means deleting the branch AND
	// this pin, on purpose — the same "decide it, do not let it rot" rule the zero-face red below
	// enforces from the other side.
	const branches = neutralisingBranches().filter((b) => anchorForms(b.branch)
		.some((form) => form.kind === 'suffix' && form.value === 'scrollFade'));
	assert.ok(branches.length > 0,
		'no wash-gated branch of the shipped sheet neutralises an element whose class attribute ends '
		+ 'in `scrollFade` (paint AND mask path) — the face the host draws today would keep stacking a '
		+ 'second layer of the sidebar fill under a wash');
});

test('every host face that stacks a gradient of the sidebar fill is reachable by a wash-gated neutralising branch',
	(t) => {
		const corpora = hostCorpora();
		if (!corpora.length) {
			t.skip('no host corpus on this machine (no npm host install and no desktop shell app.asar) — '
				+ '"we could not look" is not "there is no such face"');
			return;
		}
		const branches = neutralisingBranches();
		assert.ok(branches.length > 0,
			'the shipped sheet has no wash-gated branch that neutralises both the paint and the mask path — '
			+ 'the whole gate would be grading nothing');
		const found = new Map();
		for (const { label, text } of corpora) {
			for (const [key, face] of facesIn(text)) {
				if (!found.has(key)) found.set(key, { label, body: face.body });
			}
		}
		assert.ok(found.size > 0,
			'no host corpus on this machine paints a gradient of ' + SIDEBAR_FILL + ' — this gate would have '
			+ 'nothing to grade; re-read the host (a CSS spelling change can hide every face from the reader) '
			+ 'and retire this file on purpose if the surface really is gone');
		const uncovered = [];
		for (const [key, { label, body }] of found) {
			const token = key.split(' ')[0];
			const disposition = HOST_FACE_DISPOSITIONS[key] || HOST_FACE_DISPOSITIONS[token];
			if (disposition) {
				assert.ok(disposition.why && disposition.why.length > 20,
					`the disposition for ${key} needs a why — an entry without one is a wish`);
				continue;
			}
			if (!branches.some((b) => reaches(b.branch, token))) {
				uncovered.push(`${label} .${key} — ${body}`);
			}
		}
		assert.deepEqual(uncovered, [],
			'these host faces stack a gradient of ' + SIDEBAR_FILL + ' and no wash-gated branch of our sheet can '
			+ 'address them: under a wash the column already paints that translucent token, so the face paints a '
			+ 'second layer of it (the dark band). Anchor them by class suffix, or record a disposition.');
	});

test('no third-party plugin paints a face of this shape, or every one that does carries a disposition',
	(t) => {
		const files = pluginCorpusFiles();
		if (!files.length) {
			t.skip('no third-party plugin corpus on this machine (no profile node_modules readable) — '
				+ 'the "who else paints this" half stays UNMEASURED, not clean');
			return;
		}
		const owners = new Map();
		for (const { label, text } of files) {
			for (const [key, face] of facesIn(text)) {
				if (!owners.has(key)) owners.set(key, { label, body: face.body });
			}
		}
		const undecided = [];
		for (const [key, { label, body }] of owners) {
			const token = key.split(' ')[0];
			const disposition = PLUGIN_FACE_DISPOSITIONS[key] || PLUGIN_FACE_DISPOSITIONS[token];
			if (disposition && disposition.why && disposition.why.length > 20) continue;
			undecided.push(`${label} .${key} — ${body}`);
		}
		assert.deepEqual(undecided, [],
			'a plugin paints a gradient of ' + SIDEBAR_FILL + ' and no disposition records what we do about it — '
			+ 'our wash-gated anchors address ANY element whose class ends with the suffix, so a second owner is '
			+ 'a scope decision, not a footnote');
	});
