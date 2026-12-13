export function selectableTechnicians(role, profiles, supervisorDirectory) {
  const candidates = role === 'admin'
    ? profiles
    : role === 'supervisor'
      ? supervisorDirectory
      : [];

  if (!Array.isArray(candidates)) return [];
  return candidates
    .filter(profile => profile?.role === 'technician' && profile?.is_active === true)
    .sort((a, b) => String(a.full_name || a.email || '').localeCompare(String(b.full_name || b.email || ''), 'es'));
}
