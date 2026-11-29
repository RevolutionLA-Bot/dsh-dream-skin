'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { parseTapSummary, readmeProblems } = require('../scripts/check-suite-readme.cjs');

const summary = { tests: 4, pass: 3, fail: 0, skipped: 1 };
const tap = '# tests 4\n# pass 3\n# fail 0\n# skipped 1\n';
const doc = 'intro\n**版本 1.2.3（2026-01-01）**：回归门 **4** 条（3 通过 / 1 具名环境跳过，0 失败）\n**版本 1.2.2**：回归门 **99** 条\n';

test('suite README gate: a real TAP summary is required and its arithmetic must close', () => {
	assert.deepEqual(parseTapSummary(tap), summary);
	assert.throws(() => parseTapSummary('# tests 4\n# pass 4\n'), /exactly one/);
	assert.throws(() => parseTapSummary('# tests 4\n# pass 2\n# fail 0\n# skipped 1\n'), /do not add up/);
	assert.throws(() => parseTapSummary('# tests 4\n# pass 3\n# fail 1\n# skipped 0\n'), /failing/);
});

test('suite README gate: total, pass and named-skip counts are all checked in the CURRENT block', () => {
	assert.deepEqual(readmeProblems(doc, summary), []);
	for (const bad of [
		doc.replace('**4** 条', '**5** 条'),
		doc.replace('3 通过', '4 通过'),
		doc.replace('1 具名环境跳过', '0 具名环境跳过')
	]) assert.ok(readmeProblems(bad, summary).length > 0, bad);
	const historicalOnly = doc.replace('回归门 **4** 条', '回归门 **99** 条').replace('回归门 **99** 条\n', '回归门 **4** 条\n');
	assert.ok(readmeProblems(historicalOnly, summary).length > 0,
		'a historical total must not rescue the current block');
});
