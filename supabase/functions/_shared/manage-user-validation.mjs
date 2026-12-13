const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ROLES = new Set(['admin', 'supervisor', 'technician']);
const ACTIONS = new Set(['confirm', 'edit', 'delete']);

function invalid(code) {
  return Object.assign(new TypeError(code), { code });
}

export function validateManageUserRequest(input, actorId) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw invalid('invalid_body');
  if (!ACTIONS.has(input.action)) throw invalid('unsupported_action');
  if (typeof input.userId !== 'string' || !UUID_RE.test(input.userId)) throw invalid('invalid_user_id');

  const action = input.action;
  const userId = input.userId;
  if (userId === actorId && (action === 'delete' || action === 'confirm')) throw invalid('cannot_change_own_account');

  if (action === 'confirm') {
    if (!ROLES.has(input.role)) throw invalid('invalid_role');
    return { action, userId, role: input.role };
  }

  if (action === 'edit') {
    if (!ROLES.has(input.role)) throw invalid('invalid_role');
    if (typeof input.isActive !== 'boolean') throw invalid('invalid_active_state');
    if (typeof input.fullName !== 'string' || input.fullName.trim().length < 2 || input.fullName.trim().length > 120) {
      throw invalid('invalid_full_name');
    }
    if (userId === actorId && (input.role !== 'admin' || !input.isActive)) throw invalid('cannot_revoke_own_admin_access');
    return { action, userId, role: input.role, isActive: input.isActive, fullName: input.fullName.trim() };
  }

  return { action, userId };
}

export function wouldRemoveLastActiveAdmin(profile, action, activeAdminCount, edit = {}) {
  if (!profile || profile.role !== 'admin' || profile.is_active !== true) return false;
  const removesAccess = action === 'delete'
    || (action === 'edit' && (edit.role !== 'admin' || edit.isActive !== true));
  return removesAccess && Number.isInteger(activeAdminCount) && activeAdminCount <= 1;
}
