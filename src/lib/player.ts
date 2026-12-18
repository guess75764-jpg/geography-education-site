// 로그인 없는 학생을 구분하기 위한 "브라우저 열쇠".
// 처음 기록을 남길 때 무작위로 만들어 이 브라우저에 저장한다.
// 같은 브라우저 + 같은 별명이면 같은 학생으로 보고, 자기 이전 기록만 갱신할 수 있다.
// (열쇠 자체는 서버에 해시로만 저장되므로, 다른 사람이 남의 기록을 지울 수 없다)

const KEY = 'geo-quiz:player-key';
let memoryKey: string | null = null;

function randomKey(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function getPlayerKey(): string {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && saved.length >= 16) return saved;
    const k = randomKey();
    localStorage.setItem(KEY, k);
    return k;
  } catch {
    // 저장소를 못 쓰는 환경(사생활 보호 모드 등): 이 화면을 닫기 전까지만 같은 학생으로 인식
    memoryKey ??= randomKey();
    return memoryKey;
  }
}

// ───────────── 학년·반 (게임을 시작하기 전에 입력, 이 브라우저에 기억) ─────────────
const CLASS_KEY = 'geo-quiz:class';

export interface PlayerClass {
  grade: number | null; // 1~3학년
  classNo: number | null; // 1~15반
}

export const GRADES = [1, 2, 3];
export const CLASS_NUMBERS = Array.from({ length: 15 }, (_, i) => i + 1);

export function loadPlayerClass(): PlayerClass {
  try {
    const v = JSON.parse(localStorage.getItem(CLASS_KEY) ?? 'null');
    if (v && typeof v === 'object') return { grade: Number(v.grade) || null, classNo: Number(v.classNo) || null };
  } catch {
    /* 무시 */
  }
  return { grade: null, classNo: null };
}

export function savePlayerClass(c: PlayerClass) {
  try {
    localStorage.setItem(CLASS_KEY, JSON.stringify(c));
  } catch {
    /* 저장 못 해도 무시 */
  }
}
