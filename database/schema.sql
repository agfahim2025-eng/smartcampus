-- Run this whole file in Supabase: SQL Editor -> New query -> Run
create table users (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text unique not null,
  password_hash text not null,
  role text not null check (role in ('student','faculty','staff','admin','dept_staff')),
  department text,
  created_at timestamptz default now()
);
create table complaints (
  id bigint generated always as identity primary key,
  title text not null,
  category text not null,
  priority text not null default 'Medium' check (priority in ('Low','Medium','High')),
  description text not null,
  status text not null default 'Pending' check (status in ('Pending','Assigned','In-Progress','Resolved')),
  department text,
  user_id uuid references users(id) on delete cascade,
  due_at timestamptz not null,
  resolved_at timestamptz,
  rating int check (rating between 1 and 5),
  feedback text,
  created_at timestamptz default now()
);
create table notifications (
  id bigint generated always as identity primary key,
  user_id uuid references users(id) on delete cascade,
  message text not null,
  is_read boolean default false,
  created_at timestamptz default now()
);
-- Security: RLS on with NO policies = browsers can never read tables directly.
-- Only our Express server (service key) can.
alter table users enable row level security;
alter table complaints enable row level security;
alter table notifications enable row level security;

-- After you register your accounts in the app, promote them:
-- update users set role='admin' where email='admin@example.com';
-- update users set role='dept_staff', department='IT Services' where email='staff@example.com';
