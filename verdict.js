// Decides whether today's price is a real low, a real discount or a fake sale.
// history: [[date "YYYY-MM-DD", price, claimed "was" price], ...], oldest first, one row per day.

export const MIN_DAYS = 30; // earlier days needed before judging
export const WINDOW_DAYS = 90; // "usual price" is the median over this many days

export const DAY = 86400000;
export const money = (n) => `$${n.toFixed(2)}`;

// The app ID in a Steam store link, or undefined.
export const steamAppId = (link) => link.trim().match(/^https?:\/\/store\.steampowered\.com\/app\/(\d+)(?:[/?#]|$)/)?.[1];

function median(numbers) {
  const s = [...numbers].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function judge(history) {
  const [today, price, was] = history.at(-1);
  const earlier = history.slice(0, -1);
  const onSale = was > price;

  if (earlier.length < MIN_DAYS) {
    const left = MIN_DAYS - earlier.length;
    return {
      kind: 'wait',
      label: 'Too early to tell',
      reason: `${onSale ? `Steam says this is down from ${money(was)}. ` : ''}A verdict needs ${left} more ${left === 1 ? 'day' : 'days'} of prices.`,
    };
  }

  const since = Date.parse(today) - WINDOW_DAYS * DAY;
  const recent = earlier.filter(([date]) => Date.parse(date) >= since);
  // After a long outage there may be nothing recent, so fall back to everything recorded.
  const usual = median((recent.length ? recent : earlier).map((row) => row[1]));
  const lowest = Math.min(...earlier.map((row) => row[1]));

  if (price < usual && price <= lowest) {
    return {
      kind: 'low',
      usual,
      label: 'Real low',
      reason: `${price < lowest ? 'Cheaper than' : 'Matches the lowest price in'} all ${earlier.length} earlier days on record. It usually costs ${money(usual)}.`,
    };
  }
  if (onSale && price >= usual) {
    return {
      kind: 'fake',
      usual,
      label: 'Fake sale',
      reason: `Marked down from ${money(was)}, but it usually costs ${money(usual)} anyway.`,
    };
  }
  if (onSale) {
    return {
      kind: 'discount',
      usual,
      label: 'Real discount, not the lowest',
      reason: `Below the usual ${money(usual)}, but it has been as low as ${money(lowest)}.`,
    };
  }
  return {
    kind: 'regular',
    usual,
    label: 'No sale claimed',
    reason: `It usually costs ${money(usual)}. The lowest on record is ${money(lowest)}.`,
  };
}
