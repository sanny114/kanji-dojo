-- Supabase project: kanji-dojo (ref: ejtgwrslbhuqlywipenw)
-- kid_state に子どもごとの設定を入れる列を足す。
-- 中身の例：{"notyet": {"字": 時刻}}（「習ってない」にした字）。学年の選択もあとでここに入れる。
-- 既存の行は '{}' になる。RLS（kid_state_own）は行ごとの決まりなので、そのまま効く。
alter table public.kid_state add column settings jsonb not null default '{}'::jsonb;
