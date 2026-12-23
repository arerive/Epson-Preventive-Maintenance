// Adds the machines in private/machines.csv to data/database.json, which is locked and safe to commit.
// Usage: node save-database.mjs     Needs the super admin password in private/password.txt.
// Without a data/database.json it starts a new one with a super admin and a shared technician login, and writes their passwords to private/.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import P from './src/core.js';
import LOCK from './src/lock.js';
const out = 'data/database.json', data = P.emptyData();
const password = file => { if (!existsSync(file)) writeFileSync(file, LOCK.newPassword() + '\n'); return readFileSync(file, 'utf8').trim(); };
let team;
if (existsSync(out)) {
  const db = await LOCK.open(JSON.parse(readFileSync(out, 'utf8')), password('private/password.txt'));
  if (!db.team) throw new Error('private/password.txt is not a super admin password.');
  team = db.team; P.useShared(data, db.content, P.today());
} else {
  team = LOCK.newTeam(); team.changed = new Date().toISOString();
  const add = async (id, name, role, pages, file) => team.users.push(await LOCK.setPassword(team, { id, name, role, pages }, password(file)));
  await add('admin', 'Super admin', 'admin', [], 'private/password.txt');
  await add('techs', 'All technicians', 'tech', ['dashboard', 'record', 'machines', 'settings'], 'private/technician-password.txt');
}
P.mergeMachines(data, P.machinesFromCSV(readFileSync('private/machines.csv', 'utf8')).machines);
P.plan(data, P.today());
mkdirSync('data', { recursive: true });
writeFileSync(out, JSON.stringify(await LOCK.seal(P.shared(data), team), null, 1) + '\n');
console.log(`${out}: ${data.machines.length} machines, ${team.users.length} users, locked`);
