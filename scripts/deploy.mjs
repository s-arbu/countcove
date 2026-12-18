import { spawnSync } from 'node:child_process';

if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(process.env.COUNT_COVE_DB_ID ?? '') ||
    process.env.COUNT_COVE_DB_ID === '9fb22697-77a1-4a14-9f47-a181bfdf013e') {
  console.error('Set COUNT_COVE_DB_ID to the migrated Cloudflare D1 database ID before deploying.');
  process.exit(1);
}

const command = spawnSync('cf', ['deploy', '--no-provision', ...process.argv.slice(2)], { stdio: 'inherit' });
if (command.error) console.error(command.error.message);
process.exitCode = command.status ?? 1;
