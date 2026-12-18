/**
 * dsh-dream-skin — 正文颜色 row (GitCode issue #9).
 *
 * The row overrides --dsw-alias-label-primary. 试用 previews the colour on the live token
 * layer WITHOUT writing storage (the button then reads 退出试用); 应用 persists it;
 * 恢复主题色 clears it; leaving the settings page while a 试用 is on reverts it.
 *
 * Admission rules (CONTRIBUTING.md 「测试准入规则」): the behaviour cases sample intermediate
 * and final points, and the two mutation legs at the end break the fix on a COPY of the
 * bundle and require the same observable to move.
 */
const { test, after } = require('node:test');
const assert = require('node:assert');
const { buildSandbox, makeRequire, makeApplyContext, CODE, releaseAllIntervals } = require('./fixtures/page-sandbox.cjs');
const { buildSettingsPage, findOne, firstText, inputTypes } = require('./fixtures/settings-render.cjs');

const ROW = 'dream-skin-text-color';
const KEY = 'dsh-dream-skin:text-color';
const TOKEN = '--dsw-alias-label-primary';

after(releaseAllIntervals);

function boot(seed) {
	const h = buildSandbox({ seed: seed || {} });
	const ctx = makeApplyContext(h);
	h.factory(makeRequire()).apply(ctx);
	return { h, ctx };
}

/** The token's value on the newest LIVE override layer, or undefined. */
function textToken(ctx) {
	const live = ctx.liveTokenLayers();
	if (live.length === 0) return undefined;
	const layer = live[live.length - 1].overrides;
	return layer ? layer[TOKEN] : undefined;
}

const buttonByKey = (nodes, key) => findOne(nodes, (node) => node.tag === 'button' && firstText([node]) === key);

test('issue #9: 试用 previews --dsw-alias-label-primary without writing storage; 退出试用 reverts', () => {
	const { h, ctx } = boot();
	const bag = ctx.actionBags[ROW];
	assert.ok(bag, 'the row injected its action bag');
	assert.equal(textToken(ctx), undefined, 'control: no 正文颜色 override at boot');
	assert.equal(h.localStorage.getItem(KEY), null);

	bag.previewTextColor('#ff8800');
	assert.deepEqual(textToken(ctx), { light: '#ff8800', dark: '#ff8800' }, 'the preview colour is on the live layer');
	assert.equal(h.localStorage.getItem(KEY), null, '试用 writes nothing — leaving without 应用 cannot persist it');

	bag.exitTextColorPreview();
	assert.equal(textToken(ctx), undefined, '退出试用 drops the token back to the theme');
	assert.equal(h.localStorage.getItem(KEY), null);

	bag.previewTextColor('#abc');
	assert.deepEqual(textToken(ctx), { light: '#aabbcc', dark: '#aabbcc' }, 'a 3-digit hex is normalised like the accent box');
	bag.exitTextColorPreview();
});

test('issue #9: 应用 persists the colour, 退出试用 returns to it, 恢复主题色 clears it, boot re-applies it', () => {
	const { h, ctx } = boot();
	const bag = ctx.actionBags[ROW];

	bag.applyTextColor('#12ABEF');
	assert.equal(h.localStorage.getItem(KEY), '#12abef', '应用 writes the normalised colour');
	assert.deepEqual(textToken(ctx), { light: '#12abef', dark: '#12abef' });

	// a preview on top of an applied colour: the preview wins, and exiting falls back to APPLIED
	bag.previewTextColor('#ff8800');
	assert.deepEqual(textToken(ctx), { light: '#ff8800', dark: '#ff8800' });
	bag.exitTextColorPreview();
	assert.deepEqual(textToken(ctx), { light: '#12abef', dark: '#12abef' }, '退出试用 returns to the applied colour, not the theme');

	// 应用 while previewing persists the new colour and ends the preview
	bag.previewTextColor('#ff8800');
	bag.applyTextColor('#ff8800');
	assert.equal(h.localStorage.getItem(KEY), '#ff8800');
	assert.deepEqual(textToken(ctx), { light: '#ff8800', dark: '#ff8800' });

	bag.clearTextColor();
	assert.equal(h.localStorage.getItem(KEY), null, '恢复主题色 removes the key — absent IS the default');
	assert.equal(textToken(ctx), undefined);

	const second = boot({ [KEY]: '#12abef' });
	assert.deepEqual(textToken(second.ctx), { light: '#12abef', dark: '#12abef' }, 'a stored colour is applied at boot');
});

test('issue #9 row: 试用 ⇄ 退出试用, 应用 and 恢复主题色 are wired to the bag', () => {
	const page = buildSettingsPage({});
	const row = page.renderRow(ROW);
	assert.deepEqual(inputTypes(row), ['text', 'color'], 'one hex box and one colour well');
	const idle = buttonByKey(row, 'textColor.preview');
	assert.ok(idle, 'the 试用 button is rendered');
	assert.equal(idle.props.disabled, true, 'no colour chosen yet: 试用 is disabled');
	assert.equal(buttonByKey(row, 'accent.apply').props.disabled, true, 'no draft: 应用 is disabled');
	assert.ok(buttonByKey(row, 'accent.clear'), '恢复主题色 is always present');

	// A pinned draft stands in for the colour the well would have set.
	const armed = buildSettingsPage({ hookInitials: { 'TextColorRow#0': '#ff8800' } });
	const calls = [];
	const actions = armed.actionsOf(ROW);
	actions.previewTextColor = (value) => calls.push(['preview', value]);
	actions.applyTextColor = (value) => calls.push(['apply', value]);
	const armedRow = armed.renderRow(ROW);
	assert.equal(buttonByKey(armedRow, 'textColor.preview').props.disabled, false, 'a valid draft enables 试用');
	assert.equal(buttonByKey(armedRow, 'accent.apply').props.disabled, false, 'a valid draft enables 应用');
	buttonByKey(armedRow, 'textColor.preview').props.onClick();
	assert.deepEqual(calls, [['preview', '#ff8800']], '试用 previews the draft');
	buttonByKey(armedRow, 'accent.apply').props.onClick();
	assert.deepEqual(calls[1], ['apply', '#ff8800'], '应用 persists the draft');

	// While previewing the button reads 退出试用 and its click exits the preview.
	const previewing = buildSettingsPage({ hookInitials: { 'TextColorRow#0': '#ff8800', 'TextColorRow#1': true } });
	const exits = [];
	const pActions = previewing.actionsOf(ROW);
	pActions.exitTextColorPreview = () => exits.push('exit');
	const previewRow = previewing.renderRow(ROW);
	const exitBtn = buttonByKey(previewRow, 'textColor.exitPreview');
	assert.ok(exitBtn, 'while previewing the button reads 退出试用');
	assert.equal(buttonByKey(previewRow, 'textColor.preview'), null, 'and 试用 is gone');
	exitBtn.props.onClick();
	assert.deepEqual(exits, ['exit'], '退出试用 ends the preview');
});

test('issue #9: leaving the settings page while a 试用 is on reverts it (the unmount cleanup)', () => {
	const page = buildSettingsPage({ hookInitials: { 'TextColorRow#0': '#ff8800', 'TextColorRow#1': true } });
	const exits = [];
	const actions = page.actionsOf(ROW);
	actions.exitTextColorPreview = () => exits.push('exit');
	page.renderRow(ROW);
	const cleanups = page.effects.map((effect) => effect());
	assert.equal(cleanups.filter((c) => typeof c === 'function').length, 1, 'the row registers exactly one unmount cleanup');
	cleanups[0]();
	assert.deepEqual(exits, ['exit'], 'unmounting the row ends a 试用 that was never applied');
});

test('mutation: a 试用 that ignores the preview variable reddens the preview case', () => {
	const anchor = 'const active = textColorPreview !== null ? textColorPreview : readTextColor();';
	assert.equal(CODE.split(anchor).length - 1, 1, 'the preview branch anchor must occur exactly once');
	const mutated = CODE.replace(anchor, 'const active = readTextColor();');
	const { ctx } = bootWith(mutated);
	const bag = ctx.actionBags[ROW];
	bag.previewTextColor('#ff8800');
	assert.equal(textToken(ctx), undefined, 'without the preview branch 试用 paints nothing — this is the leg the shipped bundle fails');
});

test('mutation: dropping the unmount cleanup lets a 试用 outlive the settings page', () => {
	const anchor = '(0, _react.useEffect)(() => () => { exitTextColorPreview(); }, []);';
	assert.equal(CODE.split(anchor).length - 1, 1, 'the unmount effect anchor must occur exactly once');
	const mutated = CODE.replace(anchor, '(0, _react.useEffect)(() => () => {}, []);');
	const page = buildSettingsPage({ code: mutated, hookInitials: { 'TextColorRow#0': '#ff8800', 'TextColorRow#1': true } });
	const exits = [];
	const actions = page.actionsOf(ROW);
	actions.exitTextColorPreview = () => exits.push('exit');
	page.renderRow(ROW);
	for (const cleanup of page.effects.map((effect) => effect())) if (typeof cleanup === 'function') cleanup();
	assert.deepEqual(exits, [], 'with the cleanup emptied the preview outlives the page — the shipped bundle calls exit here');
});

function bootWith(code) {
	const h = buildSandbox({ code });
	const ctx = makeApplyContext(h);
	h.factory(makeRequire()).apply(ctx);
	return { h, ctx };
}
