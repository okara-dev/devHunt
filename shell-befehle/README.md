# Shell Toolbox 🛠️

A lightweight PowerShell profile that turns your terminal into a quick launcher for websites, local programs, and utility tools.

Instead of typing long URLs or navigating menus, just type a short command (e.g., `gmail`, `youtube`, `vscode`) and it opens instantly in your default browser or application.

---

## 🚀 Installation

1. **Open your PowerShell profile file:**
   ```powershell
   notepad $PROFILE
(If the file does not exist, PowerShell will ask you to create it. Click "Yes".)

Copy the entire content of the provided shell_toolbox.ps1 into this file.

Save and close the file.

Reload your profile:

powershell
. $PROFILE
Verify: Type shell and press Enter. You should see the help menu.



❓ Help
Command	Description
shell	Display the interactive help menu


⚠️ Notes
Aliases: The profile removes the default h and r aliases to prevent conflicts. This is safe for standard PowerShell usage.

VS Code: The vscode command expects the code command to be available in your PATH. If it's not, it opens the download page instead.

Morse Code: The morse function handles letters, numbers, and common punctuation. Unknown characters are output as ?.

Clipboard: The morse command automatically copies the result to your clipboard.

🛠 Customization
Add new websites: Simply add a new function in the Browser & Web section, e.g.:

powershell
function wikipedia {
    Start-Process "https://de.wikipedia.org"
    Write-Host "[WIKI] Wikipedia opened" -ForegroundColor Cyan
}
Change URLs: Edit the Start-Process "https://..." line inside the respective function.

Modify the help menu: Update the shell function to add or remove entries.


📄 License
This project is open-source and free to use. Feel free to modify it for your own needs.