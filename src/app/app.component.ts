import { Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { App } from '@capacitor/app';
import { Capacitor, PluginListenerHandle } from '@capacitor/core';
import { DataService } from './data.service';
import { emailConfirmationStatus, parseAuthRedirect } from './auth-redirects.mjs';
import { selectableTechnicians, TechnicianProfile } from './assignment-directory.mjs';
import { LoginComponent } from './login.component';
import { HomePage } from './home.page';

interface Robot { id: string; model: string; function: string; status: string; health: number; is_active: boolean; created_at?: string; }
interface Incident { id: string; robot_id: string; title: string; description: string; priority: string; status: string; created_at?: string; evidence_path?: string | null; risk_review_status?: 'Pending' | 'Confirmed' | 'Rejected' | null; risk_proposed_priority?: string | null; }

@Component({ selector: 'eo-root', standalone: true, imports: [CommonModule, FormsModule, LoginComponent, HomePage], templateUrl: './app.component.html', styleUrl: './app.component.css' })
export class AppComponent implements OnInit, OnDestroy {
  private clockTimer: any; private countRaf = 0; private assignmentPollTimer: any; private assignmentPollInFlight = false; private seenAssignmentUserId = '';
  private seenAssignmentIds = new Set<string>();
  private assignmentReadErrorShown = false;
  private readonly assignmentVisibilityListener = () => {
    if (!document.hidden && this.loggedIn && this.currentUserId && !this.loading) {
      void this.refreshAssignedIncidents(true);
    }
  };
  private scannerWindow: Window | null = null;
  private scannerRobotId = '';
  private pendingScannerMode: 'laptop' | null = null;
  scannerMode: 'laptop' | 'android' = 'laptop';
  scannerRobotPickerOpen = false;
  scannerRobotChoiceId = '';
  expandedEvidenceId = '';
  expandedEvidenceUrl = '';
  private nativeAuthLinkListener?: PluginListenerHandle;
  @ViewChild('nativeScannerFrame') private nativeScannerFrame?: ElementRef<HTMLIFrameElement>;
  nativeScannerOpen = false;
  nativeScannerUrl = '';
  scannerLoading = false;
  scannerError = '';
  private readonly scannerReportsInFlight = new Set<string>();
  private readonly scannerReportsSaved = new Set<string>();
  private readonly scannerPairingInFlight = new Set<string>();
  private readonly scannerPairingReplies = new Map<string, Record<string, unknown>>();
  private readonly authLinksInFlight = new Set<string>();
  private readonly authLinksHandled = new Set<string>();
  private readonly scannerMessage = (event: MessageEvent) => { void this.receiveScannerReport(event); };
  authInitializing = true;
  accountMenuOpen = false; assignmentNotificationsOpen = false;
  private readonly commandPaletteShortcut = (event: KeyboardEvent) => {
    const isCommandK = (event.ctrlKey || event.metaKey)
      && (event.key?.toLowerCase() === 'k' || event.code === 'KeyK');
    if (!isCommandK || !this.loggedIn || event.repeat) return;
    event.preventDefault();
    event.stopPropagation();
    if (this.paletteOpen) this.closePalette();
    else this.openPalette();
  };
  fleetView: 'table' | 'cards' = 'table';
  private noticeSeen = ''; private noticeAt = 0;
  private tickNotice() {
    if (!this.notice) { this.noticeSeen = ''; return; }
    if (this.notice !== this.noticeSeen) { this.noticeSeen = this.notice; this.noticeAt = Date.now(); }
    else if (Date.now() - this.noticeAt > 6000) this.notice = '';
  }
  sidebarCollapsed = (() => { try { return localStorage.getItem('eo-side') === '1'; } catch { return false; } })();
  navTop = 34; navHeight = 64;
  toggleSidebar() {
    this.sidebarCollapsed = !this.sidebarCollapsed;
    try { localStorage.setItem('eo-side', this.sidebarCollapsed ? '1' : '0'); } catch {}
    setTimeout(() => this.moveIndicator(), 450);
  }
  moveIndicator() {
    const el = document.querySelector('.nav-item.active') as HTMLElement | null;
    if (el && (el.offsetTop !== this.navTop || el.offsetHeight !== this.navHeight)) { this.navTop = el.offsetTop; this.navHeight = el.offsetHeight; }
  }
  @HostListener('window:resize') onResize() { this.moveIndicator(); }
  shown = { robots: 0, online: 0, incidents: 0, events: 0, obstacles: 0 };   // valores animados (contador)
  private animateStats() {
    const from = { ...this.shown }, to = { ...this.stats }, t0 = performance.now(), dur = 1400;
    cancelAnimationFrame(this.countRaf);
    void this.nativeAuthLinkListener?.remove();
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      (Object.keys(to) as (keyof typeof to)[]).forEach(k => (this.shown[k] = Math.round(from[k] + (to[k] - from[k]) * e)));
      if (p < 1) this.countRaf = requestAnimationFrame(step);
    };
    this.countRaf = requestAnimationFrame(step);
  }
  /** Foco de luz que sigue al cursor e inclinación 3D en tarjetas */
  @HostListener('mousemove', ['$event'])
  onMove(ev: MouseEvent) {
    const host = ev.currentTarget as HTMLElement | null;   // el fondo aurora sigue al cursor
    host?.style?.setProperty('--gx', ev.clientX + 'px'); host?.style?.setProperty('--gy', ev.clientY + 'px');
    const el = (ev.target as HTMLElement).closest?.('.metric,.panel,.command-strip,.fleet-tile') as HTMLElement | null;
    if (!el) return;
    const r = el.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
    el.style.setProperty('--mx', x + 'px'); el.style.setProperty('--my', y + 'px');
    if (el.classList.contains('metric') || el.classList.contains('fleet-tile')) {
      el.style.setProperty('--rx', ((x / r.width - 0.5) * 10).toFixed(2) + 'deg'); el.style.setProperty('--ry', ((0.5 - y / r.height) * 10).toFixed(2) + 'deg');
    }
  }
  page = 'Dashboard'; loggedIn = false; showLogin = false; loading = false; busy = false; authMode: 'login'|'register' = 'login';
  email = ''; password = ''; newPassword = ''; passwordRecovery = false; fullName = ''; authError = ''; notice = ''; loginNotice = ''; loginFlowNotice = ''; userEmail = ''; currentFullName = '';
  robots: Robot[] = []; incidents: Incident[] = []; alerts: any[] = []; events: any[] = []; obstacles: any[] = []; profiles: any[] = []; supervisorTechnicians: TechnicianProfile[] = []; technicianDirectoryError = ''; categories: any[] = []; assignments: any[] = []; comments: any[] = []; auditLogs: any[] = []; obstacleHistory: any[] = []; robotHistory: any[] = []; settings: Record<string,string> = {}; opsTab = 'Obstacles'; opsForm: any = {}; eventFilter = 'Todos';
  currentUserId = ''; currentRole = 'technician';
  editingProfileId = ''; userActionId = '';
  profileDraft: { fullName: string; role: string; isActive: boolean } = { fullName: '', role: 'technician', isActive: true };
  selectedRobot: Robot | null = null; search = ''; filter = 'Todos'; showModal = false; modalType: 'robot'|'incident'|'obstacle'|'category'|'comment'|'assignment' = 'robot'; editingId = '';
  robotForm: Robot = this.emptyRobot(); incidentForm: Incident = this.emptyIncident();
  stats = { robots: 0, online: 0, incidents: 0, events: 0, obstacles: 0 }; passkeyNotice = '';
  now = new Date(); diagnosticResults: {name:string;ok:boolean;detail:string}[] = []; originalRobotStatus = '';
  ngOnDestroy() {
    clearInterval(this.clockTimer);
    clearInterval(this.assignmentPollTimer);
    document.removeEventListener('visibilitychange', this.assignmentVisibilityListener);
    cancelAnimationFrame(this.countRaf);
    window.removeEventListener('keydown', this.commandPaletteShortcut, true);
    window.removeEventListener('message', this.scannerMessage);
  }
  /* ===== Paleta de comandos (Ctrl/⌘ + K) ===== */
  paletteOpen = false; paletteQuery = ''; paletteIndex = 0;
  get paletteItems() {
    const q = this.paletteQuery.trim().toLowerCase();
    const items: { label: string; hint: string; kind: string; run: () => void; manage?: boolean }[] = [
      ...this.nav.map(n => ({ label: n.name, hint: n.sub, kind: 'Ir a', run: () => this.navigate(n.name) })),
      { label: 'Añadir robot', hint: 'Nuevo registro', kind: 'Acción', run: () => this.openCreate('robot'), manage: true },
      { label: 'Reportar incidente', hint: 'Nuevo registro', kind: 'Acción', run: () => this.openCreate('incident') },
      { label: 'Actualizar datos', hint: 'Sincronizar con Supabase', kind: 'Acción', run: () => this.loadData() },
      { label: 'Exportar eventos CSV', hint: 'Events Timeline', kind: 'Acción', run: () => this.exportEvents() },
      { label: 'Cerrar sesión', hint: 'Salir de la plataforma', kind: 'Acción', run: () => this.logout() },
    ];
    return items.filter(i => (!i.manage || this.canManage) && `${i.label} ${i.hint}`.toLowerCase().includes(q));
  }
  openPalette() { this.paletteOpen = true; this.paletteQuery = ''; this.paletteIndex = 0; setTimeout(() => document.getElementById('eo-palette-input')?.focus(), 30); }
  closePalette() { this.paletteOpen = false; }
  runPalette(item: { run: () => void }) { this.closePalette(); item.run(); }
  onPaletteKey(ev: KeyboardEvent) {
    const n = Math.max(this.paletteItems.length, 1);
    if (ev.key === 'ArrowDown') { ev.preventDefault(); this.paletteIndex = (this.paletteIndex + 1) % n; }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); this.paletteIndex = (this.paletteIndex - 1 + n) % n; }
    else if (ev.key === 'Enter') { const it = this.paletteItems[this.paletteIndex]; if (it) this.runPalette(it); }
    else if (ev.key === 'Escape') this.closePalette();
  }
  /** Atajos del menú lateral: Alt + 1…8 */
  @HostListener('document:keydown', ['$event'])
  onNavKey(ev: KeyboardEvent) {
    const match = /^Digit([1-9])$/.exec(ev.code);
    if (!match || !ev.altKey || ev.ctrlKey || ev.metaKey || !this.loggedIn) return;
    const item = this.nav[Number(match[1]) - 1];
    if (item) { ev.preventDefault(); this.navigate(item.name); }
  }

  /* ===== Pulso de actividad: eventos repartidos en 16 tramos de su rango de tiempo ===== */
  get activitySeries(): number[] {
    const out = new Array(16).fill(0);
    const ts = this.events.map(e => new Date(e.occurred_at).getTime()).filter(n => !isNaN(n));
    if (!ts.length) return out;
    const min = Math.min(...ts), span = Math.max(Math.max(...ts) - min, 1);
    ts.forEach(x => out[Math.min(15, Math.floor((x - min) / span * 16))]++);
    return out;
  }
  get activityPath(): string {
    const s = this.activitySeries, m = Math.max(...s, 1);
    const p = s.map((v, i) => [i / (s.length - 1) * 400, 90 - v / m * 70]);
    return p.reduce((d, [x, y], i) => i === 0 ? `M${x.toFixed(1)} ${y.toFixed(1)}` : `${d} C${((p[i - 1][0] + x) / 2).toFixed(1)} ${p[i - 1][1].toFixed(1)} ${((p[i - 1][0] + x) / 2).toFixed(1)} ${y.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`, '');
  }
  get activityArea(): string { return this.activityPath + ' L400 100 L0 100 Z'; }
  get greeting() { const h = this.now.getHours(); return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'; }
  get displayName() { return this.currentFullName.trim() || (this.userEmail.split('@')[0] || 'Operador').replace(/[._-]+/g, ' '); }
  get sidebarName() { return this.profiles.find(profile => profile.id === this.currentUserId)?.full_name?.trim() || this.displayName; }
  get myAssignments() { return this.assignments.filter(item => item.assigned_to_user_id === this.currentUserId && !item.unassigned_at); }
  get unreadAssignmentCount() { return this.myAssignments.filter(item => !this.seenAssignmentIds.has(item.id)).length; }
  isAssignmentUnread(id: string) { return !this.seenAssignmentIds.has(id); }
  get activeTechnicians() { return selectableTechnicians(this.currentRole, this.profiles, this.supervisorTechnicians); }
  get fleetAvailability() { return this.stats.robots ? Math.round(this.stats.online / this.stats.robots * 100) : 0; }
  get canManage() { return this.currentRole==='admin' || this.currentRole==='supervisor'; }
  get offlineCount() { return this.stats.robots - this.stats.online; }
  get averageHealth() { return this.robots.length ? Math.round(this.robots.reduce((sum, robot) => sum + Number(robot.health || 0), 0) / this.robots.length) : 0; }
  get highPriorityCount() { return this.incidents.filter(i => i.priority === 'High' || i.priority === 'Critical').length; }
  get resolvedCount() { return this.incidents.filter(i => i.status === 'Resolved').length; }
  countPriority(priority: string) { return this.incidents.filter(i => i.priority === priority).length; }
  readonly nav = [
    { name:'Dashboard', sub:'Centro de control', icon:'⌂' }, { name:'Robot Fleet', sub:'Administrar robots', icon:'◈' },
    { name:'Incidents', sub:'Seguimiento y resolución', icon:'⚠' }, { name:'Events Timeline', sub:'Registro en tiempo real', icon:'◷' },
    { name:'Analytics', sub:'Indicadores y reportes', icon:'▥' }, { name:'System Diagnostics', sub:'Salud y rendimiento', icon:'⌁' },
    { name:'Configurations', sub:'Preferencias del sistema', icon:'⚙' }, { name:'Operations Data', sub:'Obstacles · Alerts · Access', icon:'▤' }
  ];
  constructor(public data: DataService) {}
  async ngOnInit() {
    const webConfirmation = !Capacitor.isNativePlatform() ? parseAuthRedirect(window.location.href) : null;
    window.addEventListener('keydown', this.commandPaletteShortcut, true);
    window.addEventListener('message', this.scannerMessage);
    document.addEventListener('visibilitychange', this.assignmentVisibilityListener);
    this.clockTimer = setInterval(() => { this.now = new Date(); this.moveIndicator(); this.tickNotice(); }, 1000);   // reloj en vivo
    this.assignmentPollTimer = setInterval(() => {
      if (!document.hidden && this.loggedIn && this.currentUserId && !this.loading) void this.refreshAssignedIncidents(true);
    }, 12000);
    this.showLogin = ['/login', '/dashboard'].includes(window.location.pathname);
    if (!this.data.configured) { this.authInitializing = false; return; }
    this.data.client?.auth.onAuthStateChange((event: string) => { if (event === 'PASSWORD_RECOVERY') { this.passwordRecovery = true; this.loggedIn = false; this.showLogin = true; history.replaceState({ view: 'login' }, '', '/login'); } });
    if (Capacitor.isNativePlatform()) {
      this.nativeAuthLinkListener = await App.addListener('appUrlOpen', ({ url }) => { void this.handleNativeAuthLink(url); });
      const launch = await App.getLaunchUrl();
      if (launch?.url) await this.handleNativeAuthLink(launch.url);
    }
    try {
      const user = await this.data.getUser();
      if (user && !this.passwordRecovery) {
        if (webConfirmation?.isSignupConfirmation) {
          await this.finishEmailConfirmation(user);
        } else {
          let profile;
          try { profile = await this.data.profileForUser(user.id); }
          catch (error) {
            try { await this.data.signOut(); } catch { /* Do not retain a session whose access could not be checked. */ }
            this.loggedIn = false; this.showLogin = true;
            this.loginFlowNotice = 'No se pudo verificar la aprobación de la cuenta. Se cerró la sesión por seguridad; inténtalo de nuevo más tarde.';
            history.replaceState({ view: 'login' }, '', '/login');
            throw error;
          }
          if (!profile?.is_active) {
            try { await this.data.signOut(); } catch { /* Keep the account outside the dashboard if sign-out fails. */ }
            this.loggedIn = false; this.showLogin = true;
            this.loginFlowNotice = profile
              ? 'Tu correo está confirmado, pero tu cuenta sigue pendiente de aprobación administrativa.'
              : 'No se encontró un perfil de acceso. Contacta al administrador.';
            history.replaceState({ view: 'login' }, '', '/login');
          } else {
            this.loggedIn = true; this.showLogin = false; history.replaceState({ view: 'dashboard' }, '', '/dashboard'); this.userEmail = user.email ?? ''; await this.loadData(); if (this.loggedIn) this.scrollToTop();
          }
        }
      } else if (webConfirmation?.isSignupConfirmation && !this.passwordRecovery) {
        this.showLogin = true;
        this.loginFlowNotice = 'El enlace de confirmación se abrió, pero no se pudo establecer la sesión. Inicia sesión después de confirmar el correo o solicita un nuevo enlace.';
        history.replaceState({ view: 'login' }, '', '/login');
      }
    }
    catch (e) { this.setError(e); }
    finally { this.authInitializing = false; }
  }
  toggleAccountMenu() { this.accountMenuOpen = !this.accountMenuOpen; }
  closeAccountMenu() { this.accountMenuOpen = false; }
  toggleAssignmentNotifications() {
    this.assignmentNotificationsOpen = !this.assignmentNotificationsOpen;
    if (this.assignmentNotificationsOpen) this.markAssignmentNotificationsSeen();
  }
  closeAssignmentNotifications() { this.assignmentNotificationsOpen = false; }
  private restoreSeenAssignments(userId: string) {
    if (this.seenAssignmentUserId === userId) return;
    this.seenAssignmentUserId = userId;
    this.assignmentReadErrorShown = false;
    try {
      const saved = JSON.parse(localStorage.getItem(`eo-seen-assignment-notifications:${userId}`) || '[]');
      this.seenAssignmentIds = new Set(Array.isArray(saved) ? saved.filter((id: unknown): id is string => typeof id === 'string') : []);
    } catch { this.seenAssignmentIds = new Set(); }
  }
  private markAssignmentNotificationsSeen() {
    for (const assignment of this.myAssignments) this.seenAssignmentIds.add(assignment.id);
    try { localStorage.setItem(`eo-seen-assignment-notifications:${this.currentUserId}`, JSON.stringify([...this.seenAssignmentIds].slice(-500))); } catch {}
  }
  async openAssignmentNotification(assignment: any) {
    this.markAssignmentNotificationsSeen();
    this.closeAssignmentNotifications();
    this.navigate('Incidents');
    const incident = this.incidents.find(item => item.id === assignment.incident_id);
    this.search = incident?.title || '';
  }
  openIncidentById(incidentId: string) {
    this.navigate('Incidents');
    const incident = this.incidents.find(item => item.id === incidentId);
    this.search = incident?.title || incidentId;
  }
  private async refreshAssignedIncidents(announceNew: boolean) {
    const userId = this.currentUserId;
    if (!userId || this.assignmentPollInFlight) return;
    const priorIds = new Set(this.myAssignments.map(item => item.id));
    this.assignmentPollInFlight = true;
    try {
      const mine = await this.data.assignmentsForUser(userId);
      if (this.currentUserId !== userId) return;
      this.assignments = [...this.assignments.filter(item => item.assigned_to_user_id !== userId), ...mine];
      const fresh = mine.filter(item => !priorIds.has(item.id) && !this.seenAssignmentIds.has(item.id));
      if (announceNew && fresh.length) {
        const incident = this.incidents.find(item => item.id === fresh[0].incident_id);
        this.notice = `Te asignaron el incidente «${incident?.title || fresh[0].incident_id}». Abre la campana para ver los detalles.`;
      }
    } catch (error) {
      if (announceNew && !this.assignmentReadErrorShown) {
        this.assignmentReadErrorShown = true;
        this.notice = 'No se pudieron actualizar tus asignaciones. Revisa el acceso autenticado a incident_assignments en Supabase.';
      }
    } finally { this.assignmentPollInFlight = false; }
  }
  closeRecordModal() { if (this.modalType === 'robot') this.pendingScannerMode = null; this.showModal = false; }
  async changeAccount() {
    this.closeAccountMenu();
    try { await this.data.signOut(); }
    catch (error) { this.setError(error); return; }
    this.email = ''; this.password = ''; this.fullName = ''; this.userEmail = ''; this.currentFullName = '';
    this.currentUserId = ''; this.currentRole = 'technician'; this.loggedIn = false;
    this.showLogin = true; this.passwordRecovery = false; this.loginNotice = '';
    this.page = 'Dashboard';
    history.replaceState({ view: 'login' }, '', '/login');
    this.scrollToTop();
  }
  openLogin() {
    this.showLogin = true;
    this.loginNotice = ''; this.loginFlowNotice = '';
    if (window.location.pathname !== '/login') history.pushState({ view: 'login' }, '', '/login');
    this.scrollToTop();
  }
  @HostListener('window:popstate') onHistoryChange() {
    if (!this.loggedIn) this.showLogin = ['/login', '/dashboard'].includes(window.location.pathname);
  }
  @HostListener('document:keydown', ['$event'])
  onAccountMenuKey(event: KeyboardEvent) { if (event.key === 'Escape') { this.closeScannerRobotPicker(); this.closeAccountMenu(); } }
  async onAuthenticated(user: { email?: string }) { this.passwordRecovery = false; this.loginNotice = ''; this.loginFlowNotice = ''; this.loggedIn = true; this.showLogin = false; this.userEmail = user.email ?? ''; history.replaceState({ view: 'dashboard' }, '', '/dashboard'); await this.loadData(); if (this.loggedIn) this.scrollToTop(); }
  private scrollToTop() { requestAnimationFrame(() => { window.scrollTo({ top: 0, left: 0, behavior: 'auto' }); document.documentElement.scrollTop = 0; document.body.scrollTop = 0; document.querySelector<HTMLElement>('.home-viewport')?.scrollTo({ top: 0, left: 0, behavior: 'auto' }); }); }
  async registerPasskey() {
    this.passkeyNotice = ''; this.busy = true;
    try { await this.data.registerPasskey(); this.passkeyNotice = 'Acceso con passkey activado en este dispositivo.'; }
    catch (e: any) { this.passkeyNotice = e?.message ?? 'No se pudo registrar la passkey.'; }
    finally { this.busy = false; }
  }
  private emptyRobot(): Robot { return { id:'', model:'', function:'', status:'Online', health:100, is_active:true }; }
  get activeRobots() { return this.robots.filter(robot => robot.is_active); }
  openLaptopScanner() {
    if (!this.loggedIn || !this.data.configured) { this.notice = 'Inicia sesión para abrir el escáner.'; return; }
    const robots = this.activeRobots;
    if (!robots.length) {
      if (this.canManage && this.robots.length === 0) { this.pendingScannerMode = 'laptop'; this.openCreate('robot'); this.notice = 'Registra el robot y abriré el escáner al guardarlo.'; }
      else this.notice = 'Activa un robot para poder iniciar el escáner.';
      return;
    }
    this.scannerRobotChoiceId = robots.find(item => item.id === this.selectedRobot?.id)?.id ?? robots[0].id;
    this.scannerRobotPickerOpen = true;
  }
  closeScannerRobotPicker() { this.scannerRobotPickerOpen = false; }
  startScannerForChosenRobot() {
    const robot = this.activeRobots.find(item => item.id === this.scannerRobotChoiceId);
    if (!robot) { this.notice = 'Selecciona un robot activo para iniciar el escáner.'; return; }
    this.scannerRobotPickerOpen = false;
    this.selectedRobot = robot;
    this.scannerRobotId = robot.id;
    const scannerUrl = new URL('/assets/scanner.html', window.location.origin);
    scannerUrl.searchParams.set('robot', robot.id);
    const androidScanner = Capacitor.isNativePlatform();
    scannerUrl.hash = androidScanner ? 'android' : 'laptop';
    scannerUrl.searchParams.set('supabaseUrl', this.data.scannerClientConfig.supabaseUrl);
    scannerUrl.searchParams.set('supabaseAnonKey', this.data.scannerClientConfig.supabaseAnonKey);
    scannerUrl.searchParams.set('v', String(Date.now()));
    this.scannerMode = androidScanner ? 'android' : 'laptop';
    this.scannerWindow = null;
    this.nativeScannerUrl = scannerUrl.toString();
    this.scannerLoading = true;
    this.scannerError = '';
    this.nativeScannerOpen = true;
    setTimeout(() => {
      const frame = this.nativeScannerFrame?.nativeElement;
      if (frame && this.nativeScannerOpen) frame.src = this.nativeScannerUrl;
    }, 0);
    this.notice = androidScanner
      ? `Escáner listo para ${robot.id}. Se usará la cámara de este dispositivo.`
      : `Escáner listo para ${robot.id}. Se usará la webcam de esta laptop.`;
  }
  closeNativeScanner() {
    this.nativeScannerOpen = false;
    this.nativeScannerUrl = '';
    this.scannerWindow = null;
    this.scannerLoading = false;
    this.scannerError = '';
  }
  nativeScannerLoaded() {
    const frame = this.nativeScannerFrame?.nativeElement;
    this.scannerWindow = frame?.contentWindow ?? null;
    const doc = frame?.contentDocument;
    if (!doc || doc.URL === 'about:blank') return;
    this.scannerLoading = false;
    try {
      const loadedPath = new URL(doc.URL).pathname;
      if (!doc.getElementById('panel')) this.scannerError = `El servidor respondió en ${loadedPath}, pero no encontró la interfaz de escáner. Se esperaba /assets/scanner.html.`;
      else if (doc.documentElement.dataset['scannerReady'] !== 'true') this.scannerError = 'El escáner no terminó de iniciar. Recarga la vista; si persiste, revisaremos el error de JavaScript.';
      else this.scannerError = '';
    } catch { this.scannerError = 'El navegador bloqueó la lectura de la pantalla del escáner.'; }
  }
  scannerFrameFailed() { this.scannerLoading = false; this.scannerError = 'No se pudo cargar el archivo del escáner. Revisa la conexión y la ruta /assets/scanner.html.'; }
  reloadScanner() { const frame = this.nativeScannerFrame?.nativeElement; if (!frame) return; const url = new URL(this.nativeScannerUrl); url.searchParams.set('v', String(Date.now())); this.nativeScannerUrl = url.toString(); this.scannerError = ''; this.scannerLoading = true; frame.src = this.nativeScannerUrl; }
  private async handleNativeAuthLink(link: string) {
    const callback = parseAuthRedirect(link);
    if (!callback || this.authLinksHandled.has(callback.key) || this.authLinksInFlight.has(callback.key)) return;
    this.authLinksInFlight.add(callback.key);
    let completed = false;
    try {
      if (callback.errorDescription) {
        this.authError = callback.errorDescription; this.loginNotice = callback.errorDescription; this.loginFlowNotice = '';
        this.passwordRecovery = false; this.loggedIn = false; this.showLogin = true;
        history.replaceState({ view: 'login' }, '', '/login');
        completed = true;
        return;
      }
      if (!callback.isRecovery && !callback.isSignupConfirmation) return;
      const auth = this.data.client?.auth;
      if (!auth) return;
      let verifiedUser: any = null;
      if (callback.code) {
        const { data, error } = await auth.exchangeCodeForSession(callback.code);
        if (error) throw error;
        verifiedUser = data.user;
      } else if (callback.tokenHash) {
        const otpType = (callback.type === 'email' ? 'email' : callback.type || 'signup') as 'signup' | 'email' | 'recovery';
        const { data, error } = await auth.verifyOtp({ token_hash: callback.tokenHash, type: otpType });
        if (error) throw error;
        verifiedUser = data.user;
      } else if (callback.accessToken && callback.refreshToken) {
        const { data, error } = await auth.setSession({ access_token: callback.accessToken, refresh_token: callback.refreshToken });
        if (error) throw error;
        verifiedUser = data.user;
      } else {
        this.authError = 'El enlace no contiene un código o token de autenticación válido.';
        this.loginNotice = this.authError; this.loginFlowNotice = '';
        this.showLogin = true;
        history.replaceState({ view: 'login' }, '', '/login');
        completed = true;
        return;
      }
      if (callback.isRecovery || this.passwordRecovery) {
        this.passwordRecovery = true; this.loggedIn = false; this.showLogin = true;
        this.email = ''; this.password = ''; this.authError = ''; this.loginFlowNotice = '';
        history.replaceState({ view: 'login' }, '', '/login');
        this.scrollToTop();
      } else if (callback.isSignupConfirmation) {
        if (!verifiedUser) {
          const { data, error } = await auth.getUser();
          if (error) throw error;
          verifiedUser = data.user;
        }
        if (!verifiedUser) throw new Error('El enlace confirmó el correo, pero no se pudo verificar la sesión.');
        await this.finishEmailConfirmation(verifiedUser);
      }
      completed = true;
    } catch (error: any) {
      this.authError = error?.message ?? 'No se pudo procesar el enlace de autenticación.';
      this.loginNotice = this.authError; this.loginFlowNotice = '';
      this.passwordRecovery = false; this.loggedIn = false; this.showLogin = true;
      history.replaceState({ view: 'login' }, '', '/login');
    } finally {
      this.authLinksInFlight.delete(callback.key);
      if (completed) {
        this.authLinksHandled.add(callback.key);
        if (this.authLinksHandled.size > 24) this.authLinksHandled.delete(this.authLinksHandled.values().next().value!);
      }
    }
  }
  private async finishEmailConfirmation(user: { id: string; email?: string }) {
    this.loggedIn = false; this.showLogin = true; this.passwordRecovery = false;
    this.authError = ''; this.loginNotice = '';
    let profile: { is_active?: boolean } | null = null;
    let profileVerified = true;
    try { profile = await this.data.profileForUser(user.id); }
    catch { profileVerified = false; }
    try { await this.data.signOut(); } catch { /* Keep the UI on login if local session cleanup fails. */ }
    const status = profileVerified ? emailConfirmationStatus(profile?.is_active) : 'unverified';
    this.loginFlowNotice = status === 'approved'
      ? 'Correo confirmado. Tu cuenta también está aprobada; ya puedes iniciar sesión.'
      : status === 'pending'
        ? 'Correo confirmado correctamente. Tu cuenta está pendiente de aprobación administrativa; podrás iniciar sesión cuando el administrador la active.'
        : 'Correo confirmado, pero no se pudo comprobar la aprobación administrativa. No se inició sesión; contacta al administrador si el acceso no se activa.';
    history.replaceState({ view: 'login' }, '', '/login');
    this.scrollToTop();
  }
  private async receiveScannerReport(event: MessageEvent) {
    const frameWindow = this.nativeScannerFrame?.nativeElement.contentWindow;
    if (!this.loggedIn || event.origin !== window.location.origin || !frameWindow || event.source !== frameWindow) return;
    this.scannerWindow = frameWindow;
    const envelope = event.data;
    if (envelope?.source !== 'exceptionops-scanner') return;
    if (envelope.type === 'open-incidents') {
      this.closeNativeScanner();
      this.navigate('Incidents');
      return;
    }
    if (envelope.type === 'pairing-create') {
      await this.createScannerPairing(event.source as Window, envelope.requestId);
      return;
    }
    if (envelope.type !== 'report') return;
    const report = envelope.report;
    if (!report || typeof report.id !== 'string' || report.id.length > 48) return;
    if (this.scannerReportsSaved.has(report.id)) { this.ackScannerReport(report.id); return; }
    if (this.scannerReportsInFlight.has(report.id)) return;
    this.scannerReportsInFlight.add(report.id);
    try {
      const robotId = String(report.robotId || '');
      if (!this.robots.some(robot => robot.id === robotId)) throw new Error('El reporte pertenece a un robot que no está registrado en esta cuenta.');
      const distance = Number(report.distancia);
      if (!Number.isFinite(distance) || distance < 0 || distance > 1000 || ![0, 1, 2].includes(report.nivel)) {
        throw new Error('El escáner envió una distancia o nivel no válido; el reporte sigue pendiente en el celular.');
      }
      const type = report.objeto === 'Persona' ? 'Persona' : 'Objeto';
      const allowedPriorities = ['Critical', 'High', 'Medium', 'Low'];
      let priority = allowedPriorities.includes(report.prioridad) ? report.prioridad : 'Low';
      let level = priority === 'Critical' ? 'Crítica propuesta; pendiente de revisión' : priority === 'High' || priority === 'Medium' ? 'Atención' : 'Obstáculo';
      const detectedAt = Number.isFinite(Number(report.ts)) ? new Date(Number(report.ts)) : new Date();
      if (!Number.isFinite(detectedAt.getTime())) throw new Error('La hora enviada por el escáner no es válida.');
      const incidentId = await this.scannerIncidentId(report.id);
      const [obstacleId, scannerEventKey, alertId] = await Promise.all([
        this.scannerRelatedId(report.id, 'obstacle'),
        this.scannerRelatedId(report.id, 'event'),
        this.scannerRelatedId(report.id, 'alert'),
      ]);
      const classification = String(report.clase || type).trim().slice(0, 120) || type;
      let analysis = String(report.analisis || 'Evaluación visual preliminar del escáner.').trim().slice(0, 1000);
      const confidence = Math.max(0, Math.min(1, Number(report.confianza) || 0));
      const detectionMetadata = this.normalizeScannerDetectionMetadata(report.detectionMetadata, type, classification, confidence, distance);
      if (priority === 'Critical' && !detectionMetadata) {
        priority = 'High';
        level = 'Propuesta crítica guardada como atención alta; sin alerta crítica';
        analysis = `${analysis} Propuesta crítica del escáner sin metadatos: registrada como prioridad alta para evitar una alerta crítica por la RPC heredada. Requiere revisión manual.`.slice(0, 1000);
      }
      let evidencePath: string | null = null;
      let evidenceWarning = '';
      if (typeof report.foto === 'string') {
        try { evidencePath = await this.uploadScannerEvidence(report.foto, incidentId); }
        catch { evidenceWarning = ' La excepción sí se guardó, pero no se pudo adjuntar la foto privada.'; }
      }
      const saved = await this.data.recordScannerReportBundle({
        incidentId, obstacleId, scannerEventKey, alertId, robotId,
        objectType: type, classification, analysis, distanceMeters: distance,
        confidence, priority, detectedAt: detectedAt.toISOString(), evidencePath, detectionMetadata,
      });
      if (saved.id !== incidentId) throw new Error('El servidor respondió con otro identificador de incidente; no se confirmó el reporte en pantalla.');
      if (saved.usedLegacyRpc && priority === 'Critical') level = 'Atención alta; requiere revisión manual';
      // El RPC crea el incidente, el obstáculo y el evento dentro de una única transacción.
      // Un envío de escáner nunca crea una alerta crítica; esa requiere la RPC de revisión autorizada.
      await this.loadData();
      this.scannerReportsSaved.add(report.id);
      this.navigate('Incidents');
      const priorityNote = saved.usedLegacyRpc
        ? saved.effectivePriority === 'High' && priority === 'Critical'
          ? ' Propuesta crítica guardada como prioridad alta; requiere revisión humana.'
          : ' Guardada sin metadatos de detección; revisa la excepción.'
        : saved.reviewQueued ? ' Propuesta crítica enviada para revisión humana.' : '';
      const distanceNote = report.detectionMetadata ? `${distance.toFixed(2)} m estimados` : 'distancia no estimada';
      this.notice = `Excepción de ${type.toLowerCase()} guardada para ${robotId}. ${level}, ${distanceNote}.${priorityNote}${evidenceWarning}`;
      this.ackScannerReport(report.id);
    } catch (error) {
      this.setError(error);
      this.ackScannerReport(report.id, false, error instanceof Error ? error.message : 'No se pudo guardar la excepción.');
    } finally {
      this.scannerReportsInFlight.delete(report.id);
    }
  }
  private normalizeScannerDetectionMetadata(input: unknown, category: 'Persona' | 'Objeto', classLabel: string, confidence: number, distanceMeters: number): Record<string, unknown> | null {
    // Reportes de versiones anteriores del escáner no incluían metadatos; siguen usando la RPC original.
    if (input == null) return null;
    if (typeof input !== 'object' || Array.isArray(input)) throw new Error('Los metadatos de detección no tienen un formato válido.');
    const value = input as Record<string, any>;
    const frame = value['frame'], bbox = value['bbox'], distance = value['distance'];
    const finite = (number: unknown) => typeof number === 'number' && Number.isFinite(number);
    if (typeof value['detectionId'] !== 'string' || value['detectionId'].length < 1 || value['detectionId'].length > 128
      || typeof value['classLabel'] !== 'string' || value['classLabel'].length < 1 || value['classLabel'].length > 80
      || value['classLabel'] !== classLabel || value['visualCategory'] !== category
      || !finite(value['confidence']) || value['confidence'] < 0 || value['confidence'] > 1
      || !frame || !Number.isInteger(frame.width) || !Number.isInteger(frame.height) || frame.width < 1 || frame.height < 1 || frame.width > 16384 || frame.height > 16384
      || !bbox || !['x', 'y', 'width', 'height'].every(key => finite(bbox[key]))
      || bbox.x < 0 || bbox.y < 0 || bbox.width <= 0 || bbox.height <= 0 || bbox.x + bbox.width > 1.00001 || bbox.y + bbox.height > 1.00001
      || !distance || distance.isEstimate !== true || typeof distance.method !== 'string' || distance.method.length > 100
      || !finite(distance.estimatedMeters) || distance.estimatedMeters < 0 || distance.estimatedMeters > 1000
      || Math.abs(distance.estimatedMeters - distanceMeters) > 0.05
      || Math.abs(value['confidence'] - confidence) > 0.01
      || typeof value['detectedAt'] !== 'string' || !Number.isFinite(Date.parse(value['detectedAt']))) {
      throw new Error('La clase, confianza, cuadro, fotograma o distancia estimada de la detección no es válida.');
    }
    return {
      detectionId: value['detectionId'],
      classLabel: value['classLabel'],
      visualCategory: value['visualCategory'],
      confidence: value['confidence'],
      bbox: { x: bbox.x, y: bbox.y, width: bbox.width, height: bbox.height },
      frame: { width: frame.width, height: frame.height },
      detectedAt: new Date(value['detectedAt']).toISOString(),
      distance: { estimatedMeters: distance.estimatedMeters, isEstimate: true, method: distance.method },
    };
  }
  private async uploadScannerEvidence(dataUrl: string, incidentId: string): Promise<string | null> {
    const client = this.data.client;
    if (!client) throw new Error('Supabase no está disponible para guardar la fotografía del incidente.');
    if (!/^data:image\/jpeg;base64,/.test(dataUrl) || dataUrl.length > 1_000_000) throw new Error('La fotografía no tiene un formato o tamaño admitido.');
    const response = await fetch(dataUrl);
    const blob = await response.blob();
    if (blob.size > 700_000) throw new Error('La fotografía supera 700 KB; acerca menos el zoom y vuelve a reportar.');
    const userId = this.currentUserId;
    const path = `${userId}/scanner/${incidentId}.jpg`;
    const { error } = await client.storage.from('incident-evidence').upload(path, blob, { contentType: 'image/jpeg', upsert: true, cacheControl: '3600' });
    if (error) throw new Error(`No se pudo guardar la fotografía privada. Comprueba que esté aplicada la migración incident_evidence: ${error.message}`);
    return path;
  }
  async toggleIncidentEvidence(incident: Incident) {
    if (this.expandedEvidenceId === incident.id) { this.expandedEvidenceId = ''; this.expandedEvidenceUrl = ''; return; }
    this.expandedEvidenceId = incident.id; this.expandedEvidenceUrl = '';
    if (!incident.evidence_path || !this.data.client) return;
    const { data, error } = await this.data.client.storage.from('incident-evidence').createSignedUrl(incident.evidence_path, 60);
    if (error) { this.setError(new Error(`No se pudo abrir la fotografía: ${error.message}`)); this.expandedEvidenceId = ''; return; }
    if (this.expandedEvidenceId === incident.id) this.expandedEvidenceUrl = data.signedUrl;
  }
  private async createScannerPairing(target: Window, requestId: string) {
    const reply = (payload: Record<string, unknown>) => {
      try { target.postMessage({ source: 'exceptionops-app', type: 'pairing-result', requestId, ...payload }, window.location.origin); } catch {}
    };
    const cached = this.scannerPairingReplies.get(requestId);
    if (cached) { reply(cached); return; }
    if (this.scannerPairingInFlight.has(requestId)) return;
    this.scannerPairingInFlight.add(requestId);
    if (!this.scannerRobotId || !this.robots.some(robot => robot.id === this.scannerRobotId)) {
      const result = { ok: false, error: 'El robot ya no está disponible. Cierra el escáner y vuelve a abrirlo desde la flota.' };
      this.scannerPairingReplies.set(requestId, result); this.scannerPairingInFlight.delete(requestId); reply(result);
      return;
    }
    try {
      const pairing = await this.data.createMobileScannerPairing(this.scannerRobotId);
      const result = { ok: true, pairing, config: this.data.scannerClientConfig, robotId: this.scannerRobotId };
      this.scannerPairingReplies.set(requestId, result); reply(result);
    } catch (error: any) {
      const message = error?.message ?? 'No se pudo crear el código de vinculación.';
      const result = { ok: false, error: /pairing_rate_limited|55P03|bloquead|espera/i.test(message)
        ? 'Espera 10 segundos antes de solicitar otro código.'
        : message };
      this.scannerPairingReplies.set(requestId, result); reply(result);
    } finally { this.scannerPairingInFlight.delete(requestId); }
    while (this.scannerPairingReplies.size > 8) this.scannerPairingReplies.delete(this.scannerPairingReplies.keys().next().value!);
  }
  private async scannerIncidentId(reportId: string): Promise<string> {
    return this.scannerUuidFromSeed(reportId);
  }
  private async scannerRelatedId(reportId: string, resource: 'obstacle'|'event'|'alert'): Promise<string> {
    return this.scannerUuidFromSeed(`exceptionops:${resource}:${reportId}`);
  }
  private async scannerUuidFromSeed(seed: string): Promise<string> {
    const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(seed))).slice(0, 16);
    bytes[6] = (bytes[6] & 0x0f) | 0x50;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = [...bytes].map(value => value.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
  }
  private ackScannerReport(id: string, ok = true, error = '') {
    if (!this.scannerWindow || this.scannerWindow.closed) return;
    this.scannerWindow.postMessage({ source: 'exceptionops-app', type: 'report-ack', id, ok, error }, window.location.origin);
  }
  private emptyIncident(): Incident { return { id:'', robot_id:'', title:'', description:'', priority:'Medium', status:'Active' }; }
  async authenticate() {
    this.authError = ''; this.busy = true;
    try {
      if (this.authMode === 'login') {
        const user = await this.data.signIn(this.email.trim(), this.password); this.loggedIn = true; this.userEmail = user?.email ?? this.email; await this.loadData();
      } else {
        if (this.password.length < 8) throw new Error('La contraseña debe tener al menos 8 caracteres.');
        const result = await this.data.signUp(this.email.trim(), this.password, this.fullName.trim());
        if (result.session) { this.loggedIn = true; this.userEmail = result.user?.email ?? this.email; await this.loadData(); }
        else this.notice = 'Cuenta creada. Revisa tu correo para confirmar el registro antes de iniciar sesión.';
      }
    } catch (e: any) { this.authError = e?.message ?? 'No fue posible autenticarte.'; }
    finally { this.busy = false; }
  }
  async logout() { try { await this.data.signOut(); } catch (e) { this.setError(e); } try { localStorage.removeItem('exceptionops_user'); } catch { /* Local storage may be disabled. */ } this.email = ''; this.password = ''; this.fullName = ''; this.userEmail = ''; this.currentFullName = ''; this.loggedIn = false; this.showLogin = false; this.page = 'Dashboard'; history.replaceState({ view: 'home' }, '', '/'); this.scrollToTop(); }
  async loadData() {
    if (!this.data.configured) return;
    this.loading = true;
    try {
      const user = await this.data.getUser();
      if (!user) throw new Error('La sesión de Supabase expiró. Vuelve a iniciar sesión.');
      let ownProfile;
      try { ownProfile = await this.data.profileForUser(user.id); }
      catch (error) {
        try { await this.data.signOut(); } catch { /* No mantener una sesión sin verificar permisos. */ }
        this.loggedIn = false;
        this.showLogin = true;
        this.loginNotice = `No se pudo verificar tu permiso en Supabase: ${(error as Error)?.message ?? 'revisa la migración de perfiles.'}`;
        history.replaceState({ view: 'login' }, '', '/login');
        return;
      }
      if (!ownProfile?.is_active) {
        await this.data.signOut();
        this.loggedIn = false;
        this.showLogin = true;
        this.loginNotice = ownProfile
          ? 'Tu cuenta está pendiente de aprobación por un administrador.'
          : 'Tu usuario no tiene perfil de acceso en Supabase. Contacta al administrador.';
        history.replaceState({ view: 'login' }, '', '/login');
        return;
      }
      this.currentUserId = user.id;
      this.restoreSeenAssignments(user.id);
      this.currentRole = ownProfile.role;
      const profileName = typeof ownProfile.full_name === 'string' ? ownProfile.full_name.trim() : '';
      const metadataName = typeof user.user_metadata?.['full_name'] === 'string' ? user.user_metadata['full_name'].trim() : '';
      this.currentFullName = profileName || metadataName;
      const results = await Promise.allSettled([this.data.rows('robots'), this.data.rows('incidents'), this.data.rows('alerts'), this.data.rows('robot_events', 100, 'occurred_at'), this.data.rows('obstacles', 100, 'detected_at'), this.currentRole === 'admin' ? this.data.rows('profiles') : Promise.resolve([])]);
      this.robots = results[0].status === 'fulfilled' ? results[0].value as Robot[] : [];
      this.incidents = results[1].status === 'fulfilled' ? results[1].value as Incident[] : [];
      this.alerts = results[2].status === 'fulfilled' ? results[2].value : [];
      this.events = results[3].status === 'fulfilled' ? results[3].value : [];
      this.obstacles = results[4].status === 'fulfilled' ? results[4].value : [];
      this.profiles = results[5].status === 'fulfilled' ? results[5].value : [];
      if (this.currentRole === 'admin' && results[5].status === 'rejected') this.notice = 'No se pudo cargar la lista de usuarios. Aplica la migración de perfiles y revisa las políticas RLS de Supabase.';
      const visibleOwnProfile = this.profiles.find(p => p.id === this.currentUserId); if (visibleOwnProfile) this.currentRole = visibleOwnProfile.role;
      const extra = await Promise.allSettled([this.data.rows('obstacle_categories'),this.data.rows('incident_assignments',100,'assigned_at'),this.data.rows('incident_comments'),(this.canManage ? this.data.rows('audit_logs',100,'occurred_at') : Promise.resolve([])),this.data.rows('obstacle_status_history',100,'changed_at'),this.data.rows('robot_status_history',100,'changed_at'),this.data.rows('system_settings',200,'updated_at'),this.currentRole === 'supervisor' ? this.data.listAssignableTechnicians() : Promise.resolve([])]);
      this.categories = extra[0].status==='fulfilled' ? extra[0].value : []; this.assignments = extra[1].status==='fulfilled' ? extra[1].value : []; this.comments = extra[2].status==='fulfilled' ? extra[2].value : []; this.auditLogs = extra[3].status==='fulfilled' ? extra[3].value : []; this.obstacleHistory = extra[4].status==='fulfilled' ? extra[4].value : []; this.robotHistory = extra[5].status==='fulfilled' ? extra[5].value : [];
      this.settings = Object.fromEntries((extra[6].status==='fulfilled' ? extra[6].value : []).map((x:any)=>[x.key,x.value]));
      this.supervisorTechnicians = extra[7].status === 'fulfilled' ? extra[7].value : [];
      this.technicianDirectoryError = this.currentRole === 'supervisor' && extra[7].status === 'rejected'
        ? ((extra[7] as PromiseRejectedResult).reason as Error)?.message || 'No se pudo consultar el directorio de técnicos activos.'
        : '';
      this.stats = { robots:this.robots.length, online:this.robots.filter(r => r.status?.toLowerCase()==='online').length, incidents:this.incidents.filter(i => !['resolved','closed'].includes(i.status?.toLowerCase())).length, events:this.events.length, obstacles:this.obstacles.length }; this.animateStats();
      if (results.some(r => r.status === 'rejected') || extra.some(r => r.status === 'rejected')) this.notice = 'Algunas tablas no pudieron consultarse. Revisa las políticas RLS y permisos de Supabase.';
      if (!this.selectedRobot && this.robots.length) this.selectedRobot = this.robots[0];
    } catch (e) { this.setError(e); }
    finally { this.loading = false; }
  }
  navigate(name: string) { this.page = name; this.search = ''; this.notice = ''; setTimeout(() => this.moveIndicator(), 0); if (name === 'Dashboard') this.scrollToTop(); }
  openCreate(type: 'robot'|'incident'|'obstacle'|'category'|'comment'|'assignment') { this.modalType = type; this.editingId = ''; this.robotForm = this.emptyRobot(); this.incidentForm = this.emptyIncident(); this.opsForm = this.defaultOpsForm(type); this.showModal = true; }
  editRobot(robot: Robot) { this.modalType='robot'; this.editingId=robot.id; this.robotForm={...robot}; this.originalRobotStatus=robot.status; this.showModal=true; }
  editIncident(incident: Incident) { this.modalType='incident'; this.editingId=incident.id; this.incidentForm={...incident}; this.showModal=true; }
  editOpsRecord(type: 'obstacle'|'category'|'comment', item: any) { this.modalType=type; this.editingId=item.id; this.opsForm={...item}; this.showModal=true; }
  async unassign(assignment: any) { try { await this.data.update('incident_assignments','id',assignment.id,{unassigned_at:new Date().toISOString()}); this.notice='Asignación cerrada.'; await this.loadData(); } catch(e) { this.setError(e); } }
  private defaultOpsForm(type: string): any { return type==='obstacle' ? {robot_id:this.robots[0]?.id ?? '',incident_id:'',classification:'Unknown',description:'',source:'Manual',status:'Detected',detected_at:new Date().toISOString(),category_id:''} : type==='category' ? {name:'',description:'',color_code:'#00cfff',is_active:true} : type==='comment' ? {incident_id:this.incidents[0]?.id ?? '',comment:''} : {incident_id:this.incidents[0]?.id ?? '',assigned_to_username:'',assigned_to_user_id:'',assigned_by_user_id:this.currentUserId,assigned_at:new Date().toISOString()}; }
  async saveRecord() {
    this.busy = true;
    let createdRobotId = '';
    try {
      if (this.modalType === 'robot') {
        const f = this.robotForm;
        const payload = { id:f.id.trim(), model:f.model.trim(), function:f.function.trim(), status:f.status, health:Number(f.health), is_active:!!f.is_active };
        if (!payload.id || !payload.model || !payload.function) throw new Error('Completa ID, modelo y función.');
        if (!this.editingId) createdRobotId = payload.id;
        if (this.editingId) { await this.data.update('robots','id',this.editingId,payload); if (this.originalRobotStatus && this.originalRobotStatus!==payload.status) await this.data.insert('robot_status_history',{id:crypto.randomUUID(),robot_id:payload.id,previous_status:this.originalRobotStatus,new_status:payload.status,changed_by_user_id:this.currentUserId,reason:'Cambio desde ExceptionOps'}); } else await this.data.insert('robots',payload);
      } else if (this.modalType === 'incident') {
        const f = this.incidentForm;
        const payload = { id:this.editingId || crypto.randomUUID(), robot_id:f.robot_id.trim(), title:f.title.trim(), description:f.description.trim(), priority:f.priority, status:f.status };
        if (!payload.robot_id || !payload.title || !payload.description) throw new Error('Completa robot, título y descripción.');
        if (this.editingId) await this.data.update('incidents','id',this.editingId,payload); else await this.data.insert('incidents',payload);
      } else {
        const table = this.modalType==='obstacle'?'obstacles':this.modalType==='category'?'obstacle_categories':this.modalType==='comment'?'incident_comments':'incident_assignments';
        const f = {...this.opsForm, id: this.editingId || crypto.randomUUID()};
        if (this.modalType==='obstacle') { if (!f.robot_id || !f.description) throw new Error('Selecciona un robot y describe el obstáculo.'); if (!f.incident_id) delete f.incident_id; if (!f.category_id) delete f.category_id; }
        if (this.modalType==='category' && !f.name?.trim()) throw new Error('El nombre de la categoría es obligatorio.');
        if (this.modalType==='comment') { if (!f.incident_id || !f.comment?.trim()) throw new Error('Selecciona un incidente y escribe el comentario.'); if (!this.editingId) { f.author_user_id=this.currentUserId; f.author_username=this.userEmail; } else { f.updated_at=new Date().toISOString(); } }
        if (this.modalType==='assignment') {
          if (this.technicianDirectoryError) throw new Error(this.technicianDirectoryError);
          const technician = this.activeTechnicians.find(profile => profile.id === f.assigned_to_user_id);
          if (!f.incident_id || !technician) throw new Error('Selecciona un técnico activo del sistema.');
          f.assigned_to_user_id = technician.id;
          f.assigned_to_username = technician.full_name?.trim() || technician.email || `Técnico ${technician.id.slice(0, 8)}`;
          f.assigned_by_user_id = this.currentUserId;
        }
        if (this.editingId) await this.data.update(table,'id',this.editingId,f); else await this.data.insert(table,f);
      }
      this.showModal=false; this.notice='Cambios guardados correctamente en Supabase.'; await this.writeAudit('create',this.modalType,this.editingId || null,'success'); await this.loadData();
      if (createdRobotId && this.pendingScannerMode) {
        this.pendingScannerMode = null;
        this.selectedRobot = this.robots.find(robot => robot.id === createdRobotId) ?? this.robots[0] ?? null;
        this.openLaptopScanner();
      }
    } catch (e) { this.setError(e); } finally { this.busy=false; }
  }
  async deleteOpsRecord(table: string, item: any, label: string) { if (!confirm(`¿Eliminar ${label}? Esta acción no se puede deshacer.`)) return; try { await this.data.remove(table,'id',item.id); this.notice=`${label} eliminado.`; await this.writeAudit('delete',table,String(item.id),'success'); await this.loadData(); } catch(e) { this.setError(e); } }
  async acknowledgeAlert(alert: any) { try { await this.data.update('alerts','id',alert.id,{status:'Acknowledged',acknowledged_at:new Date().toISOString(),updated_at:new Date().toISOString()}); this.notice='Alerta reconocida.'; await this.writeAudit('acknowledge','alert',alert.id,'success'); await this.loadData(); } catch(e) { this.setError(e); } }
  async resolveAlert(alert: any) { try { await this.data.update('alerts','id',alert.id,{status:'Resolved',resolved_at:new Date().toISOString(),updated_at:new Date().toISOString()}); this.notice='Alerta resuelta.'; await this.writeAudit('resolve','alert',alert.id,'success'); await this.loadData(); } catch(e) { this.setError(e); } }
  async updateObstacleStatus(obstacle: any, status: string) { try { await this.data.update('obstacles','id',obstacle.id,{status,updated_at:new Date().toISOString()}); await this.data.insert('obstacle_status_history',{id:crypto.randomUUID(),obstacle_id:obstacle.id,previous_status:obstacle.status,new_status:status,changed_by_user_id:this.currentUserId,reason:'Actualización desde ExceptionOps'}); this.notice='Estado del obstáculo actualizado.'; await this.loadData(); } catch(e) { this.setError(e); } }
  async assignIncident(incident: any) { this.modalType='assignment'; this.editingId=''; this.opsForm=this.defaultOpsForm('assignment'); this.opsForm.incident_id=incident.id; this.showModal=true; }
  selectTechnician(userId: string) {
    const technician = this.activeTechnicians.find(profile => profile.id === userId);
    this.opsForm.assigned_to_user_id = technician?.id ?? '';
    this.opsForm.assigned_to_username = technician?.full_name?.trim() || technician?.email || (technician ? `Técnico ${technician.id.slice(0, 8)}` : '');
  }
  async addComment(incident: any) { this.modalType='comment'; this.editingId=''; this.opsForm=this.defaultOpsForm('comment'); this.opsForm.incident_id=incident.id; this.showModal=true; }
  async writeAudit(action: string, resource_type: string, resource_id: string|null, outcome: string) { try { await this.data.insert('audit_logs',{actor_user_id:this.currentUserId,actor_username:this.userEmail,action,resource_type,resource_id,outcome,details:{source:'ExceptionOps UI'}},false); } catch { this.notice='La operación se completó, pero no se pudo guardar su registro de auditoría.'; } }
  exportEvents() { const rows=this.filteredEvents; const cols=['event_id','robot_id','event_type','severity','description','occurred_at']; const csv=[cols.join(','),...rows.map((r:any)=>cols.map(k=>'"'+String(r[k]??'').replaceAll('"','""')+'"').join(','))].join('\r\n'); const blob=new Blob([csv],{type:'text/csv;charset=utf-8'}); const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download='exceptionops-events.csv'; a.click(); URL.revokeObjectURL(url); }
  incidentTitle(id: string) { return this.incidents.find(i=>i.id===id)?.title || id; }
  async runDiagnostics() {
    this.loading = true;
    const contracts = [
      { name: 'robots', columns: ['id','model','function','status','health','is_active','created_at'] },
      { name: 'incidents', columns: ['id','robot_id','title','description','priority','status','created_at'] },
      { name: 'alerts', columns: ['id','incident_id','status','acknowledged_at','resolved_at','updated_at','created_at'] },
      { name: 'obstacles', columns: ['id','robot_id','incident_id','classification','description','source','status','detected_at','category_id'] },
      { name: 'obstacle_categories', columns: ['id','name','description','color_code','is_active','created_at'] },
      { name: 'robot_events', columns: ['event_id','robot_id','incident_id','scanner_report_id','event_type','severity','description','occurred_at'] },
      { name: 'incident_assignments', columns: ['id','incident_id','assigned_to_username','assigned_to_user_id','assigned_by_user_id','assigned_at','unassigned_at'] },
      { name: 'incident_comments', columns: ['id','incident_id','author_user_id','author_username','comment','created_at','updated_at'] },
      { name: 'profiles', columns: ['id','full_name','role','is_active','created_at','updated_at'] },
      { name: 'robot_status_history', columns: ['id','robot_id','previous_status','new_status','changed_by_user_id','reason','changed_at'] },
      { name: 'obstacle_status_history', columns: ['id','obstacle_id','previous_status','new_status','changed_by_user_id','reason','changed_at'] },
      { name: 'system_settings', columns: ['key','value','updated_by_user_id','updated_at'] },
      ...(this.canManage ? [{ name: 'audit_logs', columns: ['actor_user_id','actor_username','action','resource_type','resource_id','outcome','details','occurred_at'] }] : []),
    ];
    try {
      this.diagnosticResults = await Promise.all(contracts.map(async ({ name, columns }) => {
        try {
          await this.data.probeColumns(name, columns);
          return { name, ok: true, detail: `${columns.length} columnas y acceso correctos` };
        } catch (error: any) {
          return { name, ok: false, detail: error?.message || 'Error de acceso o columnas incompatibles' };
        }
      }));
      this.notice = this.diagnosticResults.every(result => result.ok)
        ? 'Diagnóstico completado: acceso y columnas de todas las tablas comprobados.'
        : 'Diagnóstico completado: revisa las tablas con errores de acceso, columnas o políticas RLS.';
    } finally {
      this.loading = false;
    }
  }
  async forgotPassword() { try { if(!this.email.trim()) throw new Error('Escribe tu correo electrónico primero.'); await this.data.requestPasswordReset(this.email.trim()); this.notice='Te enviamos un enlace para restablecer la contraseña. Revisa tu correo.'; this.authError=''; } catch(e:any) { this.authError=e?.message || 'No se pudo enviar el correo de recuperación.'; } }
  async updatePassword() { try { if(this.newPassword.length<8) throw new Error('La contraseña debe tener al menos 8 caracteres.'); await this.data.updatePassword(this.newPassword); this.passwordRecovery=false; this.password=''; this.newPassword=''; const user=await this.data.getUser(); this.userEmail=user?.email || this.email; this.loggedIn=!!user; if(user) await this.loadData(); this.notice='Contraseña actualizada correctamente.'; } catch(e:any) { this.authError=e?.message || 'No se pudo actualizar la contraseña.'; } }
  get filteredEvents() { return this.events.filter((e:any)=>this.eventFilter==='Todos' || String(e.severity).toLowerCase()===this.eventFilter.toLowerCase()); }
  get activeAlerts() { return this.alerts.filter(a=>!['resolved','closed'].includes(String(a.status).toLowerCase())); }
  async deleteRobot(robot: Robot) { if (!confirm(`¿Eliminar el robot ${robot.id}? Esta acción no se puede deshacer.`)) return; try { await this.data.remove('robots','id',robot.id); this.notice='Robot eliminado.'; await this.loadData(); } catch(e) { this.setError(e); } }
  async deleteIncident(item: Incident) { if (!confirm(`¿Eliminar el incidente ${item.title}?`)) return; try { await this.data.remove('incidents','id',item.id); this.notice='Incidente eliminado.'; await this.loadData(); } catch(e) { this.setError(e); } }
  async resolveIncident(item: Incident) { try { await this.data.update('incidents','id',item.id,{status:'Resolved',updated_at:new Date().toISOString()}); this.notice='Incidente marcado como resuelto.'; await this.writeAudit('resolve','incident',item.id,'success'); await this.loadData(); } catch(e) { this.setError(e); } }
  async reviewScannerCritical(incident: Incident, approved: boolean) {
    try {
      await this.data.reviewScannerCriticalIncident(incident.id, approved);
      await this.writeAudit(approved ? 'confirm-critical-risk' : 'reject-critical-risk', 'incident', incident.id, 'success');
      this.notice = approved
        ? 'Riesgo crítico confirmado por supervisión. Se creó la alerta crítica.'
        : 'Candidato crítico descartado. El incidente permanece como atención alta y no se creó alerta crítica.';
      await this.loadData();
    } catch (error) { this.setError(error); }
  }
  async confirmProfile(profile: any) {
    this.userActionId = profile.id;
    try {
      const result = await this.data.manageUser('confirm', profile.id, { role: profile.role });
      this.notice = result?.emailConfirmed === false
        ? 'Usuario confirmado. El acceso quedó activado; si todavía no verificó su correo, deberá abrir el enlace que Supabase envió.'
        : 'Usuario confirmado';
      await this.loadData();
    } catch (e) { this.setError(e); }
    finally { this.userActionId = ''; }
  }
  editProfile(profile: any) {
    this.editingProfileId = profile.id;
    this.profileDraft = { fullName: profile.full_name || '', role: profile.role || 'technician', isActive: !!profile.is_active };
  }
  cancelProfileEdit() { this.editingProfileId = ''; }
  async saveProfileEdit(profile: any) {
    this.userActionId = profile.id;
    try {
      await this.data.manageUser('edit', profile.id, this.profileDraft);
      this.editingProfileId = '';
      this.notice = 'Cambios del usuario guardados.';
      await this.loadData();
    } catch (e) { this.setError(e); }
    finally { this.userActionId = ''; }
  }
  async deleteProfile(profile: any) {
    if (profile.id === this.currentUserId) return this.setError(new Error('No puedes eliminar tu propia cuenta de administrador.'));
    if (!confirm(`¿Eliminar la cuenta de ${profile.email || profile.full_name || 'este usuario'} de Supabase? No se puede deshacer.`)) return;
    this.userActionId = profile.id;
    try {
      await this.data.manageUser('delete', profile.id);
      this.notice = 'Usuario eliminado de Supabase.';
      await this.loadData();
    } catch (e) { this.setError(e); }
    finally { this.userActionId = ''; }
  }
  async changeSetting(key: string, value: string) {
    try {
      const normalizedKey = key.trim();
      if (!normalizedKey) throw new Error('La clave de configuración es obligatoria.');
      await this.data.upsert('system_settings', {
        key: normalizedKey,
        value,
        updated_by_user_id: this.currentUserId,
        updated_at: new Date().toISOString(),
      }, 'key');
      this.settings[normalizedKey] = value;
      this.notice = 'Configuración guardada en Supabase.';
      await this.writeAudit('update', 'system_setting', normalizedKey, 'success');
    } catch (error) {
      this.setError(error);
    }
  }
  get filteredRobots() { return this.robots.filter(r => `${r.id} ${r.model} ${r.function} ${r.status}`.toLowerCase().includes(this.search.toLowerCase()) && (this.filter==='Todos' || r.status===this.filter)); }
  get filteredIncidents() { return this.incidents.filter(i => `${i.title} ${i.robot_id} ${i.description}`.toLowerCase().includes(this.search.toLowerCase()) && (this.filter==='Todos' || i.priority===this.filter || (this.filter==='Critical' && i.risk_review_status==='Pending' && i.risk_proposed_priority==='Critical'))); }
  get latestEvents() { return [...this.events].sort((a,b)=>new Date(b.occurred_at).getTime()-new Date(a.occurred_at).getTime()).slice(0,8); }
  get criticalIncidents() { return this.incidents.filter(i => i.priority?.toLowerCase()==='critical' && !['resolved','closed'].includes(i.status?.toLowerCase())).slice(0,4); }
  get initials() { return (this.currentFullName.trim() || this.userEmail.split('@')[0] || 'W').slice(0,1).toUpperCase(); }
  setError(e: any) { this.notice = e?.message ?? 'Ha ocurrido un error.'; }
  dismissNotice() { this.notice=''; }
  trackById(_: number, item: any) { return item.id ?? item.event_id; }
}
