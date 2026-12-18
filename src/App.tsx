import { useEffect, useMemo, useRef, useState } from 'react';
import { areaOf, warmGeoCache } from './lib/geoCache';
import WorldMap, { type MapClick, type MapFocus, type MapLabel, type MapMarker } from './components/WorldMap';
import LearnPanel from './components/LearnPanel';
import GamePanel from './components/GamePanel';
import GameHud, { type FloatingPoint } from './components/GameHud';
import ReviewList from './components/ReviewList';
import RankingPage from './components/RankingPage';
import HomePage from './components/HomePage';
import AtlasPage from './components/AtlasPage';
import AdminPage from './components/admin/AdminPage';
import Celebration, { usePreloadCharacters } from './components/Celebration';
import { useWorldData } from './hooks/useWorldData';
import { useConcepts } from './hooks/useConcepts';
import { useGame } from './game/useGame';
import { useStudy } from './game/useStudy';
import StudyPanel from './components/StudyPanel';
import type { ChallengeCount } from './game/scoring';
import { answerCountryIds } from './lib/concepts';
import { challengeOf, comboMultiplier } from './game/scoring';
import { fireComboLevelUp, fireCorrect } from './game/fx';
import { CITIES } from './data/cities';
import atlas from './data/atlas.json';
import { colorAt } from './data/palette';
import { ALL_TIME, todayString, type RankingFilter } from './lib/scores';
import { loadPlayerClass, savePlayerClass, type PlayerClass } from './lib/player';
import type { HighlightMap, LearnView, Mode } from './types';

const CITY_BY_ID = new Map(CITIES.map((c) => [c.id, c]));
const WORLD: MapFocus = { countryIds: [], points: [] };

/** 목록에 있으면 빼고, 없으면 끝에 추가 */
const toggleIn = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

const NAV: [Mode, string][] = [
  ['home', '🏠 홈'],
  ['atlas', '🗺️ 백지도 학습'],
  ['learn', '📖 학습'],
  ['game', '🎯 게임'],
  ['ranking', '🏆 명예의 전당'],
];

export default function App() {
  const countries = useWorldData();
  const countryById = useMemo(() => new Map(countries.map((c) => [c.id, c])), [countries]);

  // 주소 끝이 #admin 이면 관리자 화면으로 바로 연다
  const [mode, setMode] = useState<Mode>(() => (window.location.hash === '#admin' ? 'admin' : 'home'));
  useEffect(() => {
    const onHash = () => window.location.hash === '#admin' && setMode('admin');
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // 개념+위치 문제: 관리자가 등록한 개념 (없으면 기본 개념)
  const concepts = useConcepts();

  // ── 학습 모드: 국가 지도 / 도시 지도 각각 여러 개 선택 ──
  const [learnView, setLearnView] = useState<LearnView>('country');
  const [selCountries, setSelCountries] = useState<string[]>([]);
  const [selCities, setSelCities] = useState<string[]>([]);
  // 지도별 확대 요청 (패널에서 고를 때만 이동하고, 지도를 직접 클릭할 때는 그대로 둔다)
  const [countryFocus, setCountryFocus] = useState<MapFocus | null>(null);
  const [cityFocus, setCityFocus] = useState<MapFocus | null>(null);

  const fitCountries = (ids: string[]) => setCountryFocus(ids.length ? { countryIds: ids, points: [] } : WORLD);
  const fitCities = (ids: string[]) =>
    setCityFocus(
      ids.length
        ? {
            countryIds: [],
            points: ids.flatMap((id) => {
              const c = CITY_BY_ID.get(id);
              return c ? [[c.lon, c.lat] as [number, number]] : [];
            }),
          }
        : WORLD,
    );

  const toggleCountry = (id: string, zoomToFit: boolean) => {
    const next = toggleIn(selCountries, id);
    setSelCountries(next);
    if (zoomToFit) fitCountries(next);
  };
  const toggleCity = (id: string, zoomToFit: boolean) => {
    const next = toggleIn(selCities, id);
    setSelCities(next);
    if (zoomToFit) fitCities(next);
  };

  // ── 게임 모드 ──
  const game = useGame(countries, CITIES, concepts.hints);
  // 타임어택 별명 (다음에 왔을 때도 기억)
  const [playerName, setPlayerName] = useState(() => {
    try {
      return localStorage.getItem('geo-quiz:nickname') ?? '';
    } catch {
      return '';
    }
  });
  const changePlayerName = (name: string) => {
    setPlayerName(name);
    try {
      localStorage.setItem('geo-quiz:nickname', name.trim());
    } catch {
      /* 저장 못 해도 무시 */
    }
  };
  // 학년·반 (게임 시작 전에 꼭 선택, 다음에 왔을 때도 기억)
  const [playerClass, setPlayerClass] = useState<PlayerClass>(loadPlayerClass);
  const changePlayerClass = (c: PlayerClass) => {
    setPlayerClass(c);
    savePlayerClass(c);
  };
  // ── 개념 공부 ──
  const study = useStudy(concepts.hints);
  usePreloadCharacters();

  // ── 명예의 전당 ──
  const [rankingFilter, setRankingFilter] = useState<RankingFilter>(() => ({ ...ALL_TIME(10), date: todayString() }));

  const switchMode = (m: Mode) => {
    setMode(m);
    game.reset();
    // 관리자 화면을 벗어나면 주소의 #admin 을 지운다
    if (m !== 'admin' && window.location.hash === '#admin') history.replaceState(null, '', window.location.pathname + window.location.search);
  };
  // 홈의 도전 카드: 별명 입력과 잠금 확인이 필요하므로 시작 화면을 연다
  const startFromHome = (challenge: ChallengeCount) => {
    switchMode('game');
    game.setStyle('timeattack');
    game.setChallenge(challenge);
  };
  const openStudy = () => {
    setLearnView('study');
    switchMode('learn');
  };
  const openRankingFromGame = () => {
    // 게임을 마치고 보면: 오늘 + 우리 반 순위
    setRankingFilter({ challenge: game.challenge, date: todayString(), grade: playerClass.grade, classNo: playerClass.classNo });
    switchMode('ranking');
  };

  // ── 정답/오답 연출: 폭죽, 점수 팝업, 캐릭터 ──
  const mapAreaRef = useRef<HTMLElement>(null);
  const lastClick = useRef({ clientX: 0, clientY: 0, x: 0, y: 0 });
  const [floats, setFloats] = useState<FloatingPoint[]>([]);
  const [cheer, setCheer] = useState<{ id: number; combo: number } | null>(null);

  useEffect(() => {
    const r = game.lastResult;
    if (!r) return;
    const { clientX, clientY, x, y } = lastClick.current;
    const id = Date.now();
    setFloats((fs) => [...fs, { id, x, y, text: r.correct ? `+${r.points}` : 'MISS', good: r.correct }]);
    // 팝업마다 1초 뒤 사라짐 (다음 문제로 넘어가도 취소하지 않음)
    setTimeout(() => setFloats((fs) => fs.filter((f) => f.id !== id)), 1000);
    if (!r.correct) {
      setCheer(null); // 틀리면 앞 문제의 축하 캐릭터는 바로 내린다
      return;
    }
    fireCorrect(clientX, clientY, r.combo);
    if (comboMultiplier(r.combo) > comboMultiplier(r.combo - 1)) fireComboLevelUp();
    setCheer({ id, combo: r.combo });
  }, [game.lastResult]);

  // 캐릭터는 다음 문제로 넘어가도 1.7초 동안 보였다가 사라진다 (새 정답이 나오면 교체)
  useEffect(() => {
    if (!cheer) return;
    const id = setTimeout(() => setCheer(null), 1700);
    return () => clearTimeout(id);
  }, [cheer]);
  // 새 게임을 시작하거나 화면을 바꾸면 남은 연출을 정리
  useEffect(() => {
    if (game.phase === 'ready' || game.phase === 'countdown' || mode !== 'game') {
      setCheer(null);
      setFloats([]);
    }
  }, [game.phase, mode]);

  // ── 지도 클릭 처리 ──
  const handleMapClick = ({ country, lonLat, markerId }: MapClick) => {
    if (mode === 'learn') {
      if (learnView === 'study') study.answer(country && !country.id.startsWith('x-') ? country.id : null, lonLat);
      if (learnView === 'country' && country && !country.id.startsWith('x-')) toggleCountry(country.id, false);
      if (learnView === 'city' && markerId) toggleCity(markerId, false);
    } else if (mode === 'game') {
      game.submit(country?.id ?? null, lonLat);
    }
  };
  // 폭죽·점수 팝업 위치를 위해 클릭 좌표를 기억 (지도 클릭 처리보다 먼저 실행됨)
  const rememberClick = (e: React.MouseEvent) => {
    const rect = mapAreaRef.current?.getBoundingClientRect();
    lastClick.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      x: e.clientX - (rect?.left ?? 0),
      y: e.clientY - (rect?.top ?? 0),
    };
  };

  // ── 학습 모드 지도 색/점 ──
  const countryFills = useMemo(() => Object.fromEntries(selCountries.map((id, i) => [id, colorAt(i)])), [selCountries]);
  const cityMarkers = useMemo<MapMarker[]>(() => {
    const unselected: MapMarker[] = [];
    const selected: MapMarker[] = [];
    for (const c of CITIES) {
      const idx = selCities.indexOf(c.id);
      const country = countryById.get(c.countryId)?.nameKo;
      const name = country ? `${c.nameKo} (${country})` : c.nameKo;
      if (idx >= 0) selected.push({ ...c, name, tone: 'selected', color: colorAt(idx), label: c.nameKo });
      else unselected.push({ ...c, name, tone: 'city' });
    }
    return [...unselected, ...selected]; // 선택한 점이 위에 그려지도록
  }, [selCities, countryById]);

  // 나라 코드 → 한국어 이름 (지도 이름표용)
  const nameOf = (id: string | null | undefined) => (id ? countryById.get(id)?.nameKo ?? null : null);
  // ── 개념 공부 지도: 틀리면 고른 곳 빨강(다시 고를 수 있게 정답은 숨김), 맞히거나 정답 보기면 정답 초록 + 이름표 ──
  const studyView = useMemo(() => {
    const highlights: HighlightMap = {};
    const markers: MapMarker[] = [];
    const labels: MapLabel[] = [];
    const h = study.current;
    const c = study.lastClick;
    const done = study.status === 'correct' || study.status === 'revealed';
    if (h) {
      const isPoint = h.kind === 'city' && h.lon !== undefined && h.lat !== undefined;
      const clickedAt = c?.lonLat ? { lon: c.lonLat[0], lat: c.lonLat[1] } : null;
      const clickedName = nameOf(c?.countryId);
      if (study.status === 'wrong' && c) {
        if (isPoint && clickedAt) markers.push({ id: 'clicked', ...clickedAt, tone: 'wrong' });
        else if (c.countryId) highlights[c.countryId] = 'wrong';
        if (clickedAt) labels.push({ id: 'clicked', text: `✗ ${clickedName ?? '바다'}`, tone: 'wrong', ...clickedAt, offsetY: 22 });
      }
      if (done) {
        const cityCountry = nameOf(h.countryId);
        if (isPoint) {
          markers.push({ id: 'answer', lon: h.lon!, lat: h.lat!, tone: 'correct' });
          labels.push({ id: 'answer', text: `${study.status === 'correct' ? '✓ ' : '정답 '}${h.answer}${cityCountry ? ` (${cityCountry})` : ''}`, tone: 'correct', lon: h.lon!, lat: h.lat!, offsetY: -22 });
        } else {
          for (const id of answerCountryIds(h)) highlights[id] = 'correct'; // 복수 정답이면 모두 초록
          if (study.status === 'correct' && clickedAt) {
            labels.push({ id: 'clicked', text: `✓ ${clickedName}`, tone: 'correct', ...clickedAt, offsetY: 22 });
          } else {
            for (const id of answerCountryIds(h)) labels.push({ id: `answer-${id}`, text: `정답 ${nameOf(id) ?? ''}`, tone: 'correct', countryId: id });
          }
        }
      }
    }
    return { highlights, markers, labels };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [study.current, study.lastClick, study.status, countryById]);
  const [studyFocus, setStudyFocus] = useState<MapFocus | null>(null);
  useEffect(() => {
    const h = study.current;
    if (!h) return;
    if (study.status === 'correct' || study.status === 'revealed') {
      setStudyFocus(
        h.kind === 'city' && h.lon !== undefined && h.lat !== undefined
          ? { countryIds: [], points: [[h.lon, h.lat]] }
          : { countryIds: answerCountryIds(h), points: [] },
      );
    } else if (study.status === 'asking') {
      setStudyFocus(WORLD);
    }
  }, [study.current, study.status]);

  // ── 게임 모드 지도: 답한 직후 정답(초록)과 내가 고른 곳(빨강) + 이름표 ──
  // 맞히면 클릭한 곳의 이름, 틀리면 클릭한 곳의 이름과 정답 이름을 지도 위에 띄운다
  const showGameNames =
    game.style === 'timeattack' && !!challengeOf(game.challenge)?.countryNames && ['countdown', 'playing', 'answered'].includes(game.phase);
  useEffect(() => warmGeoCache(countries), [countries]);
  const countryArea = useMemo(() => new Map(countries.map((c) => [c.id, areaOf(c)])), [countries]);
  // 이름을 보여 줄 나라: 수도가 있는 나라 + 어느 정도 큰 땅 (버뮤다 같은 작은 속령, 남극은 제외)
  const namedCountryIds = useMemo(() => {
    const withCapital = new Set(atlas.cities.filter((c) => c.capital).map((c) => c.countryId));
    return new Set(
      countries.filter((c) => !c.id.startsWith('x-') && c.id !== '010' && (withCapital.has(c.id) || (countryArea.get(c.id) ?? 0) > 0.003)).map((c) => c.id),
    );
  }, [countries, countryArea]);
  const gameView = useMemo(() => {
    const highlights: HighlightMap = {};
    const markers: MapMarker[] = [];
    const labels: MapLabel[] = [];
    const q = game.current;
    const a = game.lastResult;
    if (q && a) {
      const clickedName = nameOf(a.clickedCountryId);
      const clickedAt = a.clickedLonLat ? { lon: a.clickedLonLat[0], lat: a.clickedLonLat[1] } : null;
      if (q.target.type === 'country') {
        const answers = [q.target.countryId, ...(q.target.altIds ?? [])];
        for (const id of answers) highlights[id] = 'correct';
        if (a.correct) {
          if (clickedAt) labels.push({ id: 'clicked', text: `✓ ${clickedName}`, tone: 'correct', ...clickedAt, offsetY: 22 });
        } else {
          if (a.clickedCountryId) highlights[a.clickedCountryId] = 'wrong';
          if (clickedAt) labels.push({ id: 'clicked', text: `✗ ${clickedName ?? '바다'}`, tone: 'wrong', ...clickedAt, offsetY: 22 });
          for (const id of answers) labels.push({ id: `answer-${id}`, text: `정답 ${nameOf(id) ?? ''}`, tone: 'correct', countryId: id });
        }
      } else {
        const { lon, lat } = q.target;
        const cityCountry = nameOf(q.target.countryId);
        markers.push({ id: 'answer', lon, lat, tone: 'correct' });
        if (a.correct) {
          labels.push({ id: 'answer', text: `✓ ${q.answerName}${cityCountry ? ` (${cityCountry})` : ''}`, tone: 'correct', lon, lat, offsetY: -22 });
        } else {
          if (clickedAt) {
            markers.push({ id: 'clicked', ...clickedAt, tone: 'wrong' });
            labels.push({ id: 'clicked', text: `✗ ${clickedName ?? '바다'}`, tone: 'wrong', ...clickedAt, offsetY: 22 });
          }
          labels.push({ id: 'answer', text: `정답 ${q.answerName}${cityCountry ? ` (${cityCountry})` : ''}`, tone: 'correct', lon, lat, offsetY: -22 });
        }
      }
    }
    // 지리 실버·골드 도전은 지도에 나라 이름을 보여 준다 (수능 1등급·지리박사는 백지도)
    if (showGameNames) {
      for (const l of labels) l.priority = 1e9; // 정답·오답 이름표가 먼저
      const taken = new Set([...Object.keys(highlights)]);
      for (const c of countries) {
        if (!namedCountryIds.has(c.id) || taken.has(c.id)) continue;
        labels.push({ id: `n-${c.id}`, text: c.nameKo, tone: 'country', countryId: c.id, priority: (countryArea.get(c.id) ?? 0) * 1e5 });
      }
    }
    return { highlights, markers, labels };
    // nameOf 는 countryById 에만 의존
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.current, game.lastResult, countryById, showGameNames, countryArea, namedCountryIds]);

  return (
    <div className="app">
      <header className="topbar">
        <h1>
          <span className="logo">🌏</span> 세계지도 퀴즈
        </h1>
        <nav className="tabs">
          {NAV.map(([m, label]) => (
            <button key={m} className={mode === m ? 'active' : ''} onClick={() => switchMode(m)}>
              {label}
            </button>
          ))}
        </nav>
      </header>

      {mode === 'home' ? (
        <main className="page">
          <HomePage onStart={startFromHome} onStudy={openStudy} onPlay={() => switchMode('game')} onAtlas={() => switchMode('atlas')} />
        </main>
      ) : mode === 'admin' ? (
        <main className="page">
          <AdminPage countries={countries} countryById={countryById} onConceptsChanged={concepts.reload} />
        </main>
      ) : mode === 'atlas' ? (
        <main className="layout">
          <AtlasPage countries={countries} countryById={countryById} />
        </main>
      ) : mode === 'ranking' ? (
        <main className="page narrow">
          <RankingPage initial={rankingFilter} />
        </main>
      ) : (
        <main className="layout">
          <div className="map-column">
            <section className="map-area" ref={mapAreaRef} onClickCapture={rememberClick}>
              {mode === 'learn' && learnView === 'country' && (
                <WorldMap key="learn-country" countries={countries} fillColors={countryFills} focus={countryFocus} onMapClick={handleMapClick} />
              )}
              {mode === 'learn' && learnView === 'study' && (
                <WorldMap
                  key="learn-study"
                  countries={countries}
                  highlights={studyView.highlights}
                  labels={studyView.labels}
                  markers={studyView.markers}
                  focus={studyFocus}
                  onMapClick={handleMapClick}
                  showTooltip={false}
                />
              )}
              {mode === 'learn' && learnView === 'city' && (
                <WorldMap
                  key="learn-city"
                  countries={countries}
                  markers={cityMarkers}
                  markerScale={1.3}
                  focus={cityFocus}
                  onMapClick={handleMapClick}
                />
              )}
              {mode === 'game' && (
                <>
                  <WorldMap
                    key="game"
                    countries={countries}
                    highlights={gameView.highlights}
                    labels={gameView.labels}
                    markers={gameView.markers}
                    labelMode={showGameNames ? 'hide' : 'shift'}
                    onMapClick={handleMapClick}
                    showTooltip={false}
                  />
                  <GameHud game={game} floats={floats} />
                  {cheer && <Celebration key={cheer.id} combo={cheer.combo} />}
                </>
              )}
            </section>
            {mode === 'game' && game.phase === 'finished' && <ReviewList results={game.results} />}
          </div>

          {mode === 'learn' ? (
            <LearnPanel
              hints={concepts.hints}
              study={<StudyPanel study={study} countryById={countryById} source={concepts.source} />}
              view={learnView}
              onViewChange={setLearnView}
              countries={countries}
              cities={CITIES}
              countryById={countryById}
              selectedCountryIds={selCountries}
              selectedCityIds={selCities}
              onToggleCountry={(id) => toggleCountry(id, true)}
              onToggleCity={(id) => toggleCity(id, true)}
              onClear={() => {
                if (learnView === 'country') {
                  setSelCountries([]);
                  fitCountries([]);
                } else {
                  setSelCities([]);
                  fitCities([]);
                }
              }}
              onShowAll={() => (learnView === 'country' ? fitCountries(selCountries) : fitCities(selCities))}
            />
          ) : (
            <GamePanel
              game={game}
              countryById={countryById}
              onOpenRanking={openRankingFromGame}
              conceptSource={concepts.source}
              playerName={playerName}
              onPlayerNameChange={changePlayerName}
              playerClass={playerClass}
              onPlayerClassChange={changePlayerClass}
            />
          )}
        </main>
      )}
      <footer className="footer">
        <span>🌏 세계지도 퀴즈 · 통합사회·수능 지리 학습용</span>
        <button className="link small" onClick={() => switchMode('admin')}>
          🔐 관리자
        </button>
      </footer>
    </div>
  );
}
