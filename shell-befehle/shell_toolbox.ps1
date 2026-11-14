# PowerShell-Profil: Microsoft.PowerShell_profile.ps1
# Shell Toolbox (aussagekräftige Funktionsnamen, alles klein)

Remove-Item Alias:h -ErrorAction SilentlyContinue -Force
Remove-Item Alias:r -ErrorAction SilentlyContinue -Force

function shell {
    Clear-Host
    Write-Host "========================================" -ForegroundColor Gray
    Write-Host "           SHELL TOOLBOX" -ForegroundColor Cyan
    Write-Host "========================================" -ForegroundColor Gray
    Write-Host ""
    Write-Host "=== BROWSER & WEB ===" -ForegroundColor DarkCyan
    Write-Host "  ki             - KI (DeepSeek)" -ForegroundColor Green
    Write-Host "  chatgpt        - ChatGPT" -ForegroundColor Green
    Write-Host "  taschenrechner - Taschenrechner (Desmos)" -ForegroundColor Green
    Write-Host "  kalender       - Google Kalender" -ForegroundColor Green
    Write-Host "  github         - GitHub" -ForegroundColor Green
    Write-Host "  colab          - Google Colab" -ForegroundColor Green
    Write-Host "  gmail          - Gmail" -ForegroundColor Green
    Write-Host "  youtube        - YouTube" -ForegroundColor Green
    Write-Host "  twitch         - Twitch" -ForegroundColor Green
    Write-Host "  dazn           - DAZN" -ForegroundColor Green
    Write-Host "  earth          - Google Earth (Welt)" -ForegroundColor Green
    Write-Host "  deepl          - DeepL Uebersetzer" -ForegroundColor Green
    Write-Host "  chatpdf        - ChatPDF" -ForegroundColor Green
    Write-Host "  canva          - Canva" -ForegroundColor Green
    Write-Host "  cirkit         - Cirkit Designer" -ForegroundColor Green
    Write-Host "  vpn            - Proton VPN (kostenlos)" -ForegroundColor Green
    Write-Host ""
    Write-Host "=== SHOPPING ===" -ForegroundColor DarkCyan
    Write-Host "  amazon         - Amazon" -ForegroundColor Green
    Write-Host "  mediamarkt     - MediaMarkt" -ForegroundColor Green
    Write-Host "  nvidia         - NVIDIA" -ForegroundColor Green
    Write-Host ""
    Write-Host "=== PROGRAMME ===" -ForegroundColor DarkCyan
    Write-Host "  office         - Office (Word/Excel/...)" -ForegroundColor Green
    Write-Host "  spiele         - Spiele im Browser" -ForegroundColor Green
    Write-Host "  vscode         - VS Code" -ForegroundColor Green
    Write-Host "  settings       - Windows-Einstellungen" -ForegroundColor Green
    Write-Host ""
    Write-Host "=== NAVIGATION ===" -ForegroundColor DarkCyan
    Write-Host "  home           - Home-Verzeichnis" -ForegroundColor Green
    Write-Host "  desktop        - Desktop-Verzeichnis" -ForegroundColor Green
    Write-Host "  projekte       - Projekt-Ordner" -ForegroundColor Green
    Write-Host ""
    Write-Host "=== UTILS ===" -ForegroundColor DarkCyan
    Write-Host "  c              - Screensaver" -ForegroundColor Green
    Write-Host "  noten          - Notenpunkte berechnen" -ForegroundColor Green
    Write-Host "  morse          - Text zu Morsecode" -ForegroundColor Green
}

# --- BROWSER & WEB ---

function ki {
    Start-Process "https://chat.deepseek.com/"
    Write-Host "[KI] DeepSeek geoeffnet" -ForegroundColor Cyan
}

function chatgpt {
    Start-Process "https://chatgpt.com"
    Write-Host "[CHATGPT] Geoeffnet" -ForegroundColor Cyan
}

function taschenrechner {
    Start-Process "https://www.desmos.com/scientific"
    Write-Host "[CALC] Taschenrechner (Desmos) geoeffnet" -ForegroundColor Cyan
}

function kalender {
    Start-Process "https://calendar.google.com/calendar/u/0/r"
    Write-Host "[KALENDER] Google Kalender geoeffnet" -ForegroundColor Cyan
}

function github {
    Start-Process "https://www.github.com"
    Write-Host "[GITHUB] Geoeffnet" -ForegroundColor Cyan
}

function colab {
    Start-Process "https://colab.research.google.com/"
    Write-Host "[COLAB] Google Colab geoeffnet" -ForegroundColor Cyan
}

function gmail {
    Start-Process "https://mail.google.com"
    Write-Host "[GMAIL] Geoeffnet" -ForegroundColor Cyan
}

function youtube {
    Start-Process "https://www.youtube.com"
    Write-Host "[YOUTUBE] Geoeffnet" -ForegroundColor Cyan
}

function twitch {
    Start-Process "https://www.twitch.tv"
    Write-Host "[TWITCH] Geoeffnet" -ForegroundColor Cyan
}

function dazn {
    Start-Process "https://www.dazn.com"
    Write-Host "[DAZN] Geoeffnet" -ForegroundColor Cyan
}

function earth {
    Start-Process "https://earth.google.com/web/"
    Write-Host "[EARTH] Google Earth geoeffnet" -ForegroundColor Cyan
    Write-Host "[TIPP] NASA Worldview: https://worldview.earthdata.nasa.gov/" -ForegroundColor DarkGray
}

function deepl {
    Start-Process "https://www.deepl.com/translator"
    Write-Host "[DEEPL] Uebersetzer geoeffnet" -ForegroundColor Cyan
}

function chatpdf {
    Start-Process "https://www.chatpdf.com"
    Write-Host "[CHATPDF] Geoeffnet" -ForegroundColor Cyan
}

function canva {
    Start-Process "https://www.canva.com"
    Write-Host "[CANVA] Geoeffnet" -ForegroundColor Cyan
}

function cirkit {
    Start-Process "https://app.cirkitdesigner.com"
    Write-Host "[CIRKIT] Cirkit Designer geoeffnet" -ForegroundColor Cyan
}

function vpn {
    Start-Process "https://protonvpn.com/free-vpn"
    Write-Host "[VPN] Proton VPN Free Seite geoeffnet" -ForegroundColor Cyan
    Write-Host "[INFO] Kostenlos, unbegrenztes Datenvolumen, keine Werbung." -ForegroundColor DarkGray
}

# --- SHOPPING ---

function amazon {
    Start-Process "https://www.amazon.de"
    Write-Host "[AMAZON] Geoeffnet" -ForegroundColor Cyan
}

function mediamarkt {
    Start-Process "https://www.mediamarkt.de"
    Write-Host "[MEDIAMARKT] Geoeffnet" -ForegroundColor Cyan
}

function nvidia {
    Start-Process "https://www.nvidia.com/de-de/"
    Write-Host "[NVIDIA] Geoeffnet" -ForegroundColor Cyan
}

# --- NAVIGATION ---

function home {
    Set-Location "C:\Users\$env:USERNAME"
    Write-Host "[HOME] $(Get-Location)" -ForegroundColor Cyan
}

function desktop {
    $desktop = [Environment]::GetFolderPath("Desktop")
    Set-Location $desktop
    Write-Host "[DESKTOP] $(Get-Location)" -ForegroundColor Cyan
}

function projekte {
    param([string]$ordner = "")
    $basis = "C:\Projekte"
    if (-not (Test-Path $basis)) {
        New-Item -Path $basis -ItemType Directory -Force | Out-Null
        Write-Host "[ORDNER] Projekt-Ordner erstellt: $basis" -ForegroundColor Yellow
    }
    if ($ordner -eq "") {
        Set-Location $basis
    } else {
        $zielPfad = "$basis\$ordner"
        if (-not (Test-Path $zielPfad)) {
            New-Item -Path $zielPfad -ItemType Directory -Force | Out-Null
            Write-Host "[ORDNER] Neuen Projekt-Ordner erstellt: $ordner" -ForegroundColor Green
        }
        Set-Location $zielPfad
    }
    Write-Host "[PROJEKT] Wechsel zu: $(Get-Location)" -ForegroundColor Cyan
}

# --- PROGRAMME ---

function office {
    Write-Host "[OFFICE] Welches Programm?" -ForegroundColor Cyan
    Write-Host "1  Word" -ForegroundColor Yellow
    Write-Host "2  Excel" -ForegroundColor Green
    Write-Host "3  PowerPoint" -ForegroundColor Magenta
    Write-Host "4  Outlook" -ForegroundColor Blue
    Write-Host "5  OneNote" -ForegroundColor DarkCyan
    Write-Host "0  Abbrechen" -ForegroundColor Red
    $wahl = Read-Host "[OFFICE] Wahl (0-5)"
    switch ($wahl) {
        "1" { Start-Process winword.exe; Write-Host "[WORD] geoeffnet" -ForegroundColor Yellow }
        "2" { Start-Process excel.exe; Write-Host "[EXCEL] geoeffnet" -ForegroundColor Green }
        "3" { Start-Process powerpnt.exe; Write-Host "[POWERPOINT] geoeffnet" -ForegroundColor Magenta }
        "4" { Start-Process outlook.exe; Write-Host "[OUTLOOK] geoeffnet" -ForegroundColor Blue }
        "5" { Start-Process onenote.exe; Write-Host "[ONENOTE] geoeffnet" -ForegroundColor DarkCyan }
        "0" { Write-Host "[ABBRUCH]" -ForegroundColor Red }
        default { Write-Host "[FEHLER] Ungueltige Eingabe!" -ForegroundColor Red }
    }
}

function spiele {
    Write-Host "========================================" -ForegroundColor Gray
    Write-Host "           SPIELE IM BROWSER" -ForegroundColor Cyan
    Write-Host "========================================" -ForegroundColor Gray
    Write-Host "1  Sudoku" -ForegroundColor Green
    Write-Host "2  TicTacToe" -ForegroundColor Green
    Write-Host "3  Schach" -ForegroundColor Green
    Write-Host "4  Karten" -ForegroundColor Green
    Write-Host "5  Vier gewinnt" -ForegroundColor Green
    Write-Host "0  Zurueck" -ForegroundColor Red
    Write-Host "========================================" -ForegroundColor Gray
    $wahl = Read-Host "[SPIELE] Deine Wahl (0-5)"

    $url = switch ($wahl) {
        "1" { "https://sudoku.com/de/" }
        "2" { "https://playtictactoe.org/" }
        "3" { "https://lichess.org/" }
        "4" { "https://muta.pro/de/catalog/cards/" }
        "5" { "https://muta.pro/de/catalog/cards/" }
        "0" { return }
        default { $null }
    }

    if ($url) {
        Start-Process $url
        Write-Host "[SPIEL] Geoeffnet: $url" -ForegroundColor Cyan
    } else {
        Write-Host "[FEHLER] Ungueltige Eingabe!" -ForegroundColor Red
    }
}

function vscode {
    if (Get-Command code -ErrorAction SilentlyContinue) {
        Start-Process code
        Write-Host "[VSCODE] Visual Studio Code geoeffnet" -ForegroundColor Cyan
    } else {
        Start-Process "https://code.visualstudio.com/"
        Write-Host "[VSCODE] VS Code scheint nicht installiert. Download-Seite geoeffnet." -ForegroundColor Yellow
    }
}

function settings {
    Start-Process "ms-settings:"
    Write-Host "[SETTINGS] Windows-Einstellungen geoeffnet" -ForegroundColor Cyan
}

# --- UTILS ---

function c {
    Clear-Host
    Write-Host "[SCREENSAVER] Startet... (Strg+C zum Beenden)" -ForegroundColor Cyan
    Start-Sleep -Seconds 2
    $farben = @('Red','Green','Yellow','Blue','Magenta','Cyan','White')
    $zeichen = @('#','*','+','.','o','O','@','%')
    while ($true) {
        $x = Get-Random -Minimum 0 -Maximum 80
        $y = Get-Random -Minimum 0 -Maximum 20
        $farbe = $farben | Get-Random
        $z = $zeichen | Get-Random
        [Console]::SetCursorPosition($x, $y)
        Write-Host $z -ForegroundColor $farbe -NoNewline
        Start-Sleep -Milliseconds (Get-Random -Minimum 10 -Maximum 100)
    }
}

function noten {
    param($max, $erreicht)
    if (-not $max -or -not $erreicht) {
        Write-Host "[NOTEN] Nutzung: noten <max> <erreicht>" -ForegroundColor Yellow
        Write-Host "[NOTEN] Beispiel: noten 100 85" -ForegroundColor DarkGray
        return
    }
    $p = ($erreicht / $max) * 100

    if ($p -ge 95) { $note = 15 }
    elseif ($p -ge 90) { $note = 14 }
    elseif ($p -ge 85) { $note = 13 }
    elseif ($p -ge 80) { $note = 12 }
    elseif ($p -ge 75) { $note = 11 }
    elseif ($p -ge 70) { $note = 10 }
    elseif ($p -ge 65) { $note = 9 }
    elseif ($p -ge 60) { $note = 8 }
    elseif ($p -ge 55) { $note = 7 }
    elseif ($p -ge 50) { $note = 6 }
    elseif ($p -ge 45) { $note = 5 }
    elseif ($p -ge 40) { $note = 4 }
    elseif ($p -ge 33) { $note = 3 }
    elseif ($p -ge 27) { $note = 2 }
    elseif ($p -ge 20) { $note = 1 }
    else { $note = 0 }

    Write-Host "Erreicht: $erreicht von $max Punkten" -ForegroundColor Cyan
    Write-Host "Prozent: $([math]::Round($p, 1))%" -ForegroundColor Yellow
    Write-Host "Note: $note Notenpunkte" -ForegroundColor Green
}

function morse {
    param([string]$text)
    if (-not $text) {
        Write-Host "[MORSE] Nutzung: morse <text>" -ForegroundColor Yellow
        Write-Host "[MORSE] Beispiel: morse hallo welt" -ForegroundColor DarkGray
        return
    }

    $morseTabelle = @{
        'A' = '.-'; 'B' = '-...'; 'C' = '-.-.'; 'D' = '-..'; 'E' = '.'
        'F' = '..-.'; 'G' = '--.'; 'H' = '....'; 'I' = '..'; 'J' = '.---'
        'K' = '-.-'; 'L' = '.-..'; 'M' = '--'; 'N' = '-.'; 'O' = '---'
        'P' = '.--.'; 'Q' = '--.-'; 'R' = '.-.'; 'S' = '...'; 'T' = '-'
        'U' = '..-'; 'V' = '...-'; 'W' = '.--'; 'X' = '-..-'; 'Y' = '-.--'
        'Z' = '--..'
        '0' = '-----'; '1' = '.----'; '2' = '..---'; '3' = '...--'; '4' = '....-'
        '5' = '.....'; '6' = '-....'; '7' = '--...'; '8' = '---..'; '9' = '----.'
        '.' = '.-.-.-'; ',' = '--..--'; '?' = '..--..'; '!' = '-.-.--'
        '/' = '-..-.'; '-' = '-....-'; '(' = '-.--.'; ')' = '-.--.-'
        '@' = '.--.-.'; ':' = '---...'; ';' = '-.-.-.'; '=' = '-...-'
        '+' = '.-.-.'; '"' = '.-..-.'; "'" = '.----.'
    }

    $text = $text.ToUpper()
    $ausgabe = @()

    foreach ($wort in $text -split '\s+') {
        if ($wort -eq '') { continue }
        $wortMorse = @()
        foreach ($zeichen in $wort.ToCharArray()) {
            if ($morseTabelle.ContainsKey([string]$zeichen)) {
                $wortMorse += $morseTabelle[[string]$zeichen]
            } else {
                $wortMorse += '?'
            }
        }
        $ausgabe += ($wortMorse -join ' ')
    }

    $ergebnis = $ausgabe -join ' / '

    Write-Host "[MORSE] Eingabe: $text" -ForegroundColor Cyan
    Write-Host "[MORSE] Code:    $ergebnis" -ForegroundColor Green
    Write-Host "[MORSE] In Clipboard kopiert" -ForegroundColor DarkGray
    $ergebnis | Set-Clipboard
}