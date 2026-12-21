---
name: daily-watchlist-screen
description: A once-a-day screen of the user's own watchlist against their written entry and exit checklists. For each name it says whether every entry rule passes, or for a name they hold whether an exit rule fires, with the value behind each check. Use it when the user asks to run their daily watchlist screen, screen or check their watchlist, or see which of their names meet their entry or exit rules today.
metadata:
  group: Markets
  status: draft
---

A daily watchlist screen applies the owner's own rules to the owner's own list, once per trading day after the close. It is good when every check shows the value it was decided on, so the owner sees why a name passed or failed and can disagree with a rule rather than with a verdict. It is a checklist, not advice: a name that passes every entry rule has met the owner's rules, and the answer says it in those words.

Two files go with this skill, and both are read before any data is fetched (use_skill with `file`):

- `references/watchlist.md`: the symbols, and for a name the owner holds, its entry date, entry price and stop.
- `references/rules.md`: the entry checklist, the exit checklist and how checks become a verdict. Its thresholds are the only ones used; this file says how to run them, not what they are.

A rule tagged [GUESS] is a default the owner has not confirmed yet. It is applied as written, and the answer's last line says how many rules are still guesses. A watchlist that says it is a placeholder is screened anyway, and the answer opens by saying the list is a placeholder.

## Method

1. Data, in one step for every name at once: `quote` with all the symbols and SPY together; `price_history` daily over `1y` for each symbol and for SPY; `estimates` for each symbol, for its next earnings date. Estimates need a Tauric key; without one, every earnings check is unknown.
2. Indicators, one `indicators` call per symbol in parallel, on its price history referenced whole, with exactly these six: sma 50/200, ema 20, rsi 14, macd 12/26/9, atr 14, adx 14. Set `from` about ten sessions back so recent crossings come with their dates. SPY needs only sma 50/200.
3. Arithmetic goes through `calc`, never by hand: distances from an average in ATRs, the 20-session average volume from the `volumes` column, the 60-session high from `highs`, stop and target levels, and for held names the gain in R, the sessions held, the highest close since entry and the current stop.
4. Each check is pass, fail or unknown. Unknown means the data was not there; it is never counted as a pass.
5. Each name gets the verdict `references/rules.md` defines, from its checks.

The session is the latest completed one. When the newest bar is not final (its state is not null, as during a session in progress), the bar before it is used and the answer says so. Every figure carries that date.

## Answer

Short, in this order:

1. One line: the session date, the market regime check with SPY's close against its 200-day average, and the count of names in each verdict.
2. A table: Symbol, Held, Close, Verdict, Checks passed (such as 6/8), and What failed, naming each failed or unknown rule by id with its value ("E3: 2.4 ATR above the 20-day EMA").
3. For each name whose verdict is not the quietest one (NO or HOLD), two or three lines: the stop and target levels the rules give, and anything dated, such as a crossing or the earnings date.
4. One line on data gaps, such as earnings dates unknown without a Tauric key.
5. Last, a fenced code block tagged `json`, with no citations inside it, so a script can read the result:

```json
{
  "as_of": "YYYY-MM-DD",
  "placeholder_watchlist": false,
  "regime": { "E1": "pass" },
  "names": [
    {
      "symbol": "XYZ",
      "held": false,
      "close": 0,
      "verdict": "READY",
      "checks": { "E1": "pass", "E2": "fail", "E7": "unknown" },
      "stop": null,
      "target": null,
      "next_trim": null,
      "note": ""
    }
  ],
  "unconfirmed_rules": 0
}
```

The method takes about eight steps however long the list is, since each step fetches for every name at once, so it fits the default limit of 30 steps for a list of up to about 15 names [GUESS: not yet measured on a real run].
