param(
    [Parameter(Mandatory = $true)]
    [string]$Action,
    [string]$Details = '',
    [string]$WorkDir = (Get-Location).Path,
    [string]$KeyEnv = 'CIRCUIT_ACTION_SIGNING_KEY',
    [string]$KeyFile = '',
    [string]$SessionFile = ''
)

$ErrorActionPreference = 'Stop'

function Get-SigningKeyBytes {
    param([string]$KeyEnv, [string]$KeyFile)
    if ($KeyFile) {
        if (-not (Test-Path -LiteralPath $KeyFile)) {
            throw "KeyFile not found: $KeyFile"
        }
        return [System.IO.File]::ReadAllBytes($KeyFile)
    }
    $envValue = [Environment]::GetEnvironmentVariable($KeyEnv)
    if (-not $envValue) {
        throw "Missing signing key. Set env var $KeyEnv or pass -KeyFile."
    }
    return [System.Text.Encoding]::UTF8.GetBytes($envValue)
}

function Get-Sha256Hex {
    param([byte[]]$Bytes)
    $sha = [System.Security.Cryptography.SHA256]::Create()
    try {
        $hash = $sha.ComputeHash($Bytes)
        return ($hash | ForEach-Object { $_.ToString('x2') }) -join ''
    } finally {
        $sha.Dispose()
    }
}

function Get-HmacSha256Hex {
    param([byte[]]$Key, [byte[]]$Data)
    $hmac = New-Object System.Security.Cryptography.HMACSHA256($Key)
    try {
        $hash = $hmac.ComputeHash($Data)
        return ($hash | ForEach-Object { $_.ToString('x2') }) -join ''
    } finally {
        $hmac.Dispose()
    }
}

function Get-SessionInfo {
    param([string]$SessionPath)
    if (-not $SessionPath) {
        $SessionPath = Join-Path -Path $PSScriptRoot -ChildPath 'action_session.json'
    }

    if (Test-Path -LiteralPath $SessionPath) {
        try {
            $existing = Get-Content -LiteralPath $SessionPath -Raw | ConvertFrom-Json
            if ($existing.session_id) {
                return $existing
            }
        } catch {
            # fall through to recreate
        }
    }

    $proc = Get-Process -Id $PID
    $session = [ordered]@{
        session_id = [guid]::NewGuid().ToString()
        created_utc = (Get-Date -AsUTC).ToString('o')
        host = $env:COMPUTERNAME
        user = $env:USERNAME
        process_id = $PID
        process_start_utc = $proc.StartTime.ToUniversalTime().ToString('o')
    }
    $session | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $SessionPath
    return $session
}

function Get-PrevHash {
    param([string]$LedgerPath)
    if (-not (Test-Path -LiteralPath $LedgerPath)) {
        return 'GENESIS'
    }
    $last = Get-Content -LiteralPath $LedgerPath -Tail 1
    if (-not $last) {
        return 'GENESIS'
    }
    try {
        $obj = $last | ConvertFrom-Json
        if ($obj.entry_hash) { return $obj.entry_hash }
    } catch {
        return 'GENESIS'
    }
    return 'GENESIS'
}

$timestamp = (Get-Date -AsUTC)
$workdirResolved = (Resolve-Path -LiteralPath $WorkDir).Path
$session = Get-SessionInfo -SessionPath $SessionFile

$scriptPath = $MyInvocation.MyCommand.Path
$scriptBytes = [System.IO.File]::ReadAllBytes($scriptPath)
$scriptSha256 = Get-Sha256Hex -Bytes $scriptBytes

$ledgerPath = Join-Path -Path $PSScriptRoot -ChildPath 'action_ledger.jsonl'
$prevHash = Get-PrevHash -LedgerPath $ledgerPath

$entry = [ordered]@{
    kind = 'action'
    timestamp_utc = $timestamp.ToString('o')
    session_id = $session.session_id
    process_id = $session.process_id
    process_start_utc = $session.process_start_utc
    host = $session.host
    user = $session.user
    workdir = $workdirResolved
    action = $Action
    details = $Details
    script_sha256 = $scriptSha256
    prev_hash = $prevHash
}

$signPayload = (
    'kind=' + $entry.kind + "\n" +
    'timestamp_utc=' + $entry.timestamp_utc + "\n" +
    'session_id=' + $entry.session_id + "\n" +
    'process_id=' + $entry.process_id + "\n" +
    'process_start_utc=' + $entry.process_start_utc + "\n" +
    'host=' + $entry.host + "\n" +
    'user=' + $entry.user + "\n" +
    'workdir=' + $entry.workdir + "\n" +
    'action=' + $entry.action + "\n" +
    'details=' + $entry.details + "\n" +
    'script_sha256=' + $entry.script_sha256 + "\n" +
    'prev_hash=' + $entry.prev_hash
)

$entryHash = Get-Sha256Hex -Bytes ([System.Text.Encoding]::UTF8.GetBytes($signPayload))
$entry.entry_hash = $entryHash

$signingKey = Get-SigningKeyBytes -KeyEnv $KeyEnv -KeyFile $KeyFile
$signature = Get-HmacSha256Hex -Key $signingKey -Data ([System.Text.Encoding]::UTF8.GetBytes($signPayload + "\nentry_hash=$entryHash"))

$entry.signature_hmac_sha256 = $signature
$entry.action_hash_prefix = $entryHash.Substring(0, 16)

$line = ($entry | ConvertTo-Json -Compress -Depth 8)
Add-Content -Path $ledgerPath -Value $line

Write-Output "ACTION_HASH_PREFIX=$($entry.action_hash_prefix)"
Write-Output "ACTION_ENTRY_HASH=$entryHash"
Write-Output "ACTION_SIGNATURE_HMAC_SHA256=$signature"
