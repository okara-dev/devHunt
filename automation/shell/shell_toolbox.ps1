# ============================================================
#  PowerShell-Profil: Microsoft.PowerShell_profile.ps1
#  System – dein Launcher für Apps, Dienste & Browser-Tabs
# ============================================================

Remove-Item Alias:h -ErrorAction SilentlyContinue -Force
Remove-Item Alias:r -ErrorAction SilentlyContinue -Force

# ------------------------------------------------------------
#  🔧 1. LAUNCHER
# ------------------------------------------------------------
function open {
    param(
        [string]$Ziel,
        [string]$Label = $Ziel,
        [ValidateSet("url","app","shell")]
        [string]$Art = "url"
    )
    try {
        switch ($Art) {
            "app"   { Start-Process -FilePath $Ziel -ErrorAction Stop }
            "shell" { Start-Process -FilePath "cmd.exe" -ArgumentList "/c", "start", "", $Ziel -ErrorAction Stop }
            default { Start-Process -FilePath $Ziel -ErrorAction Stop }
        }
        Write-Host ("✅ [{0}] geöffnet" -f $Label) -ForegroundColor Cyan
    } catch {
        Write-Host ("❌ [{0}] Fehler: {1}" -f $Label, $_.Exception.Message) -ForegroundColor Red
    }
}

# ------------------------------------------------------------
#  🧭 2. MENÜ-ENGINE (mit sauberer Gruppierung für das Hauptmenü)
# ------------------------------------------------------------
function show-menu {
    param(
        [string]$Titel,
        [System.Collections.IDictionary]$Eintraege,
        [string]$DirektWahl = ""
    )

    # Direktwahl: sofort ausführen, ohne Menü
    if ($DirektWahl -and $Eintraege.Contains($DirektWahl)) {
        $e = $Eintraege[$DirektWahl]
        if ($e.Untermenue) {
            show-menu -Titel $e.Label -Eintraege $e.Untermenue
        } elseif ($e.Action) {
            & $e.Action
        }
        return
    }

    while ($true) {
        Clear-Host
        Write-Host ("=" * 52) -ForegroundColor DarkGray
        Write-Host ("  {0}" -f $Titel) -ForegroundColor Cyan
        Write-Host ("=" * 52) -ForegroundColor DarkGray
        Write-Host ""

        # Prüfen, ob Einträge die Eigenschaft 'Gruppe' haben (nur im Hauptmenü der Fall)
        $hatGruppen = $false
        foreach ($e in $Eintraege.Values) {
            if ($e.ContainsKey('Gruppe') -and $e.Gruppe) {
                $hatGruppen = $true
                break
            }
        }

        if ($hatGruppen) {
            # Gruppierte Anzeige (Hauptmenü)
            $gruppen = $Eintraege.Values | ForEach-Object { $_.Gruppe } | Where-Object { $_ } | Select-Object -Unique | Sort-Object

            foreach ($grp in $gruppen) {
                Write-Host ("  -- {0} --" -f $grp) -ForegroundColor DarkCyan
                $gruppeKeys = $Eintraege.Keys | Where-Object { 
                    $Eintraege[$_].ContainsKey('Gruppe') -and $Eintraege[$_].Gruppe -eq $grp 
                } | Sort-Object

                foreach ($key in $gruppeKeys) {
                    $e = $Eintraege[$key]
                    $farbe = if ($e.Farbe) { $e.Farbe } else { "Green" }
                    $pfeil = if ($e.Untermenue) { "  >" } else { "" }
                    Write-Host ("  {0,-16}{1}{2}" -f $key, $e.Label, $pfeil) -ForegroundColor $farbe
                }
                Write-Host ""
            }
        } else {
            # Flache Anzeige (Untermenüs)
            foreach ($key in ($Eintraege.Keys | Sort-Object)) {
                $e = $Eintraege[$key]
                $farbe = if ($e.Farbe) { $e.Farbe } else { "Green" }
                $pfeil = if ($e.Untermenue) { "  >" } else { "" }
                Write-Host ("  {0,-16}{1}{2}" -f $key, $e.Label, $pfeil) -ForegroundColor $farbe
            }
            Write-Host ""
        }

        Write-Host "  0  zurück" -ForegroundColor Red
        Write-Host ("=" * 52) -ForegroundColor DarkGray

        $wahl = Read-Host "  Auswahl"
        if ($wahl -eq "0") { return }

        if (-not $Eintraege.Contains($wahl)) {
            Write-Host "  ❌ Ungültige Eingabe!" -ForegroundColor Red
            Start-Sleep -Milliseconds 800
            continue
        }

        $eintrag = $Eintraege[$wahl]
        if ($eintrag.Untermenue) {
            show-menu -Titel $eintrag.Label -Eintraege $eintrag.Untermenue
        } elseif ($eintrag.Action) {
            & $eintrag.Action
            Write-Host ""
            Write-Host "  ⏎  Enter für Menü..." -ForegroundColor DarkGray
            [void][Console]::ReadLine()
        }
    }
}

# ------------------------------------------------------------
#  📋 3. BEFEHLS-LISTE (für Direktaufruf in der Konsole)
# ------------------------------------------------------------
function show-befehle {
    param(
        [string]$Titel,
        [System.Collections.IDictionary]$Eintraege
    )
    Clear-Host
    Write-Host ("=" * 52) -ForegroundColor DarkGray
    Write-Host ("  {0}" -f $Titel) -ForegroundColor Cyan
    Write-Host ("=" * 52) -ForegroundColor DarkGray
    Write-Host ""
    foreach ($key in ($Eintraege.Keys | Sort-Object)) {
        $e = $Eintraege[$key]
        Write-Host ("  {0,-16}{1}" -f $key, $e.Label) -ForegroundColor Green
    }
    Write-Host ""
    Write-Host "  Beispiel: $($Titel.Split(' ')[-1].ToLower()) gemini" -ForegroundColor DarkGray
    Write-Host ("=" * 52) -ForegroundColor DarkGray
}

# ------------------------------------------------------------
#  🌐 4. EINZELDIENSTE
# ------------------------------------------------------------
function deepseek   { open "https://chat.deepseek.com/" "DeepSeek" }
function chatgpt    { open "https://chatgpt.com" "ChatGPT" }
function gemini     { open "https://gemini.google.com" "Gemini" }
function claude     { open "https://claude.ai" "Claude" }
function grok       { open "https://grok.com" "Grok" }
function perplexity { open "https://www.perplexity.ai" "Perplexity" }
function mistral    { open "https://chat.mistral.ai" "Mistral" }
function metaai     { open "https://www.meta.ai" "Meta AI" }

function taschenrechner { open "https://www.desmos.com/scientific" "Taschenrechner" }
function kalender        { open "https://calendar.google.com/calendar/u/0/r" "Kalender" }
function gmail           { open "https://mail.google.com" "Gmail" }
function youtube         { open "https://www.youtube.com" "YouTube" }
function twitch          { open "https://www.twitch.tv" "Twitch" }
function dazn            { open "https://www.dazn.com" "DAZN" }
function earth           { open "https://earth.google.com/web/" "Google Earth" }
function deepl           { open "https://www.deepl.com/translator" "DeepL" }
function chatpdf         { open "https://www.chatpdf.com" "ChatPDF" }
function canva           { open "https://www.canva.com" "Canva" }
function vpn             { open "https://protonvpn.com/free-vpn" "Proton VPN" }

function github { open "https://www.github.com" "GitHub" }
function colab  { open "https://colab.research.google.com/" "Colab" }
function cirkit { open "https://app.cirkitdesigner.com" "Cirkit" }

function amazon     { open "https://www.amazon.de" "Amazon" }
function mediamarkt { open "https://www.mediamarkt.de" "MediaMarkt" }
function nvidia     { open "https://www.nvidia.com/de-de/" "NVIDIA" }

function vscode {
    if (Get-Command code -ErrorAction SilentlyContinue) {
        Start-Process code
        Write-Host "💻 [VSCODE] Visual Studio Code geöffnet" -ForegroundColor Cyan
    } else {
        open "https://code.visualstudio.com/" "VS Code (Download)"
    }
}
function einstellungen { open "ms-settings:" "Windows-Einstellungen" -Art app }

# ------------------------------------------------------------
#  🗂️ 5. KATEGORIEN
# ------------------------------------------------------------
function ki {
    param([string]$Direkt = "")
    $menu = [ordered]@{
        "deepseek"   = @{ Label = "DeepSeek";          Action = { deepseek } }
        "chatgpt"    = @{ Label = "ChatGPT";           Action = { chatgpt } }
        "gemini"     = @{ Label = "Gemini";            Action = { gemini } }
        "claude"     = @{ Label = "Claude";            Action = { claude } }
        "grok"       = @{ Label = "Grok (X)";          Action = { grok } }
        "perplexity" = @{ Label = "Perplexity";        Action = { perplexity } }
        "mistral"    = @{ Label = "Le Chat (Mistral)"; Action = { mistral } }
        "metaai"     = @{ Label = "Meta AI";           Action = { metaai } }
    }
    if ($Direkt) {
        if ($menu.Contains($Direkt)) { & $menu[$Direkt].Action }
        else { Write-Host "❌ Unbekannt: $Direkt" -ForegroundColor Red }
    } else {
        show-befehle -Titel "🧠 KI-DIENSTE" -Eintraege $menu
    }
}

function werkzeuge {
    param([string]$Direkt = "")
    $menu = [ordered]@{
        "photopea"    = @{ Label = "Photopea (Photoshop online)";      Action = { open "https://www.photopea.com" "Photopea" } }
        "deepl"       = @{ Label = "DeepL Übersetzer";                  Action = { deepl } }
        "canva"       = @{ Label = "Canva (Design)";                    Action = { canva } }
        "ocr"         = @{ Label = "OCR (Text aus Bild/PDF)";           Action = { open "https://www.onlineocr.net" "OCR" } }
        "algorithmen" = @{ Label = "Algorithmen erstellen (ChartCode)"; Action = { open "https://chartcode.org" "ChartCode" } }
        "cirkit"      = @{ Label = "Cirkit Designer (Schaltungen)";     Action = { cirkit } }
    }
    if ($Direkt) {
        if ($menu.Contains($Direkt)) { & $menu[$Direkt].Action }
        else { Write-Host "❌ Unbekannt: $Direkt" -ForegroundColor Red }
    } else {
        show-befehle -Titel "🛠️ WEB-WERKZEUGE" -Eintraege $menu
    }
}

function entwicklung {
    param([string]$Direkt = "")
    $menu = [ordered]@{
        "github"  = @{ Label = "GitHub";             Action = { github } }
        "colab"   = @{ Label = "Google Colab";       Action = { colab } }
        "cirkit"  = @{ Label = "Cirkit Designer";    Action = { cirkit } }
        "regex"   = @{ Label = "Regex101";           Action = { open "https://regex101.com" "Regex101" } }
        "json"    = @{ Label = "JSON Formatter";     Action = { open "https://jsonformatter.org" "JSON" } }
        "codepen" = @{ Label = "CodePen";            Action = { open "https://codepen.io" "CodePen" } }
        "stack"   = @{ Label = "Stack Overflow";     Action = { open "https://stackoverflow.com" "Stack Overflow" } }
        "vscode"  = @{ Label = "VS Code (Download)"; Action = { open "https://code.visualstudio.com/" "VS Code" } }
    }
    if ($Direkt) {
        if ($menu.Contains($Direkt)) { & $menu[$Direkt].Action }
        else { Write-Host "❌ Unbekannt: $Direkt" -ForegroundColor Red }
    } else {
        show-befehle -Titel "💻 ENTWICKLUNG" -Eintraege $menu
    }
}

function spiele {
    param([string]$Direkt = "")
    $menu = [ordered]@{
        "schach"    = @{ Label = "Schach (Lichess)";   Action = { open "https://lichess.org/" "Schach" } }
        "sudoku"    = @{ Label = "Sudoku";             Action = { open "https://sudoku.com/de/" "Sudoku" } }
        "kartenspiele" = @{ Label = "Kartenspiele";        Action = { open "https://muta.pro/de/catalog/cards/" "Kartenspiele" } }
        "tictactoe" = @{ Label = "TicTacToe";          Action = { open "https://playtictactoe.org/" "TicTacToe" } }
        "vier"      = @{ Label = "Vier gewinnt";       Action = { open "https://papergames.io/de/vier-gewinnt" "Vier gewinnt" } }
        "skribbl"   = @{ Label = "Skribbl.io (Malen)"; Action = { open "https://skribbl.io" "Skribbl" } }
        "ikariam"   = @{ Label = "Ikariam (Aufbau)";   Action = { open "https://ikariam.de" "Ikariam" } }
        "ogame"     = @{ Label = "OGame (Weltraum)";   Action = { open "https://ogame.de" "OGame" } }
        "cs16"      = @{ Label = "CS 1.6 (Browser)";   Action = { open "https://cs16.net" "CS 1.6" } }
    }
    if ($Direkt) {
        if ($menu.Contains($Direkt)) { & $menu[$Direkt].Action }
        else { Write-Host "❌ Unbekannt: $Direkt" -ForegroundColor Red }
    } else {
        show-befehle -Titel "🎮 BROWSER-SPIELE" -Eintraege $menu
    }
}

function office {
    param([string]$Direkt = "")
    $menu = [ordered]@{
        "word"       = @{ Label = "Word";       Action = { open "winword.exe"  "WORD"    -Art app } }
        "excel"      = @{ Label = "Excel";      Action = { open "excel.exe"    "EXCEL"   -Art app } }
        "powerpoint" = @{ Label = "PowerPoint"; Action = { open "powerpnt.exe" "PPT"     -Art app } }
        "outlook"    = @{ Label = "Outlook";    Action = { open "outlook.exe"  "OUTLOOK" -Art app } }
        "onenote"    = @{ Label = "OneNote";    Action = { open "onenote.exe"  "ONENOTE" -Art app } }
    }
    if ($Direkt) {
        if ($menu.Contains($Direkt)) { & $menu[$Direkt].Action }
        else { Write-Host "❌ Unbekannt: $Direkt" -ForegroundColor Red }
    } else {
        show-befehle -Titel "📄 OFFICE" -Eintraege $menu
    }
}

function shopping {
    param([string]$Direkt = "")
    $menu = [ordered]@{
        "amazon"     = @{ Label = "Amazon";     Action = { amazon } }
        "mediamarkt" = @{ Label = "MediaMarkt"; Action = { mediamarkt } }
        "nvidia"     = @{ Label = "NVIDIA";     Action = { nvidia } }
    }
    if ($Direkt) {
        if ($menu.Contains($Direkt)) { & $menu[$Direkt].Action }
        else { Write-Host "❌ Unbekannt: $Direkt" -ForegroundColor Red }
    } else {
        show-befehle -Titel "🛒 SHOPPING" -Eintraege $menu
    }
}

function programme {
    param([string]$Direkt = "")
    $menu = [ordered]@{
        "office"        = @{ Label = "Office (Menü)";         Action = { office } }
        "einstellungen" = @{ Label = "Windows-Einstellungen"; Action = { einstellungen } }
        "vscode"        = @{ Label = "VS Code";               Action = { vscode } }
    }
    if ($Direkt) {
        if ($menu.Contains($Direkt)) { & $menu[$Direkt].Action }
        else { Write-Host "❌ Unbekannt: $Direkt" -ForegroundColor Red }
    } else {
        show-befehle -Titel "📄 PROGRAMME" -Eintraege $menu
    }
}

# ------------------------------------------------------------
#  🧩 6. WORKSPACES
# ------------------------------------------------------------
function workspace {
    param([ValidateSet("dev","uni","media","shopping")][string]$Name)
    $sets = @{
        "dev"      = @("https://github.com", "https://chat.deepseek.com", "https://colab.research.google.com", "https://app.cirkitdesigner.com")
        "uni"      = @("https://chat.deepseek.com", "https://www.chatpdf.com", "https://calendar.google.com", "https://mail.google.com")
        "media"    = @("https://www.youtube.com", "https://www.twitch.tv", "https://www.dazn.com")
        "shopping" = @("https://www.amazon.de", "https://www.mediamarkt.de", "https://www.nvidia.com/de-de/")
    }
    foreach ($u in $sets[$Name]) { open $u }
    Write-Host "🧩 [WORKSPACE] '$Name' gestartet" -ForegroundColor Cyan
}

# ------------------------------------------------------------
#  🚀 7. HAUPTOMENÜ
# ------------------------------------------------------------
function system {
    $baum = [ordered]@{
        "ki"           = @{ Label = "KI-Dienste";          Untermenue = @{}; Gruppe = "🧠 Dienste" }
        "werkzeuge"    = @{ Label = "Web-Werkzeuge";       Untermenue = @{}; Gruppe = "🧠 Dienste" }
        "entwicklung"  = @{ Label = "Entwicklung";         Untermenue = @{}; Gruppe = "🧠 Dienste" }
        "spiele"       = @{ Label = "Browser-Spiele";      Untermenue = @{}; Gruppe = "🎮 Unterhaltung" }
        "shopping"     = @{ Label = "Shopping";            Untermenue = @{}; Gruppe = "🛒 Shopping" }
        "programme"    = @{ Label = "Programme";           Untermenue = @{}; Gruppe = "📄 Programme" }
    }
    
    # Untermenüs befüllen (ohne "öffnen" Umweg!)
    $baum["ki"].Untermenue          = @{ "deepseek" = @{ Label = "DeepSeek"; Action = { deepseek } }; "chatgpt" = @{ Label = "ChatGPT"; Action = { chatgpt } }; "gemini" = @{ Label = "Gemini"; Action = { gemini } }; "claude" = @{ Label = "Claude"; Action = { claude } }; "grok" = @{ Label = "Grok"; Action = { grok } }; "perplexity" = @{ Label = "Perplexity"; Action = { perplexity } } }
    $baum["werkzeuge"].Untermenue   = @{ "photopea" = @{ Label = "Photopea"; Action = { open "https://www.photopea.com" "Photopea" } }; "deepl" = @{ Label = "DeepL"; Action = { deepl } }; "canva" = @{ Label = "Canva"; Action = { canva } }; "ocr" = @{ Label = "OCR"; Action = { open "https://www.onlineocr.net" "OCR" } }; "algorithmen" = @{ Label = "ChartCode"; Action = { open "https://chartcode.org" "ChartCode" } }; "cirkit" = @{ Label = "Cirkit"; Action = { cirkit } } }
    $baum["entwicklung"].Untermenue = @{ "github" = @{ Label = "GitHub"; Action = { github } }; "colab" = @{ Label = "Google Colab"; Action = { colab } }; "regex" = @{ Label = "Regex101"; Action = { open "https://regex101.com" "Regex101" } }; "json" = @{ Label = "JSON Formatter"; Action = { open "https://jsonformatter.org" "JSON" } }; "stack" = @{ Label = "Stack Overflow"; Action = { open "https://stackoverflow.com" "Stack" } }; "vscode" = @{ Label = "VS Code"; Action = { vscode } } }
    $baum["spiele"].Untermenue      = @{ "schach" = @{ Label = "Schach"; Action = { open "https://lichess.org/" "Schach" } }; "sudoku" = @{ Label = "Sudoku"; Action = { open "https://sudoku.com/de/" "Sudoku" } }; "tictactoe" = @{ Label = "TicTacToe"; Action = { open "https://playtictactoe.org/" "TicTacToe" } }; "vier" = @{ Label = "Vier gewinnt"; Action = { open "https://papergames.io/de/vier-gewinnt" "Vier gewinnt" } }; "skribbl" = @{ Label = "Skribbl.io"; Action = { open "https://skribbl.io" "Skribbl" } } }
    $baum["shopping"].Untermenue    = @{ "amazon" = @{ Label = "Amazon"; Action = { amazon } }; "mediamarkt" = @{ Label = "MediaMarkt"; Action = { mediamarkt } }; "nvidia" = @{ Label = "NVIDIA"; Action = { nvidia } } }
    $baum["programme"].Untermenue   = @{ "office" = @{ Label = "Office (Menü)"; Action = { office } }; "einstellungen" = @{ Label = "Windows-Einstellungen"; Action = { einstellungen } }; "vscode" = @{ Label = "VS Code"; Action = { vscode } } }

    show-menu -Titel "🚀 SYSTEM" -Eintraege $baum
}

Set-Alias -Name shell -Value system -ErrorAction SilentlyContinue

# ------------------------------------------------------------
#  ✅ 8. LADEMELDUNG
# ------------------------------------------------------------
Write-Host "🚀 System geladen – tippe 'system' für das Hauptmenü." -ForegroundColor DarkGray