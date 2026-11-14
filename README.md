# devHunt

A collection of independent tools, games, and experiments. Each project has
its own runtime and setup instructions; use the README or configuration in
that project's folder rather than expecting one shared install command.

## Projects

| Folder | Description | Getting started |
| --- | --- | --- |
| [`cli/`](cli/) | A launcher and collection of Node.js command-line tools for developer tasks, file management, personal utilities, and security. | See [`cli/README.md`](cli/README.md) for requirements, installation, and commands. |
| [`desktop-cat/`](desktop-cat/) | A Windows desktop companion with animated cat sprites and a transparent overlay. | See [`desktop-cat/README.md`](desktop-cat/README.md) for dependencies and startup instructions. |
| [`games/`](games/) | Standalone Python games, including Area51, Dinorunner, LehrerFluch, MatchaRun, and Snake. | Check the selected game's source and assets for its individual requirements and launch method. |
| [`shell-befehle/`](shell-befehle/) | PowerShell helpers and everyday Windows commands. | See [`shell-befehle/README.md`](shell-befehle/README.md); the main toolbox is `shell_toolbox.ps1`. |

## Requirements

The tools use different runtimes. The CLI collection requires Node.js 18 or
newer and npm. Desktop Cat and the games are Python projects; their dependency
and platform requirements may differ. PowerShell helpers are intended for
Windows.

## Working with a project

1. Open the relevant project folder.
2. Read its README and inspect its configuration.
3. Install only that project's dependencies.
4. Follow its documented start command and review any actions that modify files,
   access the network, or interact with the local system.

Some utilities handle credentials or can change or remove local data. Keep
secrets out of source control and use each tool only with systems and files you
are authorized to access.
