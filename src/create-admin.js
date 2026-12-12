// Creates (or resets) the administrator account directly in the database.
// Usage:  node src/create-admin.js admin@smartcampus.edu Admin12345
require('dotenv').config();
const bcrypt = require('bcryptjs');
const db = require('./db');

(async () => {
  const [email, password, name] = process.argv.slice(2);
  if (!email || !password || password.length < 8) {
    console.log('Usage: node src/create-admin.js EMAIL PASSWORD   (password must be 8+ characters)');
    process.exit(1);
  }
  const e = email.toLowerCase();
  const hash = await bcrypt.hash(password, 10);
  const found = await db.from('users').select('id').eq('email', e).maybeSingle();
  if (found.error) { console.error('❌ Database error:', found.error.message); process.exit(1); }
  const res = found.data
    ? await db.from('users').update({ password_hash: hash, role: 'admin', department: null }).eq('id', found.data.id)
    : await db.from('users').insert({ name: name || 'System Administrator', email: e, password_hash: hash, role: 'admin' });
  if (res.error) { console.error('❌ Failed:', res.error.message); process.exit(1); }
  console.log('✅ Admin ready. Log in at the Admin & Staff Portal with:');
  console.log('   Email   :', e);
  console.log('   Password:', password);
  process.exit(0);
})();
