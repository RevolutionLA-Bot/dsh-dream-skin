/**
 * dsh-dream-skin — coexistence with another appearance plugin (GitCode issue #5).
 *
 * WHY THIS FILE EXISTS. R1/R2 in client.smoke.test.cjs pin convergence against a host
 * that answers `overrideTokens()` with a SYNCHRONOUS `theme/change`, and they pass. They
 * cannot see the shape a co-installed glass plugin actually has: it answers on a LATER
 * task (MutationObserver / rAF / setTimeout), which lands AFTER our `_applyingWallpaper`
 * guard has been cleared and therefore re-arms the deferred re-resolve in `syncSkin`.
 * With an unconditional republish that is an endless ping-pong, measured on this harness
 * before the fix at +82 of our own publishes inside a 2s window and still climbing.
 *
 * The neighbour below is deliberately WELL BEHAVED: it ignores its own publishes and only
 * answers ours. A neighbour that loops on its own echo proves nothing about this plugin.
 *
 * Admission rules (CONTRIBUTING.md 「测试准入规则」): every case samples an intermediate AND
 * a final point, each convergence case carries a LOWER bound (a dead layer "settles" too),
 * both publish branches are exercised (popup wash and wallpaper wash), and the mutation leg
 * at the end breaks the fix on a COPY of the bundle (`buildSandbox({ code })`) and requires
 * the same observable to move.
 */
const { test } = require('node:test');
const assert = require('node:assert');
const { buildSandbox, makeRequire, makeApplyContext, CODE, releaseAllIntervals } = require('./fixtures/page-sandbox.cjs');
const { sleep } = require('./fixtures/converge.cjs');

const OURS = 'dsh-dream-skin:appearance';
const NEIGHBOUR = 'neighbour:glass';
/** Past this many publishes the cycle is proven; stop emitting so a runaway cannot hang the suite. */
const BREAKER = 400;

const MIDNIGHT = { id: 'midnight', colorScheme: 'dark', tokens: {
	'--dsw-alias-bg-base': '#0b0b0e',
	'--dsw-alias-bg-layer-2': 'rgba(22, 22, 28, 0.85)'
} };
const EMBER = { id: 'ember', colorScheme: 'dark', tokens: {
	'--dsw-alias-bg-base': '#16110d',
	'--dsw-alias-bg-layer-2': 'rgba(36, 28, 20, 0.85)'
} };

/**
 * Mount the bundle against an emitting host plus a deferred neighbour.
 * `neighbourFirst` puts the neighbour in the listener list BEFORE apply(), so it also
 * sees the boot publish — the cycle then has a chance to start at all.
 */
function mount({ code = null, neighbourFirst = true, seed = null, breaker = BREAKER } = {}) {
	const handlers = [];
	const counts = { ours: 0, theirs: 0 };
	const published = new Map();
	let active = MIDNIGHT;
	let lastSource = null;
	const snapshot = () => ({ preference: active.id, active, themes: [active], revision: counts.ours + counts.theirs });
	const emit = () => { for (const fn of [...handlers]) fn(snapshot()); };
	const theme = {
		register() { return () => {}; },
		setTheme() {},
		getTheme() { return snapshot(); },
		overrideTokens(source, tokens) {
			if (source === OURS) { counts.ours += 1; published.set(source, tokens); } else counts.theirs += 1;
			lastSource = source;
			if (counts.ours + counts.theirs < breaker) emit();
			return () => {};
		}
	};
	const h = buildSandbox({ code });
	h.localStorage.setItem('dsh-dream-skin:modal-opacity', '0.95');
	// Extra storage lets a case arm the OTHER publish branch (the wallpaper wash) instead
	// of only the popup one. Blue-team B10: a file that only ever seeds modal-opacity
	// exercises shadeTokens2 not at all, and says nothing about the branch that has no
	// `_applyingWallpaper` guard of its own.
	if (seed) for (const [k, v] of Object.entries(seed)) h.localStorage.setItem(k, v);
	const attach = (ctx) => {
		ctx.on = (ev, fn) => { if (ev === 'theme/change') handlers.push(fn); return () => {}; };
		return ctx;
	};
	const neighbour = () => handlers.push(() => {
		if (lastSource !== OURS) return;
		setTimeout(() => theme.overrideTokens(NEIGHBOUR, { '--neighbour-glass': { light: '#ffffff', dark: '#000000' } }), 0);
	});
	if (neighbourFirst) neighbour();
	const ctx = attach({ ...makeApplyContext(h), theme });
	h.factory(makeRequire()).apply(ctx);
	if (!neighbourFirst) neighbour();
	const teardown = () => {
		for (const d of ctx.disposers) { try { d(); } catch { /* a stale generation's cleanup is not this case's subject */ } }
		releaseAllIntervals();
	};
	return { h, ctx, theme, counts, published, emit, attach, teardown, breaker, setActive: (next) => { active = next; } };
}

/** The settled layer-2 dark entry — the channel issue #67's deferred re-resolve owns. */
const layer2Dark = (page) => page.published.get(OURS)['--dsw-alias-bg-layer-2'].dark;

test('issue #5: a deferred neighbour does not keep our token layer republishing', async () => {
	const page = mount();
	await sleep(200);
	const base = { ...page.counts };
	await sleep(500);
	const s1 = { ...page.counts };
	await sleep(2000);
	const s2 = { ...page.counts };
	page.teardown();
	// Blue-team B8: every assertion below is also satisfied by a DEAD layer — measured,
	// ours=0/theirs=0 "settles" perfectly. So first prove the cycle had a chance to start:
	// we installed a layer, and the deferred neighbour answered it at least once.
	assert.ok(base.ours >= 1, `our token layer actually installed (base ${base.ours}) — a dead layer also "settles"`);
	assert.ok(base.theirs >= 1, `the deferred neighbour actually answered (base ${base.theirs}) — otherwise nothing was ever fed back`);
	assert.equal(s2.ours, s1.ours, `our publishes settle: +500ms=${s1.ours} then +2500ms=${s2.ours}`);
	assert.equal(s2.theirs, s1.theirs, `the neighbour settles too: +500ms=${s1.theirs} then +2500ms=${s2.theirs}`);
	assert.ok(s2.ours - base.ours < 10, `boot publishes a bounded number of times (base ${base.ours}, settled ${s2.ours})`);
	assert.ok(s2.ours + s2.theirs < BREAKER, 'the publish circuit breaker never tripped');
});

test('issue #5: a real skin switch still lands the new hue beside the neighbour, then settles', async () => {
	// The idempotence guard must not freeze the layer: a genuine change still publishes.
	const page = mount();
	await sleep(200);
	assert.equal(layer2Dark(page), 'rgba(22, 22, 28, 0.95)', 'boot resolves layer-2 from midnight');
	const base = { ...page.counts };
	page.setActive(EMBER);
	page.emit();
	await sleep(500);
	const s1 = { ...page.counts };
	await sleep(2000);
	const s2 = { ...page.counts };
	const settled = layer2Dark(page);
	page.teardown();
	assert.equal(settled, 'rgba(36, 28, 20, 0.95)', 'the settled layer-2 carries the ember hue at the stored alpha');
	assert.equal(s2.ours, s1.ours, `the switch settles: +500ms=${s1.ours} then +2500ms=${s2.ours}`);
	assert.equal(s2.theirs, s1.theirs, `the neighbour settles: +500ms=${s1.theirs} then +2500ms=${s2.theirs}`);
	assert.ok(s2.ours - base.ours >= 1, 'the switch published at least once — a frozen layer would also "settle"');
	assert.ok(s2.ours - base.ours < 10, `one switch publishes a bounded number of times (${base.ours} -> ${s2.ours})`);
});

test('issue #5: the wallpaper wash branch converges beside the neighbour and keeps its canvas weight', async () => {
	// Blue-team B10: the two cases above seed modal-opacity only, so they exercise the popup
	// branch alone. The wallpaper branch (shadeTokens2) publishes a DIFFERENT map and its
	// combined publish sits outside the `_applyingWallpaper` guard, so it needs its own
	// convergence reading rather than inheriting the popup one.
	const page = mount({ seed: {
		'dsh-dream-skin:wallpaper-kind': 'gradient',
		'dsh-dream-skin:wallpaper-gradient': 'linear-gradient(135deg, #222 0%, #444 100%)',
		'dsh-dream-skin:wallpaper-opacity': '0.6'
	} });
	await sleep(200);
	const base = { ...page.counts };
	const fill = () => page.published.get(OURS)['--dsh-dream-skin-page-fill'];
	assert.ok(page.published.get(OURS), 'our layer installed at all');
	assert.equal(fill().dark, '60%', 'the wallpaper branch really ran — its canvas weight is on the layer');
	await sleep(500);
	const s1 = { ...page.counts };
	await sleep(2000);
	const s2 = { ...page.counts };
	const settled = fill().dark;
	page.teardown();
	assert.ok(base.ours >= 1, `we published (base ${base.ours})`);
	assert.ok(base.theirs >= 1, `the deferred neighbour answered (base ${base.theirs})`);
	assert.equal(settled, '60%', 'the settled layer still carries the wallpaper canvas weight');
	assert.equal(s2.ours, s1.ours, `the wallpaper branch settles: +500ms=${s1.ours} then +2500ms=${s2.ours}`);
	assert.equal(s2.theirs, s1.theirs, `the neighbour settles: +500ms=${s1.theirs} then +2500ms=${s2.theirs}`);
	assert.ok(s2.ours + s2.theirs < BREAKER, 'the publish circuit breaker never tripped');
});

// ---------------------------------------------------------------------------
// Mutation leg. It breaks the fix on a COPY of the shipped source and requires the
// same observable the convergence case reads to move. The anchor is asserted present
// first: a drifted anchor must fail loudly, never quietly test pristine code
// (CONTRIBUTING rule 3).
//
// The per-apply signature reset in apply() is NOT pinned here: on this emitting-host
// harness the map is never identical at the second generation's first publish, so a
// local leg would be always-green. It is pinned by the non-emitting fiber gates —
// removing that one line reddens client.fiber.test.cjs:116 / :166 and
// client.fiber.page_scope.test.cjs:231 / :252 (measured: 0 live token layers).
// ---------------------------------------------------------------------------

/** Replace an exact anchor once, or fail naming it. Uniqueness is asserted, not assumed:
 * `String.replace` with a string pattern edits the FIRST hit, so a duplicated anchor would
 * leave a second, intact copy of the guard and the leg would quietly test pristine code. */
function mutate(anchor, replacement) {
	assert.ok(CODE.includes(anchor), `mutation anchor is no longer in the bundle: ${anchor.trim()}`);
	assert.equal(CODE.split(anchor).length - 1, 1, `mutation anchor must be unique in the bundle: ${anchor.trim()}`);
	return CODE.replace(anchor, replacement);
}

test('mutation: removing the idempotence early-return restores the endless ping-pong', async () => {
	const code = mutate(
		'\t\t\t\t\tif (combinedOverrideDispose !== null && signature === combinedOverrideSignature) return;\n',
		''
	);
	// Blue-team B9: at BREAKER=400 this leg's judgement depends on machine speed — a faster
	// box trips the breaker inside the window, the counts stop climbing, and `s2.ours >
	// s1.ours` goes false for an environmental reason that looks like "the guard was not
	// load-bearing". Give the leg its own headroom and assert the breaker stayed open, so a
	// machine that outruns even this fails with the real cause named.
	const page = mount({ code, breaker: BREAKER * 10 });
	await sleep(200);
	await sleep(500);
	const s1 = { ...page.counts };
	await sleep(2000);
	const s2 = { ...page.counts };
	page.teardown();
	assert.ok(s2.ours + s2.theirs < page.breaker,
		`the breaker stayed open (${s2.ours + s2.theirs} < ${page.breaker}) — otherwise the counts below stopped climbing for the wrong reason`);
	assert.ok(s2.ours > s1.ours,
		`without the guard our publishes keep climbing (${s1.ours} -> ${s2.ours}) — the convergence case above is the one that reddens`);
});