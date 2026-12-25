# Fake Sale Detector

Is that sale real? Paste Steam links, and a small daily job records each price, draws its history and tells a real
low from a fake "sale".

**[See the prices](https://quentin-drucker.github.io/fake-sale-detector/)**

[![The main page: a punch card counting days of prices, a box for checking any game, and game boxes on a dark pegboard shelf with yellow price labels](preview.png)](https://quentin-drucker.github.io/fake-sale-detector/)

It tracks 24 games. Recording started on December 25, 2026, so the first verdicts are due around January 24, 2027.

## Track something

1. Fork this repo (or use your own copy). In **Settings > Pages**, set the source to **GitHub Actions**, and enable
   workflows in the **Actions** tab.
2. Paste Steam store links into [`links.txt`](links.txt), one per line, up to 60. **Check any game** on the page can look
   a game up by name and copy its link for you.
3. Commit to `main`. The job records today's prices and publishes the page, then runs every day on GitHub's servers.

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
long as deal links go through CheapShark. Each run makes a few small requests and never contacts Steam, whose terms
don't allow scripts. Visitors' browsers load the cover art from Steam's image servers. "Lowest at any store" is CheapShark's own figure
and doesn't affect the verdict.

**Check any game** compares today's prices at Steam and the other PC game stores CheapShark covers with the lowest price
ever seen. Daily tracking and verdicts are for Steam prices only. The rules themselves don't care about the store, so
another one could be added if it offers a price source that permits this.

Prices are US dollars, before tax. A second run each day covers for one that GitHub skips, and the later run's price is
kept, so a sale that lasts a few hours can be missed. This project isn't
affiliated with CheapShark, Valve or Steam.

## Run it locally

Needs Node.js 22 or later. There is nothing to install.

```sh
npm test          # check the rules
npm run record    # add today's prices to data.json
npx serve         # open the page
```
