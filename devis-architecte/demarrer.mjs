#!/usr/bin/env node
// Lanceur « tout-en-un » : installe ce qui manque, prépare la configuration,
// crée le compte de démonstration puis démarre l'application.
// Usage : node demarrer.mjs   (ou npm start)
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = path.dirname(fileURLToPath(import.meta.url));
const win = process.platform === 'win32';
const npm = win ? 'npm.cmd' : 'npm';
const etape = (t) => console.log(`\n\x1b[1m▸ ${t}\x1b[0m`);

const [maj] = process.versions.node.split('.').map(Number);
if (maj < 20) { console.error(`Node.js 20 ou plus récent est nécessaire (vous avez ${process.versions.node}). Téléchargez-le sur https://nodejs.org`); process.exit(1); }

function lancer(args, cwd) {
  const r = spawnSync(npm, args, { cwd, stdio: 'inherit', shell: win });
  if (r.status !== 0) { console.error(`\nÉchec de « npm ${args.join(' ')} » dans ${path.relative(racine, cwd) || '.'}`); process.exit(1); }
}

for (const dossier of ['.', 'backend', 'frontend']) {
  const cwd = path.join(racine, dossier);
  if (!fs.existsSync(path.join(cwd, 'node_modules'))) {
    etape(`Installation des dépendances (${dossier === '.' ? 'lanceur' : dossier}) — quelques minutes la première fois`);
    lancer(['install', '--no-audit', '--no-fund'], cwd);
  }
}

const env = path.join(racine, 'backend', '.env');
if (!fs.existsSync(env)) {
  etape('Création de la configuration backend/.env');
  const modele = fs.readFileSync(path.join(racine, 'backend', '.env.example'), 'utf8');
  fs.writeFileSync(env, modele.replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${randomBytes(32).toString('hex')}`));
}
const cle = /^ANTHROPIC_API_KEY=(.+)$/m.exec(fs.readFileSync(env, 'utf8'))?.[1]?.trim();

etape('Préparation du compte de démonstration');
lancer(['run', 'demo'], path.join(racine, 'backend'));

console.log(`
\x1b[32m✔ Prêt.\x1b[0m Ouvrez \x1b[1mhttp://localhost:5173\x1b[0m dans votre navigateur.

  Compte de démonstration : demo@devisarchi.ma   mot de passe : demo1234
  (ou créez votre propre compte avec « Créer un compte »)
${cle ? '' : `
  ⚠ Analyse des plans par l'IA désactivée : ajoutez votre clé dans backend/.env
    (ligne ANTHROPIC_API_KEY=...) puis relancez. Le reste de l'application fonctionne.
`}
  Pour arrêter : Ctrl + C dans cette fenêtre.
`);

const app = spawn(npm, ['run', 'dev'], { cwd: racine, stdio: 'inherit', shell: win });
app.on('exit', (code) => process.exit(code ?? 0));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => app.kill(s));
