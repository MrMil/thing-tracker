// Hand-drawn SVG charts. No chart library: the app ships with zero dependencies
// (see docs/README.md), and these four forms are all it needs.
//
// Colour is never passed in. Every mark is painted with the CSS variable --mark,
// which an ancestor with [data-color] sets to the thing's colour (css/app.css).

import { DAY_MS, addDays, formatDayMonth, formatMonth, formatMonthYear, formatWeekday, formatYear, startOfDay } from './dates.js';
import { h, s } from './dom.js';

/** Step sizes for values measured in minutes (lengths of time, clock times). */
export const MINUTE_STEPS = [1, 5, 10, 15, 30, 60, 120, 180, 240, 360, 720, 1440, 2880, 7200, 14400];

function pickStep(span, target, candidates) {
  const raw = span / target;
  if (candidates) return candidates.find((c) => c >= raw) ?? candidates[candidates.length - 1];
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 5, 10]) if (m * magnitude >= raw - 1e-12) return m * magnitude;
  return 10 * magnitude;
}

const tidy = (n) => Math.round(n * 1e6) / 1e6 + 0; // + 0 turns -0 into 0, which would print as "-0"

/**
 * A value axis with round tick marks.
 * fixed: keep [min, max] exactly (a 1-10 scale stays 1-10 however the data falls).
 * zero: start at zero (bars showing amounts must).
 */
export function niceScale(min, max, { target = 4, candidates = null, integers = false, fixed = false, zero = false } = {}) {
  if (zero) min = Math.min(0, min);
  if (!(max > min)) {
    const pad = Math.abs(min) > 1 ? Math.abs(min) * 0.1 : 1;
    max = min + pad;
    if (!zero && !fixed) min -= pad;
  }
  let step = pickStep(max - min, target, candidates);
  if (integers) step = Math.max(1, Math.round(step));
  const lo = fixed ? min : tidy(Math.floor(min / step + 1e-9) * step);
  const hi = fixed ? max : tidy(Math.ceil(max / step - 1e-9) * step);
  const ticks = [];
  for (let t = Math.ceil(lo / step - 1e-9) * step; t <= hi + 1e-9; t += step) ticks.push(tidy(t));
  return { lo, hi, ticks };
}

/** Date ticks that fit the width: days, then weeks, then months, then years. */
export function timeTicks(t0, t1, plotWidth) {
  const maxTicks = Math.max(2, Math.floor(plotWidth / 62));
  const lastDay = startOfDay(t1 - 1);
  const spanDays = Math.max(1, Math.round((lastDay - startOfDay(t0)) / DAY_MS) + 1);
  const ticks = [];
  for (const stepDays of [1, 2, 7, 14]) {
    if (spanDays / stepDays > maxTicks) continue;
    // Count back from the newest day so "today" always carries a label.
    for (let day = lastDay; day >= startOfDay(t0); day = addDays(day, -stepDays)) {
      ticks.unshift({ t: day + DAY_MS / 2, label: spanDays <= 7 ? formatWeekday(day) : formatDayMonth(day) });
    }
    return ticks;
  }
  const first = new Date(t0);
  const spanMonths = spanDays / 30.4;
  const stepMonths = [1, 2, 3, 6].find((m) => spanMonths / m <= maxTicks);
  if (stepMonths) {
    let cursor = new Date(first.getFullYear(), first.getMonth(), 1);
    if (cursor.getTime() < t0) cursor = new Date(first.getFullYear(), first.getMonth() + 1, 1);
    for (; cursor.getTime() < t1; cursor = new Date(cursor.getFullYear(), cursor.getMonth() + stepMonths, 1)) {
      const t = cursor.getTime();
      ticks.push({ t, label: cursor.getMonth() === 0 || !ticks.length ? formatMonthYear(t) : formatMonth(t) });
    }
    return ticks;
  }
  const stepYears = Math.max(1, Math.ceil(spanDays / 365 / maxTicks));
  for (let year = first.getFullYear() + 1; new Date(year, 0, 1).getTime() < t1; year += stepYears) {
    const t = new Date(year, 0, 1).getTime();
    ticks.push({ t, label: formatYear(t) });
  }
  return ticks;
}

/** A box that redraws its chart whenever its width changes, so text never scales or clips. */
export function responsive(draw, height = 0) {
  // The height is reserved before the first draw so the page does not jump when the chart arrives.
  const box = h('div.chart', { style: { minHeight: height ? `${height}px` : null } });
  let width = 0;
  const observer = new ResizeObserver((entries) => {
    const w = Math.floor(entries[0].contentRect.width);
    if (w > 0 && w !== width) {
      width = w;
      box.replaceChildren(draw(w));
    }
  });
  observer.observe(box);
  return box;
}

function makeTip(frame) {
  const value = h('strong');
  const label = h('span');
  const tip = h('div.chart-tip', { hidden: true }, value, label);
  frame.appendChild(tip);
  return {
    show(x, y, valueText, labelText) {
      value.textContent = valueText;
      label.textContent = labelText;
      tip.hidden = false;
      const w = tip.offsetWidth;
      const left = Math.min(Math.max(4, x - w / 2), frame.clientWidth - w - 4);
      const above = y - tip.offsetHeight - 12;
      tip.style.left = `${left}px`;
      tip.style.top = `${above >= 0 ? above : y + 14}px`;
    },
    hide() {
      tip.hidden = true;
    },
  };
}

/**
 * Pointer and keyboard reading of a chart. The pointer only has to be nearest to
 * a mark, never on it; the arrow keys walk the same marks, so nothing is hover-only.
 */
function attachCursor(frame, svg, { count, locate, show, hide }) {
  if (!count) return;
  let current = -1;
  const set = (i) => {
    if (i === current) return;
    current = i;
    if (i < 0) hide();
    else show(i);
  };
  const fromPointer = (event) => {
    const box = svg.getBoundingClientRect();
    set(locate(event.clientX - box.left, event.clientY - box.top));
  };
  svg.addEventListener('pointermove', fromPointer);
  svg.addEventListener('pointerdown', fromPointer);
  // A finger lifting must not wipe the readout it just asked for; tapping elsewhere (blur) does.
  svg.addEventListener('pointerleave', (event) => {
    if (event.pointerType === 'mouse') set(-1);
  });
  frame.tabIndex = 0;
  frame.addEventListener('focus', () => {
    if (current < 0) set(count - 1);
  });
  frame.addEventListener('blur', () => set(-1));
  frame.addEventListener('keydown', (event) => {
    const moves = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1 };
    let next = current;
    if (event.key in moves) next = Math.min(count - 1, Math.max(0, (current < 0 ? count - 1 : current) + moves[event.key]));
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = count - 1;
    else if (event.key === 'Escape') next = -1;
    else return;
    event.preventDefault();
    set(next);
  });
}

const leftMargin = (labels) => Math.min(64, Math.max(26, Math.max(0, ...labels.map((l) => [...l].length)) * 6.6 + 12));

function valueAxis(svg, scale, y, x0, x1, formatY) {
  for (const tick of scale.ticks) {
    const ty = Math.round(y(tick)) + 0.5;
    svg.appendChild(s('line.grid', { x1: x0, x2: x1, y1: ty, y2: ty }));
    svg.appendChild(s('text.tick', { x: x0 - 6, y: ty, 'text-anchor': 'end', 'dominant-baseline': 'central' }, formatY(tick)));
  }
}

/**
 * A line over time with a crosshair readout.
 * points: [{ t, v }] oldest first. xDomain: [start, end) in ms.
 * scale: options for niceScale plus an optional fixed [min, max] `domain`.
 */
export function lineChart({ points, xDomain, scale = {}, formatY, formatValue, formatWhen, height = 190, ariaLabel }) {
  return responsive((width) => {
    const values = points.map((p) => p.v);
    const axis = scale.domain
      ? niceScale(scale.domain[0], scale.domain[1], { target: 5, ...scale, fixed: true })
      : niceScale(Math.min(...values), Math.max(...values), scale);
    const m = { top: 10, right: 12, bottom: 24, left: leftMargin(axis.ticks.map(formatY)) };
    const plotW = Math.max(10, width - m.left - m.right);
    const plotH = height - m.top - m.bottom;
    const [t0, t1] = xDomain;
    const x = (t) => m.left + ((t - t0) / (t1 - t0)) * plotW;
    const y = (v) => m.top + (1 - (v - axis.lo) / (axis.hi - axis.lo)) * plotH;
    const baseY = m.top + plotH;

    const frame = h('div.chart-frame', { role: 'group', 'aria-label': `${ariaLabel}. Use the arrow keys to read each point.` });
    const svg = s('svg', { width, height, viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true' });
    valueAxis(svg, axis, y, m.left, width - m.right, formatY);
    svg.appendChild(s('line.baseline', { x1: m.left, x2: width - m.right, y1: baseY + 0.5, y2: baseY + 0.5 }));
    for (const tick of timeTicks(t0, t1, plotW)) {
      svg.appendChild(s('text.tick', { x: x(tick.t), y: height - 6, 'text-anchor': 'middle' }, tick.label));
    }

    const coords = points.map((p) => [x(p.t), y(p.v)]);
    if (coords.length > 1) {
      const path = coords.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`).join('');
      svg.appendChild(s('path.mark-area', { d: `${path}L${coords[coords.length - 1][0].toFixed(1)},${baseY}L${coords[0][0].toFixed(1)},${baseY}Z` }));
      svg.appendChild(s('path.mark-line', { d: path }));
    }
    if (coords.length <= 45) {
      for (const [px, py] of coords) svg.appendChild(s('circle.mark-dot', { cx: px, cy: py, r: 4 }));
    }

    const crosshair = s('line.crosshair', { y1: m.top, y2: baseY, visibility: 'hidden' });
    const focusDot = s('circle.mark-dot.focus', { r: 5.5, visibility: 'hidden' });
    svg.append(crosshair, focusDot);
    frame.appendChild(svg);
    const tip = makeTip(frame);
    attachCursor(frame, svg, {
      count: points.length,
      locate(px) {
        let best = 0;
        for (let i = 1; i < coords.length; i++) if (Math.abs(coords[i][0] - px) < Math.abs(coords[best][0] - px)) best = i;
        return best;
      },
      show(i) {
        const [px, py] = coords[i];
        crosshair.setAttribute('x1', px);
        crosshair.setAttribute('x2', px);
        crosshair.setAttribute('visibility', 'visible');
        focusDot.setAttribute('cx', px);
        focusDot.setAttribute('cy', py);
        focusDot.setAttribute('visibility', 'visible');
        tip.show(px, py, formatValue(points[i].v), formatWhen(points[i]));
      },
      hide() {
        crosshair.setAttribute('visibility', 'hidden');
        focusDot.setAttribute('visibility', 'hidden');
        tip.hide();
      },
    });
    return frame;
  }, height);
}

/**
 * Upright bars (or dots) for a handful of categories or a run of days.
 * bars: [{ label, value (null = nothing recorded), tip }].
 * marks 'bar' grows from the bottom of the scale; 'dot' marks a level without implying an amount.
 */
export function columnChart({ bars, scale = {}, formatY, formatValue, marks = 'bar', showValues = true, height = 180, ariaLabel }) {
  return responsive((width) => {
    const values = bars.map((b) => b.value).filter((v) => v !== null);
    const axis = scale.domain
      ? niceScale(scale.domain[0], scale.domain[1], { target: 5, ...scale, fixed: true })
      : niceScale(values.length ? Math.min(...values) : 0, values.length ? Math.max(...values) : 1, { zero: marks === 'bar', ...scale });
    const m = { top: 20, right: 8, bottom: 24, left: leftMargin(axis.ticks.map(formatY)) };
    const plotW = Math.max(10, width - m.left - m.right);
    const plotH = height - m.top - m.bottom;
    const band = plotW / Math.max(1, bars.length);
    const thick = Math.max(2, Math.min(24, band - 2));
    const y = (v) => m.top + (1 - (v - axis.lo) / (axis.hi - axis.lo)) * plotH;
    const baseY = m.top + plotH;
    const centre = (i) => m.left + band * (i + 0.5);

    const frame = h('div.chart-frame', { role: 'group', 'aria-label': `${ariaLabel}. Use the arrow keys to read each bar.` });
    const svg = s('svg', { width, height, viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true' });
    valueAxis(svg, axis, y, m.left, width - m.right, formatY);
    svg.appendChild(s('line.baseline', { x1: m.left, x2: width - m.right, y1: baseY + 0.5, y2: baseY + 0.5 }));

    const widest = Math.max(1, ...bars.map((b) => [...b.label].length));
    const labelEvery = Math.max(1, Math.ceil((widest * 6.5 + 10) / band));
    // Value labels only when the longest one fits its own band: neighbours must never collide.
    const longestValue = Math.max(0, ...values.map((v) => [...formatValue(v)].length));
    const valuesFit = showValues && longestValue * 6.4 + 6 <= band;
    const shapes = bars.map((bar, i) => {
      const cx = centre(i);
      if ((bars.length - 1 - i) % labelEvery === 0) {
        svg.appendChild(s('text.tick', { x: cx, y: height - 6, 'text-anchor': 'middle' }, bar.label));
      }
      if (bar.value === null) return null;
      const top = y(bar.value);
      let shape;
      if (marks === 'dot') {
        shape = s('circle.mark-dot', { cx, cy: top, r: 5 });
      } else {
        // Rounded at the data end, square where it meets the baseline.
        const barH = Math.max(0, baseY - top);
        const r = Math.min(4, thick / 2, barH);
        const x0 = cx - thick / 2;
        shape = s('path.mark-fill', {
          d: `M${x0},${baseY}V${top + r}Q${x0},${top} ${x0 + r},${top}H${x0 + thick - r}Q${x0 + thick},${top} ${x0 + thick},${top + r}V${baseY}Z`,
        });
      }
      svg.appendChild(shape);
      if (valuesFit) {
        svg.appendChild(s('text.value', { x: cx, y: top - (marks === 'dot' ? 10 : 6), 'text-anchor': 'middle' }, formatValue(bar.value)));
      }
      return shape;
    });

    frame.appendChild(svg);
    const tip = makeTip(frame);
    let lit = null;
    attachCursor(frame, svg, {
      count: bars.length,
      locate: (px) => Math.min(bars.length - 1, Math.max(0, Math.floor((px - m.left) / band))),
      show(i) {
        lit?.classList.remove('lit');
        lit = shapes[i];
        lit?.classList.add('lit');
        const bar = bars[i];
        tip.show(centre(i), bar.value === null ? baseY - 20 : y(bar.value), bar.value === null ? 'Nothing recorded' : formatValue(bar.value), bar.tip ?? bar.label);
      },
      hide() {
        lit?.classList.remove('lit');
        lit = null;
        tip.hide();
      },
    });
    return frame;
  }, height);
}

/** Ranked horizontal bars with the name and the figures written beside each: nothing to hover for. */
export function rankedBars({ rows, formatCount }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return h(
    'div.ranked',
    rows.map((row) =>
      h(
        'div.ranked-row',
        h('div.ranked-label', row.label),
        h('div.ranked-figure', formatCount(row)),
        h('div.ranked-track', row.count ? h('div.ranked-bar', { style: { width: `${Math.max(1.5, (row.count / max) * 100)}%` } }) : null),
      ),
    ),
  );
}

/** A bare trend line for the home screen cards. Decorative: the card text carries the facts. */
export function sparkline(points, xDomain, height = 36) {
  return responsive((width) => {
    const svg = s('svg', { width, height, viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true' });
    if (!points.length) return svg;
    const values = points.map((p) => p.v);
    const lo = Math.min(...values);
    const hi = Math.max(...values);
    const pad = 5;
    const [t0, t1] = xDomain;
    const x = (t) => pad + ((t - t0) / (t1 - t0)) * (width - pad * 2);
    const y = (v) => (hi === lo ? height / 2 : pad + (1 - (v - lo) / (hi - lo)) * (height - pad * 2));
    const coords = points.map((p) => [x(p.t), y(p.v)]);
    if (coords.length > 1) {
      svg.appendChild(s('path.mark-line', { d: coords.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`).join('') }));
    }
    const [lx, ly] = coords[coords.length - 1];
    svg.appendChild(s('circle.mark-dot', { cx: lx, cy: ly, r: 4 }));
    return svg;
  }, height);
}

/** Dots placing field A across and field B up; a point's optional `n` is how many days it stands for. The pointer picks the nearest dot. */
export function scatterChart({ points, xScale = {}, yScale = {}, formatX, formatY, xTitle, yTitle, describe, height = 260, ariaLabel }) {
  return responsive((width) => {
    const build = (vals, opts) =>
      opts.domain ? niceScale(opts.domain[0], opts.domain[1], { target: 5, ...opts, fixed: true }) : niceScale(Math.min(...vals), Math.max(...vals), opts);
    const ax = build(points.map((p) => p.a), xScale);
    const ay = build(points.map((p) => p.b), yScale);
    const m = { top: 26, right: 16, bottom: 42, left: leftMargin(ay.ticks.map(formatY)) };
    const plotW = Math.max(10, width - m.left - m.right);
    const plotH = height - m.top - m.bottom;
    // A little air at both ends so dots on the lowest and highest values are not cut by the frame.
    const x = (v) => m.left + 8 + ((v - ax.lo) / (ax.hi - ax.lo)) * (plotW - 16);
    const y = (v) => m.top + 8 + (1 - (v - ay.lo) / (ay.hi - ay.lo)) * (plotH - 16);
    const baseY = m.top + plotH;

    const frame = h('div.chart-frame', { role: 'group', 'aria-label': `${ariaLabel}. Use the arrow keys to read each day.` });
    const svg = s('svg', { width, height, viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true' });
    valueAxis(svg, ay, y, m.left, width - m.right, formatY);
    svg.appendChild(s('line.baseline', { x1: m.left, x2: width - m.right, y1: baseY + 0.5, y2: baseY + 0.5 }));
    const everyX = Math.max(1, Math.ceil((ax.ticks.length * 46) / plotW));
    ax.ticks.forEach((tick, i) => {
      if (i % everyX === 0) svg.appendChild(s('text.tick', { x: x(tick), y: baseY + 16, 'text-anchor': 'middle' }, formatX(tick)));
    });
    svg.appendChild(s('text.axis-title', { x: m.left + plotW / 2, y: height - 6, 'text-anchor': 'middle' }, `${xTitle} →`));
    svg.appendChild(s('text.axis-title', { x: 2, y: 12 }, `↑ ${yTitle}`));

    const coords = points.map((p) => [x(p.a), y(p.b)]);
    // A dot standing for several days is larger, by area, so repeats do not hide behind each other.
    const dots = coords.map(([px, py], i) => svg.appendChild(s('circle.mark-dot.soft', { cx: px, cy: py, r: Math.min(13, 4.5 * Math.sqrt(points[i].n ?? 1)) })));
    frame.appendChild(svg);
    const tip = makeTip(frame);
    let lit = null;
    attachCursor(frame, svg, {
      count: points.length,
      locate(px, py) {
        let best = 0;
        let bestDistance = Infinity;
        coords.forEach(([cx, cy], i) => {
          const d = (cx - px) ** 2 + (cy - py) ** 2;
          if (d < bestDistance) {
            bestDistance = d;
            best = i;
          }
        });
        return best;
      },
      show(i) {
        lit?.classList.remove('lit');
        lit = dots[i];
        lit.classList.add('lit');
        const [text, when] = describe(points[i]);
        tip.show(coords[i][0], coords[i][1], text, when);
      },
      hide() {
        lit?.classList.remove('lit');
        lit = null;
        tip.hide();
      },
    });
    return frame;
  }, height);
}
