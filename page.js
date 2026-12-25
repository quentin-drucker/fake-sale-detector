import { judge, money, MIN_DAYS, DAY } from './verdict.js';

const SVG = 'http://www.w3.org/2000/svg';
const time = (date) => Date.parse(date);
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const formatter = (options) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', ...options });
const shortDate = (t) => formatter({}).format(t);
const longDate = (t) => formatter({ year: 'numeric' }).format(t);

function el(name, props = {}, ...children) {
  const node = Object.assign(document.createElement(name), props);
  node.append(...children);
  return node;
}
function svg(name, attributes = {}, text) {
  const node = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  if (text != null) node.textContent = text;
  return node;
}

const ICONS = {
  wait: 'M10 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16M10 5.5V10l3 2',
  low: 'M10 3v13M4.5 10.5 10 16l5.5-5.5',
  discount: 'M4 6l12 8M16 9v5h-5',
  fake: 'M4.5 4.5l11 11M15.5 4.5l-11 11',
  regular: 'M4 7.5h12M4 12.5h12',
};
function icon(kind) {
  const node = svg('svg', { viewBox: '0 0 20 20', width: 20, height: 20, 'aria-hidden': 'true' });
  node.append(svg('path', { d: ICONS[kind], fill: 'none', stroke: 'currentColor', 'stroke-width': 2.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  return node;
}

function chart(title, history) {
  const plot = svg('svg', { role: 'img', 'aria-label': `Price history of ${title}` });
  const tip = el('div', { className: 'tip', hidden: true });
  const figure = el(
    'figure',
    {},
    el('figcaption', {}, el('span', {}, 'Price'), el('span', { className: 'was-key' }, 'Claimed “was” price')),
    plot,
    tip,
  );

  const first = time(history[0][0]);
  const last = time(history.at(-1)[0]);
  const ready = first + MIN_DAYS * DAY;
  const waiting = history.length <= MIN_DAYS;
  const end = waiting ? Math.max(last, ready) : last;
  const top = Math.max(...history.flatMap((row) => row.slice(1)), 1);
  const step = [0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000].find((s) => top / s <= 4) ?? top / 4;
  const max = Math.ceil(top / step) * step;

  function draw() {
    const width = plot.clientWidth;
    const height = plot.clientHeight;
    if (!width) return;
    const box = { left: 44, right: width - 16, top: 14, bottom: height - 26 };
    const x = (t) => box.left + ((t - first) / (end - first)) * (box.right - box.left);
    const y = (n) => box.bottom - (n / max) * (box.bottom - box.top);
    plot.replaceChildren();

    for (let n = 0; n <= max + step / 2; n += step) {
      plot.append(
        svg('line', { class: 'grid', x1: box.left, x2: box.right, y1: y(n), y2: y(n) }),
        svg('text', { x: box.left - 8, y: y(n) + 4, 'text-anchor': 'end' }, `$${n}`),
      );
    }
    const labels = Math.max(2, Math.min(5, Math.floor(width / 110)));
    for (let i = 0; i < labels; i++) {
      const t = first + Math.round(((end - first) / DAY) * (i / (labels - 1))) * DAY;
      const anchor = i === 0 ? 'start' : i === labels - 1 ? 'end' : 'middle';
      plot.append(svg('text', { x: x(t), y: height - 6, 'text-anchor': anchor }, shortDate(t)));
    }
    if (waiting && end === ready) {
      plot.append(
        svg('line', { class: 'ready', x1: x(ready), x2: x(ready), y1: box.top, y2: box.bottom }),
        svg('text', { x: x(ready) - 8, y: (box.top + box.bottom) / 2, 'text-anchor': 'end' }, 'First verdict'),
      );
    }

    // Steps, because a price holds until the day it changes.
    const line = (column) =>
      history.map((row, i) => (i ? `H${x(time(row[0]))}V${y(row[column])}` : `M${x(first)},${y(row[column])}`)).join('');
    const latest = history.at(-1);
    plot.append(
      svg('path', { class: 'was-line', d: line(2) }),
      svg('path', { class: 'price-line', d: line(1) }),
      svg('circle', { class: 'was-dot', cx: x(last), cy: y(latest[2]), r: 4 }),
      svg('circle', { class: 'dot', cx: x(last), cy: y(latest[1]), r: 5 }),
    );

    const cursor = svg('line', { class: 'cursor', y1: box.top, y2: box.bottom, visibility: 'hidden' });
    plot.append(cursor);
    plot.onpointermove = (event) => {
      const at = event.clientX - plot.getBoundingClientRect().left;
      const row = history.reduce((a, b) => (Math.abs(x(time(b[0])) - at) < Math.abs(x(time(a[0])) - at) ? b : a));
      const px = x(time(row[0]));
      cursor.setAttribute('x1', px);
      cursor.setAttribute('x2', px);
      cursor.setAttribute('visibility', 'visible');
      tip.replaceChildren(el('strong', {}, longDate(time(row[0]))), el('br'), `Price ${money(row[1])}`, el('br'), `“Was” ${money(row[2])}`);
      tip.hidden = false;
      tip.style.left = `${Math.max(0, Math.min(px + 12, width - tip.offsetWidth))}px`;
      if (px + 12 + tip.offsetWidth > width) tip.style.left = `${Math.max(0, px - 12 - tip.offsetWidth)}px`;
    };
    plot.onpointerleave = () => {
      cursor.setAttribute('visibility', 'hidden');
      tip.hidden = true;
    };
  }
  new ResizeObserver(draw).observe(plot);
  return figure;
}

function table(history) {
  const row = (cell, values) => el('tr', {}, ...values.map((v) => el(cell, {}, v)));
  return el(
    'details',
    {},
    el('summary', {}, 'All recorded prices'),
    el(
      'div',
      { className: 'rows', tabIndex: 0 },
      el(
        'table',
        {},
        el('thead', {}, row('th', ['Date', 'Price', '“Was” price'])),
        el('tbody', {}, ...history.toReversed().map(([date, price, was]) => row('td', [longDate(time(date)), money(price), money(was)]))),
      ),
    ),
  );
}

function card({ title, dealID, anyStoreLow, history }) {
  const [date, price, was] = history.at(-1);
  const [dollars, cents] = price.toFixed(2).split('.');
  const verdict = judge(history);
  const onSale = was > price;

  const now = el('p', { className: 'now' }, el('small', {}, '$'), dollars, el('small', {}, cents));
  now.setAttribute('role', 'img');
  now.setAttribute('aria-label', money(price));
  const tag = el('div', { className: onSale ? 'tag sale' : 'tag' }, now);
  if (onSale) {
    tag.append(el('p', { className: 'claim' }, 'Was ', el('s', {}, money(was)), el('br'), `${Math.round((1 - price / was) * 100)}% off, says the store`));
  }

  const body = el(
    'div',
    { className: 'body' },
    el('h3', {}, title),
    el('p', { className: `verdict ${verdict.kind}` }, icon(verdict.kind), verdict.label),
    el('p', { className: 'reason' }, verdict.reason),
  );
  if (anyStoreLow) {
    body.append(el('p', { className: 'extra' }, `For comparison, the lowest CheapShark has seen at any store is ${money(anyStoreLow.price)}, on ${longDate(time(anyStoreLow.date))}.`));
  }
  body.append(chart(title, history));
  if (dealID) {
    // CheapShark's terms: links to a deal go through its redirect. dealID arrives already URL-encoded.
    body.append(
      el(
        'div',
        { className: 'foot' },
        el('span', {}, `Checked ${longDate(time(date))}`),
        el('a', { href: `https://www.cheapshark.com/redirect?dealID=${dealID}` }, 'View on Steam'),
        table(history),
      ),
    );
  }
  return el('article', { className: 'product' }, tag, body);
}

// Made-up histories for the "How it decides" section: runs of [days, price, was].
function example(title, ...runs) {
  let t = Date.UTC(2026, 0, 1);
  const history = runs.flatMap(([days, price, was]) =>
    Array.from({ length: days }, () => {
      const row = [iso(t), price, was];
      t += DAY;
      return row;
    }),
  );
  return card({ title, history });
}
document.getElementById('examples').append(
  example('Example: the price that is always “on sale”', [45, 30, 30], [75, 30, 60]),
  example('Example: a price it has never had before', [70, 60, 60], [14, 45, 60], [30, 60, 60], [1, 24, 60]),
  example('Example: a decent cut, beaten last time', [60, 60, 60], [14, 30, 60], [40, 60, 60], [6, 42, 60]),
);

const products = document.getElementById('products');
try {
  const response = await fetch('data.json', { cache: 'no-cache' });
  if (!response.ok) throw new Error(response.status);
  const data = await response.json();
  const cards = data.tracked.filter((id) => data.products[id]).map((id) => card(data.products[id]));
  products.replaceChildren(...(cards.length ? cards : [el('p', {}, 'Nothing is tracked yet. Add a Steam link below to start.')]));
} catch (error) {
  console.error(error);
  products.replaceChildren(el('p', {}, 'The recorded prices could not be loaded. Reload the page to try again.'));
}
