import { spawn } from 'node:child_process';

const cliPath = 'node_modules/@angular/cli/bin/ng.js';
const child = spawn(process.execPath, [cliPath, 'serve', '--host', '0.0.0.0'], {
  stdio: 'inherit',
  windowsHide: true,
  env: {
    ...process.env,
    NG_BUILD_MAX_WORKERS: process.env.NG_BUILD_MAX_WORKERS?.trim() || '1',
  },
});

let childExited = false;
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    if (!childExited) child.kill(signal);
  });
}

child.on('error', error => {
  console.error(`No se pudo iniciar Angular CLI: ${error.message}`);
  process.exitCode = 1;
});

child.on('exit', (code, signal) => {
  childExited = true;
  process.exitCode = signal === 'SIGINT' ? 0 : (code ?? 1);
});
