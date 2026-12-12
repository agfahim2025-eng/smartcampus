const router = require('express').Router();
const bcrypt = require('bcryptjs');
const db = require('./db');
const { sign, auth, role } = require('./auth');

const SLA_HOURS = { High: 48, Medium: 120, Low: 240 };
const CATS = ['IT', 'Facilities', 'Academic', 'Hostel', 'Library', 'Other'];
const STATUSES = ['Pending', 'Assigned', 'In-Progress', 'Resolved'];
const DEPTS = ['IT Services', 'Facilities', 'Library', 'Academic Affairs', 'Hostel Office'];

const fail = (res, msg, code = 500) => res.status(code).json({ error: msg });
const detail = (e) => { if (e) console.error(e); return e && process.env.NODE_ENV !== 'production' ? ` (${e.message})` : ''; };
const pub = (u) => ({ id: u.id, name: u.name, role: u.role, department: u.department });
async function notify(userIds, message) {
  if (userIds.length) await db.from('notifications').insert(userIds.map((user_id) => ({ user_id, message })));
}
async function idsOf(query) { const { data } = await query; return (data || []).map((x) => x.id); }
// Always read role/department fresh from DB so promotions apply instantly
async function me(req) { const { data } = await db.from('users').select('id,name,role,department').eq('id', req.user.id).single(); return data; }

router.post('/auth/register', async (req, res) => {
  const { name, email, password, role: r } = req.body || {};
  if (!name || name.trim().length < 2) return fail(res, 'Enter your full name', 400);
  if (!/^\S+@\S+\.\S+$/.test(email || '')) return fail(res, 'Enter a valid email address', 400);
  if (!password || password.length < 8) return fail(res, 'Password must be at least 8 characters', 400);
  if (!['student', 'faculty', 'staff'].includes(r)) return fail(res, 'Choose a valid role', 400);
  const { data, error } = await db.from('users')
    .insert({ name: name.trim(), email: email.toLowerCase(), password_hash: await bcrypt.hash(password, 10), role: r })
    .select().single();
  if (error) return error.code === '23505' ? fail(res, 'This email is already registered', 409) : fail(res, 'Could not create account' + detail(error));
  res.json({ token: sign(data), user: pub(data) });
});

router.post('/auth/login', async (req, res) => {
  const { email, password } = req.body || {};
  const { data } = await db.from('users').select('*').eq('email', (email || '').toLowerCase()).maybeSingle();
  if (!data || !(await bcrypt.compare(password || '', data.password_hash))) return fail(res, 'Wrong email or password', 401);
  res.json({ token: sign(data), user: pub(data) });
});

router.get('/complaints', auth, async (req, res) => {
  const u = await me(req);
  let q = db.from('complaints').select('*, users:users!complaints_user_id_fkey(name), staff:users!complaints_assigned_to_fkey(name,department)').order('created_at', { ascending: false });
  if (u.role === 'dept_staff') q = q.eq('assigned_to', u.id);
  else if (u.role !== 'admin') q = q.eq('user_id', u.id);
  const { data, error } = await q;
  error ? fail(res, 'Could not load complaints' + detail(error)) : res.json(data);
});

router.post('/complaints', auth, role('student', 'faculty', 'staff'), async (req, res) => {
  const { title, category, priority, description } = req.body || {};
  if (!title || title.trim().length < 5) return fail(res, 'Title must be at least 5 characters', 400);
  if (!description || description.trim().length < 15) return fail(res, 'Describe the problem in at least 15 characters', 400);
  if (!CATS.includes(category) || !SLA_HOURS[priority]) return fail(res, 'Invalid category or priority', 400);
  const due_at = new Date(Date.now() + SLA_HOURS[priority] * 3600e3).toISOString();
  const { data, error } = await db.from('complaints')
    .insert({ title: title.trim(), category, priority, description: description.trim(), user_id: req.user.id, due_at }).select().single();
  if (error) return fail(res, 'Could not submit complaint' + detail(error));
  await notify([req.user.id], `Complaint #${data.id} received`);
  await notify(await idsOf(db.from('users').select('id').eq('role', 'admin')), `New complaint #${data.id}: ${data.title}`);
  res.json(data);
});

router.patch('/complaints/:id/assign', auth, role('admin'), async (req, res) => {
  const { staff_id } = req.body || {};
  const { data: s } = await db.from('users').select('id,name,department').eq('id', staff_id || '').eq('role', 'dept_staff').maybeSingle();
  if (!s) return fail(res, 'Choose a staff member', 400);
  const { data: c } = await db.from('complaints').select('status').eq('id', req.params.id).maybeSingle();
  if (!c) return fail(res, 'Complaint not found', 404);
  if (c.status === 'Resolved') return fail(res, 'Already resolved', 400);
  const { data, error } = await db.from('complaints')
    .update({ assigned_to: s.id, department: s.department, status: c.status === 'Pending' ? 'Assigned' : c.status })
    .eq('id', req.params.id).select().single();
  if (error) return fail(res, 'Could not assign' + detail(error));
  await notify([data.user_id], `Complaint #${data.id} was assigned to ${s.name}`);
  await notify([s.id], `New complaint #${data.id} assigned to you`);
  res.json(data);
});

router.patch('/complaints/:id/status', auth, role('admin', 'dept_staff'), async (req, res) => {
  const { status, note } = req.body || {};
  if (!STATUSES.includes(status)) return fail(res, 'Invalid status', 400);
  if (status === 'Resolved' && String(note || '').trim().length < 10) return fail(res, 'Write a resolution note of at least 10 characters', 400);
  const u = await me(req);
  const { data: c } = await db.from('complaints').select('department,assigned_to').eq('id', req.params.id).single();
  if (!c) return fail(res, 'Complaint not found', 404);
  if (u.role === 'dept_staff' && c.assigned_to !== u.id) return fail(res, 'This complaint is not assigned to you', 403);
  const { data, error } = await db.from('complaints')
    .update({ status, resolved_at: status === 'Resolved' ? new Date().toISOString() : null, resolution: status === 'Resolved' ? String(note).trim() : null }).eq('id', req.params.id).select().single();
  if (error) return fail(res, 'Could not update status');
  await notify([data.user_id], `Complaint #${data.id} is now ${status}${status === 'Resolved' ? '. Please rate your experience.' : ''}`);
  res.json(data);
});

router.post('/complaints/:id/feedback', auth, async (req, res) => {
  const rating = parseInt((req.body || {}).rating, 10);
  if (!(rating >= 1 && rating <= 5)) return fail(res, 'Rating must be 1 to 5', 400);
  const { data, error } = await db.from('complaints')
    .update({ rating, feedback: String((req.body || {}).feedback || '').slice(0, 500) })
    .eq('id', req.params.id).eq('user_id', req.user.id).eq('status', 'Resolved').select().maybeSingle();
  if (error || !data) return fail(res, 'You can rate only your own resolved complaints', 400);
  res.json(data);
});

router.get('/notifications', auth, async (req, res) => {
  const { data } = await db.from('notifications').select('*').eq('user_id', req.user.id).order('created_at', { ascending: false }).limit(30);
  res.json(data || []);
});
router.post('/notifications/read', auth, async (req, res) => {
  await db.from('notifications').update({ is_read: true }).eq('user_id', req.user.id);
  res.json({ ok: true });
});

router.get('/stats', auth, role('admin'), async (req, res) => {
  const { data = [] } = await db.from('complaints').select('status,category,department,due_at,rating');
  const count = (k) => data.reduce((m, c) => ((m[c[k] || 'Unassigned'] = (m[c[k] || 'Unassigned'] || 0) + 1), m), {});
  const overdue = data.filter((c) => c.status !== 'Resolved' && new Date(c.due_at) < new Date()).length;
  const rated = data.filter((c) => c.rating);
  res.json({
    total: data.length, byStatus: count('status'), byCategory: count('category'), byDepartment: count('department'), overdue,
    sla: data.length ? Math.round(((data.length - overdue) / data.length) * 100) : 100,
    avgRating: rated.length ? (rated.reduce((s, c) => s + c.rating, 0) / rated.length).toFixed(1) : null,
  });
});

router.get('/me', auth, (req, res) => res.json(pub(req.user)));
router.patch('/me', auth, async (req, res) => {
  const name = String((req.body || {}).name || '').trim();
  if (name.length < 2 || name.length > 60) return fail(res, 'Enter your full name', 400);
  await db.from('users').update({ name }).eq('id', req.user.id);
  res.json({ ...pub(req.user), name });
});
router.post('/me/password', auth, async (req, res) => {
  const { current, next } = req.body || {};
  if (!next || next.length < 8) return fail(res, 'Password must be at least 8 characters', 400);
  const { data } = await db.from('users').select('password_hash').eq('id', req.user.id).single();
  if (!(await bcrypt.compare(current || '', data.password_hash))) return fail(res, 'Current password is wrong', 400);
  await db.from('users').update({ password_hash: await bcrypt.hash(next, 10) }).eq('id', req.user.id);
  res.json({ ok: true });
});

async function canSee(req, id) {
  const u = req.user;
  const { data: c } = await db.from('complaints').select('id,user_id,department,assigned_to').eq('id', id).maybeSingle();
  const ok = c && (u.role === 'admin' || c.user_id === u.id || (u.role === 'dept_staff' && c.assigned_to === u.id));
  return ok ? c : null;
}
router.get('/complaints/:id/comments', auth, async (req, res) => {
  const c = await canSee(req, req.params.id);
  if (!c) return fail(res, 'Complaint not found', 404);
  const { data } = await db.from('comments').select('*, users(name,role)').eq('complaint_id', c.id).order('created_at');
  res.json(data || []);
});
router.post('/complaints/:id/comments', auth, async (req, res) => {
  const c = await canSee(req, req.params.id);
  if (!c) return fail(res, 'Complaint not found', 404);
  const message = String((req.body || {}).message || '').trim();
  if (message.length < 2 || message.length > 500) return fail(res, 'Message must be 2 to 500 characters', 400);
  const { error } = await db.from('comments').insert({ complaint_id: c.id, user_id: req.user.id, message });
  if (error) return fail(res, 'Could not send message' + detail(error));
  const to = req.user.id === c.user_id ? (c.assigned_to ? [c.assigned_to] : await idsOf(db.from('users').select('id').eq('role', 'admin'))) : [c.user_id];
  await notify(to, `New message on complaint #${c.id}`);
  res.json({ ok: true });
});

router.get('/users', auth, role('admin'), async (req, res) => {
  const { data } = await db.from('users').select('id,name,email,role,department,created_at').order('created_at', { ascending: false });
  res.json(data || []);
});
router.patch('/users/:id', auth, role('admin'), async (req, res) => {
  const { role: r, department } = req.body || {};
  if (req.params.id === req.user.id) return fail(res, 'You cannot change your own role', 400);
  if (!['student', 'faculty', 'staff', 'admin', 'dept_staff'].includes(r)) return fail(res, 'Invalid role', 400);
  if (r === 'dept_staff' && !DEPTS.includes(department)) return fail(res, 'Choose a department for department staff', 400);
  const { error } = await db.from('users').update({ role: r, department: r === 'dept_staff' ? department : null }).eq('id', req.params.id);
  error ? fail(res, 'Could not update user' + detail(error)) : res.json({ ok: true });
});

router.post('/complaints/:id/claim', auth, role('dept_staff'), async (req, res) => {
  const { data: c } = await db.from('complaints').select('department,status,assigned_to').eq('id', req.params.id).maybeSingle();
  if (!c || c.department !== req.user.department) return fail(res, 'This complaint is not assigned to your department', 403);
  if (c.status === 'Resolved') return fail(res, 'Already resolved', 400);
  const { data, error } = await db.from('complaints').update({ assigned_to: req.user.id, status: 'In-Progress' }).eq('id', req.params.id).select().single();
  if (error) return fail(res, 'Could not take this complaint' + detail(error));
  await notify([data.user_id], `Complaint #${data.id} is now being handled by ${req.user.name}`);
  res.json(data);
});

router.post('/users', auth, role('admin'), async (req, res) => {
  const { name, email, password, role: r, department } = req.body || {};
  if (!name || name.trim().length < 2) return fail(res, 'Enter your full name', 400);
  if (!/^\S+@\S+\.\S+$/.test(email || '')) return fail(res, 'Enter a valid email address', 400);
  if (!password || password.length < 8) return fail(res, 'Password must be at least 8 characters', 400);
  if (!['student', 'faculty', 'staff', 'admin', 'dept_staff'].includes(r)) return fail(res, 'Invalid role', 400);
  if (r === 'dept_staff' && !DEPTS.includes(department)) return fail(res, 'Choose a department for department staff', 400);
  const { error } = await db.from('users').insert({ name: name.trim(), email: email.toLowerCase(), password_hash: await bcrypt.hash(password, 10), role: r, department: r === 'dept_staff' ? department : null });
  if (error) return error.code === '23505' ? fail(res, 'This email is already registered', 409) : fail(res, 'Could not create user' + detail(error));
  res.json({ ok: true });
});

module.exports = router;
