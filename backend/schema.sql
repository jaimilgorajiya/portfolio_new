begin;
create schema if not exists extensions;
create extension if not exists vector with schema extensions;
create schema if not exists ask_j;
revoke all on schema ask_j from public, anon, authenticated;
set local search_path = ask_j, extensions, public;
create table if not exists ask_j.entries (
  id text primary key, title text not null, category text not null,
  body text not null, published boolean not null default false
);
create table if not exists ask_j.passages (
  entry_id text not null references ask_j.entries(id) on delete cascade,
  content text not null, embedding vector(384) not null
);
create index if not exists passage_entry on ask_j.passages(entry_id);
alter table ask_j.entries enable row level security;
alter table ask_j.passages enable row level security;
revoke all on all tables in schema ask_j from public, anon, authenticated;
commit;
