// Records today's Steam price for every link in links.txt into data.json.
// Prices come from CheapShark's public API (https://apidocs.cheapshark.com), two requests per run.
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const API = 'https://www.cheapshark.com/api/1.0';
const STEAM = '1'; // CheapShark's store ID for Steam
const MAX_LINKS = 25; // the most games CheapShark's /games lookup takes at once

export function parseLinks(text) {
  const ids = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const id = line.match(/^https?:\/\/store\.steampowered\.com\/app\/(\d+)(?:[/?#]|$)/)?.[1];
    if (!id) throw new Error(`links.txt line ${i + 1} is not a Steam store link: ${line}`);
    if (!ids.includes(id)) ids.push(id);
  });
  if (ids.length > MAX_LINKS) throw new Error(`links.txt has ${ids.length} products; the limit is ${MAX_LINKS}.`);
  return ids;
}

const price = (value) => {
  const n = value == null || value === '' ? NaN : Number(value);
  if (!Number.isFinite(n) || n < 0) throw new Error(`bad price "${value}"`);
  return n;
};

// Adds one day to data. Returns the problems; products with a problem keep their old history.
export function addDay(data, ids, deals, games, today) {
  const problems = [];
  data.tracked = ids;
  for (const id of ids) {
    try {
      const deal = deals.find((d) => d.steamAppID === id && d.storeID === STEAM);
      if (!deal) throw new Error('CheapShark has no Steam price for it');
      const row = [today, price(deal.salePrice), price(deal.normalPrice)];
      const low = games[deal.gameID]?.cheapestPriceEver;
      const old = data.products[id];
      data.products[id] = {
        title: deal.title,
        dealID: deal.dealID,
        // The lowest price CheapShark has seen at any store it tracks, not only Steam.
        anyStoreLow: low
          ? { price: price(low.price), date: new Date(low.date * 1000).toISOString().slice(0, 10) }
          : (old?.anyStoreLow ?? null),
        history: [...(old?.history ?? []).filter(([date]) => date !== today), row],
      };
    } catch (error) {
      problems.push(`Steam app ${id}: ${error.message}`);
    }
  }
  return problems;
}

async function get(path) {
  const response = await fetch(API + path, {
    headers: { 'User-Agent': 'price-history-recorder/1.0 (a few products, once a day)' },
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error(`CheapShark answered ${response.status} for ${path}`);
  return response.json();
}

async function main() {
  const file = new URL('data.json', import.meta.url);
  const ids = parseLinks(await readFile(new URL('links.txt', import.meta.url), 'utf8'));
  const data = JSON.parse(
    await readFile(file, 'utf8').catch((error) => {
      if (error.code === 'ENOENT') return '{"tracked":[],"products":{}}';
      throw error;
    }),
  );

  let deals = [];
  let games = {};
  if (ids.length) {
    deals = await get(`/deals?storeID=${STEAM}&steamAppID=${ids.join(',')}`);
    const gameIDs = [...new Set(deals.map((d) => d.gameID))];
    if (gameIDs.length) games = await get(`/games?ids=${gameIDs.join(',')}`);
  }

  const problems = addDay(data, ids, deals, games, new Date().toISOString().slice(0, 10));
  // One day per line, so each run is a small, readable diff.
  const json = JSON.stringify(data, null, 1).replace(/\[\s+("[\d-]+"),\s+([\d.]+),\s+([\d.]+)\s+\]/g, '[$1, $2, $3]');
  await writeFile(file, json + '\n');

  console.log(`Recorded ${ids.length - problems.length} of ${ids.length} products.`);
  for (const problem of problems) console.error(problem);
  if (problems.length) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
