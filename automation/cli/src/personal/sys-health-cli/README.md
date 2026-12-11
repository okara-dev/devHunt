# sys-health

`sys-health` displays a read-only snapshot of memory use, the largest processes by resident memory, local disks, and network interface addresses.

## Usage

```powershell
node bin/index.js
node bin/index.js --top 5
node bin/index.js --json --dry-run
```

Options:

- `--top <n>` limits the process list.
- `--json` emits the structured snapshot.
- `--dry-run` labels the report as a preview; the tool never changes system state.

On Windows, process and disk details are collected through PowerShell. Other platforms use `ps` and `df`. Network output lists non-loopback interface addresses; it does not collect packet contents or transmit system data.

## Development

```powershell
npm test
```
