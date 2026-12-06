
$ErrorActionPreference = "Stop"

# KAYARD registration email consolidation
# Run from the KAYARD-KE project root.
# Local source and test changes only. No deployment, Git push,
# database changes, or real email delivery.

$root = (Get-Location).Path

$files = @(
    "backend/services/email.service.js",
    "backend/controllers/authController.js",
    "backend/tests/validation/registrationContract.test.js",
    "backend/tests/regression/onboardingEmailWorkflow.test.js"
)

function Replace-Once {
    param(
        [string]$source,
        [string]$pattern,
        [string]$replacement,
        [string]$label
    )

    $options = [System.Text.RegularExpressions.RegexOptions]::Singleline `
        -bor [System.Text.RegularExpressions.RegexOptions]::Multiline

    $regex = [regex]::new($pattern, $options)
    $found = $regex.Matches($source)

    if ($found.Count -ne 1) {
        throw "${label}: expected exactly one source match, found $($found.Count). No edits applied."
    }

    $evaluator = [System.Text.RegularExpressions.MatchEvaluator]{
        param($match)
        return $replacement
    }.GetNewClosure()

    return $regex.Replace($source, $evaluator, 1)
}

Write-Host "KAYARD registration email correction" -ForegroundColor Cyan
Write-Host "Project root: $root"

# Verify project files exist.
foreach ($file in $files) {
    if (-not (Test-Path -LiteralPath (Join-Path $root $file) -PathType Leaf)) {
        throw "Missing $file. Run this script from the KAYARD-KE project root."
    }
}

# Read original files.
$original = @{}
$updated = @{}

foreach ($file in $files) {
    $path = Join-Path $root $file
    $original[$file] = [System.IO.File]::ReadAllText($path)
    $updated[$file] = $original[$file]
}

Write-Host "Checking expected source structure..." -ForegroundColor Cyan

if ($updated[$files[0]] -notmatch '(?m)^// STAGE 5B: owner governance emails\.') {
    throw "Email service insertion point not found. No changes made."
}

if ($updated[$files[1]] -notmatch '(?m)^const buildRegistrationVerificationPayload = async \(user, verifyToken\) => \{') {
    throw "Registration payload builder not found. No changes made."
}

if ($updated[$files[1]] -notmatch 'eventType: COMMUNICATION_EVENTS\.REGISTRATION') {
    throw "Separate welcome email dispatch not found. No changes made."
}

if ($updated[$files[2]] -notmatch 'COMMUNICATION_EVENTS\\\.REGISTRATION') {
    throw "Expected registration contract assertion not found. No changes made."
}

if ($updated[$files[3]] -notmatch '(?m)^  test\("verification \+ reset emails carry the link') {
    throw "Onboarding test insertion point not found. No changes made."
}

# ------------------------------------------------------------
# 1. Add the combined registration email builder.
# ------------------------------------------------------------

$builder = @'
export const buildRegistrationEmail = ({ name, role, verifyUrl }) => {
  const displayName = name || "there";
  const isDealer = role === "dealer";

  const intro = isDealer
    ? `We have received your ${APP_NAME} dealer application. Please verify your email. Email verification does not mean dealer approval; your business application must still be reviewed. We will notify you when a decision is made.`
    : `Your ${APP_NAME} Personal Account lets you browse and buy vehicles and also sell privately from the same account. Verify your email to activate your account.`;

  return {
    subject: `Welcome to ${APP_NAME} — Verify Your Email`,
    text: `Welcome to ${APP_NAME}, ${displayName}. ${intro} Verification link: ${verifyUrl} (expires in 24 hours). If you did not create an account, ignore this email.`,
    html: layout(`
      ${heading(`Welcome, ${esc(displayName)}!`)}
      ${para(intro)}
      ${para("Please verify your email to continue.")}
      ${btn("Verify My Email →", verifyUrl)}
      ${para(`If the button does not work, copy this link into your browser:<br/><span style="word-break:break-all;color:#13B8A6;">${esc(verifyUrl)}</span>`)}
      ${divider()}
      ${para("<em style='color:#94A3B8;font-size:13px;'>This verification link expires in 24 hours. If you did not create an account, you can safely ignore this email.</em>")}
    `, `Welcome to ${APP_NAME} — Verify Your Email`),
  };
};

'@

$updated[$files[0]] = Replace-Once `
    $updated[$files[0]] `
    '(?m)^// STAGE 5B: owner governance emails\.' `
    ($builder + '// STAGE 5B: owner governance emails.') `
    "Combined email builder insertion"

# ------------------------------------------------------------
# 2. Replace the registration verification payload.
# ------------------------------------------------------------

$payload = @'
const buildRegistrationVerificationPayload = async (user, verifyToken) => {
  const verifyUrl = `${process.env.FRONTEND_URL || "https://www.kayad.space"}/verify-email?token=${encodeURIComponent(verifyToken)}`;
  return {
    userId: user.id,
    channel: "email",
    eventType: COMMUNICATION_EVENTS.EMAIL_VERIFICATION,
    templateCode: "account_verification_email",
    recipient: user.email,
    ...(await buildEmail("buildRegistrationEmail", {
      name: user.name,
      role: user.role,
      verifyUrl
    }, {
      subject: "Welcome to KAYARD KE — Verify Your Email",
      text: user.role === "dealer"
        ? `Welcome to KAYARD KE, ${user.name || "there"}. We have received your dealer application. Please verify your email. Email verification does not mean dealer approval; your business application must still be reviewed. We will notify you when a decision is made. Verification link: ${verifyUrl} (expires in 24 hours). If you did not create an account, ignore this email.`
        : `Welcome to KAYARD KE, ${user.name || "there"}. Your Personal Account lets you browse and buy vehicles and also sell privately from the same account. Verify your email to activate your account. Verification link: ${verifyUrl} (expires in 24 hours). If you did not create an account, ignore this email.`,
      html: user.role === "dealer"
        ? `<p>Welcome to KAYARD KE, ${escHtml(user.name || "there")}.</p><p>We have received your dealer application. Please verify your email. Email verification does not mean dealer approval; your business application must still be reviewed. We will notify you when a decision is made.</p><p><a href="${escHtml(verifyUrl)}">Verify my email</a></p><p>This link expires in 24 hours. If you did not create an account, ignore this email.</p>`
        : `<p>Welcome to KAYARD KE, ${escHtml(user.name || "there")}.</p><p>Your Personal Account lets you browse and buy vehicles and also sell privately from the same account. Verify your email to activate your account.</p><p><a href="${escHtml(verifyUrl)}">Verify my email</a></p><p>This link expires in 24 hours. If you did not create an account, ignore this email.</p>`,
    })),
    metadata: { verification: true },
    idempotencyKey: `registration-verification:${user.id}`,
  };
};
'@

$updated[$files[1]] = Replace-Once `
    $updated[$files[1]] `
    '(?m)^const buildRegistrationVerificationPayload = async \(user, verifyToken\) => \{.*?^\};' `
    $payload `
    "Registration payload replacement"

# ------------------------------------------------------------
# 3. Remove only the separate welcome-email dispatch.
# Keep verification, dealer notification and referral logic.
# ------------------------------------------------------------

$welcomePattern = '\r?\n[ \t]*void deliver\(\{\s*userId: user\.id,\s*channel: "email",\s*eventType: COMMUNICATION_EVENTS\.REGISTRATION,.*?logError\("Welcome email dispatch failed", e, \{ userId: user\.id, event: "registration\.completed" \}\);\s*\}\);'

$updated[$files[1]] = Replace-Once `
    $updated[$files[1]] `
    $welcomePattern `
    '' `
    "Separate welcome email dispatch removal"

# ------------------------------------------------------------

# 4. Update the registration contract test.
# Target the separate welcome-dispatch assertion specifically.

$newAssertions = @'
    expect(register.match(/void deliver\(verificationPayload\)/g) || []).toHaveLength(1);
    expect(register).not.toMatch(/COMMUNICATION_EVENTS\.REGISTRATION/);
    expect(register).not.toMatch(/account_welcome_email/);
'@.TrimEnd()

$updated[$files[2]] = Replace-Once `
    $updated[$files[2]] `
    '(?m)^[ \t]*expect\(register\)\.toMatch\(/void deliver.*COMMUNICATION_EVENTS.*REGISTRATION.*\);[ \t]*$' `
    $newAssertions `
    "Registration contract assertion replacement"

# ------------------------------------------------------------
# 5. Add combined email regression tests.
# ------------------------------------------------------------

$newTests = @'
  test("combined registration email welcomes a Personal Account and includes verification", async () => {
    const m = await load();
    const verifyUrl = "https://app.example.test/verify-email?token=registration-token";
    const out = m.buildRegistrationEmail({ name: "Amina", role: "user", verifyUrl });

    expect(out.subject).toMatch(/Welcome.*Verify/i);
    expect(out.text).toMatch(/Personal Account/);
    expect(out.text).toMatch(/browse and buy vehicles and also sell privately/i);
    expect(out.text).toContain(verifyUrl);
    expect(out.text).toMatch(/expires in 24 hours/i);
    expect(out.html).toContain(`href="${verifyUrl}"`);
  });

  test("combined dealer registration email distinguishes verification from approval and escapes names", async () => {
    const m = await load();
    const verifyUrl = "https://app.example.test/verify-email?token=dealer-token";
    const evil = `<img src=x onerror=alert(1)>`;
    const out = m.buildRegistrationEmail({ name: evil, role: "dealer", verifyUrl });

    expect(out.text).toMatch(/dealer application/i);
    expect(out.text).toMatch(/does not mean dealer approval/i);
    expect(out.html).toContain(`href="${verifyUrl}"`);
    expect(out.html).not.toContain("<img src=x");
    expect(out.html).toContain("&lt;img");
  });

'@

$updated[$files[3]] = Replace-Once `
    $updated[$files[3]] `
    '(?m)^  test\("verification \+ reset emails carry the link' `
    ($newTests + '  test("verification + reset emails carry the link') `
    "Combined email regression tests insertion"

# ------------------------------------------------------------
# 6. Final safety checks before writing any files.
# ------------------------------------------------------------

$controller = $updated[$files[1]]

$verificationDispatches = [regex]::Matches(
    $controller,
    'void deliver\(verificationPayload\)'
)

if ($verificationDispatches.Count -ne 1) {
    throw "Safety check failed: expected exactly one verification dispatch."
}

if ($controller -match 'COMMUNICATION_EVENTS\.REGISTRATION|account_welcome_email') {
    throw "Safety check failed: separate welcome dispatch still exists in registration controller."
}

if ($updated[$files[0]] -notmatch 'export const buildRegistrationEmail') {
    throw "Safety check failed: combined email builder is missing."
}

Write-Host "All source checks passed. Creating backups..." -ForegroundColor Cyan

# ------------------------------------------------------------
# 7. Back up the original files.
# ------------------------------------------------------------

$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$backupRoot = Join-Path $root "backups/registration-email-combined-$stamp"

foreach ($file in $files) {
    $backupPath = Join-Path $backupRoot $file
    New-Item -ItemType Directory -Force -Path (Split-Path $backupPath) | Out-Null

    Copy-Item `
        -LiteralPath (Join-Path $root $file) `
        -Destination $backupPath
}

# ------------------------------------------------------------
# 8. Write changes, test, and automatically roll back on failure.
# ------------------------------------------------------------

$written = @()
$encoding = New-Object System.Text.UTF8Encoding($false)

try {
    foreach ($file in $files) {
        [System.IO.File]::WriteAllText(
            (Join-Path $root $file),
            $updated[$file],
            $encoding
        )

        $written += $file
    }

    Write-Host "Running focused registration email tests..." -ForegroundColor Cyan

    & npm test --
        backend/tests/validation/registrationContract.test.js `
        backend/tests/regression/onboardingEmailWorkflow.test.js `
        backend/tests/regression/stage5RegistrationAndLifecycle.test.js `
        backend/tests/regression/stage5aEmailVerificationGate.test.js

    if ($LASTEXITCODE -ne 0) {
        throw "Focused regression tests failed. Exit code: $LASTEXITCODE"
    }

    Write-Host "Running Git whitespace validation..." -ForegroundColor Cyan

    & git diff --check

    if ($LASTEXITCODE -ne 0) {
        throw "git diff --check failed."
    }

    Write-Host ""
    Write-Host "SUCCESS: Combined registration email changes applied." -ForegroundColor Green
    Write-Host "Focused tests passed."
    Write-Host "Original files backed up at:"
    Write-Host $backupRoot

    & git diff --stat -- $files
}
catch {
    Write-Host ""
    Write-Host "ERROR: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host "Restoring original files from backup..." -ForegroundColor Yellow

    foreach ($file in $written) {
        Copy-Item `
            -LiteralPath (Join-Path $backupRoot $file) `
            -Destination (Join-Path $root $file) `
            -Force
    }

    Write-Host "Rollback completed. Backup retained at:" -ForegroundColor Yellow
    Write-Host $backupRoot

    throw
}
