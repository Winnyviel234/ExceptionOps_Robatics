import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { selectableTechnicians } from '../../src/app/assignment-directory.mjs';

const root = new URL('../../', import.meta.url);
const migration = readFileSync(new URL('supabase/migrations/202612050003_supervisor_technician_directory.sql', root), 'utf8');
const assignmentReadMigration = readFileSync(new URL('supabase/migrations/202612050004_assignment_read_scope.sql', root), 'utf8');
const roleMigration = readFileSync(new URL('supabase/migrations/202611290001_user_registration_access.sql', root), 'utf8');
const component = readFileSync(new URL('src/app/app.component.ts', root), 'utf8');
const dataService = readFileSync(new URL('src/app/data.service.ts', root), 'utf8');

test('admin obtiene técnicos activos de sus perfiles ya autorizados', () => {
  const profiles = [
    { id: 'a', role: 'technician', is_active: true, full_name: 'Luis' },
    { id: 'b', role: 'technician', is_active: false, full_name: 'Ana' },
    { id: 'c', role: 'supervisor', is_active: true, full_name: 'Eva' },
  ];
  assert.deepEqual(selectableTechnicians('admin', profiles, []).map(x => x.id), ['a']);
});

test('supervisor usa el directorio limitado y no hereda perfiles privados', () => {
  const ownProfiles = [{ id: 'supervisor', role: 'supervisor', is_active: true }];
  const directory = [
    { id: 'b', role: 'technician', is_active: true, full_name: 'Noel' },
    { id: 'a', role: 'technician', is_active: true, full_name: 'Carlos' },
    { id: 'c', role: 'technician', is_active: false, full_name: 'Pausa' },
  ];
  assert.deepEqual(selectableTechnicians('supervisor', ownProfiles, directory).map(x => x.id), ['a', 'b']);
  assert.deepEqual(selectableTechnicians('technician', directory, []), []);
});

test('RPC SQL solo expone técnicos activos a admin/supervisor y no altera tablas', () => {
  assert.match(migration, /returns table \(id uuid, full_name text, email text, role text, is_active boolean\)/i);
  assert.match(migration, /security definer\s+set search_path = ''/i);
  assert.match(migration, /current_exceptionops_role\(\) in \('admin', 'supervisor'\)/i);
  assert.match(migration, /p\.role = 'technician'\s+and p\.is_active = true/i);
  assert.match(migration, /revoke all on function public\.list_assignable_technicians\(\) from public, anon/i);
  assert.match(migration, /grant execute on function public\.list_assignable_technicians\(\) to authenticated/i);
  assert.doesNotMatch(migration, /\b(drop table|drop column|delete from|truncate)\b/i);
});

test('solo supervisores consultan el directorio RPC; el error de esquema se explica', () => {
  assert.match(component, /this\.currentRole === 'supervisor' \? this\.data\.listAssignableTechnicians\(\)/);
  assert.match(component, /this\.currentRole === 'admin' \? this\.data\.rows\('profiles'\)/);
  assert.match(dataService, /No se cargaron los técnicos para asignar:[^']*202612050003_supervisor_technician_directory\.sql/);
});

test('RLS limita las asignaciones del técnico al propio UUID y conserva gestión admin/supervisor', () => {
  assert.match(assignmentReadMigration, /alter table public\.incident_assignments enable row level security/i);
  assert.match(assignmentReadMigration, /drop policy if exists assignments_read on public\.incident_assignments/i);
  assert.match(assignmentReadMigration, /current_exceptionops_role\(\) in \('admin', 'supervisor'\)/i);
  assert.match(assignmentReadMigration, /current_exceptionops_role\(\) = 'technician'\s+and assigned_to_user_id = \(select auth\.uid\(\)\)/i);
  assert.match(roleMigration, /p\.is_active = true\), 'inactive'\)/i);
  assert.match(assignmentReadMigration, /assigned_to_user_id = \(select auth\.uid\(\)\)/i);
  assert.doesNotMatch(assignmentReadMigration, /drop policy if exists assignments_manage|create policy assignments_manage/i);
  assert.doesNotMatch(assignmentReadMigration, /\b(delete from|truncate|drop table|drop column)\b/i);
});

test('el polling de asignaciones se pausa en segundo plano y refresca al volver', () => {
  assert.match(component, /if \(!document\.hidden && this\.loggedIn && this\.currentUserId && !this\.loading\) void this\.refreshAssignedIncidents\(true\)/);
  assert.match(component, /document\.addEventListener\('visibilitychange', this\.assignmentVisibilityListener\)/);
  assert.match(component, /document\.removeEventListener\('visibilitychange', this\.assignmentVisibilityListener\)/);
  assert.match(component, /private readonly assignmentVisibilityListener = \(\) => \{\s*if \(!document\.hidden && this\.loggedIn && this\.currentUserId && !this\.loading\)/);
});

