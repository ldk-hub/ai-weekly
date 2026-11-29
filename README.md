<div align="center">

# AI위클리 <sub>· AI Weekly</sub>

**AI 기술 동향 · 현장 소셜 피드 · GitHub 실데이터 스타보드 · 모델 점유율/성능을 한 화면에 통합한 운영비 0원 서버리스 포털**

[🌐 라이브 사이트](https://ldk-hub.github.io/ai-weekly/) ·
[📰 AI 뉴스](https://ldk-hub.github.io/ai-weekly/news) ·
[💬 소셜 피드](https://ldk-hub.github.io/ai-weekly/social) ·
[📈 스타보드](https://ldk-hub.github.io/ai-weekly/starboard) ·
[📊 점유율·성능](https://ldk-hub.github.io/ai-weekly/benchmarks) ·
[📡 RSS](https://ldk-hub.github.io/ai-weekly/feed.xml)

![Pipeline](https://img.shields.io/badge/Pipeline-Daily%20%26%20Weekly%20Auto-22c55e?style=flat-square)
![Starboard](https://img.shields.io/badge/Starboard-613%20Active%20OSS-38bdf8?style=flat-square)
![Stack](https://img.shields.io/badge/Stack-Node.js%20%7C%20Vite%208%20%7C%20Scrapling-646CFF?style=flat-square)
![License](https://img.shields.io/badge/License-MIT-0e0e0e?style=flat-square)

</div>

---

## 한눈에 보는 운영 현황

> 2026.07~ 운영 중 · MIT 원본([weeklaude](https://github.com/INNO-HI/weeklaude)) 포크 후 단독 재설계 · 자체 기여 399커밋 · 월 인프라 비용 **0원**

| 스타보드 (실데이터) | 데일리 AI 뉴스 | 소셜 피드 (재미·현장) | 점유율 · 모델 성능 |
| :---: | :---: | :---: | :---: |
| **613개 활성** | **10매체 · 일 18건** | **14일 · 255건** | **6서비스 · 19모델** |
| 누적 661개 · 117일 원장 | 8개 시그널 축 · 매체 상한 5건 | X · Threads · Instagram 시드 | 3출처 교차검증 · KST TTL |

---

## 서비스 구성

| 탭 | 경로 | 핵심 데이터 및 기능 |
| :--- | :--- | :--- |
| **🧩 인기 플러그인** | [`/`](https://ldk-hub.github.io/ai-weekly/) | Claude Code 스킬·MCP·에이전트·하네스 주간 인덱싱 (Rising 20 · Classic 16), 14종 설치 진입점 보안 스캔 통과본만 게시, 원클릭 CLI 복사 |
| **📰 AI 뉴스** | [`/news`](https://ldk-hub.github.io/ai-weekly/news) | GeekNews · HN · Reddit · GitHub · HF Papers 등 10매체 실무 선별, 3포인트 요약 + 접이식 심층 해설, 8개 시그널 필터 |
| **💬 소셜 피드** | [`/social`](https://ldk-hub.github.io/ai-weekly/social) | X · Threads · Instagram AI 빌더 화이트리스트 시드 기반 현장 팁·반응 1줄 요약 및 14일 롤링 아카이브 |
| **📈 스타보드** | [`/starboard`](https://ldk-hub.github.io/ai-weekly/starboard) | GitHub API 실측 스타·릴리즈 결합, 3체급 분류(메가 128 · 라이징 142 · 얼리 343) 및 7일 환산 속도(`+N/wk`) 추적 |
| **📊 점유율·성능** | [`/benchmarks`](https://ldk-hub.github.io/ai-weekly/benchmarks) | Similarweb · Trakkr · OpenRouter 3출처 평균 점유율 + LMArena · Artificial Analysis · LiveBench 19개 모델 비교 |
| **🎡 위클리월드** | [`/sanctuary`](https://ldk-hub.github.io/ai-weekly/sanctuary) | Three.js + Trystero(WebRTC/Nostr) 기반 무서버 2.5D 인터랙티브 커뮤니티 공간 |

<details>
<summary>📸 라이브 화면 미리보기 (2026-11-29 캡처 4종)</summary>

| AI 뉴스 (`/news`) | 소셜 피드 (`/social`) |
| :---: | :---: |
| ![AI 뉴스](docs/images/news_tab.png) | ![소셜 피드](docs/images/social_tab.png) |
| **스타보드 (`/starboard`)** | **점유율·성능 (`/benchmarks`)** |
| ![스타보드](docs/images/starboard_tab.png) | ![점유율·성능](docs/images/benchmarks_tab.png) |

</details>

---

## 시스템 아키텍처 & 핵심 설계 결정 (ADR 5선)

비결정적 요약 단계와 결정적 수집·검증 파이프라인을 물리적으로 분리해, 별도 DB·서버 없이 Git 원장(`site/public/data/*.json`)만으로 무중단 자동 운영합니다.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/architecture-dark.png">
  <img src="docs/images/architecture.png" alt="AI위클리 4계층 서버리스 파이프라인 아키텍처" width="100%" />
</picture>

```text
[L1 수집] 10매체·3채널 시드·GitHub API·리더보드 3종
    ↓
[L2 원장] stars_ledger.json (117일) · observedDate 재정렬 · 7일 속도 보정 · KST TTL 정리
    ↓
[L3 게이트] Hard Override 원본 복원 · --validate 스키마 검사 · 14종 설치 진입점 보안 스캔 · 편차 0.05 검증
    ↓
[L4 배포] Vite 8 정적 빌드(SSR 스냅샷·JSON-LD 주입) · GitHub Actions 자동 배포 · Obsidian 볼트 동기화
```

| 설계 결정 | 해결한 문제 | 구현 방식 | 실측 효과 |
| :--- | :--- | :--- | :--- |
| **1. Git JSON 원장** | 팀 공유 포털의 서버·DB 유지비 및 변경 이력 추적 부담 | `site/public/data/*.json` 구조화 저장 + GitHub Pages 서빙 | 운영비 **0원**, 전체 변경 diff 추적 |
| **2. 실데이터 스타 + 7일 보정** | `2026-07-20` 과거 태그 혼입으로 14일치 증감이 하루로 뭉개진 왜곡 | `generated_at` 기준 `observedDate` 재정렬, `round((delta * 7) / days)`, 공백 구간 `backfill` 격리 | 613개 활성 저장소 시계열 정합성 복구 |
| **3. 3출처 교차검증 + KST TTL** | 단일 리더보드 편향 및 갱신 중단 지표·구버전 모델 잔존 | 3출처 합 `100% ±0.15` · 편차 `<= 0.05` 게이트, KST 21/30/45일 TTL 초과 시 빌드 중단, `evidence/` 원본 보존 | 단일 출처 편향 및 노후 지표 노출 차단 |
| **4. 14종 진입점 정적 스캔** | 추천 오픈소스 설치 시 악성 `setup.py`·`install.sh` 노출 위험 | 14종 진입점 + 파생 경로 5대 행위 규칙(`exec(compile)`, C2 IP, `curl\|bash`) 스캔 + 버전 오탐 제외 | `tokentab/setup.py` 원격 C2 드로퍼 실제 차단 |
| **5. Hard Override + 게이트** | 요약 후처리 과정에서 원문 URL·발행일 변조 및 노이즈 유입 | 원본 수집 JSON으로 `url`·`publish_date`·`author_profile` 강제 덮어쓰기 + `--validate` CLI 검증 | 링크 404 및 메타 변조 **0건** |

---

## 프로젝트 구조 & 실행

```text
ai-weekly/
├── site/                    # Vite 8 멀티페이지 앱 (index, news, social, starboard, benchmarks, sanctuary)
│   └── public/data/         # 정적 JSON 원장 (latest, news_latest, social_latest, stars_ledger, benchmarks_latest)
├── scripts/
│   ├── core/                # Scrapling 스텔스 크롤러, RSS, OG 이미지 생성
│   ├── news/                # 10매체 수집(collect_news.js) · 큐레이션/검증(curate_news.js --validate)
│   ├── social/              # X·Threads·Instagram 시드 수집·아카이브 빌더
│   ├── plugins/             # 주간 수집 · 14종 진입점 보안 스캐너(scan-install-entry.js) · 발행
│   ├── stars/               # GitHub API 수집 · 시계열 원장 빌더(build-stars-ledger.js)
│   └── benchmarks/          # OpenRouter 동기화 · 3출처 교차검증 및 KST TTL 게이트
├── .github/workflows/       # 평일 데일리 / 주간 종합 / GitHub Pages 자동 배포
└── data/                    # 일자·주차별 아카이브 및 벤치마크 원본 증빙(evidence/)
```

```bash
npm run dev                  # 로컬 개발 서버 (Vite 8)
npm run build                # 프로덕션 정적 번들 빌드 (SSR 스냅샷 + JSON-LD 포함)
npm run test:unit            # 단위 테스트 10개 스위트 실행 (10/10 PASS)

npm run data:news            # 10매체 AI 뉴스 수집 · 큐레이션 · 스키마 검증
npm run data:social          # X · Threads · Instagram 소셜 피드 수집 · 14일 아카이브 갱신
npm run data:stars           # 613개 활성 오픈소스 스타보드 갱신
npm run data:plugins         # 주간 플러그인 수집 → 진입점 보안 스캔 → 큐레이션
npm run data:benchmarks      # 3출처 점유율 · 19개 모델 벤치마크 교차검증 갱신
```

---

## 라이선스 & 제작자

- **License**: Code [MIT](LICENSE) · Data [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- **Author**: [이동옥 (ldk-hub)](https://github.com/ldk-hub) · [개발자 소개](https://ldk-hub.github.io/about/) · [포트폴리오](https://ldk-hub.github.io/portfolio/) · [상세 기술 리뷰](https://ldk-hub.github.io/project/ai/ai-weekly-review/)
- Forked & Redesigned from [INNO-HI/weeklaude](https://github.com/INNO-HI/weeklaude) (MIT)
