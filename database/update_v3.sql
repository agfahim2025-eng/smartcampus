-- Run ONCE in Supabase SQL Editor: adds "who handles it" and "resolution note"
alter table complaints add column if not exists assigned_to uuid references users(id) on delete set null;
alter table complaints add column if not exists resolution text;
