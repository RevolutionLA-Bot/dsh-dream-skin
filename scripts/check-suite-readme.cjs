'use strict';
/**
 * Verify the README's CURRENT release block against a real Node TAP summary.
 * Usage: node --test --test-concurrency=1 tests/*.test.cjs | node scripts/check-suite-readme.cjs
 * The child runner's exit code must be preserved by the caller (pipefail on POSIX).
 * Keeping this outside the suite avoids recursively running the suite from itself.
 */
const fs = require('node:fs');
const path = require('node:path');

function parseTapSummary(tap) {
	const read = (key) => {
		const matches = [...tap.matchAll(new RegExp(`^# ${key} (\\d+)$`, 'gm'))];
		if (matches.length !== 1) throw new Error(`expected exactly one TAP '# ${key} <n>' summary, got ${matches.length}`);
		return Number(matches[0][1]);
	};
	const summary = { tests: read('tests'), pass: read('pass'), fail: read('fail'), skipped: read('skipped') };
	if (summary.pass + summary.fail + summary.skipped !== summary.tests) {
		throw new Error(`TAP counts do not add up: ${JSON.stringify(summary)}`);
	}
	if (summary.fail !== 0) throw new Error(`the suite has ${summary.fail} failing case(s); release documentation must not be certified`);
	return summary;
}

function currentReadmeBlock(readme) {
	const start = readme.search(/^\*\*版本 \d/m);
	if (start < 0) throw new Error('README has no current **版本 …** block');
	const rest = readme.slice(start);
	const next = rest.slice(1).search(/^\*\*版本 \d/m);
	return next < 0 ? rest : rest.slice(0, next + 1);
}

function readmeProblems(readme, summary) {
	const block = currentReadmeBlock(readme);
	const line = block.split('\n').find((l) => l.includes('回归门'));
	if (!line) return ['README current block has no 回归门 claim'];
	const expected = `**${summary.tests}** 条`;
	const pass = `${summary.pass} 通过`;
	const skipped = `${summary.skipped} 具名环境跳过`;
	const problems = [];
	for (const [label, value] of [['suite total', expected], ['pass count', pass], ['skip count', skipped]]) {
		if (!line.includes(value)) problems.push(`README current 回归门 line has the wrong ${label}: expected "${value}"; got: ${line}`);
	}
	return problems;
}

if (require.main === module) {
	let tap = '';
	process.stdin.setEncoding('utf8');
	process.stdin.on('data', (chunk) => { tap += chunk; });
	process.stdin.on('end', () => {
		try {
			const summary = parseTapSummary(tap);
			const root = path.join(__dirname, '..');
			const problems = readmeProblems(fs.readFileSync(path.join(root, 'README.md'), 'utf8'), summary);
			if (problems.length) {
				console.error(problems.join('\n'));
				process.exitCode = 1;
			} else {
				console.log(`README suite counts agree with TAP: ${summary.tests} / ${summary.pass} pass / 0 fail / ${summary.skipped} skip`);
			}
		} catch (error) {
			console.error(error.message);
			process.exitCode = 1;
		}
	});
}

module.exports = { parseTapSummary, currentReadmeBlock, readmeProblems };
