const jwt = require('jsonwebtoken');
const db = require('./db');
exports.sign = (u) => jwt.sign({ id: u.id }, process.env.JWT_SECRET, { expiresIn: '7d' });
// Always read the latest role/department from the database, so promotions apply instantly
exports.auth = async (req, res, next) => {
  try {
    const p = jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), process.env.JWT_SECRET);
    const { data } = await db.from('users').select('id,name,role,department').eq('id', p.id).maybeSingle();
    if (!data) throw new Error('no user');
    req.user = data; next();
  } catch { res.status(401).json({ error: 'Please log in again' }); }
};
exports.role = (...allowed) => (req, res, next) =>
  allowed.includes(req.user.role) ? next() : res.status(403).json({ error: 'You do not have access to this' });
