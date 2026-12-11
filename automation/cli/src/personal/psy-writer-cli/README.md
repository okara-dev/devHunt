# psy-writer

Creates a German psychology article with an outline and source list. Scholarly reference metadata is retrieved from Crossref; the LLM is instructed to cite only those supplied sources. The API key is read from the local `vault`, and the vault master password is requested without echo.

## Configuration

Optional `~/.config/psy-writer/config.toml`:

```toml
[llm]
endpoint = "https://api.groq.com/openai/v1/chat/completions"
model = "llama-3.3-70b-versatile"
key_name = "groq"
```

Add the API credential to `vault` using the same `key_name`.

## Usage

```powershell
node bin/index.js "How sleep affects memory"
node bin/index.js "Stress and attention" --references 10 --output .\article.md
node bin/index.js "Motivation" --dry-run --json
```

Options: `--references 1..20`, `--config <path>`, `--output <path>`, `--json`, and `--dry-run`. Dry-run does not contact Crossref or the LLM and does not create files. Output paths are never overwritten.

Articles are educational drafts, not clinical advice. Check the cited works and verify scientific claims before publication; Crossref reference metadata alone does not establish evidence quality.

## Development

```powershell
npm test
```
