# Updatecheck CLI

Interactive and non-interactive update checker for Windows and common developer
package managers.

## Usage

```bash
npm install
npm start
updatecheck --check-all --json
updatecheck --check-all --upgrade --dry-run --only "Visual Studio Code"
updatecheck --check-all --ignore "package-name" --security-only
updatecheck --schedule
```

`--upgrade` performs updates; inspect the `--dry-run` plan first. `--notify`
shows a Windows toast. `--schedule` registers a daily 09:00 Task Scheduler job
that checks and notifies without upgrading packages.

Options are `--check-all`, `--upgrade`, `--dry-run`, `--only <app>`,
`--ignore <app>` (repeatable), `--security-only`, `--notify`, `--schedule`,
`--config <path>`, and `--json`.

The checker queries Windows Update, winget, Chocolatey, Scoop, npm global
packages, pip, Cargo (through `cargo install-update`), and the Windows uninstall
registry. Optional sources that are not installed are reported as source
errors. Registry applications can be compared to latest GitHub releases by
mapping display names in `~/.config/updatecheck/config.toml`:

```toml
[github]
"Visual Studio Code" = "microsoft/vscode"
```

GitHub API release lookups are unauthenticated and subject to GitHub's rate
limits. Only explicitly configured applications are queried.

## Safety and compatibility

The original interactive Windows Update and winget flow remains available when
the command is started without arguments. Updates from Windows Update and
GitHub Releases are listed but are not automatically installed by this CLI.
Run network and package-manager operations only on systems you administer.
