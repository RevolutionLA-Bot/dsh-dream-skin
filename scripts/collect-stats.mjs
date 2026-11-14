#!/usr/bin/env node
/**
 * collect-stats.mjs — 采集 dsh-dream-skin 的每日累计下载量与 Star 数，写入 docs/stats.json。
 *
 * ── 为什么下载量与 Star 走两条完全不同的路 ──────────────────────────────
 * 2026-11 GitHub 账号封禁、仓库迁到 GitCode 之后，两个指标的可采性分道扬镳：
 *
 *   downloads（npm 官方 API）—— 完全没受影响。npm 不认 GitHub 账号，历史与未来
 *     都在，因此这是唯一一条跨平台连续的成长证据，采集逻辑与封禁前一致：按天增量
 *     全量重建累计值，且只记到「已结算」的最后一天（npm 结算 T+1~T+2 滞后，未结算
 *     的天 API 返回 0，写进去会被画成假平台期）。
 *
 *   stars —— 断成两段账，且**永远不拼接**：
 *     · github 段：2026-08-15 ~ 2026-11-02，6 → 301。账号封禁后该端点实测 404，
 *       这段被冻结在 docs/stats-history-github.json，本脚本只读，不重算、不改写。
 *     · gitcode 段：从新主机第一枚 star 起重新计数。GitCode 的
 *       /repos/:owner/:repo/stargazers 与 GitHub 的 star+json 一样返回 starred_at
 *       时间戳，所以「按日累计」的算法可以原样搬过来。
 *     两段之间（2026-11-03 ~ 2026-11-09）是迁移断档：没有数据就是没有数据，
 *     不补 0、不断言跌到 0。渲染层负责把断口画成留白 + 标注。
 *
 * ── 降级策略（网络抖动不许把数据清空）────────────────────────────────
 * npm 或 GitCode 任一失败时，沿用 docs/stats.json 里上一次成功的同名数据并告警；
 * 只有 downloads 一个点都拿不到时才非零退出，且**不写文件**。
 *
 * 运行方式：
 *   node scripts/collect-stats.mjs
 *   GITCODE_TOKEN=... node scripts/collect-stats.mjs   # 也可自动读本机凭据文件
 *
 * 输出：docs/stats.json
 *   { meta, downloads: [{date,value}], stars: { github: [...], gitcode: [...] } }
 */

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const STATS_FILE = join(ROOT, 'docs', 'stats.json');
const GITHUB_ARCHIVE = join(ROOT, 'docs', 'stats-history-github.json');

const PACKAGE = 'dsh-dream-skin';
const RELEASE_DATE = '2026-08-15'; // npm 包创建日（回填下载量的窗口起点）

// 新主机坐标（GitCode）
const GC_OWNER = 'LLLAAAAA';
const GC_REPO = 'dsh-dream-skin';

/** YYYY-MM-DD（UTC）今天 */
function todayUTC() {
	return new Date().toISOString().slice(0, 10);
}

/** 读 GitCode 令牌：环境变量优先，其次本机凭据文件（两者都没有也继续，公开数据可能可匿名读） */
async function readGitCodeToken() {
	if (process.env.GITCODE_TOKEN) return process.env.GITCODE_TOKEN.trim();
	const candidates = [
		join(homedir(), '.workbuddy', '.secrets', 'gitcode.token'),
		join(homedir(), '.gitcode-token'),
	];
	for (const p of candidates) {
		try {
			const t = (await readFile(p, 'utf8')).trim();
			if (t) return t;
		} catch {
			/* 不存在就换下一个 */
		}
	}
	return '';
}

/**
 * 下载量：npm range 每日增量，返回按 date 升序的原始增量序列。
 */
async function fetchNpmDailyDownloads(start, end) {
	const url = `https://api.npmjs.org/downloads/range/${start}:${end}/${PACKAGE}`;
	const res = await fetch(url);
	if (!res.ok) throw new Error(`npm ${res.status} for ${url}`);
	const json = await res.json();
	return (json.downloads || []).map((d) => ({ date: d.day, downloads: d.downloads || 0 }));
}

/**
 * 从 npm 逐日增量重建「累计下载量」，只到已结算的最后一天。
 * 已结算判定沿用旧口径：最后一个增量 > 0 的日期之前（含）都可信。
 */
function buildDownloadSeries(dailyDownloads) {
	let settledEnd = null;
	for (const r of dailyDownloads) {
		if (r.downloads > 0) settledEnd = r.date;
	}
	if (!settledEnd) return { series: [], settledThrough: null };

	const series = [];
	let acc = 0;
	for (const r of dailyDownloads) {
		acc += r.downloads;
		series.push({ date: r.date, value: acc });
		if (r.date === settledEnd) break;
	}
	return { series, settledThrough: settledEnd };
}

/**
 * GitCode 段 star：拉全部 stargazers（带 starred_at），按 UTC 日期累加，
 * 再从「第一枚 star 那天」逐日补到今天（没有新 star 的日子保持累计值）。
 * 起点取第一枚 star 的日期，而不是迁移日：迁移后到第一枚 star 之间同样是没有数据，
 * 补 0 会画出一条假的「归零后爬升」。
 */
async function fetchGitCodeStarSeries(token) {
	const headers = { 'User-Agent': 'dsh-dream-skin-stats' };
	if (token) headers['PRIVATE-TOKEN'] = token;

	const byDate = new Map();
	let page = 1;
	for (; page <= 20; page++) {
		const url = `https://api.gitcode.com/api/v5/repos/${GC_OWNER}/${GC_REPO}/stargazers?per_page=100&page=${page}`;
		const res = await fetch(url, { headers });
		if (!res.ok) throw new Error(`GitCode ${res.status} for ${url}`);
		const json = await res.json();
		if (!Array.isArray(json) || json.length === 0) break;
		for (const item of json) {
			const at = item.starred_at || item.starredAt || '';
			if (!at) continue;
			const date = new Date(at).toISOString().slice(0, 10);
			byDate.set(date, (byDate.get(date) || 0) + 1);
		}
		if (json.length < 100) break;
	}

	if (byDate.size === 0) return { series: [], startsAt: null, latest: 0 };

	const dates = [...byDate.keys()].sort();
	const startsAt = dates[0];
	const series = [];
	let acc = 0;
	let cursor = new Date(`${startsAt}T00:00:00Z`);
	const end = new Date(`${todayUTC()}T00:00:00Z`);
	while (cursor <= end) {
		const date = cursor.toISOString().slice(0, 10);
		acc += byDate.get(date) || 0;
		series.push({ date, value: acc });
		cursor = new Date(cursor.getTime() + 86400000);
	}
	return { series, startsAt, latest: acc };
}

async function readJson(file) {
	try {
		return JSON.parse(await readFile(file, 'utf8'));
	} catch {
		return null;
	}
}

/** 旧 stats.json 的兼容读取：拿上一次成功的 gitcode 段做降级兜底 */
function previousGitCode(prev) {
	if (!prev) return null;
	if (prev.stars && Array.isArray(prev.stars.gitcode) && prev.stars.gitcode.length) return prev.stars.gitcode;
	return null;
}

async function main() {
	const today = todayUTC();
	const prev = await readJson(STATS_FILE);

	// ---- 历史段：GitHub，只读 ----
	const archive = await readJson(GITHUB_ARCHIVE);
	if (!archive || !Array.isArray(archive.series) || archive.series.length === 0) {
		throw new Error(`缺少冻结归档 ${GITHUB_ARCHIVE}（GitHub 段历史只能读，不能现场重采）`);
	}
	const githubSeries = archive.series.map((p) => ({ date: p.date, value: p.value }));

	// ---- 下载量（npm）----
	let downloadSeries;
	let settledThrough;
	let downloadsWarn = null;
	try {
		console.log(`[collect] npm 每日下载量: ${RELEASE_DATE} ~ ${today}`);
		const daily = await fetchNpmDailyDownloads(RELEASE_DATE, today);
		const built = buildDownloadSeries(daily);
		if (built.series.length === 0) throw new Error('npm 返回的区间内没有任何已结算增量');
		downloadSeries = built.series;
		settledThrough = built.settledThrough;
	} catch (e) {
		downloadsWarn = e.message;
		downloadSeries = prev && Array.isArray(prev.downloads) ? prev.downloads : [];
		settledThrough = prev && prev.meta && prev.meta.downloads ? prev.meta.downloads.settledThrough : null;
		console.warn(`[warn] npm 采集失败，沿用上次数据：${e.message}`);
		if (downloadSeries.length === 0) {
			throw new Error(`npm 采集失败且无历史数据可沿用：${e.message}`);
		}
	}

	// ---- Star：GitCode 段（GitHub 段已在上面冻结）----
	let gitcodeSeries;
	let gitcodeWarn = null;
	try {
		const token = await readGitCodeToken();
		const gc = await fetchGitCodeStarSeries(token);
		if (gc.series.length === 0) throw new Error('GitCode 未返回任何 stargazers');
		gitcodeSeries = gc.series;
	} catch (e) {
		gitcodeWarn = e.message;
		gitcodeSeries = previousGitCode(prev) || [];
		console.warn(`[warn] GitCode star 采集失败，沿用上次数据：${e.message}`);
	}

	// ---- 组装 ----
	const ghLast = githubSeries[githubSeries.length - 1];
	const gcLast = gitcodeSeries.length ? gitcodeSeries[gitcodeSeries.length - 1] : null;
	const dlLast = downloadSeries[downloadSeries.length - 1];

	// 断档 = GitHub 最后一日的次日起，到 GitCode 第一个数据点的前一日止
	const gapFrom = nextDay(ghLast.date);
	const gapTo = gitcodeSeries.length ? previousDay(gitcodeSeries[0].date) : null;

	const out = {
		meta: {
			package: PACKAGE,
			releaseDate: RELEASE_DATE,
			generatedAt: new Date().toISOString(),
			downloads: {
				source: 'npm',
				endpoint: `https://api.npmjs.org/downloads/range/${RELEASE_DATE}:${today}/${PACKAGE}`,
				settledThrough,
				total: dlLast ? dlLast.value : null,
				warning: downloadsWarn,
			},
			stars: {
				segments: [
					{
						platform: 'github',
						owner: archive.owner,
						label: 'GitHub',
						from: githubSeries[0].date,
						to: ghLast.date,
						latest: ghLast.value,
						frozen: true,
						note: '账号封禁，端点已 404；此段封存于 docs/stats-history-github.json',
					},
					{
						platform: 'gitcode',
						owner: GC_OWNER,
						label: 'GitCode',
						from: gitcodeSeries.length ? gitcodeSeries[0].date : null,
						to: gcLast ? gcLast.date : null,
						latest: gcLast ? gcLast.value : null,
						frozen: false,
						note: '新主机重新计数，与 GitHub 段不是同一根曲线',
						warning: gitcodeWarn,
					},
				],
				gap: {
					from: gapFrom,
					to: gapTo,
					note: '平台迁移 · Star 计数重置，两段不可拼接',
				},
			},
		},
		downloads: downloadSeries,
		stars: { github: githubSeries, gitcode: gitcodeSeries },
	};

	await writeFile(STATS_FILE, JSON.stringify(out, null, 2) + '\n', 'utf8');

	console.log(`[collect] 下载量 ${downloadSeries.length} 天，结算至 ${settledThrough}，累计 ${dlLast.value}`);
	console.log(`[collect] GitHub star ${githubSeries.length} 天，${githubSeries[0].value} → ${ghLast.value}（${ghLast.date}，冻结）`);
	console.log(
		`[collect] GitCode star ${gitcodeSeries.length} 天，${gcLast ? `${gitcodeSeries[0].value} → ${gcLast.value}（${gcLast.date}）` : '无数据'}`
	);
	console.log(`[collect] 已写出 ${STATS_FILE}`);
}

function nextDay(dateStr) {
	return new Date(new Date(`${dateStr}T00:00:00Z`).getTime() + 86400000).toISOString().slice(0, 10);
}
function previousDay(dateStr) {
	return new Date(new Date(`${dateStr}T00:00:00Z`).getTime() - 86400000).toISOString().slice(0, 10);
}

main().catch((err) => {
	console.error('[collect] 失败:', err.message);
	process.exit(1);
});
