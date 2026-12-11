import { execFile as execFileCallback } from 'node:child_process';
import { promisify } from 'node:util';

const execFile = promisify(execFileCallback);

function powershellLiteral(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

async function runPowerShell(script) {
  if (process.platform !== 'win32') {
    throw new Error('This Windows integration is available only on Windows.');
  }
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  await execFile('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded,
  ], { timeout: 30000, windowsHide: true });
}

export async function sendWindowsToast(title, message) {
  const script = [
    "[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null",
    "$template = [Windows.UI.Notifications.ToastTemplateType]::ToastText02",
    "$xml = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent($template)",
    "$text = $xml.GetElementsByTagName('text')",
    `$text.Item(0).AppendChild($xml.CreateTextNode(${powershellLiteral(title)})) > $null`,
    `$text.Item(1).AppendChild($xml.CreateTextNode(${powershellLiteral(message)})) > $null`,
    "$toast = [Windows.UI.Notifications.ToastNotification]::new($xml)",
    "[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('devHunt.Updatecheck').Show($toast)",
  ].join(';');
  await runPowerShell(script);
}

export async function scheduleDailyCheck(entryPoint, time = '09:00') {
  if (process.platform !== 'win32') {
    throw new Error('Task Scheduler integration is available only on Windows.');
  }
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new Error('Schedule time must use 24-hour HH:MM format.');
  }
  const taskCommand = `"${process.execPath}" "${entryPoint}" --check-all --notify --json`;
  await execFile('schtasks.exe', [
    '/Create', '/SC', 'DAILY', '/ST', time, '/TN', '\\devHunt\\Updatecheck',
    '/TR', taskCommand, '/F',
  ], { timeout: 30000, windowsHide: true });
  return { status: 'scheduled', task: '\\devHunt\\Updatecheck', time };
}
