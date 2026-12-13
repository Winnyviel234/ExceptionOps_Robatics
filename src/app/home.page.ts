import { AfterViewInit, Component, ElementRef, EventEmitter, HostListener, OnDestroy, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DataService } from './data.service';
import { I18N, Lang } from './i18n';

type Level = 'ok' | 'info' | 'warn' | 'crit';
interface FeedItem { time: string; level: Level; i: number; }

const rnd = (min: number, max: number) => Math.floor(Math.random() * (max - min + 1)) + min;
const LEVELS: Level[] = ['warn', 'crit', 'info', 'warn', 'ok', 'info', 'crit', 'ok'];

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './home.page.html',
  styleUrls: ['./home.page.scss'],
})
export class HomePage implements OnInit, AfterViewInit, OnDestroy {
  @Output() accessRequested = new EventEmitter<void>();
  open: 'platform' | 'capabilities' | 'lang' | null = null;
  menuOpen = false;
  active = 'home';
  lang: Lang = 'en';
  swap = false;                 // dispara el efecto de transición al cambiar de idioma

  // Textos aleatorios: se guarda el índice y se traduce según el idioma activo
  private tagI = rnd(0, 2); private primI = rnd(0, 2); private ctaI = rnd(0, 2);
  get tagline() { return this.t('tag' + this.tagI); }
  get primaryLabel() { return this.t('prim' + this.primI); }
  get ctaTitle() { return this.t('cta' + this.ctaI); }
  get code() { return this.lang.toUpperCase(); }

  stats = { robots: 1284, exceptions: 342, response: 2.4, uptime: 99.97 };
  feed: FeedItem[] = [];
  private formKey: '' | 'form_ok' | 'form_bad' | 'form_error' | 'form_repeat' = ''; private formEmail = '';
  submitting = false;
  get formOk() { return this.formKey === 'form_ok'; }
  get formMsg() { return this.formKey ? this.t(this.formKey).replace('{email}', this.formEmail) : ''; }

  private lock = 0;
  private io?: IntersectionObserver;
  private timers: any[] = [];
  private simulationTicks = 0;

  constructor(private host: ElementRef<HTMLElement>, private data: DataService) {
    let saved: string | null = null;
    try { saved = localStorage.getItem('xo-lang'); } catch {}
    const guess = saved || (navigator.language || 'en').slice(0, 2);
    this.lang = (guess in I18N ? guess : 'en') as Lang;
    document.documentElement.lang = this.lang;
  }

  /** Traduce una clave al idioma activo (con respaldo en inglés) */
  t = (key: string): string => I18N[this.lang][key] ?? I18N.en[key] ?? key;

  setLang(l: Lang) {
    this.open = null;
    if (l === this.lang) return;
    this.swap = true;                                   // desvanece, cambia el texto y reaparece
    setTimeout(() => {
      this.lang = l;
      document.documentElement.lang = l;
      try { localStorage.setItem('xo-lang', l); } catch {}
    }, 250);
    setTimeout(() => (this.swap = false), 750);
  }

  ngOnInit() {
    for (let i = 0; i < 4; i++) this.simulate();
    this.timers.push(
      setInterval(() => {
        this.simulate();
        if (++this.simulationTicks % 2 === 0) {
          this.tick();
          this.tagI = rnd(0, 2);
        }
      }, 3000),
    );
  }

  ngAfterViewInit() {
    this.io = new IntersectionObserver(entries => {
      if (Date.now() < this.lock) return;
      const hit = entries.find(e => e.isIntersecting);
      if (hit) this.active = this.navOf(hit.target.id);
    }, { rootMargin: '-45% 0px -50% 0px' });
    ['home', 'platform', 'capabilities', 'about', 'contact'].forEach(id => {
      const el = this.host.nativeElement.querySelector('#' + id);
      if (el) this.io!.observe(el);
    });
  }
  ngOnDestroy() { this.timers.forEach(clearInterval); this.io?.disconnect(); }

  private navOf(id: string): string {
    if (id === 'home') return 'home';
    if (['platform', 'command-center', 'fleet-map', 'exceptions'].includes(id)) return 'platform';
    if (id === 'capabilities' || id.startsWith('cap-')) return 'capabilities';
    return id === 'about' ? 'about' : '';
  }

  toggleMenu(ev: Event) { ev.stopPropagation(); this.open = null; this.menuOpen = !this.menuOpen; }
  closeMenu() { this.menuOpen = false; }
  @HostListener('window:resize') onResize() { if (window.innerWidth > 1100) this.menuOpen = false; }

  go(id: string, ev?: Event) {
    ev?.preventDefault();
    this.open = null;
    this.menuOpen = false;
    if (id === 'command-center') {
      this.accessRequested.emit();
      return;
    }
    this.active = this.navOf(id);
    this.lock = Date.now() + 1100;
    this.host.nativeElement.querySelector('#' + id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  requestPrimary(ev: Event) {
    if (this.primaryLabel === this.t('prim2')) {
      ev.preventDefault();
      this.accessRequested.emit();
      return;
    }
    this.go('platform', ev);
  }

  toggle(menu: 'platform' | 'capabilities' | 'lang', ev: Event) {
    ev.stopPropagation();
    this.open = this.open === menu ? null : menu;
  }

  simulate() {
    const i = rnd(0, 7);
    this.feed = [{ i, level: LEVELS[i], time: new Date().toTimeString().slice(0, 8) }, ...this.feed].slice(0, 5);
    if (LEVELS[i] === 'crit' || LEVELS[i] === 'warn') this.stats.exceptions++;
  }

  private tick() {
    this.stats.robots = Math.max(1200, this.stats.robots + rnd(-6, 6));
    this.stats.response = +(Math.max(1.2, this.stats.response + rnd(-3, 3) / 10)).toFixed(1);
    this.stats.uptime = +(99.9 + rnd(0, 9) / 100).toFixed(2);
  }

  async submit(email: string) {
    this.formEmail = email.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(this.formEmail)) {
      this.formKey = 'form_bad';
      return;
    }
    if (!this.data.configured) {
      this.formKey = 'form_error';
      return;
    }
    this.submitting = true;
    this.formKey = '';
    try {
      await this.data.submitDemoRequest(this.formEmail);
      this.formKey = 'form_ok';
    } catch (error: any) {
      this.formKey = error?.code === '23505' ? 'form_repeat' : 'form_error';
    } finally {
      this.submitting = false;
    }
  }

  @HostListener('document:click', ['$event'])
  closeOnOutsideClick(ev: Event) {
    if (!(ev.target as HTMLElement).closest('.dd')) this.open = null;
  }
  @HostListener('document:keydown.escape')
  closeOnEscape() { this.open = null; this.menuOpen = false; }
}
