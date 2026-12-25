import test from 'node:test';
import assert from 'node:assert/strict';
import { judge, DAY } from './verdict.js';
import { parseLinks, addDay } from './record.js';

// build([40, 50, 60]) = 40 days at $50 with a claimed "was" price of $60
const build = (...runs) => {
  let t = Date.parse('2026-01-01');
  return runs.flatMap(([count, price, was]) =>
    Array.from({ length: count }, () => {
      const row = [new Date(t).toISOString().slice(0, 10), price, was];
      t += DAY;
      return row;
    }),
  );
};
const kind = (...runs) => judge(build(...runs)).kind;

test('waits for 30 earlier days', () => {
  assert.equal(kind([1, 30, 50]), 'wait');
  assert.equal(kind([29, 50, 50], [1, 30, 50]), 'wait');
  assert.equal(kind([30, 50, 50], [1, 30, 50]), 'low');
});
test('a permanent "sale" is fake', () => assert.equal(kind([60, 30, 50]), 'fake'));
test('raising the "was" price without cutting the price is fake', () =>
  assert.equal(kind([60, 30, 30], [1, 30, 50]), 'fake'));
test('a new low, and a repeat of the lowest price, are real lows', () => {
  assert.equal(kind([60, 50, 50], [1, 30, 50]), 'low');
  assert.equal(kind([40, 50, 50], [5, 30, 50], [40, 50, 50], [3, 30, 50]), 'low');
});
test('a cut that has been beaten before is only a discount', () =>
  assert.equal(kind([40, 50, 50], [5, 20, 50], [40, 50, 50], [1, 30, 50]), 'discount'));
test('a sale that never ends turns fake', () => assert.equal(kind([60, 50, 50], [90, 30, 50]), 'fake'));
test('full price is not a sale', () => assert.equal(kind([60, 50, 50]), 'regular'));
test('only the last 90 days set the usual price', () =>
  assert.equal(kind([200, 20, 20], [91, 50, 50], [1, 40, 50]), 'discount'));
test('still judges after a long outage', () => {
  const history = build([40, 50, 50]);
  assert.equal(judge([...history, ['2027-01-01', 30, 50]]).kind, 'low');
});

test('reads links, skips comments and duplicates, rejects other sites', () => {
  const store = 'https://store.steampowered.com/app/';
  assert.deepEqual(parseLinks(`# note\r\n${store}10/A/\n\n${store}10?x=1\n${store}20`), ['10', '20']);
  assert.throws(() => parseLinks('\nhttps://example.com/app/10'), /line 2/);
  assert.throws(() => parseLinks(`${store}10abc`), /line 1/);
});

test('recording twice in a day keeps one row, and failures keep history', () => {
  const deal = {
    steamAppID: '10', storeID: '1', gameID: '7', title: 'A', dealID: 'x', salePrice: '3.99', normalPrice: '9.99',
  };
  const games = { 7: { cheapestPriceEver: { price: '2.50', date: 0 } } };
  const data = { tracked: [], products: {} };
  assert.deepEqual(addDay(data, ['10'], [deal], games, '2026-01-01'), []);
  addDay(data, ['10'], [{ ...deal, salePrice: '2.99' }], games, '2026-01-01');
  assert.deepEqual(data.products[10].history, [['2026-01-01', 2.99, 9.99]]);
  assert.deepEqual(data.products[10].anyStoreLow, { price: 2.5, date: '1970-01-01' });

  assert.equal(addDay(data, ['10'], [], {}, '2026-01-02').length, 1);
  assert.equal(addDay(data, ['10'], [{ ...deal, salePrice: '' }], games, '2026-01-02').length, 1);
  assert.equal(data.products[10].history.length, 1);
});
