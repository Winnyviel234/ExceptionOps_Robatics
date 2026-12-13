# Backend verification and remaining setup

## Remote status (2026-12-02)

Project: `exceptionops-dev` (`jxjvymcyqycnsjrmcpvb`). The project was reported by the Supabase CLI as the `production` target.

- The four base migrations `202611230001`, `202611270001`, `202611290001`, and `202611290002` were already synchronized.
- The CLI then reported successful application of `202612010001_profile_admin_integrity.sql` and `202612020001_mobile_scanner_pairing.sql`.
- `manage-user` is active. `mobile-scanner-pairing` was deployed successfully. `ingest-sensor-data` remains intentionally paused until the scanner/hardware workflow is ready.
- The public scanner function returned HTTP 200 to `OPTIONS` and HTTP 401 to an unauthenticated `create` request. This confirms that the deployed handler is reachable, has its required server configuration, and rejects unauthenticated pairing creation. It does not replace a signed-in laptop-to-phone pairing test.

## Implemented and locally verified

- Angular + Ionic frontend uses Supabase Auth and PostgREST with the publishable key only; `service_role` is not included in the frontend.
- Admin user actions use `manage-user` and the secure `admin_confirm_profile_access` / `admin_edit_profile_access` RPCs.
- `202612010001_profile_admin_integrity.sql` snapshots identity data, migrates the eight legacy user FKs to `profiles`, and protects the final active admin with a transaction lock. Its preflight aborts if legacy users, orphaned references, or inconsistent snapshots are found. It does not drop tables or rows.
- `202612020001_mobile_scanner_pairing.sql` adds isolated pairing/rate-limit tables and RPCs. It does not modify sensor or obstacle tables.
- Mobile scanner pairing uses a one-time six-digit code, server-side expiry/rate limits, PeerJS data channel, and the existing reporting flow.
- The signup and password recovery email templates and branded logo exist under `supabase/templates/` and `src/assets/`.
- Production Angular build completed successfully. The initial bundle is 1.12 MB (estimated transfer 262.50 KB). `npx cap sync android` completed.
- The offline backend test suite last passed 113/113 tests; scanner JavaScript syntax passed `node --check`.

## Remaining owner/device-dependent verification

1. **Scanner end to end:** needs an active signed-in account, at least one registered robot, and the app served over HTTPS on a URL reachable from both devices. Test code creation, phone claim, connection, and incident reporting from the phone. A camera prompt must be accepted on the phone.
2. **Live CRUD:** use a dedicated confirmed test account and test robot, preferably in a non-production Supabase project. Do not use or change the administrator account or production records for test CRUD.
3. **Real email delivery:** choose and configure an SMTP provider in Supabase Authentication settings; set sender name to `ExceptionOps Robotics`, install the `confirm-signup.html` and `recovery.html` templates, and configure the app URL/redirect allow-list. Do not put SMTP credentials in Angular or chat.
4. **Passkeys:** enable passkeys in Supabase Auth and set the final HTTPS origin/RP ID. The production domain has not yet been selected; do not register production passkeys before it is final.
5. **Android debug APK:** Capacitor sync succeeded, but this environment's sandbox blocked Gradle's local daemon connection, so a fresh APK was not verified. The pre-existing APK predates the current frontend build. From the project directory in a normal local PowerShell session, run `.\android\gradlew.bat -p android assembleDebug`; output is `android\app\build\outputs\apk\debug\app-debug.apk`.

No administrator credentials were changed. No test account, robot, or operational row was created as part of these checks.
