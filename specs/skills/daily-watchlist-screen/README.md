# daily-watchlist-screen (draft)

A personal skill: it screens your watchlist against your own entry and exit checklists once a day. It is not one of the built-in skills. The CLI does not read `specs/skills/`; the built-in skills are compiled in from a generated file. To use this one, copy the folder to your skills directory:

```bash
mkdir -p ~/.tauric/tradingagents/skills
cp -R specs/skills/daily-watchlist-screen ~/.tauric/tradingagents/skills/
tradingagents   # then /skills should list daily-watchlist-screen
```

Edit `references/watchlist.md` and `references/rules.md` in the copied folder. Every `[GUESS]` is a placeholder rule.

## Running it headless

Plain answer:

```bash
tradingagents -p "Run my daily watchlist screen"
```

As JSON events, keeping the answer and the machine-readable block at its end:

```bash
day=$(date +%F)
tradingagents -p "Run my daily watchlist screen" --json \
  --limit question.steps=40 --limit question.time=15m \
  > "screen-$day.jsonl"
jq -r 'select(.event.type == "turn.completed") | .event.answer' "screen-$day.jsonl" > "screen-$day.md"
sed -n '/^```json$/,/^```$/p' "screen-$day.md" | sed '1d;$d' | jq . > "screen-$day.json"
```

Exit code 3 means a limit stopped the run and the answer may be partial. Run it after the US close; during a session the screen falls back to the last completed day.

Without a Tauric API key, prices and indicators still work (Yahoo), but earnings dates do not, so E7 and X6 show as unknown.
