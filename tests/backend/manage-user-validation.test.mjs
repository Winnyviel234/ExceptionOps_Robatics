import test from 'node:test';
import assert from 'node:assert/strict';
import { validateManageUserRequest, wouldRemoveLastActiveAdmin } from '../../supabase/functions/_shared/manage-user-validation.mjs';

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';

test('normaliza una solicitud válida de edición y recorta el nombre', () => {
  assert.deepEqual(validateManageUserRequest({
    action: 'edit', userId: USER_ID, role: 'technician', isActive: true, fullName: '  Operador  ', extra: 'ignored',
  }, ADMIN_ID), {
    action: 'edit', userId: USER_ID, role: 'technician', isActive: true, fullName: 'Operador',
  });
});

for (const body of [null, [], 'delete', {}]) {
  test(`rechaza cuerpo mal formado (${String(body)})`, () => {
    assert.throws(() => validateManageUserRequest(body, ADMIN_ID));
  });
}

for (const [label, body, code] of [
  ['acción no permitida', { action: 'reset', userId: USER_ID }, 'unsupported_action'],
  ['UUID inválido', { action: 'delete', userId: 'no-es-uuid' }, 'invalid_user_id'],
  ['confirmación sin rol permitido', { action: 'confirm', userId: USER_ID, role: 'owner' }, 'invalid_role'],
  ['edición sin estado booleano', { action: 'edit', userId: USER_ID, role: 'admin', isActive: 'yes', fullName: 'Tester' }, 'invalid_active_state'],
  ['edición con nombre corto', { action: 'edit', userId: USER_ID, role: 'admin', isActive: true, fullName: 'X' }, 'invalid_full_name'],
  ['edición de nombre excesivo', { action: 'edit', userId: USER_ID, role: 'admin', isActive: true, fullName: 'X'.repeat(121) }, 'invalid_full_name'],
]) {
  test(`rechaza ${label}`, () => {
    assert.throws(() => validateManageUserRequest(body, ADMIN_ID), error => error.code === code);
  });
}

test('impide borrar o confirmar la propia cuenta', () => {
  for (const action of ['delete', 'confirm']) {
    assert.throws(() => validateManageUserRequest({ action, userId: ADMIN_ID, role: 'admin' }, ADMIN_ID), error => error.code === 'cannot_change_own_account');
  }
});

test('impide degradar o desactivar la propia cuenta de admin', () => {
  assert.throws(() => validateManageUserRequest({ action: 'edit', userId: ADMIN_ID, role: 'technician', isActive: true, fullName: 'Admin Test' }, ADMIN_ID), error => error.code === 'cannot_revoke_own_admin_access');
  assert.throws(() => validateManageUserRequest({ action: 'edit', userId: ADMIN_ID, role: 'admin', isActive: false, fullName: 'Admin Test' }, ADMIN_ID), error => error.code === 'cannot_revoke_own_admin_access');
});

test('permite eliminar o degradar admins cuando permanece otro admin activo', () => {
  const target = { role: 'admin', is_active: true };
  assert.equal(wouldRemoveLastActiveAdmin(target, 'delete', 2), false);
  assert.equal(wouldRemoveLastActiveAdmin(target, 'edit', 2, { role: 'technician', isActive: true }), false);
});

test('bloquea borrar, desactivar o degradar el último admin activo', () => {
  const target = { role: 'admin', is_active: true };
  assert.equal(wouldRemoveLastActiveAdmin(target, 'delete', 1), true);
  assert.equal(wouldRemoveLastActiveAdmin(target, 'edit', 1, { role: 'technician', isActive: true }), true);
  assert.equal(wouldRemoveLastActiveAdmin(target, 'edit', 1, { role: 'admin', isActive: false }), true);
  assert.equal(wouldRemoveLastActiveAdmin({ role: 'admin', is_active: false }, 'delete', 0), false);
});
