# 위클리 서울 3D (`sanctuary.html`) 전면 개선 보고서 및 역량 쇼케이스

> **작업 일자**: 2026-12-22  
> **대상 워크스페이스**: `/Users/nhn/Desktop/ai-weekly`  
> **무결성 모드**: `demo` (핵심 게임플레이·물리·랠리·셰이더·HUD·테스트 로직 100% 클린룸 자체 구현 / 오픈소스 라이브러리 및 CC0·CC-BY·MIT 에셋 출처 완비)

---

## 1. 현 상태(As-Is) 실측 진단 (`BASELINE.md` 기반)

개선 작업 착수 전 `vite build` 및 `vite preview` + Playwright headless Google Chrome(Desktop `1280×720`, Mobile `390×844`)으로 계측한 기준선 문제점은 다음과 같습니다.

| 영역 | 실측 지표 및 결함 (As-Is) | 영향 |
|---|---|---|
| **게임 루프 완결성** | 시작 CTA(`#btn-wl-enter-park`) 클릭 후 강남역(`487.3, 622.7`) 자유 배회만 존재. 타임어택·체크포인트·카운트다운·완주 랭크·재시작 버튼 부재 | 시작 → 진행 → 종료 → 재시작의 완결 루프 부재 |
| **미션 달성 불가 결함** | `OpenGameCraftEngine.js`의 `guest_social` 미션이 `guestSocialCount >= 1`을 요구하나 `initialGuests: 0` / `walking_mode_removed` 계약으로 AI 손님이 0명 | 6/6 미션 올클리어 및 황금 VIP 왕관 해제 불가 |
| **레거시 테마파크 잔재** | `#btn-wl-finance`, `#wl-finance-popover`, `#wl-guest-card`, `"코스터(14)"`/`"놀이기구·건물(54)"` 라벨, 미존재 DOM 리스너(`#btn-mob-firework`, `#opt-perf-guests`) 잔존 | `rides: []`, `coasters: []` 상태에서 유령 UI 노출 및 유지보수 부채 |
| **레이아웃 겹침·잘림 (Desktop 1280×720)** | `#wl-interact-prompt`(`y:133..171`)가 `#wl-zone-banner`와 겹침, `#wl-minimap-zone`(`w:94px`) 텍스트 자가 잘림(1건), `#wl-car-hud`와 `#sanctuary-chat` 460 px² 겹침, `#wl-welcome-modal` 하단 카드가 sticky footer 뒤로 가려짐 | 가독성 저하 및 HUD 시인성 손상 |
| **레이아웃 겹침·잘림 (Mobile 390×844)** | `.wl-topbar`가 `x=915px`까지 우측 넘침(잘린 요소 10개), 상단 배너·프롬프트·토스트·미니맵 겹침, `#wl-mobile-pad`와 `#wl-car-hud`(1,719 px²)·`#wl-mobile-actions`(747 px²) 겹침, 데스크톱 단축키(`NITRO Shift`) 노출, 모달 오픈 시 하단 터치 바 투과 | 모바일 조작 오류 및 UI 파손 |
| **런타임 네트워크·성능** | `SanctuaryChat.js`가 부팅 즉시 외부 공용 Nostr WSS 릴레이에 접속해 오프라인/CI 환경에서 `WebSocket` `console.error` 유발. 전체 OSM/프롭 일괄 렌더로 Desktop `3,342,946` tris / `744` draw calls, Mobile `3,208,046` tris / `476` draw calls 기록 (`__omGame` 준비까지 10.0s / 14.6s) | SwiftShader 소프트웨어 WebGL 저하(1~2 FPS) 및 비결정적 E2E 타임아웃 |
| **SEO / AEO / GEO 가시성** | `<title>`은 "실사 PBR 3D 시티", `og:title`/`og:description`은 "2D 픽셀 3D 시티", JSON-LD는 "3D 스플라인 롤러코스터 빌더"로 상호 모순. `vite.config.js`의 `seoPrerenderPlugin()`에서 `sanctuary.html` 누락, `og:image:width`/`twitter:card` 누락, `llms.txt`·`robots.txt`·`ard.json` 미갱신 | AI 검색엔진(GPTBot, ClaudeBot, PerplexityBot) 및 소셜 프리뷰 색인 불일치 |

---

## 2. 다각적 분석 및 설계 방법론 적용 결과

### 2.1 `/egm-brainstorm` — 7 Goldfish Lenses 종합

| 렌즈 (Lens) | 핵심 비판 및 트레이드오프 | 최종 설계 결정 |
|---|---|---|
| **Contrarian / YAGNI** | 0-게스트 도심 주행 시뮬레이션에 RCT 티켓 슬라이더·손님 인스펙터는 가짜 크롬이며 신뢰도를 떨어뜨림 | 죽은 테마파크 재무/손님 UI 제거, 경량 **서울 그랑프리 랠리 & 텔레메트리 HUD**로 대체하고 `three@0.170.0` `ShaderPass`와 기존 `checkpoint_gantry.glb` 인프라 재사용 |
| **Cost & Perf Economics** | 3.34M 삼각형과 744 드로우콜은 모바일/소프트웨어 WebGL을 마비시킴. 28+ GLB 비동기 로드 레이스 발생 | OSM 건물을 과분할하지 않고 **3×3 거대 권역 클러스터**로 분할(`updateCulling(camX, camZ, 1350)`) + 프롭 인스턴스 호라이즌 컬링(`1100m`/`720m`) 적용, 신규 블렌더 `.glb`는 `< 1,500 tris` 및 `< 80 KB`로 경량화 |
| **UX & Ergonomics** | 진입 직후 목표가 불명확하고 데스크톱·모바일 HUD가 서로 충돌 | **이중 모드 경험**: (1) **서울 그랑프리 10게이트 타임어택**(3-2-1-GO 카운트다운, 방향 화살표, 드리프트/추월 콤보, S/A/B/C 랭크, PB 기록, 1클릭 재도전), (2) **자유 주행 & 6대 스탬프 랠리**. 데스크톱/모바일 픽셀 버짓 엄격 분리 |
| **Migration & Compatibility** | `test:weeklyland` 불변식(4600m, `schemaVersion: 6`, `rides: []`, 43개 2호선 역, 5종 블렌더 차량, 17개 교량 가드레일) 회귀 위험 | `stepSeoulVehicleKinematics`, `CarCollision`, `STAR_COLLECTIBLE_SPOTS`(24+4), `MISSIONS`(6종), `boardRide("coaster", ...)` 호환 계약을 100% 보존 |
| **Observability & SRE** | Nostr WSS 자동 접속 오류가 0-에러 게이트를 깨고, GLB 비동기 로딩이 셀프테스트와 경합 | `SanctuaryChat` 기본값을 `BroadcastChannel` 기반 무오류 **로컬 로비**로 두고 `#btn-chat-mp-toggle` 및 `?mp=1` 옵트인으로 전환. `window.__omGame`에 `whenAssetsReady()`, `startRun()`, `restartRun()`, `advanceToFinish()`, `greetNearby()`, `getHudLayoutMetrics()` 추가 |
| **Tech Debt & Maintenance** | 유령 DOM 리스너와 `sanctuary.js` 비대화 | 랠리 상태 머신과 순수 수학을 `SeoulRallyEngine.js`로 분리, `GuestHudController.js` 미사용 import 및 dead DOM 바인딩 제거 |
| **Inventive Catalyst** | *오픈월드 샌드박스(종료 없음)* vs *완결된 게임 루프*, *`guest_social` 미션* vs *`guestCount === 0`* 모순 해결 | (1) 4600m 서울 실측 도로망 위에 10게이트 서킷 랠리를 중첩해 즉시 완주/재시작·자유주행 전환 지원, (2) `guest_social`을 **서울 드라이버 경적·라디오 교감(`H` 키 / 인사 버튼 / 랜드마크 교감)**으로 재정의해 `guestCount === 0` 유지하며 6/6 미션 달성 가능화 |

### 2.2 `/grilling` — 의사결정 트리(Settled Design Tree)

1. **게임 루프 & 모드 분기**: 웰컴 모달 1순위 CTA `#btn-wl-enter-rally`("🏁 서울 그랑프리 타임어택") + `#btn-wl-enter-park`("서울 드라이브 출격") + `#btn-wl-enter-night`("야간 프리런") + `#btn-wl-enter-drone`("드론 조망"). 인게임 상단 `#btn-wl-rally` 및 `G` 키로 언제든 즉시 시작/재시작.
2. **코스·지형·충돌 불변식**: 10개 체크포인트(`RALLY_CHECKPOINTS`)와 6개 터보 부스트 패드(`TURBO_PAD_SPOTS`)는 테헤란로·올림픽로·강남대로의 건조 아스팔트 간선도로 위에만 배치(`sampleSeoulRiverCarve >= -0.05`, `getClearanceToSeoulRoads <= 1.0`, 석촌호수·롯데월드타워·OSM 건물 회피)하며 선분-원 교차 판정(`evalCheckpointPass`)으로 고속 터널링 방지.
3. **미션 5(`guest_social`) 해소**: `H` 키 / `#btn-car-greet` / `#btn-mob-greet` 호출 시 `audio.playHornGreet()` 이중 톤 경적 사운드와 함께 근접 AI 트래픽(`< 28u`) 또는 서울 랜드마크(`< 60u`) 교감을 기록해 `craft.recordGuestSocial()` 트리거.
4. **HUD 0-겹침·0-잘림 픽셀 버짓**:
   - **Desktop (`1280×720`)**: `.wl-topbar` 단일 행(`flex-wrap: nowrap`), 상단 중앙 슬롯 분리(`#wl-rally-hud` `top:58px` / `#wl-zone-banner` `top:98px` / `#wl-interact-prompt` `top:158px`), `#wl-minimap-zone` 전폭 확보(`flex: 1 1 100%`), 하단 3분할(`#sanctuary-chat` `272px` 좌측 / `#wl-car-hud` `~354px` 중앙 / `.wl-atmo-capsule` `<= 440px` 우측, 수평 간격 `>= 22px`).
   - **Mobile (`390×844`)**: `.wl-topbar` 내 핵심 5개 항목(`← 홈`, 차량, `그랑프리`, `2호선`, `⋯`)만 인라인 유지하고 보조 노선·버튼은 `#btn-wl-more` 토글 드로어로 격리(`right <= 382px`). 상단 수직 스택(`topbar` → `#wl-car-hud` `top:52px` → `#wl-rally-hud` `top:102px; right:102px` / 접힌 미니맵 `top:102px; right:8px; width:86px` → `#wl-zone-banner` `top:142px` → `#wl-interact-prompt` `top:196px` → `.wl-toast` `top:236px`). 하단 `#wl-mobile-pad`(`88px`)와 `#wl-mobile-actions`(`max-width: 260px`) 최소 `24px` 이격. 모달 오픈 시 `body.wl-modal-open` 및 `:has()`로 터치 패드 완전 은닉. 웰컴 모달은 `.wl-welcome-body` 스크롤 영역과 `.wl-welcome-actions` 푸터를 플렉스로 분리해 카드 가림 0건.

### 2.3 `/ai-visibility-scan` — SEO / AEO / GEO 감사 및 개선

- **TLS 폴백 노트**: 본 작업 환경은 로컬 빌드·정적 아카이브 검수 환경이므로, 외부 라이브 도메인 실시간 크롤러 응답 대신 `site/sanctuary.html`, `dist/sanctuary.html`, `robots.txt`, `llms.txt`, `sitemap.xml`, `.well-known/ard.json` 정적 아티팩트 전수 감사로 대체 검증했습니다.
- **개선 내역**:
  1. `site/sanctuary.html`: `<title>`, `<meta name="description">`, OG(`width: 1200`, `height: 630`, `alt`), Twitter Card(`summary_large_image`)를 최신 4600m PBR 오픈월드 & 그랑프리 스펙으로 통일. `@graph` JSON-LD(`VideoGame`/`WebApplication` + `BreadcrumbList` + `FAQPage` 한/영 질의 3종) 수록.
  2. `vite.config.js`: `seoPrerenderPlugin()`에 `page === 'sanctuary.html'` 분기 추가, 빌드 시 `seoul_osm_world.json` 및 `ASSET_PROVENANCE.json` 통계를 읽어 `<main>` 내부에 `<section class="ssr-snapshot">` 주입(런타임 부트 시 `sanctuary.js`가 즉시 제거).
  3. `site/public/llms.txt`, `robots.txt`(`GPTBot`, `ClaudeBot`, `PerplexityBot`, `Google-Extended`, `CCBot` 명시 허용 + `llms.txt`/`ard.json` 참조), `sitemap.xml`, `.well-known/ard.json`(`urn:air:ldk-hub.github.io:interactive:weekly-seoul-3d` 추가) 동기화.

### 2.4 `/generative_ui` — 오프라인 인터랙티브 쇼케이스 위젯 (`docs/sanctuary-showcase.html`)

- 외부 CDN 의존성 0건(인라인 CSS + 인라인 JS)의 100% 오프라인 자립 HTML 대시보드로 구현.
- `generative_ui` 시맨틱 토큰(`--background`, `--card`, `--foreground`, `--muted-foreground`, `--border`, `--accent`, `--primary`, `--success`, `--warning`, `--error`), 라이트/다크 테마 전환(`themechange` 이벤트 연동 캔버스 재렌더링), 최소 `12px` 텍스트 크기 준수.
- 4개 인터랙티브 탭(종합 KPI·레이더 비교, 서울 그랑프리 10게이트 서킷 & 3C 시뮬레이터, 블렌더 3D 에셋 & 드로우콜 인스펙터, SEO/AEO/GEO 및 클린룸 감사 매트릭스) 탑재.

---

## 3. Blender 5.3.0 커스텀 3D 쇼케이스 에셋 및 포스트FX·컬링 명세

### 3.1 Blender 5.3.0 프로시저럴 `.glb` 에셋 (`scripts/sanctuary/generate_showcase_assets.py`)

| 파일 경로 | 용도 | 삼각형 수 | 파일 크기 | 주요 사양 |
|---|---|---|---|---|
| `site/public/models/showcase/seoul_gp_gate.glb` | 10개 서울 그랑프리 체크포인트 갠트리 아치 | `972 tris` | `72.85 KB` | `minY = 0` 접지, 브러시드 티타늄 트러스 + 시안/골드 발광 쉐브론 + 임베디드 프로시저럴 WebP 텍스처 |
| `site/public/models/showcase/turbo_boost_pad.glb` | 6개 도로 위 키네틱 터보 부스트 패드 | `432 tris` | `34.91 KB` | `4.58×7.00m`, 최대 높이 `0.131m` 저상 슬로프, 카본 스틸 베벨 + 시안/에메랄드 발광 쉐브론 |
| `site/public/models/showcase/seoul_trophy_beacon.glb` | 신논현 피니시 라인(게이트 10) 트로피 비콘 | `1,232 tris` | `59.70 KB` | `4.50m` 바살트/마블 기단 + 골드 트로피 스파이어 + 홀로그래픽 비콘 링 |

### 3.2 시네마틱 포스트FX 및 공간 컬링

- **`createSeoulGradeShader()` (`RealisticPBRMaterials.js`)**: `EffectComposer` 내 `UnrealBloomPass` 후단에 `ShaderPass`로 결합. 부드러운 하이라이트 숄더(백화 현상 방지)를 포함한 필름 콘트라스트/채도 보정, 에지 비네트, 니트로/고속 주행(`uSpeedBoost`) 시 프레임 외곽 미세 색수차 및 앰버-시안 림 펄스 동적 적용.
- **3×3 OSM 공간 컬링(`SeoulOSMBuilder.js`) & 프롭 호라이즌 컬링(`SeoulUrbanBlocks.js`)**: `updateCulling(camX, camZ, 1350)`과 `updateCulling(camX, camZ, 1100)`을 매 프레임 호출해 카메라 반경 밖 디스트릭트 메시와 소형 가로 시설물(`720m` 이격)을 자동 비활성화.

---

## 4. 개선 항목 ↔ 실제 구현 코드 매핑표

| 개선 영역 | 변경 파일 | 핵심 심볼 / 구현 내역 |
|---|---|---|
| **Blender 3D 에셋** | `scripts/sanctuary/generate_showcase_assets.py`, `site/public/models/showcase/*.glb`, `ASSET_PROVENANCE.json`, `THIRD_PARTY_NOTICES.md` | 프로시저럴 3종 `.glb` 생성 및 glTF 2.0 / 프로비넌스 등록 |
| **랠리 게임 루프** | `site/src/pages/weeklyland/SeoulRallyEngine.js` | `RALLY_CHECKPOINTS`(10), `TURBO_PAD_SPOTS`(6), `computeRallyRank`, `evalCheckpointPass`, `SeoulRallyEngine` |
| **미션 달성 해결** | `site/src/pages/weeklyland/OpenGameCraftEngine.js` | `guest_social` 미션 문구 및 `recordGuestSocial()` 연동 (0 게스트 호환) |
| **차량·오디오·카메라** | `SeoulVehicleEngine.js`, `ParkAudioEngine.js`, `ParkCameraRig.js` | `applyExternalBoostPad`, `onNearMiss`, `playCountdownBeep`/`playCheckpointPass`/`playBoostPad`/`playHornGreet`/`playRallyFinish`, `triggerBoostPadPulse` |
| **포스트FX·컬링·채팅** | `RealisticPBRMaterials.js`, `SeoulOSMBuilder.js`, `SeoulUrbanBlocks.js`, `SanctuaryAtmosphere.js`, `SanctuaryChat.js` | `createSeoulGradeShader`, `OSM_GRID_N = 3` + `updateCulling`, 인스턴스 컬링, 날씨 밀도 스케일, 무오류 로컬 로비 기본값 + `setGlobalEnabled` |
| **반응형 HUD·앱 배선** | `site/sanctuary.html`, `site/src/styles/weeklyland.css`, `site/src/pages/sanctuary.js`, `GuestHudController.js` | 레거시 재무/손님 UI 제거, 랠리 HUD/카운트다운/완주 모달, `H`/`G` 키, 모바일 `⋯` 드로어, 0-겹침 레이아웃, `window.__omGame` 확장, `.ssr-snapshot` 즉시 제거 |
| **SEO / AEO / GEO** | `site/sanctuary.html`, `vite.config.js`, `llms.txt`, `robots.txt`, `sitemap.xml`, `ard.json` | `@graph` JSON-LD, OG/Twitter 메타, `sanctuary.html` SSR 스냅샷 주입, AI 크롤러 허용 |
| **쇼케이스 문서/UI** | `docs/sanctuary-improvement-showcase.md`, `docs/sanctuary-showcase.html` | 개선 보고서 및 100% 오프라인 인터랙티브 쇼케이스 대시보드 |

---

## 5. 오픈소스 라이브러리·에셋 목록 및 클린룸 준수 검증

### 5.1 사용 오픈소스 라이브러리
- `three` (`0.170.0`, MIT License) 및 JSM 모듈 (`EffectComposer`, `RenderPass`, `UnrealBloomPass`, `ShaderPass`, `GLTFLoader`, `RGBELoader`, `BufferGeometryUtils`, `Sky`)
- `trystero` (MIT License) — 옵트인 글로벌 P2P WebRTC 로비
- `@noble/secp256k1` (MIT License) — 옵트인 Nostr NIP-01 이벤트 서명

### 5.2 활용 외부 3D·텍스처·오디오 에셋 (상세 출처: `site/public/models/ASSET_PROVENANCE.json`, `THIRD_PARTY_NOTICES.md`)
- **Poly Haven (CC0 1.0)**: 4종 1K HDRI 스카이, 7종 지면/도로/교량 PBR 세트, 26종 포토스캔 거리·자연 프롭 `.glb`
- **KhronosGroup glTF-Sample-Assets (CC-BY 4.0)**: `traffic_cone.glb`, `lod_seoul-ev.glb` (블렌더 경량화·디브랜딩 가공)
- **Meta Open Sound / Oculus Audio Pack (CC0 1.0)**: 15종 차량·도시·UI 효과음 및 루프 (`sanctuary-assets/audio/*.mp3`)
- **OpenGame Prop Kit & MIT 차량 모델 (MIT / CC0)**: 7종 OpenGame 프롭 키트, 디브랜딩 차량 5종 (`ray-gt`, `seoul-n`, `han-v12`, `seoul-g`, `taxi-turbo`, `seoul-bus`)
- **Project Original (Blender 5.3.0)**: `seoul_gp_gate.glb`, `turbo_boost_pad.glb`, `seoul_trophy_beacon.glb`

### 5.3 클린룸(Clean-Room) 핵심 로직 검증
- `SeoulRallyEngine.js`, `SeoulVehicleEngine.js`(`stepSeoulVehicleKinematics`), `CarCollision.js`, `OpenGameCraftEngine.js`, `ParkCameraRig.js`, `ParkAudioEngine.js`, `createSeoulGradeShader()`, `sanctuary.js` HUD/레이아웃 제어기 및 모든 단위·E2E 테스트 코드는 기존 오픈소스 게임 프로젝트의 소스 코드를 복사하지 않고 본 저장소의 요구사항에 맞춰 100% 클린룸으로 직접 작성되었습니다.
