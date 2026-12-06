
$ErrorActionPreference = "Stop"

$root = "C:\Users\hp\Desktop\KAYARD-KE"
Set-Location $root

$files = @(
    "backend\tests\validation\registrationContract.test.js",
    "backend\services\email.service.js"
)

$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$backup = Join-Path $root "backups\email-final-$stamp"
New-Item -ItemType Directory -Path $backup -Force | Out-Null

$encoding = New-Object System.Text.UTF8Encoding($false)

foreach ($file in $files) {
    $source = Join-Path $root $file
    $destination = Join-Path $backup $file
    New-Item -ItemType Directory -Path (Split-Path $destination) -Force | Out-Null
    Copy-Item $source $destination
}

# ---------------------------------------------------------
# FIX 1: Restore the registration integration test structure
# ---------------------------------------------------------

$testPath = Join-Path $root $files[0]
$testContent = [System.IO.File]::ReadAllText($testPath)

$marker = 'describe("registration onboarding integration contract", () => {'
$start = $testContent.IndexOf($marker)

if ($start -lt 0) {
    throw "Could not locate the integration describe block. No test changes made."
}

$prefix = $testContent.Substring(0, $start)

$replacement = @'
describe("registration onboarding integration contract", () => {
  it("frontend onboarding includes the canonical buyer-to-user mapping", () => {
    const roles = fs.readFileSync(new URL("../../../src/components/onboarding/roles.ts", import.meta.url), "utf8");
    const flow = fs.readFileSync(new URL("../../../src/components/OnboardingFlow.tsx", import.meta.url), "utf8");
    expect(roles).toMatch(/id: 'buyer'[\s\S]{0,300}backendRole: 'user'/);
    expect(flow).toMatch(/role: backendRole/);
    expect(flow).toMatch(/businessName/);
    expect(flow).toMatch(/location/);
  });

  it("verification email links target the frontend verification page", () => {
    const source = fs.readFileSync(new URL("../../controllers/authController.js", import.meta.url), "utf8");
    expect(source).toMatch(/\/verify-email\?token=\$\{encodeURIComponent\(verifyToken\)\}/);
  });

  it("frontend has a verification page and the API uses the token path contract", () => {
    const page = fs.readFileSync(new URL("../../../src/pages/VerifyEmailPage.tsx", import.meta.url), "utf8");
    const api = fs.readFileSync(new URL("../../../src/services/authApi.ts", import.meta.url), "utf8");
    expect(page).toMatch(/verifyEmail\(token\)/);
    expect(api).toMatch(/\/verify-email\/\$\{encodeURIComponent\(token\)\}/);
  });

  it("does not await external verification email delivery inside registration", () => {
    const source = fs.readFileSync(new URL("../../controllers/authController.js", import.meta.url), "utf8");
    const register = source.slice(source.indexOf('export const register'), source.indexOf('export const login'));
    expect(register.match(/void deliver\(verificationPayload\)/g) || []).toHaveLength(1);
    expect(register).not.toMatch(/COMMUNICATION_EVENTS\.REGISTRATION/);
    expect(register).not.toMatch(/account_welcome_email/);
    expect(register).not.toMatch(/await deliver\(/);
    expect(register).not.toMatch(/findByIdAndDelete/);
  });
});
'@

[System.IO.File]::WriteAllText($testPath, $prefix + $replacement, $encoding)

# ---------------------------------------------------------
# FIX 2: Remove corrupted punctuation from registration email
# ---------------------------------------------------------

$emailPath = Join-Path $root $files[1]
$emailContent = [System.IO.File]::ReadAllText($emailPath)

$builderStart = $emailContent.IndexOf(
    "export const buildRegistrationEmail ="
)

$builderEnd = $emailContent.IndexOf(
    "// STAGE 5B:",
    $builderStart
)

if ($builderStart -lt 0 -or $builderEnd -lt 0) {
    throw "Could not safely isolate buildRegistrationEmail. No email changes made."
}

$before = $emailContent.Substring(0, $builderStart)
$builder = $emailContent.Substring($builderStart, $builderEnd - $builderStart)
$after = $emailContent.Substring($builderEnd)

$builder = [regex]::Replace(
    $builder,
    '(?m)^\s*subject:.*$',
    '    subject: `Welcome to ${APP_NAME} - Verify Your Email`,'
)

$builder = [regex]::Replace(
    $builder,
    '(?m)^\s*\$\{btn\("Verify My Email.*$',
    '      ${btn("Verify My Email", verifyUrl)}'
)

$builder = [regex]::Replace(
    $builder,
    '(?m)^\s*`\, `Welcome to \$\{APP_NAME\}.*$',
    '    `, `Welcome to ${APP_NAME} - Verify Your Email`),'
)

if ($builder -match 'â|Ã') {
    throw "Encoding check failed inside registration email template. Inspect backup before proceeding."
}

[System.IO.File]::WriteAllText(
    $emailPath,
    $before + $builder + $after,
    $encoding
)

Write-Host ""
Write-Host "Corrections applied."
Write-Host "Backup: $backup"
Write-Host ""
Write-Host "Next: inspect the diff and run the focused tests."
