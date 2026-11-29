'use strict';
/** Validate freshly collected growth stats before they are committed. */
const fs = require('node:fs');
const path = require('node:path');

function dayNumber(date) {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw new Error(`invalid date: ${date}`);
	return Math.floor(Date.parse(`${date}T00:00:00Z`) / 86400000);
}

function statsProblems(stats, { today = new Date().toISOString().slice(0, 10), maxSettlementAgeDays = 3, previous = null } = {}) {
	const problems = [];
	const downloads = stats && stats.downloads;
	if (!Array.isArray(downloads) || downloads.length === 0) return ['downloads is empty'];
	const meta = stats.meta && stats.meta.downloads;
	if (!meta) problems.push('meta.downloads is missing');
	else if (meta.warning) problems.push(`npm collection was degraded: ${meta.warning}`);
	const last = downloads[downloads.length - 1];
	const age = dayNumber(today) - dayNumber(last.date);
	if (age > maxSettlementAgeDays) problems.push(`last settled download day ${last.date} is ${age} days old (max ${maxSettlementAgeDays})`);
	if (age < 0) problems.push(`last settled download day ${last.date} is in the future`);
	const values = downloads.map((p) => p.value);
	for (let i = 1; i < values.length; i++) if (values[i] < values[i - 1]) problems.push(`cumulative downloads decrease at ${downloads[i].date}`);
	const previousDownloads = previous && Array.isArray(previous.downloads) ? previous.downloads : [];
	const previousTotal = previousDownloads.length ? previousDownloads[previousDownloads.length - 1].value : null;
	if (previousTotal !== null && last.value < previousTotal) problems.push(`total regressed from ${previousTotal} to ${last.value}`);
	const currentByDate = new Map(downloads.map((p) => [p.date, p.value]));
	for (const point of previousDownloads) {
		if (currentByDate.has(point.date) && currentByDate.get(point.date) < point.value) {
			problems.push(`same-day cumulative downloads regressed at ${point.date}: ${point.value} → ${currentByDate.get(point.date)}`);
		}
	}
	const github = stats.stars && stats.stars.github;
	if (!Array.isArray(github) || github[0]?.value !== 6 || github[github.length - 1]?.value !== 301) problems.push('frozen GitHub segment must remain 6 → 301');
	const gitcode = stats.stars && stats.stars.gitcode;
	if (!Array.isArray(gitcode) || gitcode.length === 0) problems.push('GitCode star series is empty (collection degraded or endpoint changed)');
	const gitcodeMeta = stats.meta && stats.meta.stars && stats.meta.stars.segments && stats.meta.stars.segments.find((s) => s.platform === 'gitcode');
	if (gitcodeMeta && gitcodeMeta.warning) problems.push(`GitCode collection was degraded: ${gitcodeMeta.warning}`);
	return problems;
}

if (require.main === module) {
	const root = path.join(__dirname, '..');
	const current = JSON.parse(fs.readFileSync(path.join(root, 'docs', 'stats.json'), 'utf8'));
	let previous = null;
	try { previous = JSON.parse(require('node:child_process').execFileSync('git', ['show', 'HEAD:docs/stats.json'], { cwd: root, encoding: 'utf8' })); } catch {}
	const problems = statsProblems(current, { previous });
	if (problems.length) { console.error(problems.join('\n')); process.exitCode = 1; }
	else console.log(`stats fresh: settled through ${current.meta.downloads.settledThrough}, ${current.downloads.at(-1).value} downloads, GitCode ${current.stars.gitcode.at(-1).value} stars`);
}

module.exports = { statsProblems };
