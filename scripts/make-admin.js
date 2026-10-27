import { openDatabase } from '../server/db.js';
const email = process.argv[2]?.toLowerCase();
if (!email) {
  console.error('Usage: npm run admin -- your-registered-email@example.com');
  process.exit(1);
}
const db = openDatabase();
const result = db.prepare("UPDATE users SET role='admin' WHERE email=?").run(email);
db.close();
if (!result.changes) {
  console.error('Register this email in the app first.');
  process.exit(1);
}
console.log('Administrator role granted. Refresh the app to see the dashboard.');
