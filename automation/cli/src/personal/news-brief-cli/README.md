# news-brief

Fetches current articles from configurable RSS/Atom feeds and can create a German LLM summary. Default feeds are public BBC World, Ars Technica, and Hacker News feeds; customize them in `~/.config/news-brief/config.toml`.

## Configuration

```toml
[[sources]]
name = "BBC World"
category = "politics"
url = "https://feeds.bbci.co.uk/news/world/rss.xml"

[[sources]]
name = "Ars Technica"
category = "tech"
url = "https://feeds.arstechnica.com/arstechnica/index"

[summary]
endpoint = "https://api.groq.com/openai/v1/chat/completions"
model = "llama-3.3-70b-versatile"
key_name = "groq"
```

Add the API credential to the local `vault` under the configured `key_name`; the tool prompts for the vault master password without echoing it and never stores the key.

## Usage

```powershell
node bin/index.js --category politics --limit 8
node bin/index.js --summarize
node bin/index.js --dry-run --json
```

Options: `--category all|politics|tech`, `--limit <n>`, `--summarize`, `--config <path>`, `--json`, and `--dry-run`. Dry-run reports the selected sources without making network requests.

Feed failures are listed and produce a non-zero exit status. LLM summaries are grounded in the returned article titles and links, but should be checked against the source articles.

## Development

```powershell
npm test
```
