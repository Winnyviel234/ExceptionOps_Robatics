import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const dashboardCss = readFileSync('src/app/app.component.css', 'utf8');

test('la navegación móvil permanece anclada abajo en horizontal y en pantallas bajas', () => {
  const phoneRule = dashboardCss.match(/@media\s*\(max-width:\s*640px\)\s*\{([\s\S]*?)\n\}/);
  const compactLandscapeRule = dashboardCss.match(/@media\s*\(max-height:\s*580px\)\s+and\s+\(min-width:\s*641px\)\s+and\s+\(max-width:\s*900px\)\s+and\s+\(orientation:\s*landscape\)\s*\{([\s\S]*?)\n\}/);

  assert.ok(phoneRule, 'debe existir la regla para teléfonos');
  assert.ok(compactLandscapeRule, 'la regla compacta horizontal debe estar limitada a tablets');
  assert.match(phoneRule[1], /\.sidebar\s*\{[^}]*position:\s*fixed;[^}]*top:\s*auto;[^}]*bottom:\s*0;/);
  assert.match(compactLandscapeRule[1], /\.sidebar\s*\{\s*top:\s*60px;\s*\}/);
});
