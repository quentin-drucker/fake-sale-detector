# Fake Sale Detector

Is that sale real? Paste Steam links, and a small daily job records each price, draws its history and tells a real
low from a fake "sale".

**[See the prices](https://quentin-drucker.github.io/fake-sale-detector/)**

![Two example shelf labels with price charts: one judged a fake sale, one a real low](preview.png)

*The picture shows the page's built-in examples, which use made-up prices. The tracked games use real ones. Recording
started on December 25, 2026, so the first verdicts are due in late January 2027.*

## Track something

1. Fork this repo (or use your own copy). In **Settings > Pages**, set the source to **GitHub Actions**, and enable
   workflows in the **Actions** tab.
2. Paste Steam store links into [`links.txt`](links.txt), one per line, up to 25.
3. Commit to `main`. The job records today's prices, publishes the page, and then runs once a day.

To stop recording, run `gh workflow disable record.yml` or use the **Actions** tab. Removing a link hides that product
but keeps its history in `data.json`.

## How it decides

Each day it compares the price with the earlier days on record. The *usual price* is the median of the last 90 days.

| Verdict | Rule |
|---|---|
| Too early to tell | Fewer than 30 earlier days on record |
| Real low | Below the usual price, and no earlier day was cheaper |
| Fake sale | The store claims a discount, but the price is no lower than usual |
| Real discount, not the lowest | Below the usual price, but it has been cheaper before |
| No sale claimed | The store is not claiming a discount |

A sale that never ends turns into "Fake sale" once the sale price *is* the usual price. The rules are in
[`verdict.js`](verdict.js), and the page and the tests share them.

## Where the prices come from

Prices come from the [CheapShark API](https://apidocs.cheapshark.com), which is free and invites use on other sites as
long as deal links go through CheapShark. The job makes two small requests a day and never contacts Steam, whose terms
don't allow scripts. "Lowest at any store" is CheapShark's own figure and doesn't affect the verdict.

Prices are US dollars, before tax, read once a day, so a sale that lasts a few hours can be missed. This project isn't
affiliated with CheapShark, Valve or Steam.

## Run it locally

Needs Node.js 22 or later. There is nothing to install.

```sh
npm test          # check the rules
npm run record    # add today's prices to data.json
npx serve         # open the page
```
