---
name: cc-social
description: X·Threads·Reddit·Instagram AI 인플루언서·커뮤니티(시드 화이트리스트) 게시물을 수집·한국어 요약해 social.html 탭에 배포하는 데일리 파이프라인. 트리거: cc-social, 소셜 피드 갱신, 소셜 피드 업데이트
---
# cc-social

## 실행 순서

1. **수집**: `node scripts/social/collect_social.js`
   - **원칙: 전 플랫폼 Scrapling 플러그인 1차 최우선 수집 → 로그인 월·건수 미달 시에만 세션 기반(`agent-reach` / `ego-browser`) 2차 폴백.**
   - X는 Scrapling 스텔스 프로필 크롤러(`scripts/social/x_profile.py`)를 1차 최우선 실행하고, 시간창 유효 게시물이 0건일 때만 `agent-reach` (`searchX`) 쿠키 세션 폴백으로 전환된다.
   - Threads는 Scrapling 스텔스 크롤러(`scripts/social/threads_profile.py`)로 비로그인 SSR 수집한다.
   - Reddit은 Scrapling TLS 위장(`fetchRawWithScraplingAsync`)으로 시드 서브레딧의 일간 TOP RSS(`/top/.rss?t=day`)를 1차 수집하고 실패 시 `rss-parser`로 폴백한다 (`SOCIAL_REDDIT_DELAY_MS` 대기 및 429 재시도 포함).
   - Instagram은 쿠키 유무와 무관하게 Scrapling 스텔스 크롤러(`scripts/core/scrapling_crawler.py --mode instagram`, shortcode 최신순 정렬 + 1단계 TLS `Fetcher` 본문 추출)를 1차 최우선 실행하고, 유효 게시물이 목표치(`SOCIAL_MIN_PER_PLATFORM`, 기본 3건) 미만일 때만 `ego-browser`(`scripts/social/ig_profile.js`) 로그인 세션으로 미수집 계정을 2차 폴백 보충한다 (`SOCIAL_SKIP_INSTAGRAM=1`로 건너뛰기 가능).
   - 기본 창은 최근 24시간이며 전체 0건이거나 `instagram`·`x`·`threads` 중 3건 미만인 플랫폼이 있으면 해당 플랫폼에 한해 48시간 창까지 자동 보충된다.
2. **큐레이션 및 검증**:
   - `GEMINI_API_KEY`가 있으면: `node scripts/social/curate_social.js` (`instagram`·`x`·`threads` 각 최소 3건씩 우선 할당 후 점수순/라운드로빈 균형 선별)
   - `GEMINI_API_KEY`가 없으면: `data/social_candidates.json`을 직접 선별·한국어 요약해 `site/public/data/social_latest.json` 및 `data/social/YYYY-MM-DD.json`을 생성한다. (후보에 없는 id/url/author 작성 금지)
   - 배포 전 필수 검증: `node scripts/social/curate_social.js --validate`
   - 아카이브 인덱스·일별 샤드 갱신: `node scripts/social/build_social_archive.js` (`curate_social.js` 직접 실행 시에는 자동 호출되며, 수동 큐레이션 시 반드시 실행해 `site/public/data/archive/social_index.json` 및 `social_YYYY-MM-DD.json`을 동기화한다) (후보 2건 이상 보유 필수 플랫폼에서 최소 2건 이상 선별 여부 검증)
3. **빌드 및 사이트맵**:
   - `node scripts/core/generate-og.js && node scripts/core/generate-rss.js && npm run build`
4. **주간 신규 계정 발굴·검증 (Seed Discovery & Verification)**:
   - 최초 제시 시드(`core`)와 누적 큐레이션 이력의 토픽/선별률을 기준선(Anchor)으로 삼아 매주 신규 계정을 발굴·검증하고 저효율/비AI 계정을 자동 퇴출한다.
   - 단독 실행: `npm run data:social:discover` (또는 `node scripts/social/collect_social.js --discover`)
   - 동작 절차:
     1) 코퍼스(`data/social/`, `news_latest.json`) + X·Threads 그래프(`--discover`) + Reddit 토픽 풀에서 후보 계정 추출
     2) 후보 계정당 최근 게시물 샘플 검증(`sampleCount >= 2`, `aiRatio >= 0.5`, `verifyScore >= 60`, 최근 21일 내 활동, 스팸/홍보 차단)
     3) 통과 계정만 `data/social/seeds.json`의 `discovered` 및 활성 목록에 승격, 검증 리포트는 `data/social/seed_discovery_report.json`에 저장

## 주의 사항

- 로그의 `[social] x=N threads=M reddit=K instagram=L`에서 모두 0건이거나 로그인월/CAPTCHA가 감지되면 우회하지 말고 사용자에게 보고한다.
- X 최신순 검색 성능을 높이려면 사용자가 `agent-reach configure twitter-cookies`를 직접 실행한다.
