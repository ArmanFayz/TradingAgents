# Configuration

Settings and data live in `~/.tauric/tradingagents/`, the configuration directory:

| Where                | What                                                                          |
| -------------------- | ----------------------------------------------------------------------------- |
| `config.json`        | the model, reasoning, provider settings, limits and sync                      |
| `credentials.json`   | stored keys, readable only by you                                             |
| `chatgpt-auth.json`  | a ChatGPT sign-in, readable only by you                                       |
| `history.jsonl`      | the last questions asked in the terminal                                      |
| `agents/`, `skills/` | your own agents and skills (see [usage](usage.md#your-own-agents-and-skills)) |
| `sessions/`          | sessions                                                                      |
| `memory/`            | notes and recorded decisions                                                  |

The update check's state is kept there too. `TRADINGAGENTS_HOME`, an absolute path, moves the whole directory. Skills shared between agent clients, in `~/.agents/skills/`, are read from there wherever the directory is.

A complete `config.json`:

```json
{
  "model": "anthropic/claude-sonnet-5-5",
  "reasoning": "high",
  "providers": {
    "openai-compatible": {
      "baseURL": "https://your-server/v1",
      "contextWindow": 131072
    }
  },
  "limits": { "question": { "time": "20m" } },
  "sync": "on"
}
```

| Environment variable                                                                              | Sets                                                                               |
| ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `TRADINGAGENTS_MODEL`                                                                             | the model, as `provider/id` (or the server's model, with `TRADINGAGENTS_BASE_URL`) |
| `TRADINGAGENTS_BASE_URL`                                                                          | an OpenAI-compatible server's address                                              |
| `TRADINGAGENTS_MODEL_API_KEY`                                                                     | that server's key                                                                  |
| `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `DEEPSEEK_API_KEY`, `OPENROUTER_API_KEY` | a provider's key (see [models](models.md))                                         |
| `TAURIC_API_KEY`                                                                                  | the Tauric API key                                                                 |
| `SEC_USER_AGENT`                                                                                  | your name and email (`Jane Doe jane@example.com`): SEC EDGAR filings, free         |
| `FRED_API_KEY`                                                                                    | a free FRED API key: FRED macro series                                             |
| `TRADINGAGENTS_SYNC`                                                                              | `on` or `off`, over the setting in `config.json`                                   |
| `TRADINGAGENTS_HOME`                                                                              | one directory for configuration and data                                           |
| `TRADINGAGENTS_NO_UPDATE_CHECK`                                                                   | any non-empty value turns off the check for a newer release                        |

Settings come from the command line first, then the environment, then `config.json`.

## Free data without a Tauric key

Without a Tauric key, quotes and daily prices come from Yahoo and prediction-market odds from Polymarket. Two more free sources turn on with a setting each, and also step in when Tauric cannot answer:

- **SEC EDGAR** lists a company's filings and reads the business, risk factors, MD&A, market risk and financial statements sections of its 10-K and 10-Q filings. The SEC asks every automated client for a name and an email, so set `SEC_USER_AGENT` to yours. Sections are found by their Item headings; a filing laid out another way (a cross-reference index, say) gives what its headings point to, or says the section was not found. EDGAR does not link a company to its predecessors.
- **FRED** serves macro series (CPI, unemployment, Treasury yields, GDP and many more) with a free key from [FRED](https://fred.stlouisfed.org/docs/api/api_key.html), in `FRED_API_KEY`. Its series are keyed `fred.<id>`, such as `fred.unrate`. FRED serves each value as revised today, without the date it was first published.

The specialist agents also need news, profiles or estimates, so without a Tauric key they stay off; the main agent uses these sources directly.
