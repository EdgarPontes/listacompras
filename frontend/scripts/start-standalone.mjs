import { cpSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const standaloneRoot = path.join(root, '.next', 'standalone');
const appRoot = path.join(standaloneRoot, 'frontend');
const serverFile = path.join(appRoot, 'server.js');

if (!existsSync(serverFile)) {
  console.error('Build standalone não encontrado. Execute "npm run build" primeiro.');
  process.exit(1);
}

const staticSource = path.join(root, '.next', 'static');
const staticTarget = path.join(appRoot, '.next', 'static');
if (existsSync(staticSource)) {
  cpSync(staticSource, staticTarget, { recursive: true, force: true });
}

const publicSource = path.join(root, 'public');
const publicTarget = path.join(appRoot, 'public');
if (existsSync(publicSource)) {
  cpSync(publicSource, publicTarget, { recursive: true, force: true });
}

await import(pathToFileURL(serverFile).href);
