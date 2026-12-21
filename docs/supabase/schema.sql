-- 心迹 DiaryMind 云同步：表结构 + 行级安全（RLS）
-- 用法：Supabase 控制台 → SQL Editor → 新建查询 → 粘贴整段执行
-- 说明：日记正文与分析结果都是客户端加密后的密文，服务端读不到明文。
--       Auth → Providers → Email 里若开着 "Confirm email"，注册后需先去邮箱确认再登录。

-- 1. 主密码的盐与校验块（不含密码，服务端无法解密）
create table if not exists public.vaults (
  user_id uuid primary key references auth.users(id) on delete cascade,
  salt text not null,
  iterations integer not null,
  verifier_iv text not null,
  verifier_cipher text not null,
  created_at bigint not null
);

-- 2. 日记：正文是密文（AES-GCM），服务端只有密文
create table if not exists public.diary_rows (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  entry_date text not null,
  content_cipher text not null,
  content_iv text not null,
  word_count integer not null default 0,
  created_at bigint not null,
  updated_at bigint not null,
  primary key (user_id, id)
);

-- 3. 分析结果：整条 JSON 加密后存放
create table if not exists public.analysis_rows (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  diary_id text not null,
  payload_cipher text not null,
  payload_iv text not null,
  primary key (user_id, id)
);

-- 4. 删除标记（软删除，保证多设备一致）
create table if not exists public.tombstones (
  user_id uuid not null references auth.users(id) on delete cascade,
  diary_id text not null,
  deleted_at bigint not null,
  primary key (user_id, diary_id)
);

-- 行级安全：每个用户只能读写自己的行
alter table public.vaults        enable row level security;
alter table public.diary_rows    enable row level security;
alter table public.analysis_rows enable row level security;
alter table public.tombstones    enable row level security;

drop policy if exists "own vault" on public.vaults;
create policy "own vault" on public.vaults
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own diaries" on public.diary_rows;
create policy "own diaries" on public.diary_rows
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own analyses" on public.analysis_rows;
create policy "own analyses" on public.analysis_rows
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own tombstones" on public.tombstones;
create policy "own tombstones" on public.tombstones
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 给登录用户授权（Supabase 默认通常已有，显式写更稳）
grant select, insert, update, delete on
  public.vaults, public.diary_rows, public.analysis_rows, public.tombstones
  to authenticated;
