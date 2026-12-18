import { useCallback, useEffect, useState } from 'react';
import {
  describeDbError,
  fetchRanking,
  scoresEnabled,
  withRanks,
  ALL_TIME,
  classFilterReady,
  classLabel,
  todayString,
  type RankingFilter,
  type ScoreRow,
} from '../lib/scores';
import { CHALLENGES, challengeOf, formatLimit, tierOfRecord } from '../game/scoring';
import RankingList from './RankingList';
import TierBadge from './TierBadge';
import { CLASS_NUMBERS, GRADES } from '../lib/player';

/** 2026-12-18 → 12월 18일 (금) */
function dateTitle(date: string) {
  const [y, m, d] = date.split('-').map(Number);
  const day = '일월화수목금토'[new Date(y, m - 1, d).getDay()];
  return `${m}월 ${d}일 (${day})`;
}

function shiftDate(date: string, days: number) {
  const [y, m, d] = date.split('-').map(Number);
  return todayString(new Date(y, m - 1, d + days));
}

/** 명예의 전당: 도전 단계별 상위 기록 (시상대 Top 3 + 나머지 목록).
 *  showPeriod 이면 날짜·학년·반으로 걸러 반마다 그날의 순위를 볼 수 있다 */
export default function HallOfFame({
  limit = 10,
  initial = ALL_TIME(10),
  showPeriod = false,
}: {
  limit?: number;
  initial?: RankingFilter;
  showPeriod?: boolean;
}) {
  const [filter, setFilter] = useState<RankingFilter>(initial);
  const [rows, setRows] = useState<ScoreRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ch = challengeOf(filter.challenge)!;

  const load = useCallback(async () => {
    if (!scoresEnabled) return;
    setRows(null);
    setError(null);
    try {
      setRows(await fetchRanking(filter, limit));
    } catch (e) {
      console.error(e);
      setError(describeDbError(e));
      setRows([]);
    }
  }, [filter, limit]);

  useEffect(() => {
    load();
  }, [load]);

  const ranked = withRanks(rows ?? []);
  const scope = [filter.date ? dateTitle(filter.date) : '전체 기간', classLabel(filter.grade, filter.classNo) || '전체 학년'].join(' · ');
  const today = todayString();
  const podium = ranked.slice(0, 3);
  const rest = ranked.slice(3);

  return (
    <section className="hof card">
      <header className="hof-head">
        <div>
          <h2>🏆 명예의 전당</h2>
          <p className="muted small">
            {showPeriod && <b className="hof-scope">{scope} · </b>}
            {ch.title} ({ch.count}문제 · {formatLimit(ch.limitSec)}) Top {limit} · 같은 점수면 더 빨리 끝낸 순
          </p>
        </div>
        {scoresEnabled && (
          <button className="ghost-btn" onClick={load} aria-label="새로고침">
            ↻
          </button>
        )}
      </header>

      <div className="pill-tabs" role="tablist">
        {CHALLENGES.map((c) => (
          <button
            key={c.count}
            role="tab"
            aria-selected={filter.challenge === c.count}
            className={filter.challenge === c.count ? 'active' : ''}
            onClick={() => setFilter((f) => ({ ...f, challenge: c.count }))}
          >
            {c.tier.emoji} {c.count}문제
          </button>
        ))}
      </div>
      {showPeriod && (
        <div className="hof-filters">
          <div className="date-picker">
            <button className="ghost-btn" aria-label="전날" disabled={!filter.date} onClick={() => filter.date && setFilter((f) => ({ ...f, date: shiftDate(f.date!, -1) }))}>
              ‹
            </button>
            <input
              type="date"
              aria-label="날짜"
              value={filter.date ?? ''}
              max={today}
              onChange={(e) => setFilter((f) => ({ ...f, date: e.target.value || null }))}
            />
            <button
              className="ghost-btn"
              aria-label="다음 날"
              disabled={!filter.date || filter.date >= today}
              onClick={() => filter.date && setFilter((f) => ({ ...f, date: shiftDate(f.date!, 1) }))}
            >
              ›
            </button>
            <button className={`chip-btn ${filter.date === today ? 'active' : ''}`} onClick={() => setFilter((f) => ({ ...f, date: today }))}>
              오늘
            </button>
            <button className={`chip-btn ${!filter.date ? 'active' : ''}`} onClick={() => setFilter((f) => ({ ...f, date: null }))}>
              전체 기간
            </button>
          </div>
          <div className="class-picker">
            <select aria-label="학년" value={filter.grade ?? ''} onChange={(e) => setFilter((f) => ({ ...f, grade: Number(e.target.value) || null }))}>
              <option value="">전체 학년</option>
              {GRADES.map((g) => (
                <option key={g} value={g}>
                  {g}학년
                </option>
              ))}
            </select>
            <select
              aria-label="반"
              value={filter.classNo ?? ''}
              disabled={!filter.grade}
              onChange={(e) => setFilter((f) => ({ ...f, classNo: Number(e.target.value) || null }))}
            >
              <option value="">전체 반</option>
              {CLASS_NUMBERS.map((n) => (
                <option key={n} value={n}>
                  {n}반
                </option>
              ))}
            </select>
          </div>
          {!classFilterReady() && (
            <p className="hint small">학년·반으로 거르려면 선생님이 Supabase 에서 006 SQL 을 실행해야 해요. 지금은 전체 학생 순위가 보여요.</p>
          )}
        </div>
      )}

      {!scoresEnabled ? (
        <p className="hof-empty">랭킹을 쓰려면 .env 에 Supabase 공개 키를 설정하세요.</p>
      ) : error ? (
        <p className="hof-empty error">{error}</p>
      ) : rows === null ? (
        <div className="hof-skeleton" aria-label="불러오는 중">
          {Array.from({ length: 4 }, (_, i) => (
            <span key={i} />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <p className="hof-empty">
          {showPeriod ? `${scope}에는 아직 ${ch.title} 기록이 없어요.` : `아직 ${ch.title} 기록이 없어요.`} 첫 번째 전설이 되어 보세요! 🚀
        </p>
      ) : (
        <>
          <div className="podium">
            {/* 2위 - 1위 - 3위 순서로 놓아 시상대 모양을 만든다 */}
            {[podium[1], podium[0], podium[2]].map((r, i) =>
              r ? (
                <div key={r.id} className={`podium-spot place-${r.rank}`}>
                  <span className="podium-medal">{['🥇', '🥈', '🥉'][r.rank - 1] ?? r.rank}</span>
                  <strong className="podium-name">{r.nickname}</strong>
                  {r.grade && <span className="class-chip">{classLabel(r.grade, r.class_no)}</span>}
                  <TierBadge tier={tierOfRecord(r)} />
                  <span className="podium-score">{r.score.toLocaleString()}</span>
                  <div className="podium-block">{r.rank}</div>
                </div>
              ) : (
                <div key={`empty-${i}`} className="podium-spot empty" />
              ),
            )}
          </div>
          {rest.length > 0 && <RankingList rows={[]} ranked={rest} />}
        </>
      )}
    </section>
  );
}
