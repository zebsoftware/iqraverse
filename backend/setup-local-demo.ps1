# Local demo setup. Run in backend/ on a fresh demo/nsct-local clone.
$ErrorActionPreference = 'Stop'
function Run-Native {
 param([string]$Exe, [string[]]$Arguments)
 & $Exe @Arguments
 if ($LASTEXITCODE -ne 0) { throw "$Exe failed with exit code $LASTEXITCODE" }
}
if ((git branch --show-current) -ne 'demo/nsct-local') { throw 'Switch to the dedicated demo branch first.' }
if (!(Test-Path 'prisma/seed-local-demo.mjs') -or (Test-Path '.env')) { throw 'Use a fresh backend clone without an existing .env.' }
git check-ignore --quiet .env
if ($LASTEXITCODE -ne 0) { throw '.env is not ignored by Git; stop.' }
Run-Native docker @('info','--format','{{.ServerVersion}}')
$existing = docker ps -a --filter 'name=^/iqraverse-nsct-demo$' --format '{{.Names}}'
if ($LASTEXITCODE -ne 0 -or $existing) { throw 'Demo container already exists. Do not overwrite it.' }
$dbPassword = node -e "console.log(require('node:crypto').randomBytes(24).toString('hex'))"
if ($LASTEXITCODE -ne 0 -or $dbPassword -notmatch '^[a-f0-9]{48}$') { throw 'Could not generate database password' }
$jwt = node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
if ($LASTEXITCODE -ne 0 -or $jwt -notmatch '^[a-f0-9]{64}$') { throw 'Could not generate JWT secret' }
$demoPassword = node -e "console.log(require('node:crypto').randomBytes(16).toString('hex'))"
if ($LASTEXITCODE -ne 0 -or $demoPassword -notmatch '^[a-f0-9]{32}$') { throw 'Could not generate student password' }
$env:POSTGRES_PASSWORD = $dbPassword
try {
 Run-Native docker @('run','-d','--name','iqraverse-nsct-demo','-e','POSTGRES_USER=iqraverse','-e','POSTGRES_PASSWORD','-e','POSTGRES_DB=iqraverse_demo','-p','127.0.0.1:55432:5432','postgres:17')
} finally { Remove-Item Env:POSTGRES_PASSWORD -ErrorAction SilentlyContinue }
$settings = @(
 'NODE_ENV=development',
 'IQRAVERSE_DEMO=1',
 'PORT=3001',
 "DATABASE_URL=postgresql://iqraverse:${dbPassword}@127.0.0.1:55432/iqraverse_demo",
 "JWT_ACCESS_SECRET=$jwt",
 'AUTH_LOCAL_HTTP=1',
 'AUTH_LOCAL_NATIVE=1',
 'AUTH_WEB_ORIGIN=http://localhost:3000',
 "IQRAVERSE_DEMO_PASSWORD=$demoPassword"
)
# Remove inherited settings that would override the new local .env (e.g. a Railway URL).
foreach ($line in $settings) { Remove-Item ("Env:" + ($line.Split('=')[0])) -ErrorAction SilentlyContinue }
[IO.File]::WriteAllLines((Join-Path (Get-Location) '.env'), $settings, [Text.UTF8Encoding]::new($false))
$ready = $false
for ($i=0; $i -lt 30; $i++) {
 docker exec iqraverse-nsct-demo pg_isready -U iqraverse -d iqraverse_demo | Out-Null
 if ($LASTEXITCODE -eq 0) { $ready = $true; break }
 Start-Sleep -Seconds 2
}
if (!$ready) { throw 'Demo PostgreSQL did not become ready.' }
Run-Native npm.cmd @('ci')
Run-Native npx.cmd @('prisma','validate')
Run-Native npx.cmd @('prisma','generate')
Run-Native npx.cmd @('prisma','migrate','deploy')
Run-Native npx.cmd @('prisma','migrate','status')
Run-Native node @('prisma/seed.mjs')
Run-Native node @('prisma/seed-nsct.mjs')
Run-Native node @('prisma/seed-local-demo.mjs','--confirm-local-demo')
Run-Native node @('--test','src/security/study-access.test.mjs')
Run-Native node @('src/attempts/nsct-mock-production-core.mjs','--self-test')
Run-Native node @('src/attempts/mock-transition.mjs','--self-test')
Write-Host 'Setup completed. Start with npm.cmd start, then run prisma/test-local-demo-http.mjs in another terminal.'
Write-Host 'Demo student email: student@example.invalid. Read its generated IQRAVERSE_DEMO_PASSWORD privately from backend/.env.'
