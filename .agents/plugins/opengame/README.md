# OpenGame Workspace Plugin (`nexu-io/opengame`)

AI Weekly 워크스페이스에 통합된 [nexu-io/opengame](https://github.com/nexu-io/opengame) 기반 3D/2D 게임 크래프트 플러그인입니다.

## 구성 요소

- `rules/AGENTS.md`: 3C 조작 계약(`#realtime-3d`), 비례 피드백 티어(`Small`/`Medium`/`Heavy`), 입력 위생, Three.js 라이팅·머티리얼 규율, WebAudio 및 `window.__omGame.runSelfTests()` 검증 표준.
- `skills/opengame/SKILL.md`: OpenGame 진입 스킬 및 워크플로우 라우팅 가이드.
- `skills/openmotion-game/`: Three.js 3D 리깅/모션, 3C 모듈, Game Feel, 오디오, 스타일라이제이션, 리뷰 루브릭 레퍼런스 핸드북.

## 선택적 로컬 OpenGame Studio / stdio MCP 연결

대화형 게임 스튜디오 갤러리나 `openmotion_game_*` MCP 도구가 필요할 경우 공식 [docs/opengame-setup.md](https://github.com/nexu-io/opengame/blob/main/docs/opengame-setup.md) 절차에 따라 로컬 체크아웃 후 stdio MCP를 연결할 수 있습니다. 정적 브라우저 빌드와 위클리랜드(`site/sanctuary.html`) 개발·검증은 워크스페이스 플러그인 규칙과 `window.__omGame` 하네스만으로 즉시 동작합니다.
