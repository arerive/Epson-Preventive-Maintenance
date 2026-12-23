// Locks private/machines.csv with a password and writes data/database.json, which is safe to commit.
// Usage: node save-database.mjs     The password is read from private/password.txt, or created there.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { randomInt } from 'node:crypto';
import P from './src/core.js';
import LOCK from './src/lock.js';
const file = 'private/password.txt';
if (!existsSync(file)) {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789', part = () => Array.from({ length: 4 }, () => abc[randomInt(abc.length)]).join('');
  writeFileSync(file, [part(), part(), part(), part()].join('-') + '\n');
}
const password = readFileSync(file, 'utf8').trim();
const data = P.emptyData();
P.mergeMachines(data, P.machinesFromCSV(readFileSync('private/machines.csv', 'utf8')).machines);
P.plan(data, P.today());
mkdirSync('data', { recursive: true });
writeFileSync('data/database.json', JSON.stringify(await LOCK.seal(P.shared(data), password), null, 1) + '\n');
console.log(`data/database.json: ${data.machines.length} machines, locked`);
