
$ErrorActionPreference = 'Stop'

$auth = 'backend\controllers\authController.js'
$email = 'backend\services\email.service.js'
$contract = 'backend\tests\validation\registrationContract.test.js'

foreach ($f in @($auth, $email, $contract)) {
    if (!(Test-Path $f)) { throw "Missing file: $f" }
}

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backup = "backups\registration-email-corrections-$stamp"
New-Item -ItemType Directory -Path $backup -Force | Out-Null

Copy-Item $auth $backup
Copy-Item $email $backup
Copy-Item $contract $backup

$utf8 = New-Object System.Text.UTF8Encoding($false)

# Replace entire affected subject lines with safe ASCII.
foreach ($f in @($auth, $email)) {
    $p = (Resolve-Path $f).Path
    $c = [System.IO.File]::ReadAllText($p)

    $c = [regex]::Replace(
        $c,
        '(?m)^(\s*subject:\s*)"[^"\r\n]*Welcome[^"\r\n]*Verify Your Email",?\s*$',
        '$1"Welcome to KAYARD KE - Verify Your Email",'
    )

    $c = [regex]::Replace(
        $c,
        '(?m)^(\s*\$\{btn\()"Verify My Email[^"\r\n]*",\s*verifyUrl\)\)',
        '$1"Verify My Email", verifyUrl)'
    )

    [System.IO.File]::WriteAllText($p, $c, $utf8)
}

# Restore the frontend verification contract test if absent.
$p = (Resolve-Path $contract).Path
$c = [System.IO.File]::ReadAllText($p)

$testName = 'frontend has a verification page and the API uses the token path contract'

if (!$c.Contains($testName)) {
    $testLines = @(
        '  it("frontend has a verification page and the API uses the token path contract", () => {',
        '    const page = fs.readFileSync(new URL("../../../src/pages/VerifyEmailPage.tsx", import.meta.url), "utf8");',
        '    const api = fs.readFileSync(new URL("../../../src/services/authApi.ts", import.meta.url), "utf8");',
        '    expect(page).toMatch(/verifyEmail\(token\)/);',
        '    expect(api).toMatch(/\/verify-email\/\$\{encodeURIComponent\(token\)\}/);',
        '  });',
        ''
    )

    $test = [string]::Join([Environment]::NewLine, $testLines)
    $lastClose = $c.LastIndexOf('});')

    if ($lastClose -lt 0) {
        throw 'Could not locate the final test-suite closing. No test inserted.'
    }

    $c = $c.Insert($lastClose, $test + [Environment]::NewLine)
    [System.IO.File]::WriteAllText($p, $c, $utf8)
    Write-Host 'Frontend verification test restored.'
}
else {
    Write-Host 'Frontend verification test already exists.'
}

# Check for corrupted characters and verify expected changes.
foreach ($f in @($auth, $email)) {
    $c = [System.IO.File]::ReadAllText((Resolve-Path $f).Path)

    if ($c.Contains('â') -or $c.Contains('Ã')) {
        throw "Possible encoding corruption remains in $f. Inspect manually."
    }
}

$contractText = [System.IO.File]::ReadAllText((Resolve-Path $contract).Path)

if (!$contractText.Contains($testName)) {
    throw 'Frontend verification contract test is missing.'
}

Write-Host ''
Write-Host 'Corrections applied. Backup:' $backup
Write-Host ''
Write-Host 'Checking Git diff...'

git diff --check
if ($LASTEXITCODE -ne 0) {
    throw 'Git diff check failed.'
}

Write-Host ''
Write-Host 'Running complete test suite...'

npm test
if ($LASTEXITCODE -ne 0) {
    throw 'Tests failed. Do not commit.'
}

Write-Host ''
Write-Host 'SUCCESS: Full test suite passed.'
Write-Host 'Inspect the final diff before committing.'
