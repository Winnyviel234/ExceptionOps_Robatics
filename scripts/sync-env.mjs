import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const envPath = '.env';
if (!existsSync(envPath)) {
  console.warn('No existe .env. Se usará environment.ts sin conexión hasta configurarlo.');
  process.exit(0);
}
const values = {};
for (const raw of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
  const line = raw.trim();
  if (!line || line.startsWith('#')) continue;
  const i = line.indexOf('=');
  if (i < 0) continue;
  values[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^['"]|['"]$/g, '');
}
const url = values.SUPABASE_URL || '';
const key = values.SUPABASE_ANON_KEY || '';
const quote = v => JSON.stringify(v);
writeFileSync('src/environments/environment.ts', `// Generated automatically from .env. Do not commit credentials.\nexport const environment = {\n  supabaseUrl: ${quote(url)},\n  supabaseAnonKey: ${quote(key)},\n  appName: 'ExceptionOps Robotics'\n};\n`);
console.log('Configuración de entorno sincronizada.');
