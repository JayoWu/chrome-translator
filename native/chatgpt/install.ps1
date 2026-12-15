param([Parameter(Mandatory=$true)][ValidatePattern('^[a-p]{32}$')][string]$ExtensionId)
$ErrorActionPreference = 'Stop'
$nodePath = (Get-Command node -ErrorAction Stop).Source
if ([int]((& $nodePath --version).TrimStart('v').Split('.')[0]) -lt 22) { throw 'Node.js 22 or newer is required.' }
$installDir = Join-Path $env:LOCALAPPDATA 'KissTranslatorChatGPT\host'
New-Item -ItemType Directory -Path $installDir -Force | Out-Null
# Restrict inherited access for both helper code and encrypted credentials.
$dataDir = Split-Path $installDir
$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
& icacls.exe $dataDir /inheritance:r /grant:r "*${sid}:(OI)(CI)F" '*S-1-5-18:(OI)(CI)F' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Cannot protect the local credential directory.' }
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'host.mjs'), (Join-Path $PSScriptRoot 'protocol.mjs'), (Join-Path $PSScriptRoot 'platform.mjs') -Destination $installDir -Force
$origin = "chrome-extension://$ExtensionId/"
@{origin=$origin} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $installDir 'allowed-origin.json') -Encoding utf8
# Paths are resolved locally. Reject cmd expansion characters instead of interpolating them.
if (($nodePath + $installDir) -match '[%"!\r\n]') { throw 'Unsupported characters in installation path.' }
$launcher = Join-Path $installDir 'host.cmd'
$launcherContent = @"
@echo off
chcp 65001 >nul
"$nodePath" "$installDir\host.mjs" %*
"@
[IO.File]::WriteAllText($launcher, $launcherContent, (New-Object Text.UTF8Encoding($false)))
$manifestPath = Join-Path $installDir 'manifest.json'
@{
  name='com.kiss_translator.chatgpt'
  description='Chrome Translator local ChatGPT plan integration'
  path=$launcher
  type='stdio'
  allowed_origins=@($origin)
} | ConvertTo-Json | Set-Content -LiteralPath $manifestPath -Encoding utf8
$registryPath = 'HKCU:\Software\Google\Chrome\NativeMessagingHosts\com.kiss_translator.chatgpt'
New-Item -Path $registryPath -Force | Out-Null
Set-Item -Path $registryPath -Value $manifestPath
Write-Host 'Installed for this Chrome extension only. Open Chrome Translator settings and select ChatGPT.'
