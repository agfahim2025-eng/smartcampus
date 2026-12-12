require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const path = require('path');

for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY', 'JWT_SECRET']) {
  if (!process.env[k]) { console.error(`Missing ${k} in .env`); process.exit(1); }
}
const app = express();
app.use(helmet({ contentSecurityPolicy: false })); // frontend uses inline handlers
app.use(cors());
app.use(express.json({ limit: '100kb' }));
app.get('/api/health', (req, res) => res.json({ status: 'ok', app: 'SmartCampus' }));
app.use('/api', require('./routes'));
app.use(express.static(path.join(__dirname, '..', 'public')));
app.listen(process.env.PORT || 3000, () => console.log('SmartCampus running on port ' + (process.env.PORT || 3000)));

// Self-check on startup: tells you exactly what is wrong with the database connection
require('./db').from('users').select('id').limit(1).then(({ error }) => {
  if (!error) return console.log('✅ Database connected');
  console.error('❌ Database error:', error.message);
  if (/api key|jwt/i.test(error.message)) console.error('👉 Check SUPABASE_SERVICE_KEY in .env (try the Legacy service_role key)');
  else if (/relation|does not exist|schema cache/i.test(error.message)) console.error('👉 Run database/schema.sql (then update_v2.sql) in the Supabase SQL Editor');
  else console.error('👉 Check SUPABASE_URL in .env');
});

(async () => {
  const db = require('./db');
  const v3 = await db.from('complaints').select('assigned_to,resolution').limit(1);
  if (v3.error) console.error('❌ Run database/update_v3.sql in the Supabase SQL Editor (' + v3.error.message + ')');
  const v2 = await db.from('comments').select('id').limit(1);
  if (v2.error) console.error('❌ Run database/update_v2.sql in the Supabase SQL Editor (' + v2.error.message + ')');
  const { ADMIN_EMAIL: e, ADMIN_PASSWORD: p } = process.env;
  if (!e || !p) return console.log('ℹ️  Add ADMIN_EMAIL and ADMIN_PASSWORD to .env to create the first administrator');
  if (p.length < 8) return console.error('❌ ADMIN_PASSWORD must be at least 8 characters');
  const { data } = await db.from('users').select('id,role').eq('email', e.toLowerCase()).maybeSingle();
  if (!data) {
    const { error } = await db.from('users').insert({ name: process.env.ADMIN_NAME || 'System Administrator', email: e.toLowerCase(), password_hash: await require('bcryptjs').hash(p, 10), role: 'admin' });
    console.log(error ? '❌ Could not create admin: ' + error.message : '✅ Administrator account created: ' + e);
  } else if (data.role !== 'admin') {
    await db.from('users').update({ role: 'admin' }).eq('id', data.id);
    console.log('✅ Account promoted to administrator: ' + e);
  } else console.log('✅ Administrator account ready: ' + e);
})();
