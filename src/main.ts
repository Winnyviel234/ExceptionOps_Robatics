import { bootstrapApplication } from '@angular/platform-browser';
import { provideAnimations } from '@angular/platform-browser/animations';
import { provideIonicAngular } from '@ionic/angular';
import { AppComponent } from './app/app.component';
bootstrapApplication(AppComponent, { providers: [provideAnimations(), provideIonicAngular()] }).catch(err => console.error(err));
