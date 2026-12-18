import { classLabel, withRanks, type ScoreRow } from '../lib/scores';
import TierBadge from './TierBadge';
import { challengeOf, tierOfRecord } from '../game/scoring';
import { formatDuration } from './GameHud';

const MEDALS: Record<number, string> = { 1: '🥇', 2: '🥈', 3: '🥉' };

function formatDate(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${d.getMonth() + 1}/${d.getDate()}`;
}

/** 순위 목록 (같은 점수는 같은 등수). startRank 로 4위부터 이어서 보여 줄 수 있다 */
export default function RankingList({
  rows,
  highlightId,
  showChallenge = false,
  rankOffset = 0,
  ranked,
}: {
  rows: ScoreRow[];
  highlightId?: number | null;
  showChallenge?: boolean;
  rankOffset?: number;
  /** 이미 등수를 매긴 목록 (명예의 전당에서 시상대와 나눠 쓸 때) */
  ranked?: (ScoreRow & { rank: number })[];
}) {
  const list = ranked ?? withRanks(rows).slice(rankOffset);
  return (
    <ol className="ranking">
      {list.map((r) => (
        <li key={r.id} className={`${r.id === highlightId ? 'me' : ''} ${r.rank <= 3 ? `top top-${r.rank}` : ''}`}>
          <span className="rank">{MEDALS[r.rank] ?? r.rank}</span>
          <span className="name">
            {r.nickname}
            <span className="sub">
              <TierBadge tier={tierOfRecord(r)} />
              {r.grade && <span className="class-chip">{classLabel(r.grade, r.class_no)}</span>}
              {showChallenge && <span className="kind-chip">{challengeOf(r.challenge)?.title ?? '이전 방식'}</span>}
              {r.max_combo >= 3 && <span className="combo-chip">🔥{r.max_combo}</span>}
              {r.duration_ms != null && <span className="time-chip">⏱{formatDuration(r.duration_ms)}</span>}
              <span className="date">{formatDate(r.created_at)}</span>
            </span>
          </span>
          <span className="pts">{r.score.toLocaleString()}</span>
        </li>
      ))}
    </ol>
  );
}
