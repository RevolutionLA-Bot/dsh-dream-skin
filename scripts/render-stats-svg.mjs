#!/usr/bin/env node
/**
 * render-stats-svg.mjs — 从 docs/stats.json 渲染「累计下载量 × Star」双轴折线图 SVG。
 *
 * ── 这一版和封禁前那版的区别，只有一件事：把断掉的账画成断的 ──────────
 * 旧版假设 Star 是一条从 0 涨到顶的连续线。GitHub 封禁后这个假设不成立了：
 *   · GitHub 段 6 → 301（2026-08-15 ~ 11-02），已封存；
 *   · 11-03 ~ 11-09 是迁移断档，**没有数据**；
 *   · GitCode 段从 1 起（11-10 起），量级与 301 差两个数量级。
 *
 * 因此本版做三件事：
 *   1. X 轴改成**真实日历日**线性映射（旧版是按点的序号等距排布）。断档期
 *      必须在时间轴上有真实宽度，否则「迁移花了几天」会被画成零；
 *   2. Star 画成**两段互不相连**的 polyline，中间那 7 天留白 + 一道迁移带；
 *      不补 0、不连线、不让 301 掉到 1——那会是视觉谎言；
 *   3. GitCode 段在主图里贴地（301 的轴上 2 只有 2.5 px），所以配一个
 *      **放大卡片（inset）**把它单独摊开，卡片正压在它贴地的那片空白上。
 *
 * 左纵轴 = Star（两段），右纵轴 = 累计下载量（npm，跨平台连续）。
 *
 * 输出：docs/stats.svg
 * 用法：node scripts/render-stats-svg.mjs
 */

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const STATS_FILE = join(ROOT, 'docs', 'stats.json');
const SVG_FILE = join(ROOT, 'docs', 'stats.svg');

// ---------- 布局 ----------
const W = 960;
const H = 430;
const PAD = { left: 78, right: 78, top: 84, bottom: 56 };
const PLOT_W = W - PAD.left - PAD.right;
const PLOT_H = H - PAD.top - PAD.bottom;
const BOTTOM_Y = PAD.top + PLOT_H;

// ---------- 配色 ----------
const COL_DL = '#0cc2b3'; // 下载量：清透青绿
const COL_GH = '#8b5cf6'; // GitHub Star：柔紫（封存段，略微降饱和）
const COL_GC = '#c084fc'; // GitCode Star：亮紫（新账，刻意不同色）
const GRID = '#e8ebf2';
const AXIS = '#9aa3b5';
const TEXT = '#2c3344';
const SUB = '#7a8399';
const TITLE = '#171c28';
const BG_TOP = '#fbfdff';
const BG_END = '#f2f6fb';
const GAP_FILL = '#eef1f7';

const TICKS = 5;

function niceCeil(v) {
	if (v <= 0) return 0;
	const p = Math.pow(10, Math.floor(Math.log10(v)));
	const n = v / p;
	const table = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
	let k = table[table.length - 1];
	for (const t of table) {
		if (t >= n - 1e-6) {
			k = t;
			break;
		}
	}
	const r = k * p;
	return r < v ? (k + 0.5) * p : r;
}

function niceRound(v, ticks) {
	if (v <= 0) return [0, ticks, 1];
	const step = niceCeil(v / ticks);
	let max = step * ticks;
	while (max < v) max += step;
	return [0, max, step];
}

function fmt(n) {
	if (n >= 1000) {
		const k = n / 1000;
		return k % 1 === 0 ? `${k}k` : `${k.toFixed(1)}k`;
	}
	return `${n}`;
}

function esc(s) {
	return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const DAY = 86400000;
const dayNum = (d) => new Date(`${d}T00:00:00Z`).getTime() / DAY;
const daysBetween = (a, b) => Math.round(dayNum(b) - dayNum(a));

function render(stats) {
	const downloads = stats.downloads || [];
	const gh = (stats.stars && stats.stars.github) || [];
	const gc = (stats.stars && stats.stars.gitcode) || [];
	if (downloads.length < 2) throw new Error('stats.json 的 downloads 少于 2 个点，无法成图');

	const gap = (stats.meta && stats.meta.stars && stats.meta.stars.gap) || null;
	const dlMeta = (stats.meta && stats.meta.downloads) || {};

	// ---- X 轴：真实日历日 ----
	const allDates = [
		downloads[0].date,
		downloads[downloads.length - 1].date,
		...gh.map((p) => p.date),
		...gc.map((p) => p.date),
		...(gap ? [gap.from, gap.to] : []),
	].sort();
	const firstDate = allDates[0];
	const lastDate = allDates[allDates.length - 1];
	const spanDays = Math.max(1, daysBetween(firstDate, lastDate));
	const xOf = (date) => PAD.left + (PLOT_W * daysBetween(firstDate, date)) / spanDays;

	// ---- 纵轴上限 ----
	const dlMax = Math.max(...downloads.map((p) => p.value));
	const stMax = Math.max(...gh.map((p) => p.value), ...gc.map((p) => p.value), 1);
	const [, dlTop] = niceRound(dlMax * 1.04, TICKS);
	const [, stTop] = niceRound(stMax * 1.06, TICKS);

	const yDL = (v) => PAD.top + PLOT_H * (1 - v / dlTop);
	const yST = (v) => PAD.top + PLOT_H * (1 - v / stTop);

	// ---- 网格 + 双轴 ----
	let grid = '';
	let stLabels = '';
	let dlLabels = '';
	for (let t = 0; t <= TICKS; t++) {
		const sv = (stTop / TICKS) * t;
		const sy = yST(sv);
		const isZero = t === 0;
		grid += `<line x1="${PAD.left}" y1="${sy.toFixed(1)}" x2="${W - PAD.right}" y2="${sy.toFixed(1)}" stroke="${isZero ? '#d3d9e8' : GRID}" stroke-width="${isZero ? 1.2 : 1}" ${isZero ? '' : 'stroke-dasharray="3 4"'}/>`;
		stLabels += `<text x="${PAD.left - 10}" y="${(sy + 3).toFixed(1)}" text-anchor="end" font-size="11" fill="${AXIS}">${fmt(Math.round(sv))}</text>`;
		const dlAt = dlTop * (1 - (sy - PAD.top) / PLOT_H);
		dlLabels += `<text x="${W - PAD.right + 10}" y="${(sy + 3).toFixed(1)}" text-anchor="start" font-size="11" fill="${AXIS}">${fmt(Math.round(dlAt))}</text>`;
	}

	// ---- 迁移断档带 ----
	let gapLayer = '';
	if (gap) {
		const x1 = xOf(gap.from);
		const x2 = xOf(gap.to) + PLOT_W / spanDays; // 含 gap.to 当天
		const mid = (x1 + x2) / 2;
		// 竖排文字停在带子中段（y≈155~235）：上半是两条线的走位，下半被放大卡片占住
		const gapTextY = BOTTOM_Y - 180;
		gapLayer = `
    <rect x="${x1.toFixed(1)}" y="${PAD.top}" width="${Math.max(2, x2 - x1).toFixed(1)}" height="${PLOT_H}" fill="${GAP_FILL}" fill-opacity="0.9"/>
    <line x1="${x1.toFixed(1)}" y1="${PAD.top}" x2="${x1.toFixed(1)}" y2="${BOTTOM_Y}" stroke="#c9d0e0" stroke-width="1" stroke-dasharray="2 3"/>
    <line x1="${x2.toFixed(1)}" y1="${PAD.top}" x2="${x2.toFixed(1)}" y2="${BOTTOM_Y}" stroke="#c9d0e0" stroke-width="1" stroke-dasharray="2 3"/>
    <text x="${mid.toFixed(1)}" y="${gapTextY.toFixed(1)}" text-anchor="middle" font-size="9" fill="#8b93a8" font-family="system-ui,-apple-system,'Segoe UI',sans-serif" transform="rotate(-90 ${mid.toFixed(1)} ${gapTextY.toFixed(1)})">迁移 · Star 重置</text>`;
	}

	// ---- X 标签（每隔约 15 天 + 首尾；末尾 6 天内不重复，避免两个日期叠在一起） ----
	const labelDates = [];
	for (let d = 0; d <= spanDays; d += 15) {
		const dt = new Date((dayNum(firstDate) + d) * DAY).toISOString().slice(0, 10);
		if (dt <= lastDate) labelDates.push(dt);
	}
	const kept = labelDates.filter((dt) => daysBetween(dt, lastDate) > 6);
	kept.push(lastDate);

	let xLabels = '';
	for (const dt of kept) {
		const isLast = dt === lastDate;
		xLabels += `<text x="${xOf(dt).toFixed(1)}" y="${BOTTOM_Y + 20}" text-anchor="middle" font-size="11" fill="${isLast ? COL_DL : AXIS}" ${isLast ? 'font-weight="600"' : ''}>${dt.slice(5)}</text>`;
	}

	// ---- 折线 ----
	const toPts = (arr, fy) => arr.map((p) => [xOf(p.date), fy(p.value)]);
	const dlPts = toPts(downloads, yDL);
	const ghPts = toPts(gh, yST);
	const gcPts = toPts(gc, yST);

	const path = (pts) => pts.map(([x, y], i) => `${i ? 'L' : 'M'} ${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
	const areaPath = (pts) =>
		pts.length < 2
			? ''
			: `${path(pts)} L ${pts[pts.length - 1][0].toFixed(1)} ${BOTTOM_Y.toFixed(1)} L ${pts[0][0].toFixed(1)} ${BOTTOM_Y.toFixed(1)} Z`;

	const dots = (pts, color, opts = {}) => {
		const every = opts.every || 1;
		const r = opts.r || 3;
		return pts
			.map(([x, y], i) => {
				const isLast = i === pts.length - 1;
				if (!isLast && i % every !== 0) return '';
				return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${isLast ? r + 1.4 : r}" fill="#ffffff" stroke="${color}" stroke-width="${isLast ? 2.6 : 1.6}"/>`;
			})
			.join('');
	};

	// ---- 图例（右上，与标题同一行；标题只占左侧，避免互相压字） ----
	const ghLast = gh[gh.length - 1];
	const gcLast = gc[gc.length - 1];
	const dlLast = downloads[downloads.length - 1];
	const legendY = 30;
	let legend = `<g font-family="system-ui,-apple-system,'Segoe UI',sans-serif">`;
	legend += `<circle cx="536" cy="${legendY - 4}" r="5" fill="${COL_DL}"/><text x="548" y="${legendY}" font-size="12" font-weight="600" fill="${TEXT}">累计下载</text><text x="600" y="${legendY}" font-size="12" font-weight="700" fill="${COL_DL}">${fmt(dlLast.value)}</text>`;
	legend += `<circle cx="654" cy="${legendY - 4}" r="5" fill="${COL_GH}"/><text x="666" y="${legendY}" font-size="12" font-weight="600" fill="${TEXT}">GitHub</text><text x="712" y="${legendY}" font-size="12" font-weight="700" fill="${COL_GH}">${fmt(ghLast.value)}</text>`;
	legend += `<circle cx="748" cy="${legendY - 4}" r="5" fill="${COL_GC}"/><text x="760" y="${legendY}" font-size="12" font-weight="600" fill="${TEXT}">GitCode</text><text x="812" y="${legendY}" font-size="12" font-weight="700" fill="${COL_GC}">${gcLast ? fmt(gcLast.value) : '—'}</text>`;
	legend += `</g>`;

	// ---- 放大卡片（inset）：GitCode 段 ----
	// 卡片压在主图右下：那里 GitHub 段已结束、GitCode 段贴地、下载线在高位，是唯一空白区。
	const IW = 236;
	const IH = 104;
	const IX = W - PAD.right - IW;
	const IY = BOTTOM_Y - IH - 26;
	let inset = '';
	if (gcPts.length >= 2) {
		const gMax = Math.max(...gc.map((p) => p.value));
		const gTop = Math.max(3, gMax + 1);
		const padL = 26;
		const padR = 12;
		const padT = 26;
		const padB = 20;
		const iw = IW - padL - padR;
		const ih = IH - padT - padB;
		const gx = (i) => IX + padL + (gcPts.length === 1 ? iw / 2 : (iw * i) / (gcPts.length - 1));
		const gy = (v) => IY + padT + ih * (1 - v / gTop);

		const gPts = gc.map((p, i) => [gx(i), gy(p.value)]);
		const gPath = `M ${gPts[0][0].toFixed(1)} ${gPts[0][1].toFixed(1)} ` + gPts.slice(1).map(([x, y]) => `L ${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');

		let gridLines = '';
		for (let t = 0; t <= 3; t++) {
			const v = (gTop / 3) * t;
			const yy = gy(v);
			gridLines += `<line x1="${IX + padL}" y1="${yy.toFixed(1)}" x2="${IX + IW - padR}" y2="${yy.toFixed(1)}" stroke="${t === 0 ? '#d9dfec' : '#eef1f7'}" stroke-width="1"/>`;
			gridLines += `<text x="${IX + padL - 6}" y="${(yy + 3).toFixed(1)}" text-anchor="end" font-size="9" fill="${AXIS}">${Math.round(v)}</text>`;
		}

		const gDots = gPts
			.map(
				([x, y], i) =>
					`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${i === gPts.length - 1 ? 3.6 : 2.6}" fill="#ffffff" stroke="${COL_GC}" stroke-width="${i === gPts.length - 1 ? 2.2 : 1.6}"/>`
			)
			.join('');

		inset = `
    <g>
      <rect x="${IX}" y="${IY}" width="${IW}" height="${IH}" rx="10" fill="#ffffff" fill-opacity="0.94" stroke="#e2e7f1" stroke-width="1"/>
      <text x="${IX + padL}" y="${IY + 16}" font-size="10.5" font-weight="700" fill="${TEXT}" font-family="system-ui,-apple-system,'Segoe UI',sans-serif">GitCode 段放大</text>
      <text x="${IX + IW - padR}" y="${IY + 16}" text-anchor="end" font-size="9.5" fill="${SUB}" font-family="system-ui,-apple-system,'Segoe UI',sans-serif">${gc[0].date.slice(5)} 起</text>
      ${gridLines}
      <path d="${gPath}" fill="none" stroke="${COL_GC}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
      ${gDots}
      <text x="${IX + padL}" y="${IY + IH - 6}" font-size="9.5" fill="${SUB}" font-family="system-ui,-apple-system,'Segoe UI',sans-serif">与左侧 301 不同量级，故单独放大</text>
    </g>`;
	}

	// ---- 标题 / 脚注 ----
	const title = `
    <text x="${PAD.left}" y="34" font-size="19" font-weight="700" fill="${TITLE}" font-family="system-ui,-apple-system,'Segoe UI',sans-serif">dsh-dream-skin · 成长曲线</text>
    <text x="${PAD.left}" y="54" font-size="12" fill="${SUB}" font-family="system-ui,-apple-system,'Segoe UI',sans-serif">左轴 Star（GitHub 段已封存，GitCode 段重新计数，两段不拼接）· 右轴累计下载量（npm，跨平台连续）</text>`;

	const footnote = `
    <text x="${W - PAD.right}" y="${H - 12}" text-anchor="end" font-size="10.5" fill="${SUB}" font-family="system-ui,-apple-system,'Segoe UI',sans-serif">下载量结算至 ${dlMeta.settledThrough || downloads[downloads.length - 1].date} · 生成于 ${(stats.meta && stats.meta.generatedAt ? stats.meta.generatedAt : '').slice(0, 10)}</text>`;

	const defs = `
    <defs>
      <linearGradient id="gradDl" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${COL_DL}" stop-opacity="0.22"/>
        <stop offset="100%" stop-color="${COL_DL}" stop-opacity="0"/>
      </linearGradient>
      <linearGradient id="gradGh" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${COL_GH}" stop-opacity="0.16"/>
        <stop offset="100%" stop-color="${COL_GH}" stop-opacity="0"/>
      </linearGradient>
      <linearGradient id="bgGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${BG_TOP}"/>
        <stop offset="100%" stop-color="${BG_END}"/>
      </linearGradient>
    </defs>`;

	return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="dsh-dream-skin 累计下载量与 Star 双轴折线图：GitHub 段封存于 2026-11-02，GitCode 段自 11-10 重新计数">
  ${defs}
  <rect width="${W}" height="${H}" fill="url(#bgGrad)"/>
  <g font-family="system-ui,-apple-system,'Segoe UI',sans-serif">
    <text x="18" y="${PAD.top + PLOT_H / 2}" font-size="12" fill="${COL_GH}" transform="rotate(-90 18 ${PAD.top + PLOT_H / 2})" text-anchor="middle">Star</text>
    <text x="${W - 16}" y="${PAD.top + PLOT_H / 2}" font-size="12" fill="${COL_DL}" transform="rotate(-90 ${W - 16} ${PAD.top + PLOT_H / 2})" text-anchor="middle">累计下载量</text>
  </g>

  ${title}
  ${legend}

  ${gapLayer}
  ${grid}
  <g font-family="system-ui,-apple-system,'Segoe UI',sans-serif">${stLabels}${dlLabels}</g>

  <line x1="${PAD.left}" y1="${PAD.top}" x2="${PAD.left}" y2="${BOTTOM_Y}" stroke="#cdd3e2" stroke-width="1"/>
  <line x1="${PAD.left}" y1="${BOTTOM_Y}" x2="${W - PAD.right}" y2="${BOTTOM_Y}" stroke="#cdd3e2" stroke-width="1"/>

  <path d="${areaPath(dlPts)}" fill="url(#gradDl)" stroke="none"/>
  <path d="${areaPath(ghPts)}" fill="url(#gradGh)" stroke="none"/>

  <path d="${path(ghPts)}" fill="none" stroke="${COL_GH}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
  ${dots(ghPts, COL_GH, { every: 4, r: 2.6 })}

  <path d="${path(gcPts)}" fill="none" stroke="${COL_GC}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
  ${dots(gcPts, COL_GC, { every: 9999, r: 2.2 })}

  <path d="${path(dlPts)}" fill="none" stroke="${COL_DL}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
  ${dots(dlPts, COL_DL, { every: 15, r: 3 })}

  ${xLabels}
  ${inset}
  ${footnote}
</svg>
`;
}

async function main() {
	const stats = JSON.parse(await readFile(STATS_FILE, 'utf8'));
	const svg = render(stats);
	await writeFile(SVG_FILE, svg, 'utf8');
	const gh = stats.stars.github.length;
	const gc = stats.stars.gitcode.length;
	console.log(`[render] 已输出 ${SVG_FILE}`);
	console.log(`[render] 下载 ${stats.downloads.length} 天 ${stats.downloads[0].date}~${stats.downloads.at(-1).date} · GitHub ${gh} 天 · GitCode ${gc} 天`);
}

main().catch((err) => {
	console.error('[render] 失败:', err.message);
	process.exit(1);
});
