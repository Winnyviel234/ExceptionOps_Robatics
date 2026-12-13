const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const IDENTIFIER_RE = /^[a-z][a-z0-9_]{0,62}$/;
const REQUIRED_ON_INSERT = {
  robots: ['id', 'model', 'function', 'status'],
  // Evidence is optional for manually created incidents; scanner reports may attach a private photo.
  incidents: ['robot_id', 'title', 'description', 'priority', 'status'],
  obstacles: ['robot_id', 'description'],
  obstacle_categories: ['name'],
  incident_comments: ['incident_id', 'author_user_id', 'comment'],
  incident_assignments: ['incident_id', 'assigned_to_username', 'assigned_by_user_id'],
  robot_status_history: ['robot_id', 'previous_status', 'new_status', 'changed_by_user_id'],
  obstacle_status_history: ['obstacle_id', 'previous_status', 'new_status', 'changed_by_user_id'],
  audit_logs: ['actor_user_id', 'action', 'resource_type', 'outcome'],
  system_settings: ['key', 'value'],
};
const NON_EMPTY_TEXT_FIELDS = new Set([
  'id', 'model', 'function', 'status', 'robot_id', 'title', 'description', 'priority',
  'name', 'incident_id', 'author_user_id', 'author_username', 'comment', 'assigned_to_username',
  'assigned_to_user_id', 'assigned_by_user_id', 'previous_status', 'new_status',
  'changed_by_user_id', 'obstacle_id', 'actor_user_id', 'actor_username', 'action',
  'resource_type', 'outcome', 'key', 'value', 'classification', 'source', 'color_code', 'reason',
]);

export function normalizeEmail(value) {
  if (typeof value !== 'string') throw new TypeError('Escribe un correo electrónico válido.');
  const email = value.trim().toLowerCase();
  if (email.length < 6 || email.length > 254 || !EMAIL_RE.test(email)) {
    throw new TypeError('Escribe un correo electrónico válido.');
  }
  return email;
}

export function prepareRegistration(input) {
  if (!input || typeof input !== 'object') throw new TypeError('Los datos de registro no son válidos.');
  const fullName = typeof input.name === 'string' ? input.name.trim() : '';
  if (fullName.length < 2 || fullName.length > 120) {
    throw new TypeError('El nombre debe tener entre 2 y 120 caracteres.');
  }
  if (typeof input.password !== 'string' || input.password.length < 8) {
    throw new TypeError('La contraseña debe tener al menos 8 caracteres.');
  }
  return { email: normalizeEmail(input.email), fullName, password: input.password };
}

export function assertIdentifier(value, label = 'identificador') {
  if (typeof value !== 'string' || !IDENTIFIER_RE.test(value)) {
    throw new TypeError(`El ${label} no es válido.`);
  }
  return value;
}

export function assertQueryLimit(value) {
  if (!Number.isInteger(value) || value < 1 || value > 1000) {
    throw new RangeError('El límite de consulta debe ser un entero entre 1 y 1000.');
  }
  return value;
}

export function prepareRecord(table, payload, operation = 'insert') {
  assertIdentifier(table, 'nombre de tabla');
  if (operation !== 'insert' && operation !== 'update') throw new TypeError('Operación de datos no válida.');
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) || Object.getPrototypeOf(payload) !== Object.prototype) {
    throw new TypeError('El registro debe ser un objeto simple.');
  }
  const clean = Object.fromEntries(Object.entries(payload).filter(([, value]) => value !== undefined));
  if (!Object.keys(clean).length) throw new TypeError('El registro no contiene campos para guardar.');
  const required = operation === 'insert' ? REQUIRED_ON_INSERT[table] ?? [] : [];
  for (const field of required) {
    if (!(field in clean) || clean[field] === null || clean[field] === '') {
      throw new TypeError(`El campo ${field} es obligatorio para guardar en ${table}.`);
    }
  }
  for (const [field, value] of Object.entries(clean)) {
    if (NON_EMPTY_TEXT_FIELDS.has(field) && value !== null && (typeof value !== 'string' || !value.trim())) {
      throw new TypeError(`El campo ${field} debe contener texto.`);
    }
    if (table === 'robots' && field === 'health' && (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100)) {
      throw new TypeError('La salud del robot debe ser un número entre 0 y 100.');
    }
    if (table === 'robots' && field === 'is_active' && typeof value !== 'boolean') {
      throw new TypeError('El estado activo del robot debe ser booleano.');
    }
  }
  let serialized;
  try { serialized = JSON.stringify(clean); } catch { throw new TypeError('El registro no se puede serializar como JSON.'); }
  if (serialized === undefined || new TextEncoder().encode(serialized).byteLength > 1_048_576) {
    throw new RangeError('El registro supera el tamaño permitido de 1 MiB.');
  }
  return clean;
}

const ERROR_MESSAGES = {
  '42501': 'Supabase rechazó la operación por permisos o políticas RLS. Verifica el rol y las políticas de la tabla.',
  '23505': 'Ya existe un registro con esos datos únicos.',
  '23503': 'El registro relacionado no existe o todavía está siendo utilizado.',
  '23502': 'Falta un campo obligatorio para guardar el registro.',
  '22P02': 'Uno de los valores tiene un formato incompatible con la base de datos.',
  '42703': 'La base de datos no tiene una columna esperada por esta versión de la aplicación.',
  'PGRST116': 'No se encontró un único registro para completar la operación.',
};

export function toBackendError(error) {
  if (error instanceof Error && !('code' in error)) return error;
  const code = error && typeof error === 'object' ? error.code : undefined;
  const backendMessage = error && typeof error === 'object' && typeof error.message === 'string' ? error.message : '';
  const integrityContext = `${backendMessage} ${error && typeof error === 'object' ? error.details ?? '' : ''}`.toLowerCase();
  const isLastAdminProtection = /last active admin|last administrator|último administrador|ultimo administrador|protect_last_active_admin|protect_last_admin/.test(integrityContext);
  const message = code === '23514'
    ? isLastAdminProtection
      ? 'La operación se bloqueó para conservar al menos un administrador activo.'
      : `La operación incumple una restricción de integridad de la base de datos${backendMessage ? `: ${backendMessage}` : '.'}`
    : ERROR_MESSAGES[code] ?? (backendMessage
    ? backendMessage
    : 'No se pudo completar la operación en Supabase.');
  const normalized = new Error(message, { cause: error instanceof Error ? error : undefined });
  if (code) normalized.code = code;
  return normalized;
}
