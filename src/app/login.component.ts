import { AfterViewInit, Component, ElementRef, EventEmitter, Input, OnDestroy, OnInit, Output, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DataService } from './data.service';

@Component({
  selector: 'eo-login',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './login.component.html',
  styleUrl: './login.component.css'
})
export class LoginComponent implements OnInit, AfterViewInit, OnDestroy {
  @Input() passwordRecovery = false;
  @Input() set accessNotice(value: string) { if (value) this.setMessage(value, 'err'); }
  @Input() set flowNotice(value: string) { if (value) this.setMessage(value, 'ok'); }
  @Output() authenticated = new EventEmitter<{ email?: string }>();
  @ViewChild('fx') canvasRef?: ElementRef<HTMLCanvasElement>;

  authMode: 'login' | 'register' = 'login';
  titleText = 'Bienvenido de vuelta';
  busy = false;
  prefillEmail = '';
  remember = false;
  showLoginPassword = false;
  showRegisterPassword = false;
  showConfirmPassword = false;
  wantPasskeyRegistration = false;
  passwordStrength = 0;
  message = '';
  messageType: 'info' | 'ok' | 'err' = 'info';
  fieldErrors: Record<string, string> = {};
  cpu = '14%';
  network = '2.4 Gb/s';
  nodes = '128';

  private animationFrame = 0;
  private telemetryTimer?: ReturnType<typeof setInterval>;
  private titleTimer?: ReturnType<typeof setInterval>;
  private resizeHandler?: () => void;
  private particles: { x: number; y: number; radius: number; velocity: number; alpha: number }[] = [];

  constructor(public data: DataService) {}

  ngOnInit() {
    // El acceso no conserva correos entre visitas ni después de cerrar sesión.
    try { localStorage.removeItem('exceptionops_user'); } catch { /* Local storage may be disabled. */ }
  }

  ngAfterViewInit() {
    this.initializeParticles();
    this.animateTitle(this.authMode === 'login' ? 'Bienvenido de vuelta' : 'Crea tu cuenta');
    this.telemetryTimer = setInterval(() => {
      this.cpu = `${8 + Math.floor(Math.random() * 23)}%`;
      this.network = `${(1.8 + Math.random() * 1.4).toFixed(1)} Gb/s`;
      this.nodes = String(126 + Math.floor(Math.random() * 5));
    }, 1300);
  }

  ngOnDestroy() {
    cancelAnimationFrame(this.animationFrame);
    if (this.telemetryTimer) clearInterval(this.telemetryTimer);
    if (this.titleTimer) clearInterval(this.titleTimer);
    if (this.resizeHandler) window.removeEventListener('resize', this.resizeHandler);
  }

  setMode(mode: 'login' | 'register') {
    this.clearFormFields();
    this.authMode = mode;
    this.fieldErrors = {};
    this.clearMessage();
    this.animateTitle(mode === 'login' ? 'Bienvenido de vuelta' : 'Crea tu cuenta');
  }

  clearField(field: string) {
    delete this.fieldErrors[field];
    this.clearMessage();
  }

  togglePasskeyRegistration() {
    if (!window.isSecureContext) return this.setMessage('La biometría requiere HTTPS o localhost.', 'err');
    if (!('PublicKeyCredential' in window)) return this.setMessage('Este navegador no admite passkeys; podrás crear la cuenta con correo y contraseña.', 'err');
    this.wantPasskeyRegistration = !this.wantPasskeyRegistration;
    this.setMessage(this.wantPasskeyRegistration
      ? 'Al crear la cuenta, el dispositivo solicitará Windows Hello o su autenticador (huella, rostro o PIN). Si Supabase requiere confirmar el correo antes de iniciar sesión, podrás registrar la passkey después.'
      : '', 'info');
  }

  async login(email: string, password: string, remember: boolean) {
    this.fieldErrors = {};
    const normalizedEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) this.fieldErrors['email'] = 'Escribe un correo electrónico válido.';
    if (!password) this.fieldErrors['password'] = 'Escribe tu contraseña.';
    if (Object.keys(this.fieldErrors).length) return this.setMessage('Revisa los campos marcados.', 'err');
    if (!this.data.configured) return this.setMessage('Supabase no está configurado. Completa las variables de entorno para iniciar sesión.', 'err');

    this.busy = true;
    this.setMessage('Verificando identidad…', 'info');
    try {
      const user = await this.data.signIn(normalizedEmail, password);
      let profile;
      try { profile = await this.data.profileForUser(user.id); }
      catch (error) { try { await this.data.signOut(); } catch { /* No mantener una sesión sin permisos verificados. */ } throw error; }
      if (!profile?.is_active) {
        await this.data.signOut();
        throw new Error(profile
          ? 'Tu cuenta fue creada y está pendiente de aprobación por un administrador.'
          : 'Tu usuario no tiene perfil de acceso. Contacta al administrador del sistema.');
      }
      this.remember = false;
      try { localStorage.removeItem('exceptionops_user'); } catch { /* Local storage may be disabled. */ }
      this.clearFormFields();
      this.authenticated.emit(user);
    } catch (error: any) {
      this.setMessage(error?.message ?? 'No fue posible iniciar sesión.', 'err');
    } finally {
      this.busy = false;
    }
  }

  async register(name: string, email: string, password: string, confirmation: string, acceptedTerms: boolean) {
    const normalizedEmail = email.trim();
    const requestedPasskey = this.wantPasskeyRegistration;
    this.fieldErrors = {};
    if (name.trim().length < 2) this.fieldErrors['name'] = 'Escribe tu nombre completo.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) this.fieldErrors['email'] = 'Escribe un correo válido.';
    if (password.length < 8) this.fieldErrors['password'] = 'Usa al menos 8 caracteres.';
    if (!confirmation || confirmation !== password) this.fieldErrors['confirmation'] = 'Las contraseñas no coinciden.';
    if (!acceptedTerms) this.fieldErrors['terms'] = 'Debes aceptar los términos para continuar.';
    if (Object.keys(this.fieldErrors).length) return this.setMessage('Revisa los campos marcados.', 'err');
    if (!this.data.configured) return this.setMessage('Supabase no está configurado. Completa las variables de entorno para crear una cuenta.', 'err');

    this.busy = true;
    this.setMessage('Creando cuenta…', 'info');
    try {
      const result = await this.data.signUp(normalizedEmail, password, name.trim());
      if (result.session && result.user) {
        // El registro siempre termina en el login; no se deja una sesión iniciada automáticamente.
        let passkeyMessage = '';
        if (requestedPasskey) {
          try {
            await this.data.registerPasskey();
            passkeyMessage = ' Acceso biométrico registrado en este dispositivo.';
          } catch (error: any) {
            passkeyMessage = ` ${error?.message ?? 'No se pudo registrar la passkey; actívala después de confirmar tu cuenta.'}`;
          }
        }
        await this.data.signOut();
        this.clearFormFields();
        this.setMode('login');
        this.prefillEmail = normalizedEmail;
        this.setMessage(`Cuenta creada. Inicia sesión con tu correo y contraseña.${passkeyMessage}`, 'ok');
        return;
      }
      this.clearFormFields();
      this.setMode('login');
      this.prefillEmail = normalizedEmail;
      this.setMessage(result.session
        ? 'Cuenta creada. Inicia sesión con tu correo y contraseña.'
        : requestedPasskey
          ? 'Cuenta creada. Confirma tu correo y espera la aprobación del administrador. Supabase solo permite registrar una passkey con una cuenta confirmada; después podrás usar la biometría desde Configurations.'
          : 'Cuenta creada. Confirma tu correo y luego inicia sesión.', 'ok');
    } catch (error: any) {
      this.setMessage(error?.message ?? 'No fue posible crear la cuenta.', 'err');
    } finally {
      this.busy = false;
    }
  }

  async forgotPassword(email: string) {
    const normalizedEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      this.fieldErrors['email'] = 'Escribe un correo válido para recuperar la contraseña.';
      return this.setMessage('Indica el correo asociado a tu cuenta.', 'err');
    }
    if (!this.data.configured) return this.setMessage('Supabase no está configurado.', 'err');
    this.busy = true;
    try {
      await this.data.requestPasswordReset(normalizedEmail);
      this.setMessage('Si el correo corresponde a una cuenta, recibirás instrucciones para restablecer la contraseña.', 'ok');
    } catch (error: any) {
      this.setMessage(error?.message ?? 'No se pudo enviar el correo de recuperación.', 'err');
    } finally {
      this.busy = false;
    }
  }

  async updatePassword(password: string) {
    if (password.length < 8) {
      this.fieldErrors['newPassword'] = 'Usa al menos 8 caracteres.';
      return this.setMessage('Revisa la nueva contraseña.', 'err');
    }
    this.busy = true;
    try {
      await this.data.updatePassword(password);
      const user = await this.data.getUser();
      if (user) {
        let profile;
        try { profile = await this.data.profileForUser(user.id); }
        catch (error) { try { await this.data.signOut(); } catch { /* No mantener una sesión sin permisos verificados. */ } throw error; }
        if (!profile?.is_active) {
          await this.data.signOut();
          throw new Error('Tu cuenta está pendiente de aprobación por un administrador.');
        }
        this.authenticated.emit(user);
      }
      else {
        this.passwordRecovery = false;
        this.setMessage('Contraseña actualizada. Ya puedes iniciar sesión.', 'ok');
      }
    } catch (error: any) {
      this.setMessage(error?.message ?? 'No se pudo actualizar la contraseña.', 'err');
    } finally {
      this.busy = false;
    }
  }

  async loginWithPasskey() {
    if (!this.data.configured) return this.setMessage('Supabase no está configurado.', 'err');
    if (!window.isSecureContext) return this.setMessage('El acceso biométrico requiere HTTPS o una dirección local segura, como localhost.', 'err');
    if (!('PublicKeyCredential' in window)) return this.setMessage('Este navegador no admite passkeys. Actualízalo o usa el acceso con contraseña.', 'err');
    this.busy = true;
    this.setMessage('Esperando la confirmación de tu dispositivo…', 'info');
    try {
      const user = await this.data.signInWithPasskey();
      if (user) {
        let profile;
        try { profile = await this.data.profileForUser(user.id); }
        catch (error) { try { await this.data.signOut(); } catch { /* No mantener sesión sin validar aprobación. */ } throw error; }
        if (!profile?.is_active) {
          await this.data.signOut();
          throw new Error('Tu cuenta está pendiente de confirmación por un administrador.');
        }
        this.authenticated.emit(user);
      }
      else this.setMessage('Supabase no devolvió una sesión válida.', 'err');
    } catch (error: any) {
      this.setMessage(error?.message ?? 'No se pudo iniciar sesión con la passkey.', 'err');
    } finally {
      this.busy = false;
    }
  }

  updatePasswordStrength(password: string) {
    let score = 0;
    if (password.length >= 8) score++;
    if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score++;
    if (/\d/.test(password)) score++;
    if (/[^A-Za-z0-9]/.test(password)) score++;
    this.passwordStrength = password ? score : 0;
  }

  get passwordStrengthLabel() { return ['', 'Débil', 'Regular', 'Buena', 'Fuerte'][this.passwordStrength]; }

  private setMessage(message: string, type: 'info' | 'ok' | 'err') {
    this.message = message;
    this.messageType = type;
  }

  private clearMessage() { this.message = ''; this.messageType = 'info'; }

  private clearFormFields() {
    this.prefillEmail = '';
    this.remember = false;
    this.passwordStrength = 0;
    this.wantPasskeyRegistration = false;
    for (const id of ['lu', 'lp', 'rn', 're', 'rp', 'rc', 'rt', 'rem']) {
      const input = document.getElementById(id) as HTMLInputElement | null;
      if (input) input.type === 'checkbox' ? input.checked = false : input.value = '';
    }
    this.showLoginPassword = false;
    this.showRegisterPassword = false;
    this.showConfirmPassword = false;
  }

  private animateTitle(text: string) {
    if (this.titleTimer) clearInterval(this.titleTimer);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.titleText = text;
      return;
    }
    const glyphs = '01<>/#%&@$';
    let frame = 0;
    const totalFrames = 14;
    this.titleText = text;
    this.titleTimer = setInterval(() => {
      frame++;
      this.titleText = Array.from(text, (character, index) => {
        if (character === ' ' || index < text.length * frame / totalFrames) return character;
        return glyphs[Math.floor(Math.random() * glyphs.length)];
      }).join('');
      if (frame >= totalFrames) {
        if (this.titleTimer) clearInterval(this.titleTimer);
        this.titleTimer = undefined;
        this.titleText = text;
      }
    }, 45);
  }

  private initializeParticles() {
    const canvas = this.canvasRef?.nativeElement;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const resize = () => {
      const bounds = canvas.getBoundingClientRect();
      const scale = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.floor(bounds.width * scale));
      canvas.height = Math.max(1, Math.floor(bounds.height * scale));
      context.setTransform(scale, 0, 0, scale, 0, 0);
    };
    this.resizeHandler = resize;
    resize();
    window.addEventListener('resize', resize);
    this.particles = Array.from({ length: 70 }, () => ({
      x: Math.random(), y: Math.random(), radius: Math.random() * 1.6 + 0.4,
      velocity: Math.random() * 0.0004 + 0.00015, alpha: Math.random() * 0.6 + 0.2
    }));
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const draw = () => {
      const bounds = canvas.getBoundingClientRect();
      context.clearRect(0, 0, bounds.width, bounds.height);
      context.shadowBlur = 8;
      context.shadowColor = '#22e5ff';
      for (const particle of this.particles) {
        if (!reducedMotion) particle.y -= particle.velocity;
        if (particle.y < 0) particle.y = 1;
        context.beginPath();
        context.arc(particle.x * bounds.width, particle.y * bounds.height, particle.radius, 0, Math.PI * 2);
        context.fillStyle = `rgba(60,220,255,${particle.alpha})`;
        context.fill();
      }
      this.animationFrame = requestAnimationFrame(draw);
    };
    draw();
  }
}
