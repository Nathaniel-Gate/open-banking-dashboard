/**
 * Tiny self-contained SVG chart helpers — no dependencies.
 *
 * Color rules (validated categorical palette):
 *   - each category has a FIXED slot; colors follow the entity, never rank
 *   - 2px surface gaps between adjacent fills
 *   - identity is never color-alone: every chart ships a legend, and the
 *     transactions table is the data's table view
 */

(function () {
  'use strict';

  const DARK = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches
    ? false
    : true;

  // Fixed slot per canonical category (light / dark steps of the same hues).
  const CATEGORY_COLORS = {
    Groceries:       DARK ? '#3987e5' : '#2a78d6', // blue
    'Eating Out':    DARK ? '#199e70' : '#1baf7a', // aqua
    Transport:       DARK ? '#c98500' : '#eda100', // yellow
    Bills:           DARK ? '#008300' : '#008300', // green
    Entertainment:   DARK ? '#9085e9' : '#4a3aa7', // violet
    Shopping:        DARK ? '#e66767' : '#e34948', // red
    Housing:         DARK ? '#d55181' : '#e87ba4', // magenta
    Health:          DARK ? '#d95926' : '#eb6834', // orange
    Other:           '#898781',                    // neutral
    Transfers:       '#898781',
    Income:          DARK ? '#0ca30c' : '#006300',
  };

  const SURFACE = DARK ? '#1a1a19' : '#fcfcfb';

  function colorFor(category) {
    return CATEGORY_COLORS[category] || CATEGORY_COLORS.Other;
  }

  const gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });
  function money(minor) {
    return gbp.format(minor / 100);
  }

  // ── Shared tooltip ───────────────────────────────────────────────────
  const tip = () => document.getElementById('tooltip');

  function showTip(html, evt) {
    const el = tip();
    el.innerHTML = html;
    el.hidden = false;
    const pad = 14;
    let x = evt.clientX + pad;
    let y = evt.clientY + pad;
    const r = el.getBoundingClientRect();
    if (x + r.width > window.innerWidth - 8) x = evt.clientX - r.width - pad;
    if (y + r.height > window.innerHeight - 8) y = evt.clientY - r.height - pad;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
  }

  function hideTip() {
    tip().hidden = true;
  }

  function svgEl(tag, attrs) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
    return el;
  }

  // ── Donut: spending by category ──────────────────────────────────────
  /**
   * @param {HTMLElement} mount
   * @param {HTMLElement} legendMount
   * @param {Array<{category: string, totalMinor: number}>} data  sorted desc
   */
  function renderDonut(mount, legendMount, data) {
    mount.innerHTML = '';
    legendMount.innerHTML = '';
    if (!data.length) {
      mount.textContent = 'No spending in the last 30 days.';
      return;
    }

    // Fold anything past 7 slices into "Other" — never invent a 9th hue.
    let slices = data;
    if (data.length > 8) {
      const head = data.slice(0, 7);
      const restTotal = data.slice(7).reduce((s, d) => s + d.totalMinor, 0);
      slices = [...head, { category: 'Other', totalMinor: restTotal }];
    }

    const total = slices.reduce((s, d) => s + d.totalMinor, 0);
    const size = 190;
    const c = size / 2;
    const rOuter = 90;
    const rInner = 62;
    const gapAngle = total > 0 ? (2 / rOuter) : 0; // ≈2px surface gap

    const svg = svgEl('svg', {
      width: size,
      height: size,
      viewBox: `0 0 ${size} ${size}`,
      role: 'img',
      'aria-label': `Spending by category, total ${money(total)}`,
    });

    let angle = -Math.PI / 2;
    for (const slice of slices) {
      const frac = slice.totalMinor / total;
      const sweep = frac * Math.PI * 2;
      const a0 = angle + gapAngle / 2;
      const a1 = angle + sweep - gapAngle / 2;
      angle += sweep;
      if (a1 <= a0) continue; // slice too thin to draw at this size

      const large = a1 - a0 > Math.PI ? 1 : 0;
      const p = (r, a) => `${c + r * Math.cos(a)} ${c + r * Math.sin(a)}`;
      const d = [
        `M ${p(rOuter, a0)}`,
        `A ${rOuter} ${rOuter} 0 ${large} 1 ${p(rOuter, a1)}`,
        `L ${p(rInner, a1)}`,
        `A ${rInner} ${rInner} 0 ${large} 0 ${p(rInner, a0)}`,
        'Z',
      ].join(' ');

      const path = svgEl('path', { d, fill: colorFor(slice.category) });
      const pct = Math.round(frac * 100);
      path.addEventListener('mousemove', (e) =>
        showTip(
          `<span class="tt-label">${slice.category}</span><br>` +
            `<span class="tt-value">${money(slice.totalMinor)}</span> · ${pct}%`,
          e
        )
      );
      path.addEventListener('mouseleave', hideTip);
      svg.appendChild(path);
    }

    // Center total (text tokens, not series color).
    const label = svgEl('text', {
      x: c, y: c - 6, 'text-anchor': 'middle',
      'font-size': '11', fill: 'currentColor', opacity: '0.55',
    });
    label.textContent = 'Total spend';
    const value = svgEl('text', {
      x: c, y: c + 14, 'text-anchor': 'middle',
      'font-size': '16', 'font-weight': '650', fill: 'currentColor',
    });
    value.textContent = money(total);
    svg.appendChild(label);
    svg.appendChild(value);
    mount.appendChild(svg);

    // Legend with visible amounts (the contrast-relief channel).
    for (const slice of slices) {
      const li = document.createElement('li');
      const sw = document.createElement('span');
      sw.className = 'swatch';
      sw.style.background = colorFor(slice.category);
      const name = document.createElement('span');
      name.textContent = slice.category;
      const amt = document.createElement('span');
      amt.className = 'amount';
      amt.textContent = money(slice.totalMinor);
      li.append(sw, name, amt);
      legendMount.appendChild(li);
    }
  }

  // ── Grouped bars: monthly in/out ─────────────────────────────────────
  /**
   * @param {HTMLElement} mount
   * @param {HTMLElement} legendMount
   * @param {Array<{month: string, inMinor: number, outMinor: number}>} data
   */
  function renderBars(mount, legendMount, data) {
    mount.innerHTML = '';
    legendMount.innerHTML = '';
    if (!data.length) {
      mount.textContent = 'No data yet.';
      return;
    }

    const styles = getComputedStyle(document.documentElement);
    const IN = styles.getPropertyValue('--series-in').trim();
    const OUT = styles.getPropertyValue('--series-out').trim();
    const GRID = styles.getPropertyValue('--grid').trim();
    const BASE = styles.getPropertyValue('--baseline').trim();

    const W = 520;
    const H = 240;
    const m = { top: 12, right: 8, bottom: 26, left: 52 };
    const plotW = W - m.left - m.right;
    const plotH = H - m.top - m.bottom;

    const max = Math.max(...data.map((d) => Math.max(d.inMinor, d.outMinor)), 1);
    // Round the axis top to a tidy £ step.
    const steps = [50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000];
    const maxPounds = max / 100;
    const step = steps.find((s) => s * 4 >= maxPounds) || 10000;
    const top = step * 4;

    const y = (minor) => m.top + plotH - (minor / 100 / top) * plotH;

    const svg = svgEl('svg', {
      viewBox: `0 0 ${W} ${H}`,
      role: 'img',
      'aria-label': 'Money in and out per month',
    });

    // Gridlines + y labels (recessive).
    for (let i = 0; i <= 4; i += 1) {
      const val = step * i;
      const gy = y(val * 100);
      svg.appendChild(svgEl('line', {
        x1: m.left, x2: W - m.right, y1: gy, y2: gy,
        stroke: i === 0 ? BASE : GRID, 'stroke-width': 1,
      }));
      const t = svgEl('text', {
        x: m.left - 8, y: gy + 4, 'text-anchor': 'end',
        'font-size': '11', fill: 'currentColor', opacity: '0.5',
      });
      t.textContent = val >= 1000 ? `£${val / 1000}k` : `£${val}`;
      svg.appendChild(t);
    }

    const group = plotW / data.length;
    const barW = Math.min(26, (group - 24) / 2);

    const monthName = (key) => {
      const [yr, mo] = key.split('-').map(Number);
      return new Date(Date.UTC(yr, mo - 1, 1)).toLocaleString('en-GB', {
        month: 'short', timeZone: 'UTC',
      });
    };

    data.forEach((d, i) => {
      const cx = m.left + group * i + group / 2;
      const bars = [
        { label: 'In', value: d.inMinor, color: IN, x: cx - barW - 1 },   // 2px gap
        { label: 'Out', value: d.outMinor, color: OUT, x: cx + 1 },
      ];
      for (const b of bars) {
        const by = y(b.value);
        const h = Math.max(m.top + plotH - by, b.value > 0 ? 2 : 0);
        // 4px rounded data-end anchored to the baseline: round the top
        // corners only, via a path.
        const r = Math.min(4, barW / 2, h);
        const d2 = [
          `M ${b.x} ${m.top + plotH}`,
          `V ${by + r}`,
          `Q ${b.x} ${by} ${b.x + r} ${by}`,
          `H ${b.x + barW - r}`,
          `Q ${b.x + barW} ${by} ${b.x + barW} ${by + r}`,
          `V ${m.top + plotH}`,
          'Z',
        ].join(' ');
        const path = svgEl('path', { d: d2, fill: b.color });
        path.addEventListener('mousemove', (e) =>
          showTip(
            `<span class="tt-label">${monthName(d.month)} · ${b.label}</span><br>` +
              `<span class="tt-value">${money(b.value)}</span>`,
            e
          )
        );
        path.addEventListener('mouseleave', hideTip);
        svg.appendChild(path);
      }

      const t = svgEl('text', {
        x: cx, y: H - 8, 'text-anchor': 'middle',
        'font-size': '11', fill: 'currentColor', opacity: '0.55',
      });
      t.textContent = monthName(d.month);
      svg.appendChild(t);
    });

    mount.appendChild(svg);

    for (const s of [{ label: 'Money in', color: IN }, { label: 'Money out', color: OUT }]) {
      const li = document.createElement('li');
      const sw = document.createElement('span');
      sw.className = 'swatch';
      sw.style.background = s.color;
      const name = document.createElement('span');
      name.textContent = s.label;
      li.append(sw, name);
      legendMount.appendChild(li);
    }
  }

  window.Charts = { renderDonut, renderBars, colorFor, money, SURFACE };
})();
