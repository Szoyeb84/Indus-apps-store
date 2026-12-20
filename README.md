# INDUS APPS Store

Build. Discover. Grow.

An app store built on honesty: no fake ratings, no fake downloads, clear
information for every app, and a first chance for small developers.

## Structure

- `index.html` — the store website (dark, Play Store-style, English UI)
- `config.js` — public Supabase config (publishable key only; row level
  security protects the data, secret keys never live in this repo)
- `db/001_schema.sql` — database schema and security policies

## Principles

- One normal login; the role comes from the database, never from a
  role-chooser on the login page.
- Developer area lives inside the store site. Team and Admin panels are
  separate sites; one unified panel will serve every INDUS project.
- Security first: RLS on every table, least-privilege roles, secret keys
  server-side only.
- Sach Wala Store, Chhote Developer Ka Store, App Request Board.

Owner and developer: Zoyeb (Szoyeb84).

## Project structure

```
index.html            Store page shell
assets/css/styles.css Design (dark Play Store-style theme)
assets/js/config.js   Public Supabase connection (publishable key, RLS protected)
assets/js/app.js      Store UI: home, app detail, request board, library
assets/js/auth.js     One normal login; role read from the database
db/001_schema.sql     Database tables, security (RLS) and seed data
```

Admin Panel and Team Panel will live as separate sites, as planned.
