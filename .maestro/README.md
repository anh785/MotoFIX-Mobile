# MotoFIX Mobile — Maestro E2E Flows

## Prerequisite Check (Windows 11)
Maestro CLI requires macOS, Linux, or Windows WSL2 (Android SDK/ADB bridge). On native Windows 11 PowerShell without Maestro installed, automated execution is marked `BLOCKED`.

## Environment Variables (NEVER commit credentials)
Set these before running any flow:
- `MOTOFIX_TEST_EMAIL`
- `MOTOFIX_TEST_PASSWORD`

## Example Commands
```bash
maestro test -e MOTOFIX_TEST_EMAIL="$MOTOFIX_TEST_EMAIL" -e MOTOFIX_TEST_PASSWORD="$MOTOFIX_TEST_PASSWORD" .maestro/01-customer-login-home.yaml
```
