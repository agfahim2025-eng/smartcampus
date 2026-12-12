**Live demo:** https://smartcampus-53pk.onrender.com/
# SmartCampus – Smart University Complaint Management System

Students, faculty and staff submit and track complaints; admins and department staff assign and resolve them.

**Stack:** HTML/CSS/JS · Node.js + Express · Supabase (PostgreSQL) · JWT auth with role-based access

## 
1. In Supabase SQL Editor, run `database/schema.sql`
2. `npm install`
3. Copy `.env.example` to `.env` and fill in your Supabase URL, service key and a long random JWT_SECRET
4. `npm run dev` then open http://localhost:3000

## Roles
- student / faculty / staff: sign up in the app
- admin / dept_staff: sign up, then promote with the SQL at the bottom of `schema.sql`

## Security
Secrets live only in `.env` (git-ignored) and server environment variables. Tables have RLS enabled with no policies, so only the Express server can reach them.

## Database setup (two files, in this order)
1. `database/schema.sql`
2. `database/update_v2.sql` (adds the conversation/comments feature)

## Features
Landing + login/register, English/Bangla switch, dark mode, complaint submission with validation, tracking timeline,
conversation thread per complaint, assignment and status management, department queues, notifications,
SLA/overdue tracking, reports and CSV export, ratings and feedback, user and role management (admin), profile and password change.

## First administrator
Add `ADMIN_EMAIL`, `ADMIN_PASSWORD` (and optionally `ADMIN_NAME`) to `.env`. The server creates the admin automatically on start.
Open the "Admin & Staff Portal" on the landing page to sign in, then create department staff from **Users → Add user**.

## Database files (run in this order)
`schema.sql` → `update_v2.sql` → `update_v3.sql`
