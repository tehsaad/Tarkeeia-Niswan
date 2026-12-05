#!/usr/bin/env node
// One-time setup on the demo PC (Windows, macOS or Linux):
//   node setup.mjs
// Needs Node 24.16+ (https://nodejs.org). Safe to run again.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const say = (s) => console.log(`\n\x1b[36m▶ ${s}\x1b[0m`);
const die = (s) => { console.error(`\n\x1b[31m✖ ${s}\x1b[0m`); process.exit(1); };

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 24 || (major === 24 && minor < 16) || major === 25)
  die(`OpenClaw needs Node 24.16 or newer (you have ${process.versions.node}). Install Node 24 LTS from https://nodejs.org and run this again.`);

// Run npm through the shell (npm is a .cmd on Windows); its arguments are fixed strings.
const npm = (args) => spawnSync(`npm ${args}`, { stdio: 'inherit', shell: true }).status === 0;

// Run OpenClaw with this Node and its entry script directly, so no shell ever
// sees our arguments (the bridge key, JSON values).
function openclawEntry() {
  const root = spawnSync('npm root -g', { shell: true, encoding: 'utf8' }).stdout.trim();
  const dir = join(root, 'openclaw');
  if (!existsSync(join(dir, 'package.json'))) return null;
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const bin = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin?.openclaw;
  return bin ? join(dir, bin) : null;
}
let entry = openclawEntry();
const oc = (args, opts = {}) => {
  const r = spawnSync(process.execPath, [entry, ...args], { stdio: 'inherit', ...opts });
  return r.status === 0;
};

say('1/7 Installing OpenClaw (free, open source)');
if (!entry) {
  if (!npm('install -g openclaw@latest')) die('npm install -g openclaw failed. See the messages above.');
  entry = openclawEntry();
  if (!entry) die('OpenClaw installed but could not be found. Close this window, open a new terminal and run again.');
} else console.log('OpenClaw is already installed.');

say('2/7 Basic OpenClaw setup (no AI model needed, nothing paid)');
if (existsSync(join(homedir(), '.openclaw', 'openclaw.json'))) {
  console.log('Existing OpenClaw setup found; keeping it.');
} else if (!oc(['onboard', '--non-interactive', '--accept-risk', '--skip-health', '--mode', 'local',
  '--auth-choice', 'skip', '--gateway-bind', 'loopback', '--skip-bootstrap', '--skip-skills'])) {
  die('openclaw onboard failed. See the messages above.');
}

say('3/7 Adding WhatsApp to OpenClaw');
oc(['plugins', 'install', 'npm:@openclaw/whatsapp', '--accept-capabilities']);

say('4/7 Adding the Taraqqi-e-Niswan bridge plugin');
if (!oc(['plugins', 'install', '--link', here, '--force', '--accept-capabilities'])) die('Could not add the bridge plugin.');
oc(['plugins', 'enable', 'tarkeeia-bridge']);

say('5/7 Bridge key');
const rl = createInterface({ input: process.stdin, output: process.stdout });
const key = (await rl.question('Paste the bridge key (starts with tnb_) and press Enter: ')).trim();
rl.close();
if (!/^tnb_[0-9a-f]{48}$/.test(key)) die('That does not look like the bridge key. It is 52 characters and starts with tnb_.');
oc(['config', 'set', 'plugins.entries.tarkeeia-bridge.config', JSON.stringify({ bridgeKey: key, pollSeconds: 5 }), '--strict-json', '--merge']);

say('6/7 WhatsApp access: anyone may message this number; the bot (not an AI) answers');
oc(['config', 'set', 'channels.whatsapp', JSON.stringify({
  dmPolicy: 'open', allowFrom: ['*'], groupPolicy: 'disabled', selfChatMode: true,
}), '--strict-json', '--merge']);
oc(['config', 'validate']);

say('7/7 Link WhatsApp: on your phone open WhatsApp → Settings → Linked devices → Link a device, then scan the QR code');
if (!oc(['channels', 'login', '--channel', 'whatsapp']))
  die('WhatsApp was not linked. Check the internet connection and run this again; a fresh QR code appears each time.');

say('Starting OpenClaw in the background (it restarts with the PC)');
if (!oc(['gateway', 'install']) || !oc(['gateway', 'restart'])) {
  console.log('\nCould not install the background service. Instead, keep this command running in a terminal:\n  openclaw gateway run');
}
console.log('\n\x1b[32m✔ Done.\x1b[0m Check it with:  openclaw logs --follow   (look for "[tarkeeia] connected to Supabase bridge")');
console.log('Then from another phone send "help" (or "مدد") to this WhatsApp number.');
