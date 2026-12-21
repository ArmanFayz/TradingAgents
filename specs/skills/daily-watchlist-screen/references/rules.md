# Entry and exit rules

Status: DRAFT. Every value tagged [GUESS] is a placeholder, not the owner's rule. Replace it with the real rule, or delete the tag once the owner agrees with it.

Style these rules assume [GUESS]: long only, US stocks, swing trades held from a few days to a few weeks, buying pullbacks inside an uptrend.

Every indicator is on daily bars of the latest completed session. ATR is ATR(14). "Trading days" are weekdays, holidays ignored.

## Entry checklist (names not held)

| ID | Check            | Passes when                                                                                                   |
| -- | ---------------- | ------------------------------------------------------------------------------------------------------------- |
| E1 | Market regime    | SPY closes above its 200-day SMA [GUESS]                                                                      |
| E2 | Uptrend          | close is above the 50-day SMA, and the 50-day SMA is above the 200-day SMA [GUESS]                            |
| E3 | Not extended     | close is within 1.0 ATR of the 20-day EMA, above or below [GUESS]                                             |
| E4 | Momentum         | RSI(14) is between 40 and 65 [GUESS], and the MACD line is above its signal line [GUESS]                      |
| E5 | Trend strength   | ADX(14) is 20 or more [GUESS]                                                                                 |
| E6 | Liquidity        | 20-session average volume is at least 1,000,000 shares and the close is at least $10 [GUESS]                  |
| E7 | No earnings soon | the next earnings date is more than 10 trading days away, or none is announced [GUESS]                        |
| E8 | Reward vs risk   | the 60-session high is at least 1.5 times as far above the close as the stop is below it [GUESS]             |

Stop for a new entry: close minus 2 ATR [GUESS]. Target: the 60-session high [GUESS].

## Exit checklist (names held)

A hard rule that fires means EXIT. A trim rule that fires means TRIM. A soft rule that fires means REVIEW.

Stops [GUESS]. A stop written in the watchlist's Trim at column (such as `160 (25%, then stop 139)`) replaces these defaults:

- Before any trim: the Stop in the watchlist; with none given, entry price minus 2 ATR.
- After the first trim is done: the stop moves up to the entry price.
- After the last listed trim is done: a trailing stop, the highest close since entry minus 3 ATR, never lower than the stop before it.

| ID | Check             | Fires when                                                                                          | Kind |
| -- | ----------------- | --------------------------------------------------------------------------------------------------- | ---- |
| X1 | Stop hit          | close is at or below the current stop (see Stops above)                                             | hard |
| X2 | Trend broken      | close has been below the 50-day SMA for 2 sessions in a row [GUESS]                                 | hard |
| X3 | Momentum fading   | MACD crossed below its signal in the last 5 sessions and RSI(14) is below 50 [GUESS]                | soft |
| X4 | Overextended      | RSI(14) is above 75, or close is more than 2.5 ATR above the 20-day EMA [GUESS]                     | soft |
| X5 | Target reached    | the gain is 3R or more, where R is entry price minus the first stop [GUESS]                         | soft |
| X6 | Earnings ahead    | the next earnings date is within 5 trading days [GUESS]                                             | soft |
| X7 | Time stop         | held more than 30 sessions with a gain under 1R [GUESS]                                             | soft |
| X8 | Trim level        | close is at or above a trim level in the watchlist's Trim at column that is not marked done         | trim |

## Verdicts

Names not held [GUESS]:

- READY: every entry check passes.
- NEAR: exactly one check fails or is unknown. When E1 fails, no name is better than NEAR.
- NO: two or more checks fail or are unknown.

Names held [GUESS]:

- EXIT: any hard exit rule fires.
- TRIM: no hard rule fires, and the close has reached a trim level not yet done. The answer names the level and the share of the position the watchlist gives for it.
- REVIEW: no hard or trim rule fires, and at least one soft rule fires or is unknown.
- HOLD: no exit rule fires.
