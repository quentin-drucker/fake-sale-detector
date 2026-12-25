import { judge, money, steamAppId, MIN_DAYS, DAY } from './verdict.js';

const SVG = 'http://www.w3.org/2000/svg';
const time = (date) => Date.parse(date);
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const formatter = (options) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', ...options });
const shortDate = (t) => formatter({}).format(t);
const longDate = (t) => formatter({ year: 'numeric' }).format(t);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const percentOff = (price, was) => (was > price ? Math.round((1 - price / was) * 100) : 0);
const scaleStep = (top, ticks) => [0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000].find((s) => top / s <= ticks) ?? top / ticks;

// CheapShark's terms: links to a deal go through its redirect. dealID arrives already URL-encoded.
const dealLink = (dealID) => `https://www.cheapshark.com/redirect?dealID=${dealID}`;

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
function verdictLine(verdict, label = verdict.label) {
  const icon = svg('svg', { viewBox: '0 0 20 20', width: 20, height: 20, 'aria-hidden': 'true' });
  icon.append(svg('path', { d: ICONS[verdict.kind], fill: 'none', stroke: 'currentColor', 'stroke-width': 2.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  return el('p', { className: `verdict ${verdict.kind}` }, icon, label);
}

// Price over time. The hatched band is the discount the store claims. Small charts have no axes or hover.
function chart(title, history, usual, small = false) {
  const plot = svg('svg', { role: 'img', 'aria-label': `Price history of ${title}` });
  const tip = el('div', { className: 'tip', hidden: true });
  const figure = el('figure');
  if (!small) {
    const key = el('figcaption', { className: 'key' }, el('span', {}, 'Price'), el('span', { className: 'was-key' }, 'Claimed “was” price'));
    if (usual != null) key.append(el('span', { className: 'usual-key' }, 'Usual price'));
    figure.append(key);
  }
  figure.append(plot, tip);

  const first = time(history[0][0]);
  const last = time(history.at(-1)[0]);
  const ready = first + MIN_DAYS * DAY;
  const waiting = history.length <= MIN_DAYS;
  const end = waiting ? Math.max(last, ready) : last;
  const top = Math.max(...history.flatMap((row) => row.slice(1)), 1);
  const step = scaleStep(top, 4);
  const max = small ? top : Math.ceil(top / step) * step;

  function draw() {
    const width = plot.clientWidth;
    const height = plot.clientHeight;
    if (!width) return;
    const box = small
      ? { left: 6, right: width - 6, top: 7, bottom: height - 2 }
      : { left: 44, right: width - 16, top: 14, bottom: height - 26 };
    const x = (t) => box.left + ((t - first) / (end - first)) * (box.right - box.left);
    const y = (n) => box.bottom - (n / max) * (box.bottom - box.top);
    plot.replaceChildren();

    if (small) {
      plot.append(svg('line', { class: 'grid', x1: box.left, x2: box.right, y1: box.bottom, y2: box.bottom }));
    } else {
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
    }

    // Steps, because a price holds until the day it changes.
    const steps = (rows, column) => rows.map((row, i) => (i ? `H${x(time(row[0]))}V${y(row[column])}` : `${x(time(row[0]))},${y(row[column])}`)).join('');
    const stepsBack = (rows, column) => rows.toReversed().map((row, i) => (i ? `V${y(row[column])}H${x(time(row[0]))}` : `V${y(row[column])}`)).join('');
    const latest = history.at(-1);
    plot.append(
      svg('path', { class: 'gap-area', d: `M${steps(history, 2)}${stepsBack(history, 1)}Z` }),
      svg('path', { class: 'price-area', d: `M${steps(history, 1)}V${box.bottom}H${x(first)}Z` }),
    );
    if (history.length === 1 && latest[2] > latest[1]) {
      plot.append(svg('line', { class: 'stem', x1: x(first), x2: x(first), y1: y(latest[2]), y2: y(latest[1]) }));
    }
    if (usual != null && !small) plot.append(svg('line', { class: 'usual-line', x1: box.left, x2: box.right, y1: y(usual), y2: y(usual) }));
    plot.append(
      svg('path', { class: 'was-line', d: `M${steps(history, 2)}` }),
      svg('path', { class: 'price-line', d: `M${steps(history, 1)}` }),
      svg('circle', { class: 'was-dot', cx: x(last), cy: y(latest[2]), r: 4 }),
      svg('circle', { class: 'dot', cx: x(last), cy: y(latest[1]), r: 5 }),
    );
    if (small) return;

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
      const fits = px + 12 + tip.offsetWidth <= width;
      tip.style.left = `${Math.max(0, fits ? px + 12 : px - 12 - tip.offsetWidth)}px`;
    };
    plot.onpointerleave = () => {
      cursor.setAttribute('visibility', 'hidden');
      tip.hidden = true;
    };
  }
  new ResizeObserver(draw).observe(plot);
  return figure;
}

function tag([, price, was]) {
  const [dollars, cents] = price.toFixed(2).split('.');
  const now = el('p', { className: 'now' }, el('small', {}, '$'), dollars, el('small', {}, cents));
  now.setAttribute('role', 'img');
  now.setAttribute('aria-label', money(price));
  const claim = el('p', { className: 'claim' });
  if (was > price) claim.append('Was ', el('s', {}, money(was)), el('br'), `“${percentOff(price, was)}% off”`);
  else claim.append('Full price', el('br'), 'No sale claimed');
  return el('div', { className: was > price ? 'tag sale' : 'tag' }, now, claim);
}

function cover({ id, title, thumb }) {
  const image = el('img', { alt: `${title} cover art`, loading: 'lazy', width: 600, height: 900 });
  const name = el('span', {}, title); // shows until the art loads, or if there is none
  name.setAttribute('aria-hidden', 'true');
  const fallbacks = /^https:\/\//.test(thumb ?? '') ? [thumb] : [];
  image.onerror = () => {
    if (!fallbacks.length) return image.remove();
    image.className = 'thumb';
    image.src = fallbacks.pop();
  };
  if (id) image.src = `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${id}/library_600x900.jpg`;
  else image.onerror(); // not on Steam: go straight to the store's picture
  return el('div', { className: 'box' }, name, image);
}

function shelfItem(game) {
  const verdict = judge(game.history);
  const open = el('button', { type: 'button', className: 'open', onclick: () => showDetail(game) }, game.title);
  const label = verdict.kind === 'wait' ? `Day ${game.history.length} of ${MIN_DAYS}` : verdict.label;
  return el(
    'article',
    { className: 'game' },
    cover(game),
    el('div', { className: 'rail' }),
    el(
      'div',
      { className: 'ticket' },
      tag(game.history.at(-1)),
      el('div', { className: 'facts' }, open, verdictLine(verdict, label), chart(game.title, game.history, null, true)),
    ),
  );
}

function story({ title, history, anyStoreLow }) {
  const verdict = judge(history);
  const body = el('div', { className: 'body' }, el('h3', {}, title), verdictLine(verdict), el('p', {}, verdict.reason));
  if (anyStoreLow) {
    body.append(el('p', { className: 'extra' }, `For comparison, the lowest CheapShark has seen at any store is ${money(anyStoreLow.price)}, on ${longDate(time(anyStoreLow.date))}.`));
  }
  body.append(chart(title, history, verdict.usual));
  return body;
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

const dialog = document.getElementById('detail');
dialog.onclick = (event) => {
  if (event.target === dialog) dialog.close(); // a click on the backdrop
};
function showDetail(game) {
  const body = story(game);
  body.append(
    el(
      'div',
      { className: 'foot' },
      el('span', {}, `Checked ${longDate(time(game.history.at(-1)[0]))}`),
      el('a', { href: dealLink(game.dealID) }, 'View on Steam'),
      table(game.history),
    ),
  );
  const close = el('button', { type: 'button', className: 'close', onclick: () => dialog.close() }, 'Close');
  dialog.replaceChildren(close, el('div', { className: 'sheet' }, el('div', { className: 'side' }, cover(game), tag(game.history.at(-1))), body));
  dialog.setAttribute('aria-label', `Price history of ${game.title}`);
  dialog.showModal();
}

function status(games) {
  const longest = games.reduce((a, b) => (b.history.length > a.history.length ? b : a)).history;
  const latest = Math.max(...games.map((game) => time(game.history.at(-1)[0])));
  const days = longest.length;
  const nodes = [];
  if (days <= MIN_DAYS) {
    const due = latest + (MIN_DAYS + 1 - days) * DAY;
    const punches = el('div', { className: 'punches' }, ...Array.from({ length: MIN_DAYS }, (_, i) => el('i', { className: i < days ? 'done' : '' })));
    punches.setAttribute('aria-hidden', 'true');
    nodes.push(el('h2', {}, `${plural(days, 'day', 'days')} recorded, ${MIN_DAYS - days} to go`), el('p', {}, `One punch per day of prices. First verdicts are due ${longDate(due)}.`), punches);
  } else {
    const tally = el('div', { className: 'tally' });
    const kinds = { fake: ['fake sale', 'fake sales'], low: ['real low', 'real lows'], discount: ['real discount, not the lowest', 'real discounts, not the lowest'], regular: ['game with no sale claimed', 'games with no sale claimed'], wait: ['game too early to tell', 'games too early to tell'] };
    for (const [kind, names] of Object.entries(kinds)) {
      const count = games.filter((game) => judge(game.history).kind === kind).length;
      if (count) tally.append(el('b', {}, String(count)), el('span', {}, names[count === 1 ? 0 : 1]));
    }
    nodes.push(el('h2', {}, `Verdicts for ${longDate(latest)}`), tally);
  }
  if (Date.now() - latest > 3 * DAY) {
    nodes.push(el('p', { className: 'stale' }, `Nothing has been recorded since ${longDate(latest)}, so the daily job may have stopped.`));
  }
  document.getElementById('status').replaceChildren(...nodes);
}

function overview(games) {
  const rows = games
    .map((game) => ({ game, price: game.history.at(-1)[1], was: game.history.at(-1)[2] }))
    .sort((a, b) => percentOff(b.price, b.was) - percentOff(a.price, a.was) || b.was - a.was);
  const top = Math.max(...rows.flatMap((row) => [row.price, row.was]), 1);
  const step = scaleStep(top, 6);
  const max = Math.ceil(top / step) * step;
  const at = (n) => `${(n / max) * 100}%`;
  const mark = (className, n) => {
    const node = el('i', { className });
    node.style.left = at(n);
    return node;
  };

  const axis = el('div');
  for (let n = 0; n <= max + step / 2; n += step) {
    const label = el('span', {}, `$${n}`);
    label.style.left = at(n);
    axis.append(label);
  }
  const lines = rows.map(({ game, price, was }) => {
    const track = el('span', { className: 'track' });
    track.style.setProperty('--step', at(step));
    if (was > price) {
      const cut = mark('cut', price);
      cut.style.width = at(was - price);
      track.append(cut, mark('then', was));
    }
    if (game.anyStoreLow) track.append(mark('best', Math.min(game.anyStoreLow.price, max)));
    track.append(mark('here', price));
    const off = percentOff(price, was);
    const button = el('button', { type: 'button', className: 'claim-row', onclick: () => showDetail(game) }, el('span', {}, game.title), track, el('span', { className: 'cost' }, off ? `${money(price)}, ${off}% off` : `${money(price)}, full price`));
    button.setAttribute(
      'aria-label',
      `${game.title}: ${money(price)}, ${off ? `claimed ${off}% off ${money(was)}` : 'no sale claimed'}${game.anyStoreLow ? `, lowest at any store ${money(game.anyStoreLow.price)}` : ''}`,
    );
    return button;
  });
  document.getElementById('overview').replaceChildren(
    el(
      'div',
      { className: 'key' },
      el('span', { className: 'now-key' }, 'Price today'),
      el('span', { className: 'claimed-key' }, 'Claimed “was” price'),
      el('span', { className: 'low-key' }, 'Lowest at any store'),
    ),
    el('div', { className: 'axis' }, axis),
    ...lines,
  );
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
  return el('article', { className: 'example' }, tag(history.at(-1)), story({ title, history }));
}
document.getElementById('examples').append(
  example('Example: always “on sale”', [45, 30, 30], [75, 30, 60]),
  example('Example: never this cheap before', [70, 60, 60], [14, 45, 60], [30, 60, 60], [1, 24, 60]),
  example('Example: a decent cut, beaten last time', [60, 60, 60], [14, 30, 60], [40, 60, 60], [6, 42, 60]),
);

// "Check any game": asks CheapShark directly from the visitor's browser.
let tracked = [];
const EDIT = 'https://github.com/quentin-drucker/fake-sale-detector/edit/main/links.txt';
const found = document.getElementById('found');
const say = (text) => found.replaceChildren(el('p', { className: 'panel' }, text));

async function ask(path) {
  const response = await fetch(`https://www.cheapshark.com/api/1.0${path}`);
  if (response.status === 429) throw new Error('CheapShark is limiting requests right now. Wait a minute, then check again.');
  if (!response.ok) throw new Error('CheapShark could not answer. Check again in a few minutes.');
  return response.json();
}
let storeNames;
async function stores() {
  storeNames ??= Object.fromEntries((await ask('/stores')).map((store) => [store.storeID, store.storeName]));
  return storeNames;
}

let latestLookup = 0;
async function lookUp(work) {
  const mine = ++latestLookup; // a slow, older answer must not replace a newer one
  say('Checking prices…');
  try {
    const node = await work();
    if (mine === latestLookup) found.replaceChildren(node);
  } catch (error) {
    console.error(error);
    if (mine === latestLookup) say(error instanceof TypeError ? 'CheapShark could not be reached. Check your connection, then try again.' : error.message);
  }
}

async function result(gameID) {
  const [{ info, cheapestPriceEver: low, deals }, names] = await Promise.all([ask(`/games?id=${encodeURIComponent(gameID)}`), stores()]);
  if (!deals?.length) throw new Error('No store is selling this game right now.');
  // Bundles carry a Steam package number in steamAppID, so make sure it really is a game's.
  const id = info.steamAppID && info.thumb?.includes(`/steam/apps/${info.steamAppID}/`) ? info.steamAppID : null;
  const offers = deals.map((deal) => ({ ...deal, price: Number(deal.price), was: Number(deal.retailPrice) })).sort((a, b) => a.price - b.price);
  const best = offers[0];
  const lowest = Number(low.price);
  const beaten = best.price > lowest;
  const day = longDate(low.date * 1000);

  const text = el(
    'div',
    {},
    el('h3', {}, info.title),
    verdictLine(beaten ? { kind: 'discount', label: 'It has been cheaper' } : { kind: 'low', label: 'As cheap as it has ever been' }),
    el('p', {}, `The best price today is ${money(best.price)} at ${names[best.storeID] ?? 'another store'}. ${beaten ? `The lowest CheapShark has seen is ${money(lowest)}, on ${day}.` : 'CheapShark has never seen it lower.'}`),
    el('p', { className: 'extra' }, 'This compares today with the lowest price ever. Spotting a fake sale takes the usual price too, which needs daily tracking.'),
  );
  if (!id) {
    text.append(el('p', { className: 'extra' }, 'Daily tracking works only for games sold on Steam.'));
  } else if (tracked.includes(id)) {
    text.append(el('p', { className: 'extra' }, 'This game is already tracked every day on the shelf below.'));
  } else {
    const link = `https://store.steampowered.com/app/${id}/`;
    const help = el('p', { className: 'extra', hidden: true });
    const track = el('button', { type: 'button', className: 'solid' }, 'Track it every day');
    track.onclick = async () => {
      const copied = await navigator.clipboard.writeText(link).then(() => true, () => false);
      help.replaceChildren(
        `${copied ? 'The link is copied.' : `Copy this link: ${link}`} `,
        el('a', { href: EDIT, target: '_blank', rel: 'noopener' }, 'Open the list on GitHub'),
        ', paste it on a new line and choose “Commit changes”. It joins the shelf a minute or two later. Only the project’s owner can change this list; anyone else can do the same in their own copy.',
      );
      help.hidden = false;
    };
    text.append(track, help);
  }
  const list = el(
    'ul',
    { className: 'stores' },
    ...offers.slice(0, 6).map((offer) => {
      const off = percentOff(offer.price, offer.was);
      return el('li', {}, el('a', { href: dealLink(offer.dealID) }, names[offer.storeID] ?? 'Another store'), el('span', {}, off ? `${money(offer.price)}, ${off}% off` : money(offer.price)));
    }),
  );
  return el('div', { className: 'panel result' }, cover({ id, title: info.title, thumb: info.thumb }), text, list);
}

document.getElementById('lookup').onsubmit = (event) => {
  event.preventDefault();
  const query = document.getElementById('query').value.trim();
  const id = steamAppId(query);
  if (!id && /^https?:/i.test(query)) {
    say('Only Steam links can be read. For a game sold elsewhere, type its name instead.');
    return;
  }
  lookUp(async () => {
    const games = await ask(id ? `/games?steamAppID=${id}&limit=1` : `/games?title=${encodeURIComponent(query)}&limit=8`);
    if (!games.length) throw new Error(id ? 'CheapShark does not track that game.' : 'No game matches that name. Check the spelling or paste its Steam link.');
    if (games.length === 1) return result(games[0].gameID);
    const choices = games.map((game) => el('button', { type: 'button', onclick: () => lookUp(() => result(game.gameID)) }, game.external));
    return el('div', { className: 'panel' }, el('p', {}, 'Which one do you mean?'), el('div', { className: 'choices' }, ...choices));
  });
};

const themeButton = document.getElementById('theme');
const root = document.documentElement;
const nameTheme = () => (themeButton.textContent = `Switch to ${root.dataset.theme === 'dark' ? 'light' : 'dark'} mode`);
themeButton.onclick = () => {
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  try {
    localStorage.setItem('theme', root.dataset.theme);
  } catch {} // storage can be blocked; the switch still works for this visit
  nameTheme();
};
nameTheme();

const shelf = document.getElementById('shelf');
try {
  const response = await fetch('data.json', { cache: 'no-cache' });
  if (!response.ok) throw new Error(response.status);
  const data = await response.json();
  tracked = data.tracked;
  const games = data.tracked.filter((id) => data.products[id]).map((id) => ({ id, ...data.products[id] }));
  if (games.length) {
    status(games);
    overview(games);
    shelf.replaceChildren(...games.map(shelfItem));
  } else {
    shelf.replaceChildren(el('p', { className: 'panel' }, 'Nothing is tracked yet. Check a game above, then track it.'));
  }
} catch (error) {
  console.error(error);
  shelf.replaceChildren(el('p', { className: 'panel' }, 'The recorded prices could not be loaded. Reload the page to try again.'));
}
