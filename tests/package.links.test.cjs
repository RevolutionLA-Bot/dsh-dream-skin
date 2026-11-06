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
	[/https:\/\/gitcode\.com\/LLLAAAAA\/adversarial-review/g, '这个仓库在 GitCode 上不存在（该地址实测返回 JSON 404）']
];

function pointerHomeProblems(rel, text) {
	const problems = [];
	for (const [re, why] of FORBIDDEN_IN_POINTERS) {
		const hits = text.match(re);
		if (hits) problems.push(`${rel}: ${hits.length}× ${hits[0]} — ${why}`);
	}
	return problems;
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
		[`[adversarial-review](https://gitcode.com/LLLAAAAA/adversarial-review)`, /adversarial-review/]
	];
	for (const [text, expect] of cases) {
		const problems = pointerHomeProblems('README.md', text);
		assert.ok(problems.length > 0, `this text must not pass the pointer gate: ${text}`);
		assert.ok(problems.some((p) => expect.test(p)), `the problem must name the shape, got: ${problems.join('; ')}`);
	}
	// And the exemption is a decision, not an oversight — but it is narrow: what history keeps
	// is its *claims and measurements* (CHANGELOG's old CI readings, evidence transcripts). A pure
	// navigation link inside an archive is not a claim about the past, so `docs/release-notes.md`'s
	// "全文见 CHANGELOG.md" link was re-pointed while its 610/610 line stayed exactly as measured.
	// Both directions are pinned here: rewriting history would fail the first, and quietly
	// dropping the archive's navigation link out of the gated set would fail the second.
	assert.ok(fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8').includes(dead),
		'the archive exemption assumes CHANGELOG still cites the GitHub-era coordinates — if they were rewritten, this leg is checking nothing');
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
});
