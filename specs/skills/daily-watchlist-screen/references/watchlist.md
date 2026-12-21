# Watchlist

PLACEHOLDER: these symbols are a guess, not the owner's list. Replace the table with the real one and delete this line.

| Symbol | Held | Entry date | Entry price | Stop | Trim at | Notes |
| ------ | ---- | ---------- | ----------- | ---- | ------- | ----- |
| AAPL   | no   |            |             |      |         |       |
| MSFT   | no   |            |             |      |         |       |
| NVDA   | no   |            |             |      |         |       |
| AMZN   | no   |            |             |      |         |       |
| GOOGL  | no   |            |             |      |         |       |
| META   | no   |            |             |      |         |       |
| JPM    | no   |            |             |      |         |       |
| XOM    | no   |            |             |      |         |       |
| LLY    | no   |            |             |      |         |       |
| COST   | no   |            |             |      |         |       |

How to fill it in:

- One row per US-listed symbol. Up to about 15 rows fits the default step limit.
- For a name you hold, set Held to `yes` and give the entry date (YYYY-MM-DD) and entry price. Stop is optional: left empty, the exit rules use entry price minus 2 ATR.
- Trim at, for a name you hold: price levels with the share to sell at each, such as `160 (1/3); 175 (1/3); trail rest`. After you trim, add `done` to that level (`160 (1/3) done`) so the screen moves the stop and looks at the next level.
- Notes are free text the screen repeats next to the name, such as why it is on the list.
