const fs = require('fs'), path = require('path'), crypto = require('crypto');
const envPath = path.join(__dirname, '..', '.env');
if (!fs.existsSync(envPath)) {
  const ex = fs.readFileSync(path.join(__dirname, '..', '.env.example'), 'utf8')
    .replace(/__GENERATE__/g, () => crypto.randomBytes(32).toString('hex'));
  fs.writeFileSync(envPath, ex);
  console.log('\nCreated backend/.env with a fresh random JWT secret.');
}
let env = fs.readFileSync(envPath, 'utf8');
// Repair a missing, placeholder or too-short JWT secret (for example from a hand-copied .env.example).
const secretLine = env.match(/^JWT_ACCESS_SECRET\s*=\s*"?([^"\r\n]*)"?/m);
if (!secretLine || secretLine[1].length < 32) {
  const secret = crypto.randomBytes(32).toString('hex');
  env = secretLine ? env.replace(/^JWT_ACCESS_SECRET\s*=.*$/m, 'JWT_ACCESS_SECRET=' + secret) : env.replace(/\s*$/, '\n') + 'JWT_ACCESS_SECRET=' + secret + '\n';
  fs.writeFileSync(envPath, env);
  console.log('Fixed JWT_ACCESS_SECRET in backend/.env (it was missing or too short).');
}
const url = (env.match(/^DATABASE_URL\s*=\s*"?([^"\r\n]+)"?/m) || [])[1] || '';
const stop = (msg) => { console.error('\n[setup needed] ' + msg + '\n'); process.exit(1); };
if (url.startsWith('file:')) stop('backend/.env still points at the old SQLite database. This version uses MySQL.\nEdit backend/.env and set:\n  DATABASE_URL="mysql://root:YOUR_PASSWORD@localhost:3306/pg_saas"\nThen run the command again.');
if (!url.startsWith('mysql://')) stop('DATABASE_URL in backend/.env must start with mysql://');
if (url.includes('YOUR_MYSQL_PASSWORD')) stop('Open backend/.env and replace YOUR_MYSQL_PASSWORD in DATABASE_URL with your own MySQL password.\n(Never paste it into chat or source code.) Make sure MySQL is running, then run the command again.\nSee docs/setup-guide.md if MySQL is not installed yet.');
