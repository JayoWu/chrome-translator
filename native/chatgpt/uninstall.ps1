$ErrorActionPreference = 'Stop'
$registryPath = 'HKCU:\Software\Google\Chrome\NativeMessagingHosts\com.kiss_translator.chatgpt'
if (Test-Path -LiteralPath $registryPath) { Remove-Item -LiteralPath $registryPath }
Write-Host 'Chrome registration removed. Encrypted credentials remain in %LOCALAPPDATA%\KissTranslatorChatGPT. Use logout before uninstalling to remove them.'
