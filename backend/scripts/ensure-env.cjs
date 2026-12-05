const fs = require('fs'), path = require('path'), crypto = require('crypto');
const envPath = path.join(__dirname, '..', '.env');
if (!fs.existsSync(envPath)) {
  const ex = fs.readFileSync(path.join(__dirname, '..', '.env.example'), 'utf8')
    .replace(/__GENERATE__/g, () => crypto.randomBytes(32).toString('hex'));
  fs.writeFileSync(envPath, ex);
  console.log('Created backend/.env with a fresh random JWT secret');
}
