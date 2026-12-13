import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertIdentifier,
  assertQueryLimit,
  normalizeEmail,
  prepareRecord,
  prepareRegistration,
  toBackendError,
} from '../../src/app/backend-contract.mjs';

test('normaliza correo de usuario y preserva acentos/nombre en otros campos', () => {
  assert.equal(normalizeEmail('  Operadora+Rover@EXAMPLE.COM  '), 'operadora+rover@example.com');
});

for (const invalid of [undefined, null, 42, '', '   ', 'sin-arroba', 'a@b', 'a b@dominio.com', '@dominio.com', 'a@.com', `${'a'.repeat(250)}@x.com`]) {
  test(`rechaza email inválido: ${String(invalid).slice(0, 24)}`, () => {
    assert.throws(() => normalizeEmail(invalid), /correo electrónico válido/i);
  });
}

test('prepara el registro con email y nombre normalizados', () => {
  assert.deepEqual(prepareRegistration({ name: '  Ana Rover  ', email: ' Ana@Example.com ', password: 'Rover#2026' }), {
    fullName: 'Ana Rover', email: 'ana@example.com', password: 'Rover#2026',
  });
});

for (const [name, input, expected] of [
  ['nombre ausente', { email: 'ana@example.com', password: 'Rover#2026' }, /nombre/i],
  ['nombre corto', { name: 'A', email: 'ana@example.com', password: 'Rover#2026' }, /nombre/i],
  ['nombre muy largo', { name: 'A'.repeat(121), email: 'ana@example.com', password: 'Rover#2026' }, /nombre/i],
  ['email incorrecto', { name: 'Ana Rover', email: 'invalid', password: 'Rover#2026' }, /correo/i],
  ['password ausente', { name: 'Ana Rover', email: 'ana@example.com' }, /contraseña/i],
  ['password corta', { name: 'Ana Rover', email: 'ana@example.com', password: '1234567' }, /8 caracteres/i],
]) {
  test(`rechaza registro: ${name}`, () => assert.throws(() => prepareRegistration(input), expected));
}

for (const [label, value] of [
  ['tabla con punto', 'public.robots'], ['columna con punto', 'id;drop'], ['vacío', ''], ['con espacio', 'robot id'], ['prefijo numérico', '1robot'], ['más de 63 caracteres', `a${'b'.repeat(63)}`],
]) {
  test(`rechaza identificador inseguro (${label})`, () => assert.throws(() => assertIdentifier(value), /identificador/i));
}

test('acepta nombres de tablas/columnas internas del proyecto', () => {
  assert.equal(assertIdentifier('obstacle_status_history'), 'obstacle_status_history');
  assert.equal(assertIdentifier('event_id', 'columna'), 'event_id');
});

for (const invalid of [0, -1, 1.2, 1001, NaN, Infinity, '100']) {
  test(`rechaza límite de consulta: ${String(invalid)}`, () => assert.throws(() => assertQueryLimit(invalid), /entre 1 y 1000/i));
}

test('acepta límites de consulta al borde', () => {
  assert.equal(assertQueryLimit(1), 1);
  assert.equal(assertQueryLimit(1000), 1000);
});

const validRecords = [
  ['robots', { id: 'AMR-101', model: 'Rover X', function: 'Picking', status: 'Online', health: 100, is_active: true }],
  ['incidents', { robot_id: 'AMR-101', title: 'Sensor de proximidad', description: 'Lectura intermitente', priority: 'High', status: 'Active' }],
  ['obstacles', { robot_id: 'AMR-101', description: 'Caja en el pasillo' }],
  ['obstacle_categories', { name: 'Pasillo bloqueado' }],
  ['incident_comments', { incident_id: 'inc-1', author_user_id: 'user-1', comment: 'Inspección iniciada' }],
  ['incident_assignments', { incident_id: 'inc-1', assigned_to_username: 'tech-1', assigned_by_user_id: 'user-1' }],
  ['robot_status_history', { robot_id: 'AMR-101', previous_status: 'Offline', new_status: 'Online', changed_by_user_id: 'user-1' }],
  ['obstacle_status_history', { obstacle_id: 'obs-1', previous_status: 'Detected', new_status: 'Resolved', changed_by_user_id: 'user-1' }],
  ['audit_logs', { actor_user_id: 'user-1', action: 'create', resource_type: 'robot', outcome: 'success' }],
  ['system_settings', { key: 'alert_distance_cm', value: '80' }],
];

for (const [table, payload] of validRecords) {
  test(`valida inserción mínima para ${table}`, () => assert.deepEqual(prepareRecord(table, payload), payload));
}

for (const [table, payload] of validRecords) {
  const fields = table === 'robots' ? ['id','model','function','status']
    : table === 'incidents' ? ['robot_id','title','description','priority','status']
      : table === 'obstacles' ? ['robot_id','description']
        : table === 'obstacle_categories' ? ['name']
          : table === 'incident_comments' ? ['incident_id','author_user_id','comment']
            : table === 'incident_assignments' ? ['incident_id','assigned_to_username','assigned_by_user_id']
              : table === 'robot_status_history' ? ['robot_id','previous_status','new_status','changed_by_user_id']
                : table === 'obstacle_status_history' ? ['obstacle_id','previous_status','new_status','changed_by_user_id']
                  : table === 'audit_logs' ? ['actor_user_id','action','resource_type','outcome'] : ['key','value'];
  for (const field of fields) {
    test(`rechaza ${table} sin ${field}`, () => {
      const broken = { ...payload };
      delete broken[field];
      broken.__test_marker = 'sentinel';
      assert.throws(() => prepareRecord(table, broken), new RegExp(field));
    });
  }
}

test('prepara update parcial y omite undefined sin mutar el objeto original', () => {
  const input = { status: 'Resolved', updated_at: undefined };
  assert.deepEqual(prepareRecord('incidents', input, 'update'), { status: 'Resolved' });
  assert.equal(input.status, 'Resolved');
  assert.ok('updated_at' in input);
});

test('rechaza update vacío y formas que no son objetos simples', () => {
  assert.throws(() => prepareRecord('robots', {} , 'update'), /no contiene campos/i);
  assert.throws(() => prepareRecord('robots', []), /objeto simple/i);
  assert.throws(() => prepareRecord('robots', null), /objeto simple/i);
  assert.throws(() => prepareRecord('robots', new Date()), /objeto simple/i);
});

test('valida integridad de campos numéricos y booleanos de robot', () => {
  for (const health of [-1, 101, NaN, Infinity, '90']) {
    assert.throws(() => prepareRecord('robots', { id: 'R1', model: 'X', function: 'Y', status: 'Online', health }), /salud del robot/i);
  }
  assert.throws(() => prepareRecord('robots', { id: 'R1', model: 'X', function: 'Y', status: 'Online', is_active: 1 }), /booleano/i);
});

test('rechaza datos de texto en blanco en entidades operativas', () => {
  assert.throws(() => prepareRecord('robots', { id: ' ', model: 'X', function: 'Y', status: 'Online' }), /campo id/i);
  assert.throws(() => prepareRecord('incidents', { robot_id: 'R1', title: ' ', description: 'desc', priority: 'High', status: 'Active' }), /campo title/i);
});

test('rechaza registros demasiado grandes y estructuras circulares', () => {
  assert.throws(() => prepareRecord('system_settings', { key: 'k', value: 'x'.repeat(1_048_577) }), /1 MiB/i);
  const circular = { key: 'x', value: 'y' };
  circular.self = circular;
  assert.throws(() => prepareRecord('system_settings', circular), /serializar/i);
});

for (const [code, message] of [
  ['42501', /RLS/i], ['23505', /únicos/i], ['23503', /relacionado/i], ['23502', /obligatorio/i],
  ['22P02', /formato/i], ['42703', /columna esperada/i], ['PGRST116', /único registro/i],
]) {
  test(`traduce error Supabase ${code} en mensaje accionable`, () => {
    const result = toBackendError({ code, message: 'raw database message' });
    assert.match(result.message, message);
    assert.equal(result.code, code);
  });
}

test('no confunde una restricción del reporte con la protección del último administrador', () => {
  const error = toBackendError({ code: '23514', message: 'new row violates check constraint "ck_obstacles_source"' });
  assert.match(error.message, /restricción de integridad/i);
  assert.match(error.message, /ck_obstacles_source/);
  assert.doesNotMatch(error.message, /administrador/i);
});

test('identifica la protección del último administrador solo cuando el error la señala', () => {
  const error = toBackendError({ code: '23514', message: 'No se puede eliminar al último administrador activo.' });
  assert.match(error.message, /conservar al menos un administrador activo/i);
});

test('conserva el mensaje de errores no clasificados y errores ya normalizados', () => {
  const raw = new Error('fallo de red');
  assert.equal(toBackendError(raw), raw);
  assert.match(toBackendError({ code: 'OTHER', message: 'error de proveedor' }).message, /error de proveedor/);
});
