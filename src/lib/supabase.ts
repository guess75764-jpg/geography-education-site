import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// 이 사이트의 Supabase 주소와 공개용(publishable) 키.
// 공개용 키는 원래 브라우저에 그대로 보이는 값이라 코드에 넣어도 안전하다 (권한은 DB 의 RLS 가 제한).
// 그래서 Vercel 환경 변수를 따로 넣지 않은 배포에서도 기록·명예의 전당이 동작한다.
// 다른 Supabase 를 쓰려면 VITE_ 환경 변수로 덮어쓴다. (sb_secret_ 비밀 키는 절대 넣지 말 것)
const DEFAULT_URL = 'https://mvfnrqoqslbvpqvkzmhu.supabase.co';
const DEFAULT_PUBLISHABLE_KEY = 'sb_publishable_U4DIqQ0__NozSP0DiMtmWQ_z3L2rbQP';

const url = import.meta.env.VITE_SUPABASE_URL || DEFAULT_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || DEFAULT_PUBLISHABLE_KEY;

/**
 * Supabase 클라이언트. (주소나 키가 비어 있으면 null 이고, 이때는 점수 저장·관리 기능만 숨긴다)
 *
 * 브라우저에서는 반드시 "공개용(publishable)" 키만 쓴다.
 * 공개용 키는 노출되어도 괜찮고, 실제 권한은 DB 의 RLS 정책이 제한한다.
 * 로그인 세션은 관리자만 쓰며, 같은 브라우저에서 로그인이 유지되도록 저장한다.
 */
export const supabase: SupabaseClient | null =
  url && key
    ? createClient(url, key, {
        auth: { persistSession: true, autoRefreshToken: true, storageKey: 'geo-quiz-admin' },
      })
    : null;
