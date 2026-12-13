<div align="center">

# AI위클리 <sub>· AI Weekly</sub>

**30초 브리핑 · Claude Code 도구 인덱스 · AI 뉴스 · 소셜 피드 · 실데이터 스타보드 · Benchmarks 2.0 콕핏을 한 화면에 통합한 운영비 0원 서버리스 포털**

[🌐 라이브 사이트](https://ldk-hub.github.io/ai-weekly/) ·
[⚡ 30초 브리핑](https://ldk-hub.github.io/ai-weekly/briefing) ·
[📰 AI 뉴스](https://ldk-hub.github.io/ai-weekly/news) ·
[💬 소셜 피드](https://ldk-hub.github.io/ai-weekly/social) ·
[📈 스타보드](https://ldk-hub.github.io/ai-weekly/starboard) ·
[📊 점유율·성능](https://ldk-hub.github.io/ai-weekly/benchmarks) ·
[🎡 위클리랜드](https://ldk-hub.github.io/ai-weekly/sanctuary) ·
[📡 RSS](https://ldk-hub.github.io/ai-weekly/feed.xml)

![Pipeline](https://img.shields.io/badge/Pipeline-Daily%20%26%20Weekly%20Auto-22c55e?style=flat-square)
![Starboard](https://img.shields.io/badge/Starboard-630%20Active%20OSS-38bdf8?style=flat-square)
![Tests](https://img.shields.io/badge/Tests-13%2F13%20Unit%20PASS-10b981?style=flat-square)
![Stack](https://img.shields.io/badge/Stack-Node.js%20%7C%20Vite%208%20%7C%20Scrapling%20%7C%20Three.js-646CFF?style=flat-square)
![License](https://img.shields.io/badge/License-MIT-0e0e0e?style=flat-square)

</div>

---

## 한눈에 보는 운영 현황

> 2026.07~ 운영 중 · MIT 원본([weeklaude](https://github.com/INNO-HI/weeklaude)) 포크 후 단독 재설계 · 자체 기여 **467+커밋**(엔지니어링 278 · 자동 스케줄 189) · 월 인프라 비용 **0원**

| 스타보드 (실데이터) | 데일리 AI 뉴스 | 소셜 피드 (재미·현장) | 점유율 · 모델 성능 |
| :---: | :---: | :---: | :---: |
| **630개 활성** | **10매체 · 일 18건** | **누적 26일 · 469건** | **6서비스 · 19모델** |
| 누적 717개 · 130일 원장(3.32MB) | 누적 82일 1,368건 · 8시그널 축 | 최근 14일 246건 · Scrapling+폴백 | 파레토 콕핏 · 3출처 검증 · KST TTL |

| 오늘의 30초 브리핑 (`/briefing`) | Benchmarks 2.0 콕핏 (`/benchmarks`) |
| :---: | :---: |
| ![오늘의 30초 브리핑](docs/images/briefing_tab.png) | ![Benchmarks 2.0 콕핏](docs/images/benchmarks_tab.png) |

<details>
<summary>📸 추가 라이브 화면 보기 (2026-12-12 Obsidian 글래스 스킨 캡처 4종)</summary>

| 인기 플러그인 (`/`) | AI 뉴스 (`/news`) |
| :---: | :---: |
| ![인기 플러그인](docs/images/plugins_tab.png) | ![AI 뉴스](docs/images/news_tab.png) |
| **소셜 피드 (`/social`)** | **스타보드 (`/starboard`)** |
| ![소셜 피드](docs/images/social_tab.png) | ![스타보드](docs/images/starboard_tab.png) |

</details>

---

## 서비스 구성

**Obsidian(다크) · Pearl(라이트) 듀얼 글래스 스킨**과 빌드 타임 **SSR 스냅샷 + JSON-LD** 자동 주입을 적용한 6대 메인 탭 + 3D 테마파크 + 비공개 운영 어드민 구성입니다.

| 탭 | 경로 | 핵심 데이터 및 기능 |
| :--- | :--- | :--- |
| **⚡ 브리핑** *(NEW)* | [`/briefing`](https://ldk-hub.github.io/ai-weekly/briefing) | 오늘의 AI 뉴스 30초 스토리 슬라이드, 프론티어 코딩 vs 월 비용 4사분면 레이더(입·출력 토큰 슬라이더), 급상승 도구 Top 3 · 스타보드 · 소셜 펄스 통합 스냅샷 |
| **🧩 인기 플러그인** | [`/`](https://ldk-hub.github.io/ai-weekly/) | Claude Code 에이전트·스킬·하네스·MCP 주간 인덱싱 (Rising 20 · Classic 16, 49회 아카이브), 14종 설치 진입점 보안 스캔 통과본만 게시, 원클릭 CLI 복사 |
| **📰 AI 뉴스** | [`/news`](https://ldk-hub.github.io/ai-weekly/news) | GeekNews · HN · AI타임스 · Reddit · Bluesky · X · Threads · Instagram · HF Papers 등 10매체 실무 선별(일 18건, 누적 82일 1,368건), 3포인트 요약 + 접이식 심층 해설, 8개 시그널 필터, 7일 크로스데이 중복 차단 |
| **💬 소셜 피드** | [`/social`](https://ldk-hub.github.io/ai-weekly/social) | X · Threads · Instagram · Reddit AI 빌더 화이트리스트 시드 기반 현장 팁·반응 1줄 요약, 누적 26일 469건(최근 14일 246건) 아카이브 |
| **📈 스타보드** | [`/starboard`](https://ldk-hub.github.io/ai-weekly/starboard) | GitHub API 실측 스타·릴리즈 결합, 630개 활성 저장소 3체급 분류(메가 135 · 라이징 157 · 얼리 338) 및 7일 환산 속도(`+N/wk`) · 14일 스파크라인 추적 |
| **📊 점유율·성능** | [`/benchmarks`](https://ldk-hub.github.io/ai-weekly/benchmarks) | **One-Screen Intelligence Cockpit**: Similarweb · Trakkr · OpenRouter 3출처 평균 6서비스 점유율 + LMArena · Artificial Analysis · LiveBench 19모델 파레토 가격-성능 매트릭스 · 5축 레이더 · 최대 3모델 1:1 비교 & 월간 비용 계산기 |
| **🎡 위클리랜드** | [`/sanctuary`](https://ldk-hub.github.io/ai-weekly/sanctuary) | Three.js 풀 3D 스플라인 롤러코스터 빌더(14종 프리셋 · EFN 물리엔진 · 28수집품 · 6미션) + 1인칭 POV 탑승 + Trystero(WebRTC/Nostr) 무서버 P2P 동승 + AI위클리 4대 파빌리온 |
| **🔒 비공개 어드민** | `/admin` *(noindex)* | GA4(`G-2YQVF0MN2B`) 실시간 트래픽·클릭 이벤트 대시보드, Google OAuth 실시간 조회 / 로컬 CLI 스냅샷 로드, 본인 방문 제외 스위치 (저장소 내 통계 미저장) |

---

## 시스템 아키텍처 & 핵심 설계 결정 (ADR 6선)

비결정적 요약 단계와 결정적 수집·검증 파이프라인을 물리적으로 분리해, 별도 DB·서버 없이 Git 원장(`site/public/data/*.json`)만으로 무중단 자동 운영합니다.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/architecture-dark.png">
  <img src="docs/images/architecture.png" alt="AI위클리 4계층 서버리스 파이프라인 아키텍처" width="100%" />
</picture>

```text
[L1 수집] Scrapling 3단계 스텔스(TLS 위장·30분 캐시) 최우선 + 세션 폴백(ego-browser) · 10매체 · 4채널 시드 · GitHub API · 리더보드 3종
    ↓
[L2 원장] stars_ledger.json (130일·3.32MB) · observedDate 재정렬 · 7일 속도 보정 · 7일 크로스데이 중복 제거 · KST TTL 정리
    ↓
[L3 게이트] Hard Override 원본 복원 · --validate 스키마 검사 · 14종 진입점 정적 보안 스캔 · 편차 0.05 검증 · 단위 테스트 13/13
    ↓
[L4 배포] Vite 8 정적 빌드(SSR 스냅샷·JSON-LD 주입) · GitHub Actions 자동 배포 · GA4 이벤트 계측 · Obsidian 볼트 역동기화
```

| 설계 결정 | 해결한 문제 | 구현 방식 | 실측 효과 |
| :--- | :--- | :--- | :--- |
| **1. Git JSON 원장** | 팀 공유 포털의 서버·DB 유지비 및 변경 이력 추적 부담 | `site/public/data/*.json` 구조화 저장 + GitHub Pages 서빙 | 운영비 **0원**, 전체 변경 diff 감사 |
| **2. Scrapling 최우선 + 세션 폴백** | 봇 차단·로그인 월로 인한 소셜·보호 매체 수집 실패 및 중복 호출 | `Fetcher → DynamicFetcher → StealthyFetcher` 1차 수집 + 30분 캐시 재사용 + 부족 시 `ego-browser` 세션 2차 폴백 | X·Instagram·Threads 26일 469건 안정 수집 |
| **3. 실데이터 스타 + 7일 보정** | `2026-07-20` 과거 태그 혼입으로 14일치 증감이 하루로 뭉개진 왜곡 | `generated_at` 기준 `observedDate` 재정렬, `round((delta * 7) / days)`, 공백 구간 `backfill` 격리 | 630개 활성(누적 717개) 130일 시계열 정합성 복구 |
| **4. 3출처 교차검증 + KST TTL** | 단일 리더보드 편향 및 갱신 중단 지표(`swebench.com`)·구버전 잔존 | 3출처 합 `100% ±0.15` · 편차 `<= 0.05` 게이트, KST 21/30/45일 TTL 초과 시 빌드 차단, `evidence/` 보존 | 단일 출처 편향 및 노후 지표 노출 원천 차단 |
| **5. 14종 진입점 정적 스캔** | 추천 오픈소스 설치 시 악성 `setup.py`·`install.sh` 감염 위험 | 14종 진입점 + 파생 경로 5대 위험 패턴(`publicIpLiterals`, `exec(compile)`, `curl\|bash` 등) 검사 + 버전 오탐 제외 | `tokentab/setup.py` 원격 C2 드로퍼 실제 차단 |
| **6. Hard Override + 검증 게이트** | 요약 후처리 과정에서 원문 URL·발행일 변조 및 회귀 배포 위험 | 원본 수집 JSON으로 `url`·`publish_date`·`author_profile` 강제 덮어쓰기 + `--validate` + `verify_production.cjs` | 링크 404·메타 변조 **0건**, 단위 테스트 **13/13 PASS** |

---

## 프로젝트 구조 & 실행

```text
ai-weekly/
├── site/                        # Vite 8 멀티페이지 앱 (briefing, index, news, social, starboard, benchmarks, sanctuary, admin)
│   ├── src/
│   │   ├── pages/               # briefing, social, admin, weeklyland(3D 롤러코스터·EFN 물리엔진·파빌리온)
│   │   ├── tabs/                # benchmarks(파레토 콕핏·5축 레이더·1:1 비교), starboard
│   │   └── shared/              # dom, analytics(GA4 이벤트 계측), ga4-adapter
│   └── public/data/             # 정적 JSON 원장 (latest, news_latest, social_latest, stars_summary/ledger, benchmarks_latest)
├── scripts/
│   ├── core/                    # Scrapling 스텔스 크롤러(scrapling_fetch.js / scrapling_crawler.py), RSS, OG 이미지
│   ├── news/                    # 10매체 수집(collect_news.js) · 큐레이션/검증(curate_news.js --validate)
│   ├── social/                  # X·Threads·Instagram·Reddit 시드 수집·아카이브 빌더·시드 탐색
│   ├── plugins/                 # 주간 수집 · 14종 진입점 보안 스캐너(scan-install-entry.js) · 발행
│   ├── stars/                   # GitHub API 수집 · 시계열 원장 빌더(build-stars-ledger.js)
│   ├── benchmarks/              # OpenRouter 동기화 · 3출처 교차검증 및 KST TTL 게이트
│   ├── sanctuary/               # 3D 코스터 프리셋 수집 · 물리엔진 회귀 검증(test_coaster_physics.mjs)
│   └── analytics/               # 비공개 GA4 CLI 스냅샷 수집(fetch-ga4.mjs) · 어댑터 단위 테스트
├── .github/workflows/           # 일일 스타 수집(stars.yml) · 주간 트렌드(weekly-trends.yml) · Pages 배포(deploy-pages.yml)
└── data/ & evidence/            # 일자·주차별 아카이브 및 벤치마크 원본 증빙
```

```bash
npm run dev                  # 로컬 개발 서버 (Vite 8)
npm run build                # 프로덕션 정적 번들 빌드 (SSR 스냅샷 + JSON-LD 포함)
npm run test:unit            # 단위 테스트 11개 파일 · 13개 케이스 실행 (13/13 PASS)
npm run test:weeklyland      # 위클리랜드 3D 롤러코스터 물리·EFN 엔진 회귀 테스트

npm run data:news            # 10매체 AI 뉴스 수집 · 큐레이션 · 스키마 검증
npm run data:social          # X · Threads · Instagram 소셜 피드 수집 · 아카이브 갱신
npm run data:stars           # 630개 활성 오픈소스 스타보드 갱신
npm run data:plugins         # 주간 플러그인 수집 → 14종 진입점 보안 스캔 → 큐레이션
npm run data:benchmarks      # 3출처 점유율 · 19개 모델 벤치마크 교차검증 갱신
npm run admin:fetch          # 비공개 GA4 CLI 스냅샷 로컬 수집 (.tmp/admin_analytics.json)
```

---

## 라이선스 & 제작자

- **License**: Code [MIT](LICENSE) · Data [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- **Author**: [이동옥 (ldk-hub)](https://github.com/ldk-hub) · [개발자 소개](https://ldk-hub.github.io/about/) · [포트폴리오](https://ldk-hub.github.io/portfolio/) · [상세 기술 리뷰](https://ldk-hub.github.io/project/ai/ai-weekly-review/)
- Forked & Redesigned from [INNO-HI/weeklaude](https://github.com/INNO-HI/weeklaude) (MIT)
