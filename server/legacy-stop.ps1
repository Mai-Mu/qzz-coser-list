# Compatibility for an already open, pre-update Windows launcher.
param([int]$Port)
$ErrorActionPreference = 'Stop'
$listener = @(Get-NetTCPConnection -State Listen -LocalPort $Port |
    Where-Object { $_.LocalAddress -in @('127.0.0.1', '0.0.0.0') })
if ($listener.Count -ne 1) { exit 1 }
$server = Get-CimInstance Win32_Process -Filter "ProcessId=$($listener[0].OwningProcess)"
if ($server.Name -ne 'node.exe' -or $server.CommandLine -notmatch '\s--no-warnings\s+server/start\.mjs\s+--open\s*$') { exit 1 }
$parent = Get-CimInstance Win32_Process -Filter "ProcessId=$($server.ParentProcessId)"
$launcher = Join-Path (Split-Path -Parent $PSScriptRoot) '启动图鉴.cmd'
if ($parent.Name -ne 'cmd.exe' -or $parent.CommandLine -notmatch ('(?i)\s/c\s+"{1,2}' + [regex]::Escape($launcher) + '"[\s"]*$')) { exit 1 }

# Send the same Ctrl+C handled by the old server, only in its dedicated console.
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class CoserConsole {
    [DllImport("kernel32.dll")] public static extern bool FreeConsole();
    [DllImport("kernel32.dll")] public static extern bool AttachConsole(uint processId);
    [DllImport("kernel32.dll")] public static extern bool SetConsoleCtrlHandler(IntPtr handler, bool ignore);
    [DllImport("kernel32.dll")] public static extern uint GetConsoleProcessList([Out] uint[] list, uint size);
    [DllImport("kernel32.dll")] public static extern bool GenerateConsoleCtrlEvent(uint code, uint group);
}
'@
$target = $server.ProcessId
$nodeProcess = Get-Process -Id $target
$batchProcess = Get-Process -Id $parent.ProcessId
# Keep the handles to the verified processes even if Windows later reuses a PID.
$null = $nodeProcess.Handle
$null = $batchProcess.Handle
Write-Output $target
[void][CoserConsole]::FreeConsole()
if (![CoserConsole]::AttachConsole($target)) { exit 1 }
try {
    if (![CoserConsole]::SetConsoleCtrlHandler([IntPtr]::Zero, $true)) { exit 1 }
    $members = New-Object uint32[] 3
    if ([CoserConsole]::GetConsoleProcessList($members, 3) -ne 3) { exit 1 }
    foreach ($id in @($target, $parent.ProcessId, $PID)) {
        if ($id -notin $members) { exit 1 }
    }
    if (![CoserConsole]::GenerateConsoleCtrlEvent(0, 0)) { exit 1 }
    # Ctrl+C may leave the dedicated /c launcher waiting at "Terminate batch job?".
    # It is safe to close that launcher only after a clean Node exit and only
    # if it and this helper are the last two clients of the same console.
    if ($nodeProcess.WaitForExit(5000) -and $nodeProcess.ExitCode -eq 0 -and !$batchProcess.WaitForExit(500)) {
        $remaining = New-Object uint32[] 2
        if ([CoserConsole]::GetConsoleProcessList($remaining, 2) -eq 2 -and
            $batchProcess.Id -in $remaining -and $PID -in $remaining -and !$batchProcess.HasExited) {
            Stop-Process -InputObject $batchProcess -ErrorAction SilentlyContinue
        }
    }
} finally {
    [void][CoserConsole]::FreeConsole()
}
