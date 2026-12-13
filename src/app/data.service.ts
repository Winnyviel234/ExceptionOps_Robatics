import { Injectable } from '@angular/core';
import { createClient, SupabaseClient, User } from '@supabase/supabase-js';
import { Capacitor } from '@capacitor/core';
import { environment } from '../environments/environment';
import { authRedirectUrl } from './auth-redirects.mjs';
import {
  assertIdentifier,
  assertQueryLimit,
  normalizeEmail,
  prepareRecord,
  prepareRegistration,
  toBackendError,
} from './backend-contract.mjs';

@Injectable({ providedIn: 'root' })
export class DataService {
  readonly client: SupabaseClient | null;

  constructor() {
    this.client = environment.supabaseUrl && environment.supabaseAnonKey
      ? createClient(environment.supabaseUrl, environment.supabaseAnonKey, {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
            experimental: { passkey: true },
          },
        })
      : null;
  }

  get configured(): boolean { return !!this.client; }

  get scannerClientConfig() {
    return { supabaseUrl: environment.supabaseUrl, supabaseAnonKey: environment.supabaseAnonKey };
  }

  async createMobileScannerPairing(robotId: string) {
    const { data, error } = await this.requireClient().functions.invoke('mobile-scanner-pairing', {
      body: { action: 'create', robotId },
    });
    if (error) throw toBackendError(error);
    return data as { ok: true; code: string; peerId: string; desktopToken: string; pairingId: string; expiresAt: string };
  }

  private requireClient(): SupabaseClient {
    if (!this.client) throw new Error('Supabase no está configurado. Completa SUPABASE_URL y SUPABASE_ANON_KEY.');
    return this.client;
  }

  async getUser(): Promise<User | null> {
    const { data, error } = await this.requireClient().auth.getUser();
    if (error) throw toBackendError(error);
    return data.user;
  }

  async signIn(email: string, password: string) {
    if (typeof password !== 'string' || !password) throw new TypeError('Escribe tu contraseña.');
    const { data, error } = await this.requireClient().auth.signInWithPassword({ email: normalizeEmail(email), password });
    if (error) throw toBackendError(error);
    return data.user;
  }

  async profileForUser(userId: string) {
    const { data, error } = await this.requireClient()
      .from('profiles')
      .select('id,email,full_name,role,is_active')
      .eq('id', userId)
      .maybeSingle();
    if (error) throw toBackendError(error);
    return data;
  }

  async manageUser(action: 'confirm' | 'edit' | 'delete', userId: string, values: { role?: string; isActive?: boolean; fullName?: string } = {}) {
    const client = this.requireClient();
    if (action === 'confirm') {
      const { error } = await client.rpc('admin_confirm_profile_access', {
        target_user_id: userId,
        new_role: values.role ?? 'technician',
      });
      if (!error) return { ok: true, action, emailConfirmed: true };
      if (this.isMissingRpc(error)) {
        throw new Error('No se confirmó la cuenta: falta aplicar la migración Supabase 202611290002_admin_user_actions.sql, que instala la RPC segura y confirma Auth junto con el perfil.');
      }
      throw toBackendError(error);
    }
    if (action === 'edit') {
      const { error } = await client.rpc('admin_edit_profile_access', {
        target_user_id: userId,
        new_role: values.role ?? 'technician',
        new_is_active: values.isActive ?? false,
        new_full_name: values.fullName ?? '',
      });
      if (!error) return { ok: true, action };
      if (this.isMissingRpc(error)) {
        throw new Error('No se guardaron los cambios: falta aplicar la migración Supabase 202611290002_admin_user_actions.sql, que instala la RPC segura de edición.');
      }
      throw toBackendError(error);
    }

    const { data, error } = await client.functions.invoke('manage-user', { body: { action, userId } });
    if (error) {
      let code = '';
      try { code = (await error.context?.json())?.error ?? ''; } catch { /* Keep the SDK error if there is no JSON response. */ }
      if (/Failed to send a request to the Edge Function/i.test(error.message ?? '')) {
        throw new Error('La eliminación requiere desplegar la función segura “manage-user” en Supabase. Confirmar y editar ya no dependen de esa función.');
      }
      const messages: Record<string, string> = {
        admin_only: 'Solo un administrador activo puede gestionar usuarios.',
        could_not_verify_admin: 'No se pudo verificar el permiso de administrador en Supabase.',
        could_not_confirm_profile: 'No se pudo confirmar el correo y habilitar el perfil de forma segura.',
        could_not_update_profile: 'No se pudieron guardar los cambios del usuario.',
        could_not_delete_auth_user: 'No se pudo eliminar la cuenta de Supabase Auth. Puede tener registros relacionados.',
        could_not_verify_admin_count: 'No se pudo comprobar cuántos administradores activos existen; no se eliminó la cuenta.',
        last_active_admin: 'La operación se bloqueó para conservar al menos un administrador activo.',
        audit_write_failed: 'No se eliminó la cuenta porque no se pudo registrar la auditoría.',
        delete_completed_audit_incomplete: 'La cuenta se eliminó, pero faltó guardar el registro final de auditoría. Revisa el historial antes de repetir la acción.',
        request_too_large: 'La solicitud es demasiado grande.',
        invalid_body: 'La solicitud no tiene un formato válido.',
        unsupported_action: 'La acción solicitada no está permitida.',
        invalid_user_id: 'El identificador del usuario no es válido.',
        invalid_role: 'El rol indicado no es válido.',
        invalid_active_state: 'El estado de acceso no es válido.',
        invalid_full_name: 'El nombre debe tener entre 2 y 120 caracteres.',
        user_not_found: 'No se encontró la cuenta de ese usuario en Supabase.',
        cannot_change_own_account: 'No puedes confirmar ni eliminar tu propia cuenta de administrador.',
        cannot_revoke_own_admin_access: 'No puedes quitar tu propio acceso de administrador.',
      };
      throw new Error(messages[code] ?? `No se pudo completar la acción de usuario${error.message ? `: ${error.message}` : '.'}`);
    }
    return data;
  }

  private isMissingRpc(error: { code?: string; message?: string }): boolean {
    return error.code === 'PGRST202' || /schema cache|could not find the function/i.test(error.message ?? '');
  }

  async signInWithPasskey() {
    const { data, error } = await this.requireClient().auth.signInWithPasskey();
    if (error) throw this.passkeyError(error);
    return data.user;
  }

  async registerPasskey() {
    const { data, error } = await this.requireClient().auth.registerPasskey();
    if (error) throw this.passkeyError(error);
    return data;
  }

  private passkeyError(error: any): Error {
    const code = String(error?.code ?? '');
    const message = String(error?.message ?? '');
    if (code === 'passkey_disabled' || /passkeys? (?:are )?disabled/i.test(message)) {
      return new Error('Las passkeys están desactivadas en Supabase. Activa Authentication → Passkeys y configura el dominio del proyecto para habilitar el registro y el acceso biométrico.');
    }
    return toBackendError(error);
  }

  async submitDemoRequest(email: string) {
    const normalizedEmail = normalizeEmail(email);
    const { error } = await this.requireClient().from('demo_requests').insert({ email: normalizedEmail });
    if (error) throw toBackendError(error);
  }

  async signUp(email: string, password: string, name: string) {
    const registration = prepareRegistration({ email, password, name });
    const emailRedirectTo = authRedirectUrl({
      native: Capacitor.isNativePlatform(),
      origin: typeof location === 'undefined' ? '' : location.origin,
      purpose: 'signup',
    });
    const { data, error } = await this.requireClient().auth.signUp({
      email: registration.email,
      password: registration.password,
      options: { data: { full_name: registration.fullName }, emailRedirectTo },
    });
    if (error) throw toBackendError(error);
    return data;
  }

  async signOut() {
    if (!this.client) return;
    const { error } = await this.client.auth.signOut();
    if (error) throw toBackendError(error);
  }

  async rows(table: string, limit = 100, orderBy = 'created_at') {
    const safeTable = assertIdentifier(table, 'nombre de tabla');
    const safeLimit = assertQueryLimit(limit);
    const safeOrderBy = assertIdentifier(orderBy, 'columna de orden');
    const { data, error } = await this.requireClient()
      .from(safeTable).select('*').order(safeOrderBy, { ascending: false }).limit(safeLimit);
    if (error) throw toBackendError(error);
    return data ?? [];
  }

  async assignmentsForUser(userId: string) {
    if (typeof userId !== 'string' || !userId.trim()) throw new TypeError('Falta el usuario de las asignaciones.');
    const { data, error } = await this.requireClient()
      .from('incident_assignments')
      .select('*')
      .eq('assigned_to_user_id', userId)
      .is('unassigned_at', null)
      .order('assigned_at', { ascending: false })
      .limit(100);
    if (error) throw toBackendError(error);
    return data ?? [];
  }

  async listAssignableTechnicians() {
    const { data, error } = await this.requireClient().rpc('list_assignable_technicians');
    if (error) {
      if (this.isMissingRpc(error)) {
        throw new Error('No se cargaron los técnicos para asignar: falta aplicar la migración local 202612050003_supervisor_technician_directory.sql en Supabase.');
      }
      throw toBackendError(error);
    }
    return data ?? [];
  }

  async recordScannerReportBundle(report: {
    incidentId: string;
    obstacleId: string;
    scannerEventKey: string;
    alertId: string;
    robotId: string;
    objectType: 'Persona' | 'Objeto';
    classification: string;
    analysis: string;
    distanceMeters: number;
    confidence: number;
    priority: 'Critical' | 'High' | 'Medium' | 'Low';
    detectedAt: string;
    evidencePath: string | null;
    detectionMetadata?: Record<string, unknown> | null;
  }): Promise<{ id: string; metadataSaved: boolean; effectivePriority: 'Critical' | 'High' | 'Medium' | 'Low'; reviewQueued: boolean; usedLegacyRpc: boolean }> {
    const params: Record<string, unknown> = {
      p_incident_id: report.incidentId,
      p_obstacle_id: report.obstacleId,
      p_scanner_event_key: report.scannerEventKey,
      p_alert_id: report.alertId,
      p_robot_id: report.robotId,
      p_object_type: report.objectType,
      p_classification: report.classification,
      p_analysis: report.analysis,
      p_distance_meters: report.distanceMeters,
      p_confidence: report.confidence,
      p_priority: report.priority,
      p_detected_at: report.detectedAt,
      p_evidence_path: report.evidencePath,
    };
    if (report.detectionMetadata) params['p_detection_metadata'] = report.detectionMetadata;
    const client = this.requireClient();
    const { data, error } = await client.rpc('record_scanner_report_bundle', params);
    if (error) {
      if (report.detectionMetadata && this.isMissingRpc(error)) {
        // El RPC anterior guarda la excepción sin metadatos. Reducir propuestas críticas
        // antes del fallback para impedir que un backend antiguo las convierta en alertas críticas.
        const fallback = { ...params };
        delete fallback['p_detection_metadata'];
        const criticalProposal = report.priority === 'Critical';
        fallback['p_priority'] = criticalProposal ? 'High' : report.priority;
        fallback['p_analysis'] = `${report.analysis}${criticalProposal
          ? ' Propuesta crítica guardada como prioridad alta porque el servidor aún no admite revisión del escáner; requiere revisión humana.'
          : ' Metadatos de detección no disponibles en el servidor; la excepción se registró sin ellos.'}`.slice(0, 1000);
        const legacy = await client.rpc('record_scanner_report_bundle', fallback);
        if (legacy.error) {
          throw new Error(`No se guardó la excepción. El servidor no acepta el RPC actualizado ni el anterior: ${toBackendError(legacy.error).message}`);
        }
        return {
          id: legacy.data as string,
          metadataSaved: false,
          effectivePriority: criticalProposal ? 'High' : report.priority,
          reviewQueued: false,
          usedLegacyRpc: true,
        };
      }
      throw toBackendError(error);
    }
    return {
      id: data as string,
      metadataSaved: Boolean(report.detectionMetadata),
      effectivePriority: report.priority === 'Critical' ? 'High' : report.priority,
      reviewQueued: Boolean(report.detectionMetadata && report.priority === 'Critical'),
      usedLegacyRpc: false,
    };
  }

  async reviewScannerCriticalIncident(incidentId: string, approved: boolean): Promise<string> {
    if (typeof incidentId !== 'string' || !incidentId.trim() || typeof approved !== 'boolean') {
      throw new TypeError('Indica un incidente y una decisión de revisión válidos.');
    }
    const { data, error } = await this.requireClient().rpc('review_scanner_critical_incident', {
      p_incident_id: incidentId,
      p_approved: approved,
    });
    if (error) {
      if (this.isMissingRpc(error)) {
        throw new Error('No se pudo revisar el riesgo: Supabase todavía no tiene la migración local 202612050002_scanner_critical_review.sql. La candidata sigue sin confirmarse.');
      }
      throw toBackendError(error);
    }
    return data as string;
  }

  async insert(table: string, payload: Record<string, unknown>, returning = true) {
    const safeTable = assertIdentifier(table, 'nombre de tabla');
    const safePayload = prepareRecord(safeTable, payload, 'insert');
    const client = this.requireClient();
    if (!returning) {
      const { error } = await client.from(safeTable).insert(safePayload);
      if (error) throw toBackendError(error);
      return null;
    }
    const { data, error } = await client.from(safeTable).insert(safePayload).select().single();
    if (error) throw toBackendError(error);
    return data;
  }

  async upsert(table: string, payload: Record<string, unknown>, onConflict: string) {
    const safeTable = assertIdentifier(table, 'nombre de tabla');
    const safePayload = prepareRecord(safeTable, payload, 'insert');
    const conflictColumns = onConflict.split(',').map(column => assertIdentifier(column.trim(), 'columna de conflicto')).join(',');
    const { data, error } = await this.requireClient().from(safeTable)
      .upsert(safePayload, { onConflict: conflictColumns }).select().single();
    if (error) throw toBackendError(error);
    return data;
  }

  async probe(table: string) {
    const safeTable = assertIdentifier(table, 'nombre de tabla');
    const { error } = await this.requireClient().from(safeTable).select('*', { head: true, count: 'exact' }).limit(1);
    if (error) throw toBackendError(error);
    return true;
  }

  async probeColumns(table: string, columns: string[]) {
    const safeTable = assertIdentifier(table, 'nombre de tabla');
    if (!Array.isArray(columns) || columns.length === 0) throw new TypeError('Indica al menos una columna para revisar.');
    const safeColumns = [...new Set(columns.map(column => assertIdentifier(column, 'nombre de columna')))];
    const { error } = await this.requireClient().from(safeTable).select(safeColumns.join(','), { head: true }).limit(0);
    if (error) throw toBackendError(error);
    return true;
  }

  async requestPasswordReset(email: string) {
    const normalizedEmail = normalizeEmail(email);
    const redirectTo = authRedirectUrl({
      native: Capacitor.isNativePlatform(),
      origin: typeof location === 'undefined' ? '' : location.origin,
      purpose: 'recovery',
    });
    const { error } = await this.requireClient().auth.resetPasswordForEmail(normalizedEmail, { redirectTo });
    if (error) throw toBackendError(error);
  }

  async updatePassword(password: string) {
    if (typeof password !== 'string' || password.length < 8) throw new TypeError('La contraseña debe tener al menos 8 caracteres.');
    const { error } = await this.requireClient().auth.updateUser({ password });
    if (error) throw toBackendError(error);
  }

  async update(table: string, key: string, value: string, payload: Record<string, unknown>) {
    const safeTable = assertIdentifier(table, 'nombre de tabla');
    const safeKey = assertIdentifier(key, 'columna de búsqueda');
    if (typeof value !== 'string' || !value.trim()) throw new TypeError('El valor de búsqueda es obligatorio.');
    const safePayload = prepareRecord(safeTable, payload, 'update');
    const { data, error } = await this.requireClient().from(safeTable)
      .update(safePayload).eq(safeKey, value).select().single();
    if (error) throw toBackendError(error);
    return data;
  }

  async remove(table: string, key: string, value: string) {
    const safeTable = assertIdentifier(table, 'nombre de tabla');
    const safeKey = assertIdentifier(key, 'columna de búsqueda');
    if (typeof value !== 'string' || !value.trim()) throw new TypeError('El valor de búsqueda es obligatorio.');
    const { error } = await this.requireClient().from(safeTable).delete().eq(safeKey, value);
    if (error) throw toBackendError(error);
  }

  async count(table: string) {
    const safeTable = assertIdentifier(table, 'nombre de tabla');
    const { count, error } = await this.requireClient().from(safeTable).select('*', { count: 'exact', head: true });
    if (error) throw toBackendError(error);
    return count ?? 0;
  }
}
