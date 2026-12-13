# Access control — backend

| Actor | Existing app/RLS intent | Sensor ingest |
|---|---|---|
| Administrator (`admin`) | Manage users, settings, and operational records according to `01_profiles_and_access.sql` | No direct table access; ingest through the Edge Function token only if running the bridge |
| Supervisor (`supervisor`) | Operational management according to the current SQL script | No direct table access; ingest through the Edge Function token only if running the bridge |
| Technician (`technician`) | Read operational data, report incidents/comments; current obstacle write policy is more restrictive and needs reconciliation | No direct table access; ingest through the Edge Function token only if running the bridge |
| Anonymous/browser role | No access to new measurement/detection tables | Rejected |
| Edge Function service role | Server-side persistence only | Allowed; key is not shipped to the client |

The ingestion endpoint uses a separate `EXCEPTIONOPS_SENSOR_INGEST_TOKEN`; it is not a Supabase role and does not grant a browser session. The function accepts hardware source only. Rotate the token if exposed. Keep RLS enabled and do not grant `anon` or `authenticated` on the `eo_` tables.

Incident assignment visibility is prepared locally in `202612050004_assignment_read_scope.sql`: it enables RLS, preserves admin/supervisor management, and lets an active technician read only rows assigned to their own profile UUID. A deactivated profile resolves to `inactive`, so an older JWT alone does not retain access. The migration replaces only the known `assignments_read` policy and leaves `assignments_manage` unchanged. Its QA check also detects other authenticated/anonymous SELECT policies that could widen access. It is not deployed.

The existing app RLS script is not verified against the live database. PostgreSQL permissive policies combine with OR, so older broader policies may weaken these intentions. Audit all actual table grants and policies before deploying the existing profile/access script.
