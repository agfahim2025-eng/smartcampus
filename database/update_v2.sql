-- Run ONCE in Supabase SQL Editor (after schema.sql): adds the conversation feature
create table if not exists comments (
  id bigint generated always as identity primary key,
  complaint_id bigint references complaints(id) on delete cascade,
  user_id uuid references users(id) on delete cascade,
  message text not null,
  created_at timestamptz default now()
);
alter table comments enable row level security;
