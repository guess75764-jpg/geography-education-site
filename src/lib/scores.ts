import { supabase } from './supabase';
import { getPlayerKey } from './player';
import type { PlayStyle, QuizType } from '../game/useGame';
import type { ChallengeCount } from '../game/scoring';

export interface ScoreRow {
  id: number;
  nickname: string;
  score: number;
  max_score: number;
  correct_count: number;
  total: number; // 실제로 푼 문제 수
  quiz_kind: QuizType;
  game_mode: PlayStyle;
  max_combo: number;
  duration_ms: number | null; // 걸린 시간
  challenge: ChallengeCount | null; // 도전 단계 (10·20·40·60문제)
  grade?: number | null; // 학년 (006 SQL 실행 후)
  class_no?: number | null; // 반
  created_at: string;
}

/** 공개된 열 (기록 주인 해시는 DB 가 숨김) */
const BASE_COLUMNS = 'id,nickname,score,max_score,correct_count,total,quiz_kind,game_mode,max_combo,duration_ms,challenge,created_at';
const CLASS_COLUMNS = `${BASE_COLUMNS},grade,class_no`;

/** 학년·반 열이 DB 에 있는지 (006 SQL 실행 여부). 처음 실패하면 false 로 바꾸고 예전 방식으로 동작 */
let hasClassColumns = true;
const isMissing = (e: unknown) => ['42703', 'PGRST204', 'PGRST202', '42883'].includes((e as { code?: string } | null)?.code ?? '');

export interface NewScore {
  nickname: string;
  challenge: ChallengeCount;
  score: number;
  correct_count: number;
  total: number;
  max_combo: number;
  duration_ms: number;
  grade: number | null;
  class_no: number | null;
}

/** 명예의 전당 필터: 도전 단계 + 날짜(없으면 전체 기간) + 학년·반(없으면 전체) */
export interface RankingFilter {
  challenge: ChallengeCount;
  /** 'YYYY-MM-DD' (이 컴퓨터 시간 기준 하루). null 이면 전체 기간 */
  date: string | null;
  grade: number | null;
  classNo: number | null;
}

export const ALL_TIME = (challenge: ChallengeCount): RankingFilter => ({ challenge, date: null, grade: null, classNo: null });

/** 오늘 날짜 'YYYY-MM-DD' (이 컴퓨터 시간 기준) */
export function todayString(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** 학년·반 표시: 2학년 3반 */
export const classLabel = (grade?: number | null, classNo?: number | null) =>
  grade ? `${grade}학년${classNo ? ` ${classNo}반` : ''}` : '';

export const scoresEnabled = supabase !== null;

/** 'YYYY-MM-DD' 하루의 시작·끝 (이 컴퓨터 시간대 기준) */
function dayRange(date: string): [string, string] {
  const [y, m, d] = date.split('-').map(Number);
  return [new Date(y, m - 1, d).toISOString(), new Date(y, m - 1, d + 1).toISOString()];
}

function baseQuery(f: RankingFilter, columns: string, head = false) {
  let q = supabase!
    .from('scores')
    .select(columns, head ? { count: 'exact', head: true } : undefined)
    .eq('game_mode', 'timeattack')
    .eq('challenge', f.challenge);
  if (f.date) {
    const [from, to] = dayRange(f.date);
    q = q.gte('created_at', from).lt('created_at', to);
  }
  if (hasClassColumns && f.grade) q = q.eq('grade', f.grade);
  if (hasClassColumns && f.classNo) q = q.eq('class_no', f.classNo);
  return q;
}

/** 학년·반 열이 없을 때(006 SQL 실행 전) 예전 방식으로 한 번 더 시도 */
async function withClassFallback<T>(run: () => PromiseLike<{ data: T; error: unknown }>): Promise<T> {
  let { data, error } = await run();
  if (error && hasClassColumns && isMissing(error)) {
    hasClassColumns = false;
    ({ data, error } = await run());
  }
  if (error) throw error;
  return data;
}

/** 학년·반으로 거를 수 있는지 (006 SQL 실행 여부) */
export const classFilterReady = () => hasClassColumns;

/** DB 오류를 학생이 이해할 수 있는 말로 바꾼다 */
export function describeDbError(e: unknown): string {
  const code = (e as { code?: string } | null)?.code;
  // 표·열·함수가 없음 → SQL 을 아직 실행하지 않음
  if (code === 'PGRST205' || code === 'PGRST204' || code === 'PGRST202' || code === '42P01' || code === '42703' || code === '42883') {
    return '점수 저장소가 아직 준비되지 않았어요. 선생님께 Supabase SQL 실행을 부탁하세요.';
  }
  if (code === '23514') return '저장할 수 없는 값이 있어요. (별명은 1~20자)';
  if (code === '42501') return '권한이 없어요. (관리자 로그인이 필요해요)';
  return '서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.';
}

export interface MyScore {
  id: number;
  score: number;
  correct_count: number;
  total: number;
  duration_ms: number | null;
  created_at: string;
}

/** 이 브라우저 + 이 별명으로 남긴 같은 도전의 이전 기록 */
export async function findMyScores(nickname: string, challenge: ChallengeCount): Promise<MyScore[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc('find_my_scores', {
    p_secret: getPlayerKey(),
    p_nickname: nickname.trim(),
    p_challenge: challenge,
  });
  if (error) throw error;
  return (data ?? []) as MyScore[];
}

/** 기록 저장. replace=true 면 내 이전 기록(같은 도전)을 지우고 저장한다. 새 기록 id 를 돌려준다 */
export async function submitScore(row: NewScore, replace: boolean): Promise<number> {
  if (!supabase) throw new Error('Supabase 가 설정되지 않았습니다.');
  const args = {
    p_secret: getPlayerKey(),
    p_nickname: row.nickname.trim(),
    p_challenge: row.challenge,
    p_score: row.score,
    p_correct: row.correct_count,
    p_total: row.total,
    p_max_combo: row.max_combo,
    p_duration_ms: row.duration_ms,
    p_replace: replace,
  };
  const data = await withClassFallback(() =>
    supabase!.rpc('submit_score', hasClassColumns ? { ...args, p_grade: row.grade, p_class_no: row.class_no } : args),
  );
  return Number(data);
}

export async function fetchRanking(f: RankingFilter, limit = 10): Promise<ScoreRow[]> {
  if (!supabase) return [];
  const data = await withClassFallback(() =>
    baseQuery(f, hasClassColumns ? CLASS_COLUMNS : BASE_COLUMNS)
      .order('score', { ascending: false })
      .order('duration_ms', { ascending: true, nullsFirst: false }) // 같은 점수면 더 빨리 끝낸 기록이 위
      .order('created_at', { ascending: true })
      .limit(limit),
  );
  return data as unknown as ScoreRow[];
}

/** 이 점수가 몇 위인지 (같은 점수는 같은 등수) 와 전체 기록 수 */
export async function fetchRankOf(f: RankingFilter, score: number): Promise<{ rank: number; count: number }> {
  if (!supabase) return { rank: 0, count: 0 };
  const [higher, all] = await Promise.all([baseQuery(f, 'id', true).gt('score', score), baseQuery(f, 'id', true)]);
  if (higher.error) throw higher.error;
  if (all.error) throw all.error;
  return { rank: (higher.count ?? 0) + 1, count: all.count ?? 0 };
}

/** 같은 점수에 같은 등수를 매긴다: 100, 90, 90, 80 → 1, 2, 2, 4 */
export function withRanks<T extends { score: number }>(rows: T[]): (T & { rank: number })[] {
  let prev: { score: number; rank: number } | null = null;
  return rows.map((r, i) => {
    const rank = prev && prev.score === r.score ? prev.rank : i + 1;
    prev = { score: r.score, rank };
    return { ...r, rank };
  });
}

// ───────────── 관리자 전용 (DB 보안 규칙상 관리자 로그인 상태에서만 성공) ─────────────

/** 관리 화면용 기록 목록: 별명 검색, 도전 단계 필터 */
export async function fetchScoresAdmin(opts: { challenge: ChallengeCount | 'all'; search: string; limit?: number }): Promise<ScoreRow[]> {
  if (!supabase) return [];
  const data = await withClassFallback(() => {
    let q = supabase!.from('scores').select(hasClassColumns ? CLASS_COLUMNS : BASE_COLUMNS);
    if (opts.challenge !== 'all') q = q.eq('challenge', opts.challenge);
    const term = opts.search.trim();
    if (term) q = q.ilike('nickname', `%${term.replace(/[%_]/g, (m) => '\\' + m)}%`);
    return q.order('created_at', { ascending: false }).limit(opts.limit ?? 300);
  });
  return data as unknown as ScoreRow[];
}

/** 기록 삭제. 실제로 지워진 개수를 돌려준다 (권한이 없으면 0) */
export async function deleteScores(ids: number[]): Promise<number> {
  if (!supabase || ids.length === 0) return 0;
  const { data, error } = await supabase.from('scores').delete().in('id', ids).select('id');
  if (error) throw error;
  return data?.length ?? 0;
}
