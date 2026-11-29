'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { statsProblems } = require('../scripts/check-stats.cjs');

function valid() {
	return {
		meta: { downloads: { warning: null }, stars: { segments: [{ platform: 'gitcode', warning: null }] } },
		downloads: [{ date: '2026-11-27', value: 10 }, { date: '2026-11-28', value: 12 }],
		stars: { github: [{ date: '2026-08-15', value: 6 }, { date: '2026-11-02', value: 301 }], gitcode: [{ date: '2026-11-29', value: 2 }] }
	};
}
const opts = { today: '2026-11-29', previous: { downloads: [{ date: '2026-11-27', value: 11 }] } };

test('stats freshness: npm T+1/T+2 is accepted, stale or degraded data is not', () => {
	assert.ok(statsProblems(valid(), opts).some((p) => p.includes('same-day')), 'a lower value for the same day must not pass');
	const previous = { downloads: [{ date: '2026-11-14', value: 10 }] };
	assert.deepEqual(statsProblems(valid(), { ...opts, previous }), []);
	assert.ok(statsProblems(valid(), { ...opts, previous, today: '2026-12-03' }).some((p) => p.includes('days old')));
	const degraded = valid(); degraded.meta.downloads.warning = 'offline';
	assert.ok(statsProblems(degraded, { ...opts, previous }).some((p) => p.includes('degraded')));
});

test('stats freshness: both frozen history and a live GitCode segment are mandatory', () => {
	const badHistory = valid(); badHistory.stars.github[1].value = 300;
	assert.ok(statsProblems(badHistory, opts).some((p) => p.includes('6 → 301')));
	const noGitCode = valid(); noGitCode.stars.gitcode = [];
	assert.ok(statsProblems(noGitCode, opts).some((p) => p.includes('empty')));
	const decreasing = valid(); decreasing.downloads[1].value = 9;
	assert.ok(statsProblems(decreasing, opts).some((p) => p.includes('decrease')));
});
