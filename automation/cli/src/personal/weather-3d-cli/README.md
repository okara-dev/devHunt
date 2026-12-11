# weather-3d

Fetches hourly forecasts for the next three days from multiple Open-Meteo forecast models and compares their temperature, precipitation, and wind estimates. No API key is required.

## Configuration

Optional `~/.config/weather-3d/config.toml`:

```toml
models = ["ecmwf_ifs025", "icon_seamless", "gfs_seamless"]
allowed_models = ["ecmwf_ifs025", "icon_seamless", "gfs_seamless"]
```

## Usage

```powershell
node bin/index.js "Berlin"
node bin/index.js "52.52,13.405" --units imperial --json
node bin/index.js "Hamburg" --dry-run
```

Options: `--models <model,model,...>`, `--units metric|imperial`, `--config <path>`, `--json`, and `--dry-run`. Dry-run validates settings and shows the request plan without contacting Open-Meteo. Locations can be names or latitude/longitude pairs.

The report includes model-by-model daily ranges and hourly comparisons. When a model fails, its error is shown; the command returns a non-zero status if any model request failed.

## Development

```powershell
npm test
```
