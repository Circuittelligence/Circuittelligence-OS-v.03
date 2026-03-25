param(
    [string]$LedgerPath = '',
    [string]$KeyEnv = 'CIRCUIT_ACTION_SIGNING_KEY',
    [string]$KeyFile = ''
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

if (-not $LedgerPath) {
    $LedgerPath = Join-Path -Path $PSScriptRoot -ChildPath 'action_ledger.jsonl'
}

if (-not (Test-Path -LiteralPath $LedgerPath)) {
    throw "Ledger not found: $LedgerPath"
}

$signingKey = Get-SigningKeyBytes -KeyEnv $KeyEnv -KeyFile $KeyFile
$prevHash = 'GENESIS'
$lineNumber = 0
$errors = @()

Get-Content -LiteralPath $LedgerPath | ForEach-Object {
    $lineNumber++
    $line = $_
    if (-not $line) { return }

    try {
        $entry = $line | ConvertFrom-Json
    } catch {
        $errors += "Line $lineNumber: invalid JSON"
        return
    }

    if (-not $entry.entry_hash) {
        $errors += "Line $lineNumber: missing entry_hash"
        return
    }

    if ($entry.prev_hash -ne $prevHash) {
        $errors += "Line $lineNumber: prev_hash mismatch (expected $prevHash, got $($entry.prev_hash))"
    }

    $signPayload = ""
    if ($entry.kind -eq 'command') {
        $signPayload = (
            'kind=' + $entry.kind + "\n" +
            'timestamp_utc=' + $entry.timestamp_utc + "\n" +
            'finished_utc=' + $entry.finished_utc + "\n" +
            'duration_ms=' + $entry.duration_ms + "\n" +
            'session_id=' + $entry.session_id + "\n" +
            'process_id=' + $entry.process_id + "\n" +
            'process_start_utc=' + $entry.process_start_utc + "\n" +
            'host=' + $entry.host + "\n" +
            'user=' + $entry.user + "\n" +
            'workdir=' + $entry.workdir + "\n" +
            'command=' + $entry.command + "\n" +
            'command_sha256=' + $entry.command_sha256 + "\n" +
            'exit_code=' + $entry.exit_code + "\n" +
            'output_path=' + $entry.output_path + "\n" +
            'output_sha256=' + $entry.output_sha256 + "\n" +
            'output_bytes=' + $entry.output_bytes + "\n" +
            'script_sha256=' + $entry.script_sha256 + "\n" +
            'prev_hash=' + $entry.prev_hash
        )
    } else {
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
    }

    $computedHash = Get-Sha256Hex -Bytes ([System.Text.Encoding]::UTF8.GetBytes($signPayload))
    if ($computedHash -ne $entry.entry_hash) {
        $errors += "Line $lineNumber: entry_hash mismatch"
    }

    $computedSig = Get-HmacSha256Hex -Key $signingKey -Data ([System.Text.Encoding]::UTF8.GetBytes($signPayload + "\nentry_hash=$computedHash"))
    if ($computedSig -ne $entry.signature_hmac_sha256) {
        $errors += "Line $lineNumber: signature mismatch"
    }

    $prevHash = $entry.entry_hash
}

if ($errors.Count -gt 0) {
    Write-Output "Ledger verification failed:"
    $errors | ForEach-Object { Write-Output $_ }
    exit 1
}

Write-Output "Ledger verification OK. Entries: $lineNumber"
Write-Output "Ledger head: $prevHash"
