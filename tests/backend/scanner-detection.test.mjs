import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const detection = require('../../src/assets/scanner-detection.js');
const scanner = await readFile(new URL('../../src/assets/scanner.html', import.meta.url), 'utf8');
const dataService = await readFile(new URL('../../src/app/data.service.ts', import.meta.url), 'utf8');
const app = await readFile(new URL('../../src/app/app.component.ts', import.meta.url), 'utf8');
const template = await readFile(new URL('../../src/app/app.component.html', import.meta.url), 'utf8');
const metadataMigration = await readFile(new URL('../../supabase/migrations/202612050001_scanner_detection_metadata.sql', import.meta.url), 'utf8');
const reviewMigration = await readFile(new URL('../../supabase/migrations/202612050002_scanner_critical_review.sql', import.meta.url), 'utf8');
const baseReportMigration = await readFile(new URL('../../supabase/migrations/202612030001_scanner_report_bundle.sql', import.meta.url), 'utf8');

test('worker y fallback usan los mismos top-k y umbral de COCO-SSD', () => {
  assert.equal(detection.CONFIG.maxBoxes, 12);
  assert.equal(detection.CONFIG.minScore, 0.5);
  assert.match(scanner, /m\.detect\(e\.data\.img, DETECTION_OPTIONS\.maxBoxes, DETECTION_OPTIONS\.minScore\)/);
  assert.match(scanner, /m\.detect\(img, DETECTION\.CONFIG\.maxBoxes, DETECTION\.CONFIG\.minScore\)/);
  assert.match(scanner, /const codigo = `const DETECTION_OPTIONS=\$\{JSON\.stringify\(DETECTION\.CONFIG\)\}/);
});

test('script del escáner y carga del helper externo conservan sintaxis válida', () => {
  const inline = [...scanner.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(match => match[1]).filter(code => code.trim());
  assert.equal(inline.length, 1);
  assert.doesNotThrow(() => new Function(inline[0]));
  assert.match(scanner, /<script src="scanner-detection\.js"><\/script>/);
});

test('el escáner anticipa la conexión al CDN donde descarga el modelo', () => {
  assert.match(scanner, /<link rel="preconnect" href="https:\/\/cdn\.jsdelivr\.net" crossorigin>/);
  assert.match(scanner, /<link rel="dns-prefetch" href="\/\/cdn\.jsdelivr\.net">/);
  assert.match(scanner, /https:\/\/cdn\.jsdelivr\.net\/npm\/@tensorflow\/tfjs/);
});

test('mapeo retiene etiqueta COCO, separa categoría visual y transforma cajas del recorte al fotograma', () => {
  const result = detection.mapPredictions([
    { class: 'scissors', score: 0.91, bbox: [15, 10, 35, 25] },
    { class: 'scissors', score: 0.72, bbox: [16, 11, 34, 24] },
  ], { x: 100, y: 50, w: 200, h: 100 }, 0.5);
  assert.deepEqual(result[0], { classLabel: 'scissors', category: 'Objeto', score: 0.91, x: 130, y: 70, w: 70, h: 50 });
  assert.equal(detection.categoryOf('person'), 'Persona');
  assert.equal(detection.categoryOf('car'), 'Objeto');
  assert.deepEqual(detection.mapPredictions([{ class: '', score: 0.9, bbox: [1, 1, 2, 2] }], { x: 0, y: 0, w: 10, h: 10 }, 1), []);
});

test('asociación temporal suaviza confianza y posición, conserva el ID y vota etiqueta original', () => {
  const first = detection.updateTracks([], [{ classLabel: 'scissors', category: 'Objeto', score: 0.8, x: 10, y: 10, w: 30, h: 30 }], 0, 1000, { frameWidth: 640, frameHeight: 480 });
  const initial = first.tracks[0];
  const second = detection.updateTracks(first.tracks, [{ classLabel: 'scissors', category: 'Objeto', score: 0.4, x: 12, y: 10, w: 30, h: 30 }], first.nextId, 1100, { frameWidth: 640, frameHeight: 480 });
  assert.equal(second.tracks.length, 1);
  assert.equal(second.tracks[0].id, initial.id);
  assert.equal(second.tracks[0].detectionId, initial.detectionId);
  assert.ok(Math.abs(second.tracks[0].score - 0.66) < 1e-9);
  assert.equal(second.tracks[0].hits, 2);
  assert.equal(second.tracks[0].x, 11);
});

test('seguimiento no fusiona persona con objeto; conserva ambos cuadros superpuestos', () => {
  const result = detection.updateTracks([], [
    { classLabel: 'person', category: 'Persona', score: 0.8, x: 10, y: 10, w: 50, h: 80 },
    { classLabel: 'backpack', category: 'Objeto', score: 0.9, x: 15, y: 20, w: 30, h: 30 },
  ], 0, 1000, { frameWidth: 640, frameHeight: 480 });
  assert.equal(result.tracks.length, 2);
  assert.deepEqual(new Set(result.tracks.map(track => track.category)), new Set(['Persona', 'Objeto']));
});

test('coordenadas se normalizan contra el fotograma completo y quedan en [0,1]', () => {
  assert.deepEqual(detection.normalizeBox({ x: 100, y: 50, w: 400, h: 200 }, 1000, 500), { x: 0.1, y: 0.1, width: 0.4, height: 0.4 });
  assert.deepEqual(detection.normalizeBox({ x: -10, y: 5, w: 120, h: 30 }, 100, 100), { x: 0, y: 0.05, width: 1, height: 0.3 });
  assert.throws(() => detection.normalizeBox({ x: 1, y: 1, w: 1, h: 1 }, 0, 10), /Dimensiones/);
});

test('historial evita reportar de nuevo la misma detección y expira el deduplicado', () => {
  const candidate = { detectionId: 'scan-1', category: 'Objeto', bbox: { x: 0.2, y: 0.2, width: 0.1, height: 0.1 } };
  const sameBoxNewTrack = { ...candidate, detectionId: 'scan-2' };
  const history = [{ ...candidate, reportedAt: 1000 }];
  assert.equal(detection.hasRecentDuplicate(history, sameBoxNewTrack, 2000), true);
  assert.equal(detection.hasRecentDuplicate(history, sameBoxNewTrack, 123001), false);
  assert.equal(detection.hasRecentDuplicate(history, { ...sameBoxNewTrack, category: 'Persona' }, 2000), false);
});

test('compatibilidad de reportes: metadatos opcionales y columnas anteriores intactas', () => {
  assert.match(app, /Reportes de versiones anteriores del escáner no incluían metadatos/);
  assert.match(dataService, /if \(report\.detectionMetadata\) params\['p_detection_metadata'\]/);
  assert.match(metadataMigration, /add column if not exists detection_metadata jsonb/);
  assert.match(baseReportMigration, /record_scanner_report_bundle\(uuid,uuid,uuid,uuid,text,text,text,text,numeric,numeric,text,timestamptz,text\)/);
  assert.doesNotMatch(metadataMigration, /\b(drop table|drop column|delete from|truncate)\b/i);
  assert.match(metadataMigration, /insert into public\.incidents \([^;]*detection_metadata/s);
  assert.match(metadataMigration, /p_priority = 'Critical'/);
  assert.match(dataService, /if \(report\.detectionMetadata && this\.isMissingRpc\(error\)\)/);
  assert.match(dataService, /criticalProposal \? 'High' : report\.priority/);
  assert.match(dataService, /usedLegacyRpc: true/);
  assert.match(dataService, /No se pudo revisar el riesgo:[^']*202612050002_scanner_critical_review\.sql/);
});

test('el botón manual envía una excepción aunque la IA todavía no detecte objetos', () => {
  assert.match(scanner, /function reporteManual\(\)/);
  assert.match(scanner, /else if \(flujo && \$\('video'\)\.readyState >= 2\) reportar\(reporteManual\(\)\)/);
  assert.match(scanner, /Reporte manual del operador/);
  assert.match(scanner, /detectionMetadata:datosDeteccion\(o\)/);
});

test('Android nativo envía automáticamente y manualmente al dashboard anfitrión sin pairing', () => {
  assert.match(scanner, /const envioDirectoAlDashboard = \(\) => location\.hash === '#laptop' \|\| location\.hash === '#android'/);
  assert.match(scanner, /if \(!envioDirectoAlDashboard\(\) && !vinculado\) return/);
  assert.match(scanner, /if \(envioDirectoAlDashboard\(\)\) \{\s*const appWindow = window\.parent !== window \? window\.parent : null;/);
});

test('un fallo al guardar la foto no cancela el registro del incidente', () => {
  assert.match(app, /try \{ evidencePath = await this\.uploadScannerEvidence\(report\.foto, incidentId\); \}\s*catch \{ evidenceWarning =/);
  assert.match(app, /const saved = await this\.data\.recordScannerReportBundle/);
  assert.match(app, /ackScannerReport\(report\.id, false/);
});

test('el puente móvil conserva metadatos y solo confirma la cola si el dashboard guardó', () => {
  assert.match(scanner, /detectionMetadata:x\.detectionMetadata/);
  assert.match(scanner, /event\.data\.ok === false && reportesLaptop\.has/);
  assert.match(scanner, /if \(activa\?\.open\) activa\.send\(\{tipo:'recibido',id:event\.data\.id\}\)/);
  assert.match(app, /this\.ackScannerReport\(report\.id, false/);
});

test('un reporte automático rechazado conserva su ID y reintenta sin duplicar excepciones', () => {
  assert.match(scanner, /event\.data\.ok === false && reportesLaptop\.has\(event\.data\.id\)[\s\S]*?const pending = reportesLaptop\.get\(event\.data\.id\);\s*pending\.siguiente = Date\.now\(\) \+ reintentosReporte\[reintentosReporte\.length - 1\]/);
  assert.match(scanner, /if \(pending\.intentos >= reintentosReporte\.length\) \{[\s\S]*?pending\.siguiente = Date\.now\(\) \+ reintentosReporte\[reintentosReporte\.length - 1\]/);
  assert.doesNotMatch(scanner, /pending\.report\.detectionMetadata\?\.detectionId\);\s*\$\('envio'\)/);
});

test('el envío automático filtra detecciones débiles y exige una pista estable', () => {
  assert.match(scanner, /if \(o\.hits < 3 \|\| o\.score < 0\.55\) return/);
  assert.doesNotMatch(scanner, /o\.classLabel === 'person'/);
  assert.match(scanner, /Se reportarán automáticamente todas las categorías y niveles de riesgo con detección estable/);
});

test('los avisos críticos son visuales y los ajustes de sonido se recuerdan', () => {
  assert.match(scanner, /let alertas = recordar\('eops-review-alerts', true\)/);
  assert.match(scanner, /role="alert" hidden><strong>Revisión humana requerida/);
  assert.match(scanner, /function alertarRevision\(propuesta\)/);
  assert.match(scanner, /guardar\('eops-review-alerts', alertas\)/);
});

test('la prioridad crítica cliente se guarda como candidata hasta revisión de supervisor', () => {
  assert.match(metadataMigration, /risk_review_status text/);
  assert.match(metadataMigration, /v_effective_priority := case when p_priority = 'Critical' then 'High' else p_priority end/);
  const legacy = reviewMigration.slice(reviewMigration.indexOf('create or replace function public.record_scanner_report_bundle'), reviewMigration.indexOf('create or replace function public.review_scanner_critical_incident'));
  assert.match(legacy, /v_effective_priority := case when p_priority = 'Critical' then 'High' else p_priority end/);
  assert.match(legacy, /risk_review_status,risk_proposed_priority/);
  assert.doesNotMatch(legacy, /if p_priority = 'Critical' then\s*insert into public\.alerts/);
  const review = reviewMigration.slice(reviewMigration.indexOf('create or replace function public.review_scanner_critical_incident'));
  assert.match(review, /v_role not in \('admin','supervisor'\)/);
  assert.match(review, /for update;/);
  assert.match(review, /priority = 'Critical', risk_review_status = 'Confirmed'/);
  assert.match(review, /insert into public\.alerts/);
  assert.match(review, /scanner_confirmed_risk_review_event_create/);
  assert.match(reviewMigration, /not \(incidents\.title like 'Escáner · %' and incidents\.priority = 'Critical'\)/);
  assert.match(reviewMigration, /i\.risk_review_status = 'Confirmed'/);
  assert.match(reviewMigration, /current_exceptionops_role\(\) in \('admin','supervisor'\)/);
  assert.match(app, /Crítica propuesta; pendiente de revisión/);
  assert.match(template, /reviewScannerCritical\(item,true\)/);
  assert.match(app, /reviewScannerCriticalIncident\(incident\.id, approved\)/);
  assert.match(scanner, /Candidata crítica/);
  assert.match(scanner, /alertarRevision\(critico\)/);
  assert.doesNotMatch(scanner, /if \(critico\) alertar\(\)/);
  const criticalWithoutMetadataGuard = app.indexOf("if (priority === 'Critical' && !detectionMetadata)");
  const scannerRpcCall = app.indexOf('this.data.recordScannerReportBundle({');
  assert.ok(criticalWithoutMetadataGuard >= 0 && criticalWithoutMetadataGuard < scannerRpcCall,
    'legacy scanner reports are downgraded before calling the pre-review RPC');
  const legacyFallback = app.slice(criticalWithoutMetadataGuard, scannerRpcCall);
  assert.match(legacyFallback, /priority = 'High'/);
  assert.match(legacyFallback, /registrada como prioridad alta para evitar una alerta crítica/);
});
