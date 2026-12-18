-- 기록에 학년·반을 저장하고(명예의 전당을 날짜·반별로 보기 위해), 늘어난 제한 시간에 맞춰 점수 검사를 고친다.
-- 005 까지 실행한 뒤, SQL Editor 에 전체를 붙여넣고 Run 하세요. 여러 번 실행해도 안전합니다.

-- 1) 학년·반 열
alter table public.scores add column if not exists grade smallint;
alter table public.scores add column if not exists class_no smallint;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'scores_grade_check') then
    alter table public.scores add constraint scores_grade_check check (grade is null or grade between 1 and 6);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'scores_class_no_check') then
    alter table public.scores add constraint scores_class_no_check check (class_no is null or class_no between 1 and 30);
  end if;
end $$;

-- 날짜·반별 순위를 빨리 찾기 위한 색인
create index if not exists scores_class_day_idx on public.scores (challenge, grade, class_no, created_at);

-- 학생(anon)도 학년·반은 볼 수 있게 (owner_hash 는 계속 숨김)
grant select (grade, class_no) on public.scores to anon, authenticated;

-- 2) 기록 저장 함수: 학년·반 추가, 최대 점수 검사 확대
drop function if exists public.submit_score(text, text, integer, integer, integer, integer, integer, integer, boolean);

create or replace function public.submit_score(
  p_secret      text,
  p_nickname    text,
  p_challenge   integer,
  p_score       integer,
  p_correct     integer,
  p_total       integer,
  p_max_combo   integer,
  p_duration_ms integer,
  p_replace     boolean  default false, -- true 면 이 학생의 같은 도전 이전 기록을 지우고 저장
  p_grade       smallint default null,  -- 학년
  p_class_no    smallint default null   -- 반
)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hash text;
  v_id   bigint;
begin
  if p_secret is null or char_length(p_secret) < 16 then
    raise exception '잘못된 학생 열쇠' using errcode = '22023';
  end if;
  if p_challenge not in (10, 20, 40, 60) or p_total > p_challenge then
    raise exception '잘못된 도전 단계' using errcode = '22023';
  end if;
  -- 문제 하나의 최대 점수: (100 + 속도 최대 250) × 콤보 3 = 1,050점
  -- 남은 시간 보너스 최대: 600초(지리박사 10분) × 50점 = 30,000점
  if p_score > p_correct * 1050 + 30000 then
    raise exception '점수가 너무 높음' using errcode = '22023';
  end if;

  v_hash := encode(extensions.digest(p_secret, 'sha256'), 'hex');

  if p_replace then
    delete from public.scores
     where owner_hash = v_hash and challenge = p_challenge and nickname = btrim(p_nickname);
  end if;

  insert into public.scores
    (nickname, score, max_score, correct_count, total, quiz_kind, game_mode, max_combo, duration_ms, challenge, owner_hash, grade, class_no)
  values
    (btrim(p_nickname), p_score, greatest(p_score, 1), p_correct, p_total, 'hint', 'timeattack',
     p_max_combo, p_duration_ms, p_challenge, v_hash, p_grade, p_class_no)
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.submit_score(text, text, integer, integer, integer, integer, integer, integer, boolean, smallint, smallint) from public;
grant execute on function public.submit_score(text, text, integer, integer, integer, integer, integer, integer, boolean, smallint, smallint) to anon, authenticated;

notify pgrst, 'reload schema';
