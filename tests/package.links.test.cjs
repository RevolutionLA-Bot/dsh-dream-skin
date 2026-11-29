/**
 * dsh-dream-skin — a shipped document must not link to a file the tarball omits.
 *
 * The npm page renders the packaged README, so a repository-relative link to a
 * doc that is not in `files` is a 404 for anyone installing from the registry.
 * `tests/previews.test.cjs` already enforced this for `docs/previews`; issue #122
 * exposed that every other relative link had the same hole. This gate generalizes
 * the rule to every markdown file the package actually ships.
 *
 * What it does NOT claim: it does not prove an absolute URL is reachable, and it
 * does not police links inside fenced code blocks (those are samples, not links).
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const pkg = require('../package.json');

// npm publishes these regardless of `files`:
// https://docs.npmjs.com/cli/configuring-npm/package-json#files
const ALWAYS_SHIPPED = ['package.json', 'README.md', 'LICENSE', 'LICENCE'];

/** A `files` entry names either one file or a directory subtree. */
function entryMatcher(entry) {
	const clean = entry.replace(/^\.\//, '').replace(/\/$/, '');
	return (rel) => rel === clean || rel.startsWith(clean + '/');
}

function shippedPredicate(files) {
	const entries = files.map(entryMatcher);
	return (rel) => {
		const clean = rel.replace(/^\.\//, '');
		if (ALWAYS_SHIPPED.includes(clean)) return true;
		return entries.some((f) => f(clean));
	};
}

/** Every `.md` on disk that the declared `files` list would publish. */
function shippedMarkdown(files) {
	const ships = shippedPredicate(files);
	const out = [];
	const walk = (dir) => {
		for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
			if (entry.name === 'node_modules' || entry.name === '.git') continue;
			const abs = path.join(dir, entry.name);
			const rel = path.relative(ROOT, abs).split(path.sep).join('/');
			if (entry.isDirectory()) walk(abs);
			else if (entry.name.endsWith('.md') && ships(rel)) out.push(rel);
		}
	};
	walk(ROOT);
	return out.sort();
}

/** Fenced blocks are samples; a `](...)` inside one is not a link. */
function stripFences(text) {
	const out = [];
	let fenced = false;
	for (const line of text.split('\n')) {
		if (/^\s*```/.test(line)) { fenced = !fenced; continue; }
		if (!fenced) out.push(line);
	}
	return out.join('\n');
}

function relativeLinks(text) {
	const links = [];
	for (const m of text.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) links.push(m[1]);
	for (const m of text.matchAll(/(?:href|src)="([^"]+)"/g)) links.push(m[1]);
	return links;
}

/**
 * Relative links that a reader of the published package could not follow.
 * `relFile` is the markdown file's repo-relative path, so `./x` inside
 * `docs/themes-spec.md` resolves to `docs/x`, not to `x`.
 */
function unaddressableLinks(relFile, text, ships) {
	const problems = [];
	const dir = path.posix.dirname(relFile);
	for (const raw of relativeLinks(stripFences(text))) {
		if (/^(https?:|mailto:|#|data:)/.test(raw)) continue;
		const withoutAnchor = raw.split('#')[0];
		if (!withoutAnchor) continue;
		const resolved = path.posix
			.normalize(path.posix.join(dir === '.' ? '' : dir, withoutAnchor))
			.replace(/^\.\//, '');
		if (resolved.startsWith('../')) {
			problems.push(`${relFile}: "${raw}" leaves the package root`);
			continue;
		}
		if (!ships(resolved)) {
			problems.push(`${relFile}: "${raw}" resolves to ${resolved}, which package.json "files" does not ship — npm renders it as a 404`);
		}
	}
	return problems;
}

function allProblems(files = pkg.files) {
	const ships = shippedPredicate(files);
	const problems = [];
	let scanned = 0;
	const shippedDocs = shippedMarkdown(files);
	for (const rel of shippedDocs) {
		const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
		scanned += relativeLinks(stripFences(text)).filter(
			(r) => !/^(https?:|mailto:|#|data:)/.test(r) && r.split('#')[0]
		).length;
		problems.push(...unaddressableLinks(rel, text, ships));
	}
	return { problems, scanned, shippedDocs };
}

test('shipped documents: every relative link resolves to a file the tarball carries', () => {
	const { problems, scanned, shippedDocs } = allProblems();
	assert.deepEqual(problems, [], `\n${problems.join('\n')}\n`);
	// Non-vacuous: the scan has to have seen real files and real relative links.
	assert.ok(shippedDocs.includes('README.md'), `README.md must be in the shipped markdown set, saw ${JSON.stringify(shippedDocs)}`);
	assert.ok(shippedDocs.length >= 2, `expected README plus at least one shipped doc, saw ${JSON.stringify(shippedDocs)}`);
	assert.ok(scanned > 0, 'the scan found no relative links at all — the extractor is broken, not the docs');
});

/**
 * Issue #6 (blue team): the scan above only sees documents the TARBALL carries, so a
 * document we author but do not ship went unchecked — `docs/release-notes.md` carried
 * eight links written against the REPOSITORY ROOT (`./docs/desktop-support.md`,
 * `./docs/themes-spec.md`, `CHANGELOG.md`). Markdown resolves a relative link against
 * the FILE's own directory, so from inside `docs/` those render as `docs/docs/…` and
 * every 「完整诚实清单」 entry in that file opened a 404. This is the counterpart rule
 * for documents we author, shipped or not: the target has to exist on disk.
 *
 * `research/` is deliberately out of scope: those files are byte-pinned copies of OTHER
 * repositories' READMEs, so their relative links point into those repositories. Editing
 * them to satisfy this gate would corrupt the snapshot the directory exists to preserve.
 */
const AUTHORED_SKIP_DIRS = ['node_modules', '.git', '.qoder', '.workbuddy', 'research'];

function authoredMarkdown(dir = ROOT, acc = []) {
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		if (AUTHORED_SKIP_DIRS.includes(entry.name)) continue;
		const abs = path.join(dir, entry.name);
		if (entry.isDirectory()) authoredMarkdown(abs, acc);
		else if (entry.name.endsWith('.md')) acc.push(path.relative(ROOT, abs).split(path.sep).join('/'));
	}
	return acc.sort();
}

/** Relative targets that are absent on disk, resolved from the document's own directory. */
function missingRelativeTargets(relFile, text) {
	const problems = [];
	const dir = path.posix.dirname(relFile);
	for (const raw of relativeLinks(stripFences(text))) {
		if (/^(https?:|mailto:|#|data:|\/)/.test(raw)) continue;
		const target = raw.split('#')[0];
		if (!target) continue;
		const resolved = path.posix.normalize(path.posix.join(dir === '.' ? '' : dir, target));
		if (resolved.startsWith('..')) {
			problems.push(`${relFile}: "${raw}" leaves the repository root`);
			continue;
		}
		if (!fs.existsSync(path.join(ROOT, resolved))) {
			problems.push(`${relFile}: "${raw}" resolves to ${resolved}, which does not exist — a reader gets a 404`);
		}
	}
	return problems;
}

test('authored documents: every relative link opens on disk (issue #6)', () => {
	const files = authoredMarkdown();
	const problems = [];
	let scanned = 0;
	for (const rel of files) {
		const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
		scanned += relativeLinks(stripFences(text)).filter((r) => !/^(https?:|mailto:|#|data:|\/)/.test(r) && r.split('#')[0]).length;
		problems.push(...missingRelativeTargets(rel, text));
	}
	assert.deepEqual(problems, [], `\n${problems.join('\n')}\n`);
	// Non-vacuous: the document issue #6 is about has to be inside the scanned set, and the
	// scan has to have seen real links, or this gate is checking an empty room.
	assert.ok(files.includes('docs/release-notes.md'), `docs/release-notes.md must be scanned, saw ${files.length} files`);
	assert.ok(scanned > 100, `expected the authored corpus to carry real relative links, saw ${scanned}`);

	// Mutation legs: the exact shape issue #6 reported must redden, the corrected forms must not.
	const issue6 = missingRelativeTargets('docs/release-notes.md', '完整诚实清单见 **[docs/desktop-support.md](./docs/desktop-support.md)**。');
	assert.equal(issue6.length, 1, 'the repository-root form must be a problem');
	assert.match(issue6[0], /docs\/docs\/desktop-support\.md/, issue6[0]);
	assert.deepEqual(
		missingRelativeTargets('docs/release-notes.md', '完整诚实清单见 [docs/desktop-support.md](./desktop-support.md)'),
		[], 'the directory-relative form is the fix and must stay green'
	);
	assert.equal(
		missingRelativeTargets('docs/release-notes.md', '详见 [CHANGELOG](CHANGELOG.md)。').length, 1,
		'a bare CHANGELOG.md from inside docs/ resolves to docs/CHANGELOG.md and must redden'
	);
	assert.deepEqual(
		missingRelativeTargets('docs/release-notes.md', '详见 [CHANGELOG](../CHANGELOG.md)。'),
		[], 'the ../ form matches the file issue #6 used as its own correct example'
	);
	assert.deepEqual(
		missingRelativeTargets('docs/release-notes.md', '```\n见 [x](./docs/desktop-support.md)\n```'),
		[], 'a fenced sample is not a link'
	);
	assert.equal(
		missingRelativeTargets('docs/release-notes.md', '见 [x](../../etc/passwd)').length, 1,
		'a target that leaves the repository is a problem'
	);
});

/**
 * Where the project says it lives (2026-11-04: the GitHub account was suspended, the repository
 * returns 404 anonymously, and the canonical home moved to GitCode). Pointer documents are the
 * ones a reader follows to FIND the project, so they may not carry the dead coordinate — and they
 * may not carry a URL that was never verified either. Each forbidden shape below was measured, not
 * assumed: `github.com/RevolutionLA/dsh-dream-skin` → 404; `raw.githubusercontent.com/…` → 404 (the
 * preview images are that host); `gitcode.com/LLLAAAAA/dsh-dream-skin/releases` → the SPA shell at
 * the same 5,792 bytes a bogus path returns, i.e. unverifiable; `…/adversarial-review` → a JSON 404.
 * History is NOT a pointer: CHANGELOG.md and docs/evidence/* keep their GitHub-era numbers and
 * prose on purpose, because those sentences record where something happened, not where to find it —
 * rewriting them would quietly rewrite the record. The exemption is about CLAIMS, not about URLs:
 * `docs/release-notes.md` therefore IS a pointer document (its 610/610 line stays exactly as
 * measured, but its link to our own CHANGELOG has to open).
 */
const POINTER_DOCS = [
	'README.md', 'package.json', 'CONTRIBUTING.md',
	'docs/i18n/README.de.md', 'docs/i18n/README.en.md', 'docs/i18n/README.es.md', 'docs/i18n/README.fr.md',
	'docs/i18n/README.ja.md', 'docs/i18n/README.ko.md', 'docs/i18n/README.ru.md',
	'docs/publishing-to-npm.md', 'docs/case-study-listed-not-served.md', 'docs/release-notes.md',
	'.github/ISSUE_TEMPLATE/config.yml', '.agents/skills/dsh-skin-install/SKILL.md'
];

const FORBIDDEN_IN_POINTERS = [
	[/https:\/\/github\.com\/RevolutionLA\/dsh-dream-skin/g, '指向已封禁 GitHub 账号的仓库地址（匿名实测 404）'],
	[/https:\/\/raw\.githubusercontent\.com\/RevolutionLA\/dsh-dream-skin/g, '指向 GitHub raw 的资源地址（已 404，预览图就是走这里）'],
	[/https:\/\/gitcode\.com\/LLLAAAAA\/dsh-dream-skin\/releases/g, 'GitCode 的 releases 页面无法验证（服务器对假路径回同一份 SPA 外壳），别写成导航链接'],
	[/https:\/\/gitcode\.com\/LLLAAAAA\/adversarial-review/g, '这个仓库在 GitCode 上不存在（该地址实测返回 JSON 404）'],
	[/github:RevolutionLA\/dsh-dream-skin/g, '`dsh plugin add` 的 GitHub shorthand（账号封禁后 `npm view` 回报 "Your account is suspended"，无法解析）']
];

function pointerHomeProblems(rel, text) {
	const problems = [];
	for (const [re, why] of FORBIDDEN_IN_POINTERS) {
		const hits = text.match(re);
		if (hits) problems.push(`${rel}: ${hits.length}× ${hits[0]} — ${why}`);
	}
	return problems;
}

/**
 * The archive exemption is narrower than it was before the 2026-11-14 recovery round.
 * History keeps its CLAIMS: old CI readings, release coordinates, evidence transcripts,
 * all still naming `github.com/RevolutionLA/...`. But the eight
 * `<https://github.com/RevolutionLA/.../releases/tag/vX>` autolinks in CHANGELOG and the
 * `[Fixed source](...)` link in the Store evidence were demoted to scheme-less inline
 * code: a clickable dead address inside an archive is still a dead address a reader can
 * click, so it is navigation, not a record of where something happened.
 *
 * This is the counterpart gate for documents that are deliberately NOT in POINTER_DOCS.
 * It forbids only RENDERED clickable forms — prose, inline code and verbatim fenced
 * transcripts stay legal. The fence matters: the Store evidence ships the reviewer's
 * 2026-10-15 comment byte-for-byte, and that comment ends with a `[Fixed source](...)`
 * link into the suspended account. Inside ```text it is literal text, not an anchor;
 * editing it would break the sha256 witness in tests/client.audit_surface.test.cjs.
 */
function archiveLinkProblems(rel, text) {
	const problems = [];
	const clickable = /\]\((https:\/\/(?:github\.com|raw\.githubusercontent\.com)\/RevolutionLA\/dsh-dream-skin[^)\s]*)\)|<(https:\/\/(?:github\.com|raw\.githubusercontent\.com)\/RevolutionLA\/dsh-dream-skin[^>\s]*)>/g;
	for (const m of stripFences(text).matchAll(clickable)) {
		problems.push(`${rel}: archive still exposes a clickable dead address ${m[1] || m[2]}`);
	}
	return problems;
}

/**
 * docs/publishing-to-npm.md quotes the `files` whitelist as a runbook instruction.
 * A stale example is not a typo: it tells the release manager to ship documents
 * the tarball does not carry (it used to claim docs/i18n and desktop-support were
 * published). Compare the verbatim JSON snippet against the live package.json.
 */
function runbookFilesProblems(text, files) {
	const m = text.match(/"files"\s*:\s*(\[[^\]]*\])/);
	if (!m) return ['docs/publishing-to-npm.md: no verbatim `"files": [...]` example — the runbook lost its measured copy'];
	let listed;
	try { listed = JSON.parse(m[1]); }
	catch (e) { return [`docs/publishing-to-npm.md: the files example does not parse as JSON: ${e.message}`]; }
	if (!Array.isArray(listed) || listed.length !== files.length || listed.some((v, i) => v !== files[i])) {
		return [`docs/publishing-to-npm.md: the runbook lists ${JSON.stringify(listed)}, package.json actually ships ${JSON.stringify(files)}`];
	}
	return [];
}

test('migration: no pointer document still points at the dead GitHub coordinate', () => {
	const problems = [];
	for (const rel of POINTER_DOCS) {
		if (!fs.existsSync(path.join(ROOT, rel))) { problems.push(`${rel}: listed as a pointer document but the file is gone`); continue; }
		problems.push(...pointerHomeProblems(rel, fs.readFileSync(path.join(ROOT, rel), 'utf8')));
	}
	assert.deepEqual(problems, [], `\n${problems.join('\n')}\n`);
	// The set has to be the documents that actually carry the coordinate, or this is a gate
	// over an empty room.
	assert.ok(POINTER_DOCS.includes('README.md') && POINTER_DOCS.includes('package.json'),
		'README and package.json must be in the pointer set');
	const shippedReadme = shippedMarkdown(pkg.files).includes('README.md');
	assert.ok(shippedReadme, 'README.md has to be shipped for this to matter to npm readers');
});

test('mutation: each forbidden coordinate reddens by name, and history stays exempt', () => {
	const dead = 'https://github.com/RevolutionLA/dsh-dream-skin';
	const cases = [
		[`[仓库](${dead})`, /github\.com\/RevolutionLA/],
		[`![预览](${dead.replace('github.com/RevolutionLA', 'raw.githubusercontent.com/RevolutionLA')}/main/docs/previews/abyss.png)`, /raw\.githubusercontent/],
		[`从 [Releases](${dead.replace('github.com/RevolutionLA', 'gitcode.com/LLLAAAAA')}/releases) 下载`, /releases/],
		[`[adversarial-review](https://gitcode.com/LLLAAAAA/adversarial-review)`, /adversarial-review/],
		[`dsh plugin --profile web add 'github:RevolutionLA/dsh-dream-skin#abc'`, /github:RevolutionLA/]
	];
	for (const [text, expect] of cases) {
		const problems = pointerHomeProblems('README.md', text);
		assert.ok(problems.length > 0, `this text must not pass the pointer gate: ${text}`);
		assert.ok(problems.some((p) => expect.test(p)), `the problem must name the shape, got: ${problems.join('; ')}`);
	}
	// And the exemption is a decision, not an oversight — but it is narrow on BOTH sides.
	// What history keeps is its *claims and measurements* (CHANGELOG's old CI readings, evidence
	// transcripts) in scheme-less inline code. A pure navigation link inside an archive is not a
	// claim about the past, so those were demoted in the recovery round, and `docs/release-notes.md`
	// (which links our own CHANGELOG for navigation) stays in the gated set. Every leg below has a
	// mutation: a green check that cannot go red is not a check.
	const archives = ['CHANGELOG.md', 'docs/evidence/dsh-store-1411-followup-2026-10-15.md'];
	for (const rel of archives) {
		const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
		assert.ok(!POINTER_DOCS.includes(rel), `${rel} is history, not a pointer — the exemption must be explicit`);
		assert.ok(/github\.com\/RevolutionLA\/dsh-dream-skin/.test(text),
			`${rel}: the GitHub-era measurements were rewritten — this exemption would be checking nothing`);
		assert.deepEqual(archiveLinkProblems(rel, text), [],
			`${rel}: a clickable dead address is navigation, not a historical claim`);
	}
	assert.deepEqual(
		archiveLinkProblems('CHANGELOG.md', '**GitHub Release**：`github.com/RevolutionLA/dsh-dream-skin/releases/tag/v10.29.0`。'),
		[], 'scheme-less inline code records the coordinate without handing the reader a dead link'
	);
	assert.equal(
		archiveLinkProblems('CHANGELOG.md', 'Release: <https://github.com/RevolutionLA/dsh-dream-skin/releases/tag/v10.29.0>').length,
		1, 're-inserting the autolink must redden — the clean archive above is load-bearing'
	);
	assert.equal(
		archiveLinkProblems('CHANGELOG.md', `[Release](${dead}/releases/tag/v10.29.0)`).length,
		1, 're-inserting a markdown link must redden too'
	);
	assert.equal(
		archiveLinkProblems('CHANGELOG.md', `![preview](https://raw.githubusercontent.com/RevolutionLA/dsh-dream-skin/main/docs/previews/abyss.png)`).length,
		1, 'a raw-host image inside an archive is still a dead address'
	);
	assert.equal(
		archiveLinkProblems('CHANGELOG.md', '答复见 <https://github.com/AI-Scarlett/DSH-Store/issues/1411>').length,
		0, 'links to third-party repos that are not the suspended coordinate stay legal'
	);
	// The Store evidence keeps a verbatim transcript that ENDS with the dead coordinate.
	// A fenced ```text block is not rendered as an anchor, and rewriting it would break the
	// sha256 witness — so the gate must be fence-aware in both directions.
	const transcript = '```text\nWe did not execute your tests or a host. [Fixed source](https://github.com/RevolutionLA/dsh-dream-skin/commit/6c5b3c7b4390bf2ba867d6ded90e0ba4d30d5fb2).\n```';
	assert.deepEqual(archiveLinkProblems('docs/evidence/dsh-store-1411-followup-2026-10-15.md', transcript), [],
		'a link inside a verbatim fenced transcript is a record, not a navigation link');
	assert.equal(
		archiveLinkProblems('CHANGELOG.md', transcript.replace(/```text\n|```/g, '')).length,
		1, 'the same link OUTSIDE the fence must redden — the fence-aware exemption is load-bearing'
	);
	assert.ok(POINTER_DOCS.includes('docs/release-notes.md'),
		'docs/release-notes.md links our own CHANGELOG for navigation: its measurements stay frozen, but it must be a gated pointer document');
});

test('mutation: an unshipped relative target reddens, an absolute URL and a shipped target do not', () => {
	const ships = shippedPredicate(pkg.files);
	const unshipped = unaddressableLinks('README.md', '[x](./docs/desktop-support.md)', ships);
	assert.equal(unshipped.length, 1, 'a relative link to a doc outside `files` must be a problem');
	assert.match(unshipped[0], /does not ship/);
	assert.deepEqual(
		unaddressableLinks('README.md', '[x](https://github.com/RevolutionLA/dsh-dream-skin/blob/main/docs/desktop-support.md)', ships),
		[],
		'an absolute URL is always addressable, even when the target is not shipped'
	);
	assert.deepEqual(
		unaddressableLinks('README.md', '[x](./docs/themes-spec.md)', ships),
		[],
		'a relative link to a shipped file must stay green'
	);
	// Directory-relative resolution: `./examples/...` inside docs/ is docs/examples/.
	assert.deepEqual(
		unaddressableLinks('docs/themes-spec.md', '[x](./examples/sample-theme-pack.json)', ships),
		[],
		'resolution must be relative to the document, not to the repository root'
	);
});

test('the package ships runtime files and the Store archive, not maintainer-only docs', () => {
	const files = pkg.files;
	for (const kept of ['locale', 'icon.svg', 'lib/client.js', 'lib/index.js', 'docs/evidence/dsh-store-1411-followup-2026-10-15.md']) {
		assert.ok(files.includes(kept), `${kept} must stay in "files" — a reader depends on it`);
	}
	for (const removed of ['docs/i18n', 'docs/desktop-support.md', 'docs/publishing-to-npm.md', 'docs/design-philosophy.md', 'docs/computed-style-gate-in-ci.md']) {
		assert.ok(!files.includes(removed), `${removed} is maintainer-only; re-adding it inflates every install without serving the runtime`);
	}
	// The publishing runbook quotes `files` verbatim. Its old example claimed
	// docs/i18n and desktop-support were shipped, which they are not. Both the
	// green case and its reverse mutation live here, so the example cannot drift.
	const runbook = fs.readFileSync(path.join(ROOT, 'docs/publishing-to-npm.md'), 'utf8');
	assert.deepEqual(runbookFilesProblems(runbook, files), [],
		'the release runbook must quote exactly the whitelist this tree ships');
	const stale = runbook.replace(/"files"\s*:\s*\[[^\]]*\]/, '"files": ["README.md"]');
	assert.equal(runbookFilesProblems(stale, files).length, 1,
		'a stale runbook example must redden — the green case above is load-bearing');
});
