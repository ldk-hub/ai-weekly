// scripts/plugins/curated-knowledge-ext.js
// 최신 Claude Code 생태계 핫 리포지토리 한국어 정밀 큐레이션 데이터

module.exports = {
  "jidouqie/goldcage": {
    category: "harness",
    title_ko: "GoldCage — Docker·XFCE·Selkies로 Claude Desktop과 Claude Code를 격리 실행하는 샌드박스 데스크톱",
    catchphrase: "프록시 킬스위치·랜덤 머신 ID·단일 호스트 다중 인스턴스 실행을 지원하는 오픈소스 Claude 격리 컨테이너",
    summary_ko: "Docker, XFCE, Selkies, sing-box를 결합해 Claude Desktop, Claude Code, Chrome을 완전 격리된 Linux 데스크톱 환경에서 실행할 수 있게 해주는 Shell 기반 오픈소스 샌드박스 하네스입니다. 모든 트래픽이 호스트 프록시를 거치도록 강제하며 프록시 연결이 끊기면 네트워크를 차단하고, 인스턴스마다 고유 신원(머신 ID)을 분리해 한 대의 PC에서 여러 환경을 독립적으로 띄울 수 있습니다. macOS 및 Windows(Beta)의 arm64/amd64 아키텍처를 지원하며 Claude Code·Codex·Cursor 같은 AI 에이전트가 비대화형(--auto)으로 환경을 자동 배포할 수 있도록 설계되었습니다.",
    key_features: [
      "Docker + XFCE + Selkies 기반 브라우저 접근형 Claude Desktop·Claude Code 격리 데스크톱",
      "호스트 프록시 강제 라우팅(킬스위치) 및 인스턴스별 신원 분리 기반 한 대 PC 다중 실행",
      "Claude Code·Codex·Cursor용 --auto 비대화형 자동 배포 모드 및 arm64/amd64 지원"
    ],
    use_case: "Claude Desktop과 Claude Code를 호스트 OS와 네트워크에서 격리된 Docker Linux 데스크톱으로 여러 환경 나눠 운용할 때",
    tags: ["claude-code", "sandbox", "docker", "isolation", "agent-harness"]
  },
  "pingdotgg/t3os": {
    category: "harness",
    title_ko: "t3os — Claude Code·Codex·T3 Code 에이전트 전용 Ubuntu 26.04 기반 헤드리스 OS",
    catchphrase: "여분의 PC를 코딩 에이전트 전용 헤드리스 실행 노드로 전환해 권한 충돌과 환경 오류를 줄이는 오픈소스 OS",
    summary_ko: "Theo(pingdotgg)가 공개한 AI 코딩 에이전트 전용 Ubuntu 26.04 기반 헤드리스 운영체제 하네스입니다. macOS 등 일반 데스크톱에서 발생하는 반복적인 권한 오류, sudo 입력, 스크린샷·브라우저 실행 제약과 병렬 스레드 충돌을 제거하기 위해 에이전트 실행 환경에 특화된 구성을 제공합니다. 여분의 미니 PC나 구형 컴퓨터에 플래싱해 Claude Code·Codex·T3 Code가 자율적으로 패키지를 설치하고 작업하는 전용 에이전트 플릿 노드로 활용할 수 있습니다. 아직 초기 알파 단계 프로젝트이므로 전용 보조 머신에 설치해 사용하는 것을 전제로 설계되었습니다.",
    key_features: [
      "Ubuntu 26.04 기반 AI 코딩 에이전트 전용 헤드리스 OS 이미지 및 자동 설치 구성",
      "권한 프롬프트·sudo 입력·브라우저/스크린샷 제약 등 에이전트 실행 방해 요소 최소화",
      "Claude Code·Codex·T3 Code와 연동해 여분의 PC를 전용 에이전트 실행 플릿으로 전환"
    ],
    use_case: "여분의 미니 PC나 홈랩 머신을 Claude Code·Codex 전용 헤드리스 실행 환경으로 구축해 권한 오류 없이 자율 작업을 돌릴 때",
    tags: ["t3os", "agent-harness", "claude-code", "codex", "headless-os"]
  },
  "clipy-recorder/video-to-markdown": {
    category: "skill",
    title_ko: "video-to-markdown — YouTube·Loom·MP4 영상을 AI 에이전트용 마크다운으로 변환하는 CLI",
    catchphrase: "타임스탬프 전사, 핵심 장면 및 스크린샷을 계정 없이 마크다운으로 추출하는 오픈소스 도구",
    summary_ko: "YouTube, Loom, 로컬 MP4 영상을 AI 코딩 에이전트가 즉시 읽을 수 있는 마크다운 문서로 변환하는 Shell 기반 오픈소스 도구입니다. 타임스탬프가 포함된 음성 전사(Transcript), 핵심 구간(Key moments), 주요 스크린샷을 함께 추출합니다. 별도 계정이나 클라우드 가입 없이 Claude Code·Codex·Cursor 환경의 문서화·RAG 입력으로 바로 활용할 수 있습니다.",
    key_features: [
      "YouTube·Loom·MP4 영상을 타임스탬프 전사 포함 마크다운으로 변환",
      "핵심 장면 요약 및 스크린샷 자동 추출로 에이전트 시각 문맥 보강",
      "별도 계정 불필요 · 오픈소스 CLI로 로컬 워크플로우 즉시 연동"
    ],
    use_case: "강의·데모 영상을 타임스탬프 전사와 스크린샷이 담긴 마크다운으로 변환해 AI 에이전트에 학습·참고시킬 때",
    tags: ["video-to-markdown", "transcript", "claude-code", "rag", "cli"]
  },
  "daugf2527/maiyulao-cad": {
    category: "mcp",
    title_ko: "maiyulao-cad — AI 에이전트가 DWG/DXF 도면을 읽고·그리고·측정하는 로컬 CAD MCP",
    catchphrase: "AutoCAD 없이 도면 조회·PDF 일괄 변환·수량 산출 및 AI 도면 검토를 지원하는 Rust 기반 MCP 서버",
    summary_ko: "AutoCAD 등 상용 CAD 프로그램 없이 DWG·DXF 도면을 로컬에서 열고 편집할 수 있는 Rust 기반 오픈소스 도구이자 MCP 서버입니다. 텍스트 기반 CAD 생성(text-to-cad), 평면도 초안 작성, DWG→PDF 일괄 변환, 자동 물량 산출(quantity takeoff) 및 치수 검토 기능을 제공합니다. Mac·Windows·Linux·Android를 지원하며 Claude Code·Codex·Cursor 등 MCP 클라이언트에 연결할 수 있습니다.",
    key_features: [
      "DWG/DXF 도면 읽기·그리기·측정 기능을 MCP 서버 인터페이스로 제공",
      "AutoCAD 없이 DWG→PDF 일괄 변환 및 자동 물량 산출(BOM) 지원",
      "Rust 기반 무료·로컬 구동 및 멀티플랫폼(Mac/Win/Linux/Android) 호환"
    ],
    use_case: "건축·기계 DWG/DXF 도면을 MCP로 AI 에이전트에 연결해 검토·치수 측정·PDF 변환을 자동화할 때",
    tags: ["cad", "dwg-mcp", "mcp-server", "rust", "text-to-cad"]
  },
  "sickn33/agentic-awesome-skills": {
    category: "skill",
    title_ko: "agentic-awesome-skills — 3,946+ 재사용 AI 에이전트 스킬 라이브러리 및 로컬 카탈로그",
    catchphrase: "Claude Code·Codex·Cursor·Gemini CLI용 3,946+ 스킬과 로컬 탐색·계획 미리보기 AAS Core 제공",
    summary_ko: "Claude Code, Codex CLI, Cursor, Gemini CLI, Kiro 등 다양한 코딩 에이전트에서 재사용 가능한 3,946개 이상의 AI 에이전트 스킬을 모은 통합 라이브러리입니다. 내장된 AAS Core가 로컬 카탈로그 탐색, 에이전트 주도 스킬 선택, 실행 계획 미리보기를 지원하며 CLI, MCP 서버, 플러그인 형태로 바로 연결할 수 있습니다.",
    key_features: [
      "3,946개 이상의 재사용 가능한 AI 에이전트 스킬 카탈로그 제공",
      "AAS Core 기반 로컬 스킬 탐색·에이전트 선택·계획 미리보기 지원",
      "Claude Code·Codex·Cursor·Gemini CLI 등 멀티 도구 호환 및 CLI/MCP 연동"
    ],
    use_case: "여러 코딩 에이전트 환경에서 검증된 대규모 스킬 라이브러리를 로컬 카탈로그·MCP로 검색해 쓰고 싶을 때",
    tags: ["agent-skills", "mcp", "claude-code", "codex-cli", "skill-library"]
  },
  "mattpocock/skills": {
    category: "skill",
    title_ko: "skills — 실전 엔지니어링 워크플로우를 담은 Matt Pocock의 에이전트 스킬 모음",
    catchphrase: "저자가 실제 .agents 디렉터리에서 사용하는 엔지니어링 전용 에이전트 스킬 컬렉션",
    summary_ko: "실무 소프트웨어 엔지니어를 위해 설계된 에이전트 스킬 저장소로, 제작자가 일상 개발 환경의 `.agents` 디렉터리에서 직접 운용하는 스킬들을 그대로 공개한 프로젝트입니다. 불필요한 데모성 프롬프트 대신 실제 코드 작성·검증·설계 흐름에 맞춘 간결한 쉘 기반 구성을 갖추고 있습니다. Claude Code 등 `.agents` 규약을 따르는 에이전트 환경에 쉽게 이식할 수 있습니다.",
    key_features: [
      "제작자의 실제 .agents 디렉터리에서 검증된 실전 엔지니어링 스킬 수록",
      "Shell 기반의 가볍고 이식성 높은 스킬 구성 및 관리",
      "실무 개발 워크플로우에 맞춘 간결한 지침 및 재사용 구조"
    ],
    use_case: "현업 엔지니어가 실제 개발 루틴에서 사용하는 정제된 에이전트 스킬 구성을 참고·도입하고 싶을 때",
    tags: ["agent-skills", "engineering", "claude-code", "workflow", "shell"]
  },
  "heygen-com/hyperframes": {
    category: "skill",
    title_ko: "hyperframes — HTML로 영상을 작성해 MP4로 렌더링하는 HeyGen 오픈소스 AI 비디오 에디터",
    catchphrase: "Claude Code·Codex·HyperFrames Studio와 연동해 촬영본 편집부터 영상 제작·리메이크까지 지원",
    summary_ko: "HeyGen이 공개한 TypeScript 기반 오픈소스 AI 비디오 에디터로, HTML·GSAP·FFmpeg·Puppeteer 파이프라인으로 영상을 코드로 작성하고 MP4로 렌더링합니다. Claude Code, Codex, 전용 HyperFrames Studio 앱과 연동해 기존 촬영본 편집, 모션 그래픽 제작, 레퍼런스 영상 리메이크를 자동화할 수 있습니다. Remotion 대안으로 코드 기반 영상 자동화를 구축할 때 유용하며 MCP 연동도 지원합니다.",
    key_features: [
      "HTML/GSAP 코드 작성만으로 FFmpeg·Puppeteer 기반 MP4 렌더링 파이프라인 제공",
      "Claude Code·Codex·HyperFrames Studio 앱 연동 영상 편집 및 리메이크 자동화",
      "에이전트 스킬 및 MCP 인터페이스를 통한 프로그래머블 비디오 워크플로우"
    ],
    use_case: "코딩 에이전트에게 HTML·모션 코드를 맡겨 제품 영상이나 편집본을 MP4로 자동 제작·리메이크하고 싶을 때",
    tags: ["ai-video", "html-to-video", "mcp", "remotion-alternative", "claude-code"]
  },
  "anomalyco/opencode": {
    category: "agent",
    title_ko: "opencode — Rust로 개발된 오픈소스 AI 코딩 에이전트",
    catchphrase: "터미널 환경에서 코드베이스를 탐색·편집하는 대표적인 오픈소스 코딩 에이전트 프로젝트",
    summary_ko: "anomalyco가 공개한 Rust 기반 오픈소스 AI 코딩 에이전트입니다. Anthropic·Google·OpenAI 등 단일 벤더에 종속되지 않은 커뮤니티 중심의 오픈소스 코딩 에이전트로 널리 쓰이고 있습니다. 로컬 개발 환경과 직접 연동되며 플러그인 생태계와 활발한 업데이트로 실무 워크플로우에 폭넓게 채택되고 있습니다.",
    key_features: [
      "Rust로 구현된 경량·고속 오픈소스 AI 코딩 에이전트 아키텍처",
      "특정 빅테크 단일 벤더에 종속되지 않는 개방형 에이전트 생태계",
      "터미널 워크플로우 통합 및 서드파티 플러그인 확장성 지원"
    ],
    use_case: "특정 모델 벤더에 묶이지 않는 오픈소스 코딩 에이전트 런타임을 로컬 개발 환경에 구축하고 싶을 때",
    tags: ["coding-agent", "open-source", "rust", "terminal-agent"]
  },
  "JuneYaooo/rea-video": {
    category: "skill",
    title_ko: "rea-video — 영상의 각 샷을 분석해 촬영·AI 생성·코드 여부를 판별하고 복제 프롬프트를 역설계하는 도구",
    catchphrase: "실사 촬영, AI 비디오, 코드 생성 여부를 샷 단위로 감지하고 복제 파이프라인을 제시하는 에이전트 스킬",
    summary_ko: "모든 종류의 비디오를 샷(Shot) 단위로 정밀 분해하여 실사 촬영본인지, AI 생성 모델의 결과물인지, Remotion 같은 코드 기반 애니메이션인지 판별해 주는 리버스 엔지니어링 도구입니다. VLM과 프롬프트 엔지니어링 기술을 결합하여 각 장면의 구성 원리를 밝혀내고 동일한 영상을 다시 제작할 수 있는 생성 프롬프트와 편집 워크플로우를 자동 생성합니다. 숏폼 비디오 분석과 벤치마킹 제작에 최적화되어 있습니다.",
    key_features: [
      "샷 단위 비디오 분해 및 촬영/AI/코드 생성 유형 자동 분류",
      "VLM 기반 비주얼 프롬프트 및 비디오 재생성 가이드라인 도출",
      "Claude Code 및 Codex 연동 자동화 영상 분석 파이프라인"
    ],
    use_case: "인기 숏폼 영상이나 AI 비디오의 연출 방식을 샷 단위로 분석하고 재현하고 싶을 때",
    tags: ["video-analysis", "ai-video", "reverse-engineering", "claude-code"]
  },
  "ruvnet/RuView": {
    category: "mcp",
    title_ko: "RuView — 상용 와이파이 신호로 카메라 없이 공간 인지 및 생체 신호를 감지하는 공간 지능 도구",
    catchphrase: "카메라 영상 없이 Wi-Fi RF 신호만으로 실시간 재실 감지와 생체 신호 모니터링을 구현하는 에이전트 인터페이스",
    summary_ko: "표준 상용 Wi-Fi(RF) 신호의 간섭 패턴을 분석하여 비디오 카메라나 광학 센서 없이도 실내 재실 감지, 동작 인식, 심박·호흡 등 생체 신호를 실시간 모니터링하는 공간 지능 플랫폼입니다. 영상 픽셀을 일절 사용하지 않아 완벽한 프라이버시를 보장하며 ESP32, Home Assistant 등 IoT 생태계와 MCP로 연결됩니다. AI 에이전트가 물리적 공간의 실시간 변화를 직접 인지하고 홈 오토메이션을 제어할 수 있습니다.",
    key_features: [
      "카메라 영상 0% 기반 Wi-Fi RF 신호 분석으로 완벽한 프라이버시 보장",
      "실시간 재실 감지, 제스처 인식, 호흡·심박 등 생체 신호 추적",
      "MCP 프로토콜 연동을 통한 에이전트 기반 공간 지능 및 IoT 제어"
    ],
    use_case: "카메라 설치 없이 사생활을 침해하지 않으면서 실내 재실 및 건강 상태를 에이전트로 모니터링할 때",
    tags: ["spatial-intelligence", "wifi-sensing", "iot", "mcp-server", "privacy"]
  },
  "yetone/magpie": {
    category: "agent",
    title_ko: "magpie — 맥 메뉴바에서 코딩 에이전트 모델을 원클릭 교체하는 데스크톱 유틸리티",
    catchphrase: "Codex에 DeepSeek을, Claude Code에 Kimi를 메뉴바에서 즉시 전환하는 멀티 모델 브릿지",
    summary_ko: "Claude Code, Codex, Gemini CLI 등 다양한 AI 코딩 에이전트의 모델 백엔드를 맥 메뉴바에서 원클릭으로 전환할 수 있는 데스크톱 유틸리티입니다. 복잡한 환경 변수나 설정 파일 편집 없이 DeepSeek, Kimi, MiniMax, Qwen 등 가성비와 성능이 뛰어난 대안 모델로 손쉽게 라우팅할 수 있습니다. 에이전트별 토큰 사용량과 세션 상태도 한눈에 모니터링할 수 있습니다.",
    key_features: [
      "맥 메뉴바 기반 에이전트 모델 백엔드 원클릭 즉각 전환",
      "Codex·Claude Code·Gemini CLI 등 주요 코딩 에이전트 통합 연동",
      "DeepSeek·Kimi·MiniMax 등 고성능 대체 모델 완벽 호환"
    ],
    use_case: "코딩 에이전트의 LLM 백엔드를 작업 상황에 맞춰 메뉴바에서 빠르게 전환하고 싶을 때",
    tags: ["menu-bar", "model-router", "claude-code", "codex", "desktop-app"]
  },
  "rehan-remade/universal-modder": {
    category: "mcp",
    title_ko: "universal-modder — PC 게임 분석부터 텍스처·오디오 생성까지 지원하는 게임 모딩 툴킷",
    catchphrase: "Claude Code와 fal MCP로 에이전트가 직접 PC 게임을 역공학하고 모드를 제작·테스트",
    summary_ko: "Claude Code와 fal AI 생성 인프라를 활용하여 PC 게임의 리버스 엔지니어링 및 커스텀 모드 제작을 자동화하는 에이전트 툴킷입니다. 게임 파일 구조 정찰, 바이너리 분석, fal 모델을 통한 3D/오디오/텍스처 에셋 실시간 생성, 인게임 적용 및 쇼케이스 영상 렌더링까지 에이전트가 주도합니다. 에이지 오브 엠파이어 등 다양한 PC 타이틀을 지원합니다.",
    key_features: [
      "fal MCP 연동을 통한 인게임 텍스처·3D 에셋·오디오 자동 생성",
      "게임 리소스 구조 정찰 및 역공학 스크립트 자동 생성",
      "인게임 모드 적용 상태 자동 테스트 및 쇼케이스 비디오 파이프라인"
    ],
    use_case: "좋아하는 PC 게임의 커스텀 모드와 에셋을 AI 에이전트와 함께 빠르게 개발하고 싶을 때",
    tags: ["game-modding", "reverse-engineering", "fal-ai", "mcp-server", "claude-code"]
  },
  "Louis-CFM/coucou": {
    category: "agent",
    title_ko: "coucou — 맥 노치와 아이폰 잠금화면에서 에이전트 도구 실행을 승인하는 반려 앱",
    catchphrase: "Claude Code의 위험한 터미널 실행 승인을 맥북 노치나 아이폰 잠금화면에서 탭 한 번으로 해결",
    summary_ko: "Claude Code, Codex, Cursor, Gemini CLI, Antigravity 등의 코딩 에이전트가 명령어나 파일 수정을 시도할 때 맥북 노치(Notch)와 아이폰 잠금화면에 알림을 띄워주는 미려한 동반자 애플리케이션입니다. 터미널 창을 계속 쳐다볼 필요 없이 화면 상단 노치나 모바일 위젯에서 탭 한 번으로 도구 실행을 즉시 승인하거나 거부할 수 있습니다.",
    key_features: [
      "Mac 화면 상단 노치 영역에 실시간 에이전트 상태 및 승인 UI 표시",
      "아이폰 잠금화면 라이브 액티비티(Live Activity) 연동 원격 승인",
      "Claude Code·Codex·Cursor·Gemini CLI 등 다중 에이전트 동시 감시"
    ],
    use_case: "장시간 구동되는 에이전트 작업 시 터미널을 주시하지 않고 다른 작업을 하거나 폰으로 승인할 때",
    tags: ["mac-notch", "ios-remote", "approval-guard", "claude-code", "ui-helper"]
  },
  "nykooi1/vibe-wise": {
    category: "skill",
    title_ko: "vibe-wise — AI가 코드를 작성하는 동안 인간 개발자의 학습을 유도하는 인터랙티브 스킬",
    catchphrase: "단순 복붙 바이브 코딩을 넘어, AI의 아키텍처 결정과 동작 원리를 함께 체득하는 러닝 툴",
    summary_ko: "Claude Code나 Codex가 코드를 빠르게 구현하는 과정에서 사용자가 수동적인 방관자에 머무르지 않도록 돕는 교육형 에이전트 스킬입니다. 에이전트가 중요한 아키텍처 결정을 내릴 때 왜 그 라이브러리를 선택했는지, 내부 자료구조가 어떻게 동작하는지 핵심 멘토링 질문과 다이어그램을 제공하여 실력 향상을 돕습니다.",
    key_features: [
      "AI 구현 과정 중 핵심 아키텍처 선택 이유와 원리 실시간 해설",
      "코드 이해도를 높이는 인터랙티브 체크포인트 및 퀴즈 제공",
      "생산성 유지와 개발자 학습 효과를 동시에 만족하는 페어 프로그래밍 모드"
    ],
    use_case: "바이브 코딩으로 빠르게 결과물을 만들면서도 내부 동작 원리를 깊이 배우고 싶을 때",
    tags: ["vibe-coding", "developer-learning", "interactive-mentor", "claude-skills"]
  },
  "dzhng/jevgrep": {
    category: "skill",
    title_ko: "jevgrep — '이 코드가 무슨 일을 하는가' 자연어로 문맥과 파일을 찾아내는 검색 CLI",
    catchphrase: "단순 문자열 매칭 grep을 넘어, 기능적 의도와 동작을 이해하여 코드베이스를 탐색하는 도구",
    summary_ko: "키워드나 정규식 대신 자연어 의도로 대규모 코드베이스를 탐색할 수 있는 에이전트 특화 검색 CLI입니다. Jev 추론 엔진을 기반으로 '결제 처리 후 웹훅을 호출하는 로직', '토큰 만료 시 재발급하는 미들웨어' 등 의미 단위로 관련 소스 파일과 핵심 함수를 빠르게 추출하여 에이전트의 탐색 비용을 대폭 절감합니다.",
    key_features: [
      "기능 및 의도 기반의 고속 자연어 소스코드 검색",
      "에이전트 컨텍스트 절약을 위한 핵심 함수 범위 정밀 추출",
      "Jev 기반 경량 추론으로 로컬 및 CI 환경 즉시 실행"
    ],
    use_case: "낯선 대형 레거시 코드베이스에서 특정 기능을 구현한 위치를 에이전트가 빠르게 찾아야 할 때",
    tags: ["code-search", "semantic-grep", "jev", "claude-code-cli"]
  },
  "JohnHeibel/PDoomVideo": {
    category: "skill",
    title_ko: "PDoomVideo — Claude Opus 5.5 순수 코드로 전 과정을 렌더링한 인터랙티브 뮤직비디오",
    catchphrase: "외부 비디오 생성 모델 없이 캔버스와 셰이더 코드로 구현한 AI 뮤직비디오 오픈소스",
    summary_ko: "Claude Opus 5.5 모델이 외부 동영상 생성 AI(Sora, Runway 등)를 일체 사용하지 않고 순수 웹 기술(Canvas, Three.js, WebGL 셰이더) 코드만으로 제작한 인상적인 뮤직비디오 소스코드입니다. 코드 기반 비주얼 아트와 모션 그래픽이 어떻게 프레임 단위로 조율되는지 실전 예제를 제공합니다.",
    key_features: [
      "순수 자바스크립트 및 WebGL 코드로만 렌더링된 비주얼 연출",
      "오디오 파형과 비트에 동기화된 프로그래밍 방식 카메라 무브먼트",
      "Claude 모델의 고난도 창의적 시각 코드 생성 벤치마크"
    ],
    use_case: "외부 영상 모델 없이 순수 코드로 화려한 웹 애니메이션과 비주얼 데모를 구현하고 싶을 때",
    tags: ["creative-coding", "opus-canvas", "music-video", "webgl", "code-art"]
  },
  "ardeyouxipianyi/workbuddy2api-hub": {
    category: "harness",
    title_ko: "workbuddy2api-hub — WorkBuddy 다중 계정을 표준 OpenAI 엔드포인트로 중계하는 게이트웨이",
    catchphrase: "Codex, Claude Code, DSH 및 표준 클라이언트를 지원하는 국내외 다계정 로드밸런싱 허브",
    summary_ko: "WorkBuddy 플랫폼의 다중 계정을 하나의 표준 OpenAI 규격 API 엔드포인트로 통합 변환해주는 오픈소스 역방향 프록시 게이트웨이입니다. Codex, Claude Code, DSH 등 다양한 코딩 도구에서 쿼터 제한 없이 다계정 로드밸런싱과 장애 조치(failover)를 수행할 수 있도록 지원합니다.",
    key_features: [
      "WorkBuddy 계정 풀을 표준 OpenAI API 규격으로 일원화 중계",
      "계정별 쿼터 모니터링 및 실시간 지능형 로드밸런싱",
      "Codex·Claude Code·DSH 등 주요 에이전트 도구 무설정 연동"
    ],
    use_case: "여러 AI 계정 풀을 단일 엔드포인트로 묶어 코딩 에이전트에 안정적으로 공급하고 싶을 때",
    tags: ["api-gateway", "reverse-proxy", "load-balancer", "workbuddy", "claude-code"]
  },
  "QingYunA/answer-me-with-html": {
    category: "skill",
    title_ko: "answer-me-with-html — 복잡한 답변을 읽기 쉬운 단일 HTML 인터랙티브 보고서로 출력하는 스킬",
    catchphrase: "터미널의 장황한 텍스트 답변 대신 표, 차트, 탭이 갖춰진 유려한 원페이지 HTML로 응답",
    summary_ko: "AI 에이전트가 복잡한 기술 분석이나 긴 조사 결과를 터미널 텍스트 대신 단일 페이지 인터랙티브 HTML 문서로 생성하도록 유도하는 스킬입니다. 반응형 레이아웃, 직관적인 표, 차트, 아코디언 컴포넌트가 포함되어 브라우저에서 훨씬 편하고 구조화된 형태로 정보를 확인할 수 있습니다.",
    key_features: [
      "복합 데이터의 구조화된 반응형 원페이지 HTML 대시보드 자동 렌더링",
      "Chart.js 및 모던 CSS를 활용한 직관적인 시각 자료 구성",
      "외부 의존성 없는 독립형 단일 파일 HTML 리포트 생성"
    ],
    use_case: "에이전트의 복잡한 시스템 아키텍처 분석이나 벤치마크 결과를 브라우저에서 깔끔하게 보고 싶을 때",
    tags: ["html-report", "visual-response", "claude-skills", "data-presentation"]
  },
  "edenfunf/reelmimic": {
    category: "agent",
    title_ko: "reelmimic — 마음에 드는 레퍼런스 영상의 스타일을 복제하여 새 영상을 제작하는 AI 크루",
    catchphrase: "Claude Code와 Codex 기반 크루가 영상 분석, 스토리보드, 프롬프트 엔지니어링을 협업 수행",
    summary_ko: "사용자가 제시한 레퍼런스 비디오의 카메라 구도, 조명 톤, 페이싱, 시각적 스타일을 정밀 역분석하여 동일한 감성의 신규 영상을 기획·제작해주는 AI 에이전트 크루입니다. 기획 에이전트, 프롬프트 최적화 에이전트, 렌더링 검수 에이전트가 역할을 나누어 사용자와 실시간 피드백을 주고받습니다.",
    key_features: [
      "비디오 씬 분할 및 스타일 요소(카메라 앵글, 조명, 템포) 정밀 분석",
      "멀티 에이전트 크루 기반 스토리보드 및 영상 프롬프트 파이프라인",
      "생성 영상에 대한 자동 스타일 일치도 평가 및 반복 피드백"
    ],
    use_case: "특정 브랜드 광고나 쇼츠의 세련된 영상 스타일을 벤치마킹하여 신규 콘텐츠를 만들 때",
    tags: ["video-generation", "style-transfer", "ai-crew", "claude-code", "creative"]
  },
  "Oldcircle/geo-sleuth": {
    category: "skill",
    title_ko: "geo-sleuth — 사진 한 장으로 오픈스트리트맵과 위성을 대조해 촬영 위치를 찾는 OSINT 스킬",
    catchphrase: "지형 스카이라인, 도로 기하구조, 위성 이미지, 스트리트뷰를 교차 검증하는 위치 추적기",
    summary_ko: "단 한 장의 사진만으로 촬영 장소의 지리적 위치를 정밀 추적할 수 있도록 돕는 에이전트 OSINT 스킬입니다. OpenStreetMap 도로망, 지형 고도 스카이라인, 인공위성 영상, 스트리트뷰 데이터를 교차 검증하며 추론 근거를 단계별로 명확하게 제시합니다. Claude Code, Codex, Cursor 등과 호환됩니다.",
    key_features: [
      "OpenStreetMap 기반 도로 기하구조 및 건물 윤곽선 대조",
      "산악 지형 스카이라인 및 위성 영상 다중 교차 검증",
      "추론 과정 및 신뢰도 점수를 포함한 단계별 근거 보고서 제공"
    ],
    use_case: "사진 속 랜드마크나 풍경을 단서로 정확한 촬영 위치와 좌표를 역추적하고 싶을 때",
    tags: ["osint", "geolocation", "satellite-data", "claude-skills", "map-analysis"]
  },
  "Jakeschincariol/replica-skill": {
    category: "skill",
    title_ko: "replica-skill — 임의의 앱을 분석하여 역공학, 재구축, 버그 개선까지 수행하는 11종 스킬셋",
    catchphrase: "기존 앱의 동작을 분석해 클론 코드를 작성하고 사용자가 불편해하던 단점까지 개선",
    summary_ko: "웹이나 모바일 애플리케이션의 인터페이스와 기능을 분석하여 풀스택 클론 앱으로 재구축하는 11가지 Claude 전용 스킬 패키지입니다. 대상 서비스의 네트워크 요청 및 컴포넌트 구조를 역공학하고, 동일한 기능을 갖춘 현대적 코드로 재작성하며, 사용자 불만 요소를 해결하는 개선 패치까지 제안합니다.",
    key_features: [
      "대상 서비스 UI/UX 및 API 구조 자동 역공학 파이프라인",
      "Next.js/React 기반 모던 풀스택 클론 프로젝트 스캐폴딩",
      "버그 탐지 및 사용자 경험 개선 사항 자동 제안"
    ],
    use_case: "유명 웹 서비스의 핵심 MVP를 빠르게 클론하여 커스텀 기능으로 확장하고 싶을 때",
    tags: ["app-cloning", "reverse-engineering", "fullstack-skills", "claude-skills"]
  },
  "lemomo-ai/lemo-opuscar": {
    category: "skill",
    title_ko: "lemo-opuscar — 비디오 모델 없이 Claude Opus 5.5 순수 코드로 연출하는 43가지 영화 스타일",
    catchphrase: "스타일 프롬프트와 순수 자바스크립트 코드만으로 렌더링되는 시네마틱 무비 디렉팅 가이드",
    summary_ko: "별도의 영상 생성 AI 모델을 거치지 않고, 오직 Claude Opus 5.5가 작성하는 순수 웹 코드로만 43가지 시네마틱 영화 스타일의 단편 비디오를 제작할 수 있는 창의적 스킬셋입니다. 스타일 프롬프트, 100% 코드 기반 샘플 영상, 감독 연출 노트 및 기술 가이드라인이 함께 제공됩니다.",
    key_features: [
      "43종의 다양한 영화적 시각 스타일 코드 템플릿 제공",
      "외부 영상 모델 구독 없이 브라우저 캔버스 기반 즉시 렌더링",
      "카메라 기법 및 컬러 그레이딩을 코드로 제어하는 연출 가이드"
    ],
    use_case: "비디오 AI API 비용 없이 웹 코드로 독창적인 시네마틱 애니메이션 데모를 연출할 때",
    tags: ["code-cinema", "opus-directing", "claude-skills", "generative-art"]
  },
  "nanaism/yomiyasu": {
    category: "skill",
    title_ko: "yomiyasu — AI가 생성한 어색한 일본어를 자연스러운 네이티브 표현으로 다듬는 교정 스킬",
    catchphrase: "번역투와 기계적인 일본어 문장을 매끄럽고 신뢰성 높은 비즈니스 일본어로 리팩토링",
    summary_ko: "LLM이 번역하거나 생성한 일본어 텍스트에서 흔히 나타나는 번역투, 부자연스러운 조사 사용, 인위적인 존댓말을 정밀 교정해주는 에이전트 스킬입니다. 현지 네이티브 화자가 작성한 것처럼 자연스럽고 매끄러운 뉘앙스로 문맥을 다듬어 비즈니스 이메일이나 문서의 완성도를 높입니다.",
    key_features: [
      "AI 번역투 및 어색한 조사·어미 패턴 정밀 탐지 및 교정",
      "비즈니스 경어(비즈니스 일본어) 및 친근한 캐주얼 톤 맞춤 변환",
      "원문의 기술적 의미와 명확성을 100% 보존하는 문장 재구성"
    ],
    use_case: "AI로 작성한 일본어 기술 문서나 안내문을 일본 고객 대상 프로덕션 수준으로 정제할 때",
    tags: ["japanese-refinement", "translation-cleanup", "claude-skills", "nlp"]
  },
  "mikehasa/golive-skill": {
    category: "skill",
    title_ko: "golive-skill — 에이전트가 개발한 제품을 본인 계정의 호스팅·DB·도메인으로 즉시 배포하는 스킬",
    catchphrase: "탐지 → 계획 → 승인 → 적용 → 검증으로 이어지는 무의존성 제로 텔레메트리 Go-Live CLI",
    summary_ko: "코딩 에이전트가 로컬에서 완성한 웹 애플리케이션을 사용자의 클라우드 인프라(Vercel, Supabase, Cloudflare 등)에 원클릭으로 실제 서비스 배포할 수 있도록 돕는 스킬입니다. 제3자 플랫폼 가입이나 백엔드 서버 없이 로컬 CLI로 인프라 구성, 도메인 연결, 결제 연동까지 안전하게 자동화합니다.",
    key_features: [
      "프로젝트 스택 자동 감지 및 맞춤형 배포 계획 수립",
      "외부 프록시 없는 무의존성 로컬 Node CLI 기반 안전한 실행",
      "도메인·DNS·환경변수·데이터베이스 마이그레이션 통합 검증"
    ],
    use_case: "로컬에서 바이브 코딩으로 만든 웹 프로토타입을 실제 도메인과 DB로 즉시 런칭할 때",
    tags: ["go-live", "instant-deployment", "infrastructure", "claude-skills", "zero-telemetry"]
  },
  "oil-oil/oil-ui": {
    category: "skill",
    title_ko: "oil-ui — AI의 프론트엔드 UI 디자인 잠재력을 극대화하여 시안을 비교·개선하는 도구",
    catchphrase: "서로 다른 3가지 디자인 방향을 병렬 생성하고 실제 스크린샷과 나란히 대조하며 반복 완성",
    summary_ko: "AI 코딩 에이전트의 UI 디자인 역량을 한계까지 끌어올려 프로급 인터페이스를 도출할 수 있도록 돕는 디자인 스킬입니다. 천편일률적인 기본 템플릿을 벗어나 극명하게 대비되는 여러 디자인 시안을 동시에 생성하고, 브라우저 스크린샷을 비교 분석하며 세부 타이포그래피와 여백을 다듬습니다.",
    key_features: [
      "다양한 디자인 톤(미니멀, 하이퍼모던, 브루탈리즘 등) 동시 다방향 시안 생성",
      "실제 렌더링 스크린샷 대조를 통한 시각적 결함 자동 피드백",
      "Tailwind 및 최신 컴포넌트 시스템 기반 클린 코드 출력"
    ],
    use_case: "평범하고 지루한 AI 생성 UI 디자인을 탈피하여 완성도 높은 독창적 인터페이스를 원할 때",
    tags: ["ui-design", "design-exploration", "claude-skills", "frontend-craft"]
  },
  "amontlabs/lcu": {
    category: "harness",
    title_ko: "lcu — 어떤 에이전트 하네스에서도 쓸 수 있도록 분리된 독립형 Codex 컴퓨터 사용 모듈",
    catchphrase: "Codex의 컴퓨터 사용(Computer Use) 기능을 개별 앱 종속 없이 라이브러리 형태로 분리",
    summary_ko: "Codex 데스크톱 애플리케이션에 결합되어 있던 컴퓨터 조작(마우스, 키보드, 화면 인식) 기능을 순수 라이브러리 형태로 분리(decouple)한 모듈입니다. Claude Code, Hermes, 자체 하네스 등 원하는 어떤 에이전트 런타임에서도 컴퓨터 유즈 자동화 파이프라인을 자유롭게 구성할 수 있습니다.",
    key_features: [
      "기존 앱 번들에서 독립된 경량 컴퓨터 유즈 제어 인터페이스",
      "이기종 에이전트 하네스(Claude Code, Codex, Custom) 어디서나 즉시 임베딩",
      "화면 캡처, 좌표 계산, 정밀 키보드/마우스 이벤트 디스패치"
    ],
    use_case: "자체 제작한 에이전트 워크플로우에 컴퓨터 사용 GUI 자동화 기능을 직접 탑재할 때",
    tags: ["computer-use", "decoupled-module", "agent-harness", "automation"]
  },
  "alexgreensh/anidoodle": {
    category: "skill",
    title_ko: "anidoodle — 코드 기반 일러스트, 인터랙티브 웹 아트, 모션 애니메이션 제작 스킬",
    catchphrase: "매 렌더링마다 완벽히 일관된 결과물을 보장하는 순수 코드 작성 비주얼 아트 툴킷",
    summary_ko: "수십 가지 독창적인 스타일의 일러스트레이션, 루프 애니메이션, 인터랙티브 웹 아트를 코드로 생성하는 에이전트 스킬입니다. 픽셀 기반 이미지 생성과 달리 매번 동일하게 선명한 벡터 및 캔버스 코드로 작성되어 제품 런칭 비디오, 랜딩 페이지 그래픽, 차트 데코레이션에 즉시 사용할 수 있습니다.",
    key_features: [
      "수십 종의 아트 스타일을 지원하는 순수 코드 기반 일러스트 생성",
      "반응형 웹 인터랙션 및 프레임 기반 매끄러운 루프 애니메이션",
      "SVG 및 캔버스 출력으로 손실 없는 확대/축소와 스타일 커스텀"
    ],
    use_case: "랜딩 페이지나 프레젠테이션에 들어갈 독창적인 움직이는 웹 그래픽을 코드로 제작할 때",
    tags: ["code-art", "vector-animation", "web-illustration", "claude-skills"]
  },
  "devswha/herdr-web-ui": {
    category: "mcp",
    title_ko: "herdr-web-ui — 여러 에이전트 패널과 터미널을 브라우저와 모바일에서 제어하는 웹 클라이언트",
    catchphrase: "SSH 원격 서버와 로컬 에이전트 터미널을 웹에서 통합 조작하고 웹 푸시 알림 수신",
    summary_ko: "분산 환경에서 실행되는 여러 코딩 에이전트 세션을 하나의 웹 브라우저 및 스마트폰 인터페이스에서 모니터링할 수 있는 UI 도구입니다. 각 에이전트별 실시간 터미널 스트리밍, SSH를 통한 원격 PC 접속, 작업 완료 및 확인 대기 시 웹 푸시 알림을 지원하여 에이전트 관리 편의성을 극대화합니다.",
    key_features: [
      "모바일 및 데스크톱 브라우저 최적화 다중 에이전트 대시보드",
      "SSH 원격 머신 에이전트 터미널 실시간 스트리밍 및 명령 전달",
      "에이전트 입력 대기 및 에러 발생 시 즉각적인 웹 푸시 알림"
    ],
    use_case: "외출 중이거나 침대에서 스마트폰으로 실행 중인 에이전트들의 상태를 확인하고 지시할 때",
    tags: ["agent-ui", "web-terminal", "remote-monitoring", "push-alerts"]
  },
  "angel291592/Intent-Router": {
    category: "harness",
    title_ko: "Intent-Router — 모호한 자연어 요청을 정형화된 IntentSpec 계약으로 변환하는 의도 컴파일러",
    catchphrase: "에이전트 라우팅 전 단계에서 사용자 요청을 엄격한 타입 계약으로 정제하는 인풋 레이어",
    summary_ko: "사용자의 추상적이거나 불완전한 자연어 지시를 사전 검증하여 타입이 정의된 IntentSpec 규격으로 컴파일하는 의도 정제 컴파일러입니다. 작업 실행 전에 추가 질문이 필요한지, 안전 검사가 필요한지 판단하여 Jev, Laya 등 의사결정 모델 및 라우터 하네스에 안정적인 입력을 제공합니다.",
    key_features: [
      "자연어 프롬프트의 정형화된 IntentSpec 타입 계약 자동 변환",
      "불완전한 요청 시 자동 탐색(Probe) 또는 추가 질문(Ask) 트리거",
      "멀티 모델 라우터 및 결정 엔진 앞단의 지능형 가드레일 역할"
    ],
    use_case: "다중 에이전트 파이프라인에서 엉뚱한 도구가 호출되지 않도록 의도를 먼저 엄격히 검증할 때",
    tags: ["intent-router", "intent-spec", "agent-harness", "decision-layer"]
  },
  "ruc-datalab/EvoOntology": {
    category: "skill",
    title_ko: "EvoOntology — Claude Code 및 Codex를 위해 스스로 진화하는 데이터 에이전트 온톨로지 레이어",
    catchphrase: "대규모 데이터 분석 및 코드베이스 이해를 돕는 자기 진화형 지식 체계 플러그인",
    summary_ko: "복잡한 데이터 엔지니어링 및 대형 도메인 모델을 다루는 코딩 에이전트를 위한 자기 진화형 온톨로지 플러그인입니다. 데이터 엔티티와 비즈니스 로직 사이의 관계를 지식 그래프 형태로 지속적으로 구축·업데이트하여 에이전트가 데이터 스키마의 맥락을 깊이 이해하도록 지원합니다.",
    key_features: [
      "데이터 분석 및 도메인 엔티티 간 온톨로지 자동 생성 및 진화",
      "Claude Code와 Codex 환경에서의 스키마 이해도 벤치마크 향상",
      "지식 그래프 기반의 정밀 질의응답 및 관계 추론 지원"
    ],
    use_case: "복잡하게 얽힌 데이터베이스 스키마와 데이터 파이프라인을 에이전트가 다룰 때",
    tags: ["ontology", "data-agent", "knowledge-graph", "claude-plugins"]
  },
  "op7418/guizang-product-video-skill": {
    category: "skill",
    title_ko: "guizang-product-video-skill — 실제 제품 컴포넌트로 소프트웨어 홍보 영상을 코딩 제작하는 스킬",
    catchphrase: "실제 UI 디자인 언어를 재사용하여 콘티 작성, 음악, 사운드 이펙트, 비디오 렌더링까지 일원화",
    summary_ko: "소프트웨어 업데이트 및 신기능 런칭을 위한 고품질 제품 소개 영상을 순수 코드로 제작하는 전문 에이전트 스킬입니다. 실제 제품의 리액트 컴포넌트와 스타일을 그대로 불러와 분경 콘티 작성, 맞춤형 배경음악과 효과음 믹싱, 애니메이션 렌더링까지 에이전트가 완벽히 수행합니다.",
    key_features: [
      "실제 프로덕션 UI 컴포넌트 및 디자인 시스템 직접 재사용",
      "분경 시나리오, 사운드 디자인, 키프레임 애니메이션 자동화",
      "Claude Code 및 Codex 환경 완벽 호환 영상 렌더링 엔진"
    ],
    use_case: "소프트웨어 새 기능 출시 시 디자이너 없이 개발 코드를 활용해 멋진 홍보 영상을 만들 때",
    tags: ["product-video", "motion-design", "claude-skills", "showcase"]
  },
  "Vincentwei1021/mg-styles-15": {
    category: "skill",
    title_ko: "mg-styles-15 — 단 하나의 프롬프트로 Claude Opus 5.5가 구현하는 15가지 모션 디자인 스타일",
    catchphrase: "완성된 영상 감상, 프롬프트 복사, 전체 오픈소스 코드 열람이 가능한 모션 그래픽 컬렉션",
    summary_ko: "Claude Opus 5.5 모델이 단일 프롬프트에서 생성해낸 15가지 독창적인 모션 그래픽 및 인터랙티브 애니메이션 모음집입니다. 각각의 영상 결과물과 함께 이를 재현할 수 있는 프롬프트 원문과 완전한 소스코드가 공개되어 있어 웹 애니메이션 영감을 얻고 복사해 쓰기 좋습니다.",
    key_features: [
      "15종의 세련된 프로급 모션 디자인 스타일 템플릿 수록",
      "프롬프트 복사 및 순수 프론트엔드 전체 소스코드 제공",
      "Claude Opus 5.5 모델의 비주얼 코드 생성 능력 입증 레퍼런스"
    ],
    use_case: "웹 랜딩 페이지나 인터랙티브 프로젝트에 고급스러운 모션 그래픽 효과를 빠르게 적용할 때",
    tags: ["motion-design", "prompt-collection", "opus-canvas", "web-animation"]
  },
  "franzenzenhofer/big-arrow-on-the-screen": {
    category: "skill",
    title_ko: "big-arrow-on-the-screen — 맥 화면에 화살표와 텍스트를 즉각 그려주는 에이전트 가이드 CLI",
    catchphrase: "에이전트가 설명 중인 화면 요소를 거대한 화살표와 박스로 강조하고 스스로 사라지는 도구",
    summary_ko: "Mac 화면 위에 투명 오버레이를 띄워 AI 에이전트가 현재 언급하고 있는 버튼이나 UI 요소를 거대한 화살표, 하이라이트 박스, 텍스트로 직접 가리켜주는 CLI 스킬입니다. 클릭 관통(Click-through)을 지원하여 작업에 방해되지 않으며 일정 시간 후 자동으로 사라집니다.",
    key_features: [
      "화면 특정 좌표에 즉시 렌더링되는 시각적 화살표 및 강조 박스",
      "마우스 클릭을 방해하지 않는 투명 오버레이 클릭 관통 모드",
      "단일 CLI 명령으로 제어되며 자동 페이드아웃 지원"
    ],
    use_case: "에이전트가 화면 조작 안내나 튜토리얼을 제공할 때 어디를 봐야 하는지 직관적으로 알려줄 때",
    tags: ["screen-arrow", "mac-overlay", "visual-guide", "claude-skills"]
  },
  "sno-ai/sno-station": {
    category: "agent",
    title_ko: "sno-station — 다양한 코딩 에이전트들을 하나의 유기적인 원격 스쿼드로 묶는 스테이션",
    catchphrase: "Codex, Claude Code, Cursor, Hermes가 암호화된 공유 메모리로 협업하고 매일 밤 상호 리뷰",
    summary_ko: "기존에 각자 따로 쓰던 여러 코딩 에이전트들(Codex, Claude Code, Cursor, Hermes 등)을 하나의 협업 팀(Squad)으로 조직해주는 오픈소스 로컬 스테이션입니다. 단일 암호화 메모리를 공유하여 에이전트끼리 작업을 인수인계하고, 작성한 코드를 교차 검토하며 성능을 점진적으로 개선합니다.",
    key_features: [
      "다종 에이전트 간 암호화 공유 메모리 및 작업 인수인계 프로토콜",
      "에이전트 간 코드 상호 리뷰 및 야간 자동 개선 루프",
      "외부 서버 없는 100% 로컬 컴퓨터 프라이빗 구동"
    ],
    use_case: "여러 AI 에이전트 도구들을 묶어 자율적으로 협업하고 상호 보완하는 개발 팀을 꾸릴 때",
    tags: ["agent-squad", "shared-memory", "multi-agent-station", "local-first"]
  },
  "techjarves/Mobile-Harness": {
    category: "harness",
    title_ko: "Mobile-Harness — 안드로이드 스마트폰에서 루트 없이 구동되는 모바일 Claude Code IDE",
    catchphrase: "폰에서 에이전트와 대화하고, 리눅스 명령을 실행하며, 코드 diff 검토와 웹앱 미리보기까지 완성",
    summary_ko: "안드로이드 스마트폰 환경에서 루트 권한 없이 Claude Code를 온전히 실행할 수 있도록 설계된 모바일 코딩 하네스이자 IDE입니다. 터미널 환경, 파일 편집기, git diff 뷰어, 내장 브라우저 웹앱 프리뷰를 제공하여 이동 중에도 스마트폰 하나로 완벽한 에이전트 코딩 작업을 수행할 수 있습니다.",
    key_features: [
      "루트 권한 필요 없는 안드로이드 네이티브 Claude Code 실행 환경",
      "에이전트 대화, 터미널 명령, 파일 수정, 코드 diff 통합 모바일 UI",
      "스마트폰 내 로컬 웹 서버 구동 및 실시간 웹 애플리케이션 미리보기"
    ],
    use_case: "노트북이 없는 출퇴근길이나 이동 중에 스마트폰으로 급한 코드 수정과 배포를 처리할 때",
    tags: ["mobile-ide", "android-harness", "claude-on-phone", "portable-coding"]
  },
  "zhuyansen/awesome-claude-video-skills": {
    category: "skill",
    title_ko: "awesome-claude-video-skills — 코딩 에이전트의 영상 제작을 위한 180여 개 오픈소스 스킬 모음",
    catchphrase: "Claude Code와 Codex로 비디오를 제작할 수 있는 도구들을 보안 등급과 유형별로 체계화",
    summary_ko: "Claude Code, Codex 등 최신 코딩 에이전트를 활용하여 영상 기획, 대본 작성, 콘티, 렌더링, 오디오 믹싱을 수행할 수 있는 180개 이상의 오픈소스 스킬과 툴킷을 정리한 큐레이션 리스트입니다. 각 리포지토리별 보안 등급 평가와 상세 가이드가 포함되어 안전하게 활용할 수 있습니다.",
    key_features: [
      "180개 이상의 비디오 특화 에이전트 스킬 엄선 및 카테고리별 분류",
      "각 스킬별 보안 위험도 및 권한 요구사항 사전 검증 등급 제공",
      "글로벌 개발자를 위한 영문 및 중문 상세 안내 문서 지원"
    ],
    use_case: "AI 에이전트로 숏폼, 프로모션 영상, 모션 그래픽을 만들 때 필요한 도구를 찾고 싶을 때",
    tags: ["awesome-list", "video-skills", "claude-code", "curation"]
  },
  "travisvn/awesome-claude-skills": {
    category: "skill",
    title_ko: "awesome-claude-skills — Claude Code 워크플로우를 극대화하는 검증된 명품 스킬 컬렉션",
    catchphrase: "개발, 분석, 디자인, 시스템 운영 전 분야를 아우르는 필수 Claude Skills 공식 레퍼런스",
    summary_ko: "Claude AI, 특히 Claude Code의 작업 효율과 성능을 극대화하기 위해 전 세계 개발자들이 제작한 우수 스킬들을 집대성한 대표 오픈소스 디렉토리입니다. 코드 리뷰, 데이터베이스 제어, 웹 스크래핑, 브라우저 자동화 등 실무에 즉시 투입 가능한 검증된 스킬들을 한눈에 탐색할 수 있습니다.",
    key_features: [
      "글로벌 커뮤니티에서 검증된 고품질 Claude Skills 총망라",
      "카테고리별 명확한 분류 및 원클릭 설치 가이드라인 수록",
      "지속적인 업데이트로 최신 Claude Code 규격 완벽 대응"
    ],
    use_case: "Claude Code를 설치한 후 실무 생산성을 즉시 끌어올릴 핵심 스킬들을 찾아볼 때",
    tags: ["awesome-skills", "claude-code", "skills-directory", "productivity"]
  },
  "wshobson/agents": {
    category: "agent",
    title_ko: "agents — 8대 에이전트 하네스를 넘나드는 멀티 플랫폼 에이전틱 플러그인 마켓플레이스",
    catchphrase: "Claude Code, Codex, Cursor, OpenCode, Copilot, Antigravity, Pi를 잇는 범용 에이전트 생태계",
    summary_ko: "특정 에이전트 도구에 종속되지 않고 Claude Code, Codex, Cursor, Google Antigravity, GitHub Copilot 등 8가지 주요 에이전트 하네스에서 공통으로 동작할 수 있는 플러그인과 스킬을 배포·공유하는 오픈소스 마켓플레이스입니다. 표준 인터페이스를 제공하여 생태계 파편화를 극복합니다.",
    key_features: [
      "8대 주요 에이전트 하네스 간 크로스 플랫폼 플러그인 호환성",
      "단일 설정 파일로 멀티 에이전트 환경에 스킬 일괄 설치 및 동기화",
      "풍부한 커뮤니티 기여 플러그인 생태계와 안정적인 버전 관리"
    ],
    use_case: "여러 코딩 에이전트 도구를 번갈아 쓰면서 동일한 스킬과 환경을 유지하고 싶을 때",
    tags: ["agent-marketplace", "multi-harness", "universal-plugins", "cross-platform"]
  },
  "career-ops-hq/career-ops": {
    category: "agent",
    title_ko: "career-ops — 채용 공고 분석부터 ATS 맞춤 이력서 작성까지 돕는 로컬 AI 구직 에이전트",
    catchphrase: "채용 사이트를 탐색해 이력서와의 일치도를 점수화하고 지원서 작성을 자동 지원하는 에이전트",
    summary_ko: "취업 공고 사이트를 정밀 스캔하여 사용자의 이력서와 역량 매칭 점수(1~5점)를 산출하고, 지원하려는 기업의 ATS 시스템에 최적화된 맞춤형 이력서와 자기소개서를 자동으로 초안 작성해주는 AI 커리어 에이전트입니다. 지원서 폼 작성을 돕고 최종 제출만 사용자가 승인하도록 설계되었습니다.",
    key_features: [
      "채용 공고 요구사항과 보유 이력서 간 다차원 매칭 스코어링",
      "기업별 ATS(서류 필터링) 맞춤형 커스텀 이력서 및 커버레터 생성",
      "지원 이력 통합 트래킹 및 인터뷰 예상 질문 사전 대비"
    ],
    use_case: "수많은 개발자 채용 공고 중 내 이력에 딱 맞는 포지션을 찾고 맞춤형으로 지원할 때",
    tags: ["job-search", "career-ops", "ats-resume", "claude-code-agent"]
  },
  "tamaratran/fast-jev-compaction": {
    category: "skill",
    title_ko: "fast-jev-compaction — Jev 의사결정으로 필수 출력만 남기고 고속 압축하는 컨텍스트 플러그인",
    catchphrase: "느리고 모호한 LLM 요약 대신 단 한 번의 요청으로 도구 실행 결과를 원문 그대로 선별 보존",
    summary_ko: "Claude Code가 긴 세션에서 수행하는 기본 컨텍스트 요약(Compaction) 방식을 혁신하는 최적화 플러그인입니다. 느리고 불완전한 텍스트 재요약 대신 Jev 결정 모델을 적용해 모든 도구 호출과 결과를 신속히 점수화하고, 불필요한 로그는 버리며 중요한 결과는 원문 그대로 유지하여 추론 품질을 지킵니다.",
    key_features: [
      "단일 고속 요청을 통한 도구 호출 및 실행 결과 지능형 중요도 채점",
      "중요한 컨텍스트는 왜곡 없는 원문(Verbatim) 보존",
      "장기 코딩 세션에서의 컨텍스트 윈도우 절약 및 환각 방지"
    ],
    use_case: "긴 에이전트 코딩 세션에서 기존 요약 때문에 이전 컨텍스트가 망가지는 현상을 막을 때",
    tags: ["context-compaction", "jev-decision", "claude-plugin", "token-optimization"]
  },
  "echris6/motion-video-kit": {
    category: "skill",
    title_ko: "motion-video-kit — 28개 런칭 필름의 모션 원칙을 이식한 프리미엄 비즈니스 비디오 킷",
    catchphrase: "독립 비평가 루프, Three.js 패턴, 프로급 사운드 디자인을 통합한 비즈니스 영상 스킬셋",
    summary_ko: "실제 글로벌 테크 기업들의 28개 공식 런칭 영상에서 추출한 고급 모션 그래픽 원칙과 Three.js 3D 패턴을 Claude Code에 이식한 비즈니스 비디오 제작 킷입니다. 에이전트가 코드를 짤 때 자체 비평가(Critic) 루프를 돌아 타이밍, 시각적 밸런스, 사운드 연출을 엄격히 감수합니다.",
    key_features: [
      "28개 최상위 테크 런칭 비디오 분석 기반 모션 물리 법칙 적용",
      "에이전트 자체 비평 루프를 통한 시각적 품질 기준 자동 검증",
      "Three.js 인터랙티브 3D 패턴 및 프로 사운드 디자인 결합"
    ],
    use_case: "스타트업 제품 출시나 주요 기능 런칭을 위한 고품격 프로모션 비디오를 제작할 때",
    tags: ["business-video", "launch-film", "motion-principles", "claude-skills"]
  },
  "Edwardxlai/easyread": {
    category: "skill",
    title_ko: "easyread — 영어 논문을 편안한 한국어/중국어로 읽는 로컬 PDF 논문 번역 및 질의 스킬",
    catchphrase: "로컬 PDF 원문 대조 번역, 읽으면서 실시간 AI 질의응답, 문헌 관리까지 한곳에서",
    summary_ko: "복잡한 영어 학술 논문 PDF를 자연스럽고 읽기 쉬운 언어로 번역하여 원문과 나란히 비교하며 읽을 수 있는 연구자용 에이전트 스킬입니다. 논문을 읽는 도중 이해가 안 가는 수식이나 개념을 에이전트에게 즉시 질의하고, 논문 메타데이터와 인용을 로컬에서 체계적으로 관리할 수 있습니다.",
    key_features: [
      "로컬 PDF 논문의 레이아웃을 보존하는 좌우 대조 정밀 번역",
      "논문 본문 문맥 기반의 실시간 심층 질의응답 및 수식 해설",
      "오프라인 로컬 환경 중심의 연구 문헌 및 초록 데이터베이스 관리"
    ],
    use_case: "방대한 최신 AI 논문이나 학술 자료를 빠르게 이해하고 깊이 있게 분석하고 싶을 때",
    tags: ["paper-reader", "pdf-translation", "academic-research", "claude-skills"]
  },
  "AgentSystemLabs/agent-office": {
    category: "agent",
    title_ko: "agent-office — 팀원들이 책상에 Claude Code 직원을 배치하고 소통하는 3D 가상 오피스",
    catchphrase: "3D 카툰 오피스에서 에이전트 터미널을 공유하고, 음성으로 대화하며, GitHub 이슈를 관리",
    summary_ko: "귀여운 카툰 풍의 3D 가상 오피스 환경에서 Claude Code 에이전트들을 각자의 책상에 배치하고 팀원들이 함께 일할 수 있는 협업 플랫폼입니다. 에이전트의 실시간 작업 터미널 화면을 함께 보며 음성으로 지시를 내리고, GitHub 이슈와 PR 처리 현황을 가상 공간에서 한눈에 트래킹할 수 있습니다.",
    key_features: [
      "카툰 3D 가상 오피스 기반 에이전트 작업 공간 시각화",
      "팀원 간 실시간 터미널 화면 공유 및 음성 대화 인터페이스",
      "GitHub 이슈 및 PR 진행 상태를 가상 데스크 업무로 연동"
    ],
    use_case: "원격 근무 팀에서 AI 코딩 에이전트들을 마치 동료 직원처럼 배치하고 협업할 때",
    tags: ["3d-office", "virtual-workspace", "agent-collaboration", "claude-code"]
  },
  "ythx-101/live-panel-skill": {
    category: "skill",
    title_ko: "live-panel-skill — 설정 JSON 하나로 살아 움직이는 시스템 아키텍처 다이어그램을 만드는 스킬",
    catchphrase: "단 하나의 JSON 설정으로 터미널 스타일의 움직이는 다이어그램이나 웹 인포그래픽을 렌더링",
    summary_ko: "복잡한 클라우드 인프라와 소프트웨어 아키텍처를 단 하나의 JSON 설정 파일로 정의하여 실시간으로 데이터가 흐르는 동적 다이어그램으로 변환해주는 스킬입니다. 터미널 감성의 라이브 대시보드 웹페이지는 물론 H.264 mp4 영상으로도 즉시 내보낼 수 있습니다.",
    key_features: [
      "JSON 설정 기반의 데이터 흐름 애니메이션 다이어그램 자동 생성",
      "터미널 테마 및 라이트 테마 웹 인포그래픽 실시간 인터랙션",
      "H.264 MP4 비디오 렌더링 및 웹 임베딩 동시 지원"
    ],
    use_case: "시스템 아키텍처나 데이터 파이프라인의 흐름을 발표 자료용 동적 비주얼로 표현할 때",
    tags: ["architecture-diagram", "animated-infographic", "system-design", "claude-skills"]
  },
  "ThinkWatchProject/ThinkWatch-Lite": {
    category: "harness",
    title_ko: "ThinkWatch-Lite — 악성 도구 호출을 차단하고 API 키를 보호하는 경량 로컬 게이트웨이",
    catchphrase: "클라이언트 수정 없이 업스트림 전환, 릴레이 유출 방지, 전 요청 추적을 제공하는 보안 프록시",
    summary_ko: "Claude Code, Codex 등 다양한 AI 클라이언트를 위해 개발된 초경량 로컬 보안 게이트웨이입니다. 클라이언트 설정을 건드리지 않고도 백엔드 모델 공급자를 교체할 수 있으며, 릴레이 프록시로부터 API 키 탈취를 차단하고, 에이전트의 위험하거나 악의적인 도구 호출을 실시간 차단하며 모든 트래픽을 추적합니다.",
    key_features: [
      "클라이언트 설정 변경 없는 지능형 업스트림 프록시 라우팅",
      "에이전트의 위험한 셸 명령어 및 도구 호출 실시간 가드레일 차단",
      "API 키 보호 및 모든 요청·응답에 대한 로컬 감사 추적(Trace)"
    ],
    use_case: "코딩 에이전트가 위험한 시스템 명령을 실행하지 못하도록 로컬에서 안전하게 감시할 때",
    tags: ["security-gateway", "tool-call-guard", "api-proxy", "agent-harness"]
  },
  "undefined-ui/second-brain-os": {
    category: "skill",
    title_ko: "second-brain-os — Claude Code와 옵시디언이 결합하여 스스로 정리되는 AI 세컨드 브레인",
    catchphrase: "스스로 분류되고 링크되는 옵시디언 스타터 볼트, 자동화 스크립트, 전문 에이전트 스킬셋",
    summary_ko: "Claude Code와 옵시디언(Obsidian)을 완벽히 연동하여 메모와 지식이 스스로 분류되고 상호 연결되는 세컨드 브레인 구축 키트입니다. 정교하게 설계된 스타터 볼트 템플릿과 함께 데일리 노트 요약, 백링크 자동 생성, 중복 지식 통합을 에이전트가 백그라운드에서 주기적으로 수행합니다.",
    key_features: [
      "Claude Code와 옵시디언 마크다운 볼트 간 양방향 자동 동기화",
      "지식 분류, 백링크 형성, 중복 제거를 수행하는 자율 정리 스킬",
      "실무 지식 관리에 즉시 적용 가능한 스타터 볼트 템플릿 내장"
    ],
    use_case: "옵시디언에 쌓인 방대한 메모와 기술 지식을 에이전트가 알아서 체계적으로 정리해주길 원할 때",
    tags: ["second-brain", "obsidian", "pkm", "knowledge-management", "claude-skills"]
  },
  "tigerless-labs/agent-memory": {
    category: "agent",
    title_ko: "agent-memory — 마크다운을 단일 진실 공급원으로 삼는 에이전트 장기 메모리 런타임",
    catchphrase: "Claude Code와 Codex가 공유하는 로컬 랭킹 검색과 수면 시간 자가 정리 메모리 레이어",
    summary_ko: "별도의 복잡한 벡터 DB나 외부 API 없이 순수 마크다운(Markdown) 파일을 단일 진실 공급원(SSOT)으로 사용하는 AI 에이전트용 장기 기억 런타임입니다. 로컬 랭킹 검색으로 과거 작업 맥락을 초고속 조회하며, 에이전트 유휴 시간(Sleep-time)에 메모리를 자율 압축·정리합니다.",
    key_features: [
      "순수 마크다운 파일 기반의 영구 보존 에이전트 장기 기억 저장소",
      "외부 API 호출 없는 로컬 랭킹 검색 엔진 내장",
      "Claude Code와 Codex 간 세션 컨텍스트 및 사용자 선호도 완벽 공유"
    ],
    use_case: "에이전트가 세션이 바뀌어도 과거에 나눈 대화와 프로젝트 컨벤션을 잊지 않게 할 때",
    tags: ["long-term-memory", "markdown-ssot", "agent-runtime", "local-retrieval"]
  },
  "morluto/rea": {
    category: "agent",
    title_ko: "rea — 앱 동작 분석부터 네이티브 바이너리까지 자율 조사하는 역공학 에이전트",
    catchphrase: "애플리케이션의 런타임 행동과 바이너리 구조를 에이전트가 깊이 파고들어 분석",
    summary_ko: "애플리케이션의 상위 런타임 동작부터 저수준 네이티브 바이너리 코드까지 단계별로 자율 분석할 수 있는 역공학(Reverse Engineering) 전문 에이전트입니다. 바이너리 디스어셈블리, 시스템 콜 추적, 함수 호출 그래프 복원을 에이전트가 주도하여 보안 감사 및 취약점 분석 속도를 크게 향상시킵니다.",
    key_features: [
      "런타임 행동 분석부터 네이티브 바이너리 역어셈블리까지 종합 역공학",
      "자율적인 함수 호출 그래프 추적 및 핵심 취약점 위치 특정",
      "GDB/LLDB 등 디버거 도구와의 에이전틱 상호작용 자동화"
    ],
    use_case: "폐쇄형 소프트웨어나 바이너리 파일의 내부 동작 메커니즘을 에이전트로 분석할 때",
    tags: ["reverse-engineering", "binary-analysis", "security-audit", "agent-framework"]
  },
  "Folkbench/folkbench": {
    category: "harness",
    title_ko: "folkbench — Claude Code와 Codex용 AI API 릴레이 서버의 가용성·지연시간·단가를 실측 비교하고 전환하는 도구",
    catchphrase: "오픈소스 AI API 중계 서비스의 실제 가용률과 응답 속도를 벤치마킹하고 원클릭으로 전환",
    summary_ko: "Claude Code와 OpenAI Codex에서 사용하는 다양한 AI API 릴레이(중계) 서비스들의 실제 가용성, 응답 지연 시간(Latency), 토큰 단가를 실시간으로 벤치마킹하고 순위를 매겨주는 Rust 및 Tauri 기반 데스크톱 도구입니다. 특정 API 공급자에 장애가 발생하거나 응답이 느려질 때 가장 빠르고 안정적인 엔드포인트로 즉시 전환할 수 있습니다.",
    key_features: [
      "AI API 릴레이 서비스별 실시간 가용률·응답 지연 시간·가격 비교 벤치마크",
      "Claude Code 및 Codex 설정 파일과 연동되는 원클릭 엔드포인트 스위처",
      "Rust 및 Tauri 기반의 가볍고 빠른 크로스플랫폼 데스크톱 앱 제공"
    ],
    use_case: "여러 LLM API 프록시나 라우터를 사용할 때 가장 응답이 빠르고 저렴한 공급자로 즉시 전환하고 싶을 때",
    tags: ["api-relay", "benchmark", "endpoint-switcher", "claude-code", "codex", "tauri"]
  },
  "zhuyansen/new-term-radar": {
    category: "skill",
    title_ko: "new-term-radar — 검색 트렌드 도구에 잡히기 전 신규 AI 모델·제품·저장소 신조어를 포착하는 일일 레이더",
    catchphrase: "X, Hugging Face, GitHub, 사이트맵에서 새로 등장한 AI 기술 용어와 프로젝트를 가장 먼저 탐지",
    summary_ko: "Google Trends나 기존 SEO 키워드 도구가 인덱싱하기 전에 X(트위터), Hugging Face, GitHub 트렌딩, 주요 기술 사이트맵을 매일 스캔하여 새롭게 등장한 AI 모델명, 프레임워크, 오픈소스 프로젝트 명칭을 실시간으로 포착하는 스킬 및 MCP 서버입니다. 기술 트렌드 리서처와 프로덕트 빌더가 초기 시그널을 선점할 수 있도록 돕습니다.",
    key_features: [
      "X·Hugging Face·GitHub·웹 사이트맵 교차 스캔 기반 신조어 조기 탐지",
      "기존 키워드 도구가 놓치는 신규 출시 모델 및 오픈소스 프로젝트 식별",
      "Claude Code 스킬 및 MCP 서버 인터페이스로 트렌드 리서치 자동화"
    ],
    use_case: "새롭게 부상하는 AI 모델이나 오픈소스 기술 키워드를 남들보다 가장 먼저 파악하고 분석할 때",
    tags: ["trend-radar", "keyword-research", "early-signal", "claude-skills", "mcp-server"]
  },
  "vshulcz/deja-vu": {
    category: "mcp",
    title_ko: "deja-vu — 디스크에 저장된 40여 종 코딩 에이전트의 과거 세션 이력을 LLM 없이 초고속 검색하는 단일 바이너리 메모리",
    catchphrase: "Claude Code, Codex, Cursor 등 디스크 내 기존 세션 로그를 즉시 자산화하는 Go 단일 바이너리 MCP",
    summary_ko: "별도의 외부 LLM 호출이나 무거운 데이터베이스 없이, 로컬 디스크에 이미 남아 있는 Claude Code, Codex, Cursor, Gemini CLI 등 40여 종 코딩 에이전트의 세션 히스토리를 색인하여 초고속 검색과 지속형 메모리를 제공하는 Go 단일 바이너리 도구입니다. MCP 서버와 훅(Hooks)을 통해 과거에 해결했던 버그나 설계 결정을 새로운 에이전트 세션에 즉시 주입합니다.",
    key_features: [
      "Claude Code·Codex·Cursor 등 40여 개 코딩 에이전트의 로컬 세션 로그 통합 색인",
      "외부 LLM 비용 없이 즉각 동작하는 단일 Go 바이너리 기반 초고속 로컬 검색",
      "MCP 서버 및 훅 연동으로 과거 작업 맥락을 현재 세션에 자동 복원"
    ],
    use_case: "여러 코딩 에이전트를 오가며 작업할 때 예전 세션에서 해결했던 코드와 대화 맥락을 즉시 되살리고 싶을 때",
    tags: ["session-history", "agent-memory", "local-search", "go-binary", "mcp-server"]
  },
  "QwenAudio/qwen-audio-agent": {
    category: "agent",
    title_ko: "qwen-audio-agent — 코딩 에이전트와 실시간으로 끊김 없이 음성 대화를 나누며 협업하는 보이스 런타임",
    catchphrase: "에이전트가 코드를 작성하고 실행하는 동안 실시간 음성으로 소통하는 저지연 보이스 런타임",
    summary_ko: "Claude Code, Codex, OpenCode 등 AI 코딩 에이전트에 실시간 음성 인식(ASR)과 음성 합성(TTS) 파이프라인을 결합하여, 에이전트가 작업을 수행하는 내내 사람 동료처럼 자연스럽게 대화할 수 있게 해주는 실시간 보이스 런타임입니다. 키보드 타이핑 없이 음성으로 아키텍처를 지시하고 에이전트의 진행 상황 브리핑을 즉시 귀로 들을 수 있습니다.",
    key_features: [
      "저지연 실시간 음성 인식(STT) 및 자연스러운 음성 합성(TTS) 양방향 스트리밍",
      "Claude Code·Codex·OpenCode 등 주요 코딩 에이전트 런타임과 직접 결합",
      "작업 중 인터럽트(끼어들기) 및 실시간 상태 브리핑을 지원하는 에이전틱 보이스 인터페이스"
    ],
    use_case: "화면 공유나 코드 리뷰를 하면서 코딩 에이전트에게 음성으로 지시를 내리고 실시간 피드백을 받고 싶을 때",
    tags: ["voice-agent", "realtime-audio", "speech-to-text", "ai-coding", "qwen-audio"]
  },
  "lidge-jun/opencodex": {
    category: "harness",
    title_ko: "opencodex — OpenAI Codex와 Claude Code에서 모든 상용·로컬 LLM을 자유롭게 연결해 쓰는 범용 프록시",
    catchphrase: "Claude, Gemini, Grok, DeepSeek, Ollama 등 원하는 모든 모델을 Codex CLI와 Claude Code에 연결",
    summary_ko: "OpenAI Codex(CLI·App·SDK)와 Claude Code 환경에서 특정 벤더 종속 없이 Claude, Gemini, Grok, DeepSeek, 로컬 Ollama 등 원하는 모든 LLM 공급자를 연결해 사용할 수 있도록 프로토콜과 도구 호출 포맷을 변환해주는 범용 AI 게이트웨이 프록시입니다.",
    key_features: [
      "OpenAI Codex 및 Claude Code 클라이언트와 이기종 LLM API 간의 양방향 포맷 변환",
      "Claude·Gemini·Grok·DeepSeek·OpenRouter·로컬 Ollama 모델 무제한 연동",
      "모델별 스트리밍 응답, 함수/도구 호출(Tool Calling), 토큰 사용량 추적 완벽 호환"
    ],
    use_case: "Codex CLI나 Claude Code 인터페이스는 그대로 유지하면서 백엔드 모델을 DeepSeek, Gemini, 로컬 LLM 등으로 유연하게 바꿔가며 쓸 때",
    tags: ["llm-proxy", "universal-gateway", "codex-cli", "claude-code", "multi-model"]
  },
  "ComposioHQ/awesome-claude-skills": {
    category: "skill",
    title_ko: "awesome-claude-skills — 실무 워크플로우 자동화를 위한 검증된 Claude 스킬 및 리소스 종합 큐레이션",
    catchphrase: "Composio가 엄선한 분야별 Claude Code·Claude AI 커스텀 스킬과 외부 서비스 연동 템플릿 총집합",
    summary_ko: "Claude와 Claude Code의 실무 활용도를 극대화할 수 있는 고품질 커스텀 스킬(SKILL.md), 프롬프트 템플릿, 외부 SaaS 연동 자동화 레시피를 체계적으로 분류해 놓은 대표 큐레이션 저장소입니다. 개발, 데이터 분석, 문서 작성, 마케팅, DevOps 등 직무별로 즉시 복사해 쓸 수 있는 스킬 예제를 제공합니다.",
    key_features: [
      "개발·데이터·기획·데브옵스 등 직무별로 검증된 Claude 스킬 템플릿 총망라",
      "GitHub·Notion·Slack·Jira 등 외부 SaaS 도구와 결합된 실전 워크플로우 레시피 제공",
      "Claude Code, Cursor, Gemini CLI 등 다양한 에이전트 환경에서 즉시 재사용 가능한 표준 규격"
    ],
    use_case: "팀이나 개인 업무에 바로 도입할 수 있는 검증된 Claude 스킬 예제와 자동화 레시피를 찾고 싶을 때",
    tags: ["awesome-list", "claude-skills", "workflow-automation", "composio", "agent-resources"]
  },
  "MaxFreedomPollard/Compartment": {
    category: "mcp",
    title_ko: "Compartment — 메모리 맵 GUI를 갖춘 완전 오프라인·암호화 기반의 로컬 에이전트 장기 기억 저장소",
    catchphrase: "클라우드 유출 걱정 없는 100% 오프라인 암호화 메모리와 시각적 메모리 맵 GUI를 원클릭으로 구축",
    summary_ko: "모든 운영체제와 코딩 에이전트(Claude Code, Claude Desktop, Gemini CLI 등)에서 사용할 수 있는 완전 오프라인·로컬 암호화 기반 에이전트 장기 기억 시스템입니다. 원클릭 설치와 함께 기억 간의 연결 구조를 눈으로 확인하고 편집할 수 있는 메모리 맵 GUI를 제공하며, 로컬 시맨틱 검색으로 정교한 기억 생성·보관·인출을 수행합니다.",
    key_features: [
      "외부 네트워크 전송 없이 로컬 디스크에서 완전 암호화되어 동작하는 오프라인 메모리",
      "에이전트가 축적한 지식과 관계를 시각적으로 탐색·편집하는 메모리 맵(Memory Map) GUI",
      "MCP 표준 인터페이스를 통해 Claude·Gemini 등 모든 에이전트에 원클릭 연동"
    ],
    use_case: "민감한 사내 코드나 개인정보가 포함된 프로젝트 맥락을 외부 클라우드 노출 없이 안전하게 에이전트 장기 기억으로 관리할 때",
    tags: ["encrypted-memory", "offline-first", "memory-map-gui", "mcp-server", "privacy"]
  },
  "mikehasa/agentacct": {
    category: "harness",
    title_ko: "agentacct — 코딩 에이전트의 작업 단계별 도구 호출·파일 변경·토큰 비용을 추적하는 로컬 퍼스트 대시보드",
    catchphrase: "로그인이나 원격 텔레메트리 없이 에이전트가 수행한 작업과 비용을 단계별로 정밀 해부",
    summary_ko: "Claude Code, Codex, OpenCode 등 코딩 에이전트가 수행한 작업을 단계별(호출한 도구, 변경한 파일, 실행한 테스트, 소요 시간, 소모된 토큰 및 비용)로 세밀하게 분해해 보여주는 로컬 퍼스트 관측(Observability) 대시보드입니다. 외부 서버 로그인이나 텔레메트리 전송 없이 로컬에서 안전하게 에이전트 지출과 작업 효율을 분석할 수 있습니다.",
    key_features: [
      "태스크별 도구 호출·파일 수정·테스트 실행·소요 시간·토큰 비용의 단계별 분해 시각화",
      "Claude Code·Codex·OpenCode 등 주요 코딩 에이전트 로컬 로그 자동 파싱",
      "계정 로그인 및 외부 텔레메트리 전송이 전혀 없는 100% 로컬 퍼스트 아키텍처"
    ],
    use_case: "코딩 에이전트가 어떤 작업 단계에서 토큰과 시간을 가장 많이 소모했는지 로컬에서 정밀하게 감사하고 싶을 때",
    tags: ["agent-observability", "cost-tracking", "token-analytics", "local-first", "claude-code"]
  },
  "paperclipai/paperclip": {
    category: "harness",
    title_ko: "paperclip — 실무 현업에서 여러 AI 코딩 에이전트를 통합 지휘하고 거버넌스를 관리하는 오픈소스 앱",
    catchphrase: "Claude Code, Codex, OpenClaw 등 멀티 에이전트 오케스트레이션과 프로젝트 워크플로우 자동화를 한곳에서 관리",
    summary_ko: "기업 및 팀 단위 개발 환경에서 Claude Code, Codex, Hermes, OpenClaw 등 다양한 자율 에이전트들을 하나의 대시보드에서 통합 오케스트레이션하고 프로젝트 작업을 배분·통제할 수 있는 오픈소스 애플리케이션입니다. 에이전트별 권한 거버넌스, 스킬 배포, 작업 진행 상태를 체계적으로 관리하여 멀티 에이전트 협업 생산성을 극대화합니다.",
    key_features: [
      "Claude Code·Codex·OpenClaw 등 이기종 멀티 에이전트 통합 오케스트레이션",
      "실무 프로젝트 태스크 할당, 워크플로우 자동화 및 에이전트 거버넌스 제어",
      "MCP 및 에이전트 스킬(Agent Skills) 표준 규격 연동으로 팀 단위 확장 지원"
    ],
    use_case: "실무 개발팀에서 여러 종류의 AI 코딩 에이전트를 동시에 운영하며 작업 할당과 권한을 체계적으로 관리할 때",
    tags: ["agent-orchestration", "multi-agent", "ai-governance", "workflow-automation", "claude-code"]
  },
  "juliobsz/skills": {
    category: "skill",
    title_ko: "skills — 단 한 줄의 지시로 Awwwards급 프리미엄 인터랙티브 웹사이트를 제작하는 에이전트 스킬",
    catchphrase: "Astro, Next.js, WebGL, GSAP 모션을 결합하여 수상작 수준의 웹 인터페이스를 구현",
    summary_ko: "Claude Code 및 Codex 환경에서 단 한 줄의 요구사항만으로 Awwwards 수상 수준의 인터랙티브 웹사이트를 설계하고 개발하는 고도화된 에이전트 스킬입니다. Astro 및 Next.js 프레임워크 기반 위에 WebGL 셰이더와 GSAP ScrollTrigger 애니메이션을 자동으로 조합하여 고품질 랜딩 페이지를 빌드합니다. 디테일한 반응형 모션과 마이크로 인터랙션을 기본 탑재합니다.",
    key_features: [
      "단일 명령어로 Awwwards급 인터랙티브 웹사이트 뼈대 및 모션 자동 생성",
      "Astro, Next.js, WebGL, GSAP 등 현대적 프론트엔드·비주얼 스택 통합",
      "반응형 뷰포트 최적화 및 60fps 부드러운 스크롤 인터랙션 보장"
    ],
    use_case: "포트폴리오나 브랜드 랜딩 페이지를 최고 수준의 인터랙티브 웹 디자인으로 빠르게 구현할 때",
    tags: ["awwwards", "web-design", "gsap", "webgl", "claude-skills"]
  },
  "Leonxlnx/earshot": {
    category: "mcp",
    title_ko: "earshot — 코딩 에이전트가 소리를 듣고 분석하며 사운드를 제작할 수 있게 돕는 청각 인터페이스",
    catchphrase: "GPU 없이 CPU만으로 오디오 피드백을 듣고 효과음과 배경음을 합성하는 오픈소스 오디오 도구",
    summary_ko: "AI 코딩 에이전트에게 귀(Ears)를 달아주어 웹사이트 효과음, 배경 음악, 시스템 알림음을 직접 듣고 리뷰하거나 생성할 수 있도록 지원하는 도구입니다. CPU 전용 경량 아키텍처로 구동되어 고가의 GPU 없이도 로컬 환경에서 안정적으로 동작합니다. 사운드 디자인, 게임 오디오 제작, 웹 접근성 오디오 검증 워크플로우를 대폭 자동화합니다.",
    key_features: [
      "CPU 환경에 최적화된 경량 오디오 분석 및 합성 엔진",
      "코딩 에이전트가 생성된 사운드를 직접 듣고 평가하는 피드백 루프",
      "Claude Code 및 MCP 환경에 완벽 대응하는 표준 인터페이스"
    ],
    use_case: "에이전트와 함께 웹/앱 프로젝트의 효과음 및 인터랙션 사운드를 기획하고 다듬을 때",
    tags: ["audio-agent", "sound-design", "mcp-server", "cpu-only", "claude-code"]
  },
  "openfilm/openfilm": {
    category: "agent",
    title_ko: "openfilm — 모든 코딩 에이전트를 전문 비디오 제작 디렉터로 변환하는 오픈소스 AI 비디오 에이전트",
    catchphrase: "대본 작성부터 샷 리스트, 음성 합성, 비디오 렌더링까지 전체 파이프라인을 자동 제어",
    summary_ko: "Claude Code, Codex 등 기존 코딩 에이전트를 풀스택 비디오 제작 감독으로 전환해주는 오픈소스 영상 에이전트 프레임워크입니다. 스토리보드 기획, 씬 분할, TTS 음성 생성, AI 비디오 모델 연동, 최종 영상 합성까지 전 과정을 코드와 프롬프트로 오케스트레이션합니다. 마케팅 영상이나 숏폼 콘텐츠 제작 생산성을 극대화합니다.",
    key_features: [
      "코딩 에이전트 기반 종단간 영상 제작 파이프라인 오케스트레이션",
      "스토리보드, 보이스오버, 비디오 생성 AI 모델 유기적 결합",
      "오픈소스 기반 확장성과 모듈식 비디오 컴포넌트 아키텍처"
    ],
    use_case: "AI 제품 데모 영상이나 유튜브/SNS용 홍보 영상을 에이전트에게 전적으로 위임하여 제작할 때",
    tags: ["video-agent", "video-generation", "openfilm", "claude-code", "content-creation"]
  },
  "Jakeschincariol/founder-skill": {
    category: "skill",
    title_ko: "founder-skill — 제품 출시 전 비즈니스 모델과 시장성을 철저히 검증하는 11가지 창업가 스킬셋",
    catchphrase: "고객 인터뷰 분석, 경쟁사 포지셔닝, 가격 정책 등 사업 가설을 다각도로 스트레스 테스트",
    summary_ko: "제품 론칭 전에 창업 아이디어와 비즈니스 모델을 다각도로 스트레스 테스트할 수 있도록 설계된 11가지 무료 Claude Code 스킬 모음입니다. 타깃 고객 세그먼트 분석, 경쟁사 차별점 도출, 지불 용의성 측정, 랜딩 페이지 카피 최적화 등 실전 창업에 필요한 핵심 검증 단계를 에이전트가 단계별로 인터뷰하며 진단합니다.",
    key_features: [
      "제품 시장 적합성(PMF) 검증을 위한 11가지 체계적인 스킬 모듈",
      "경쟁사 분석 및 유니크 밸류 프로포지션(UVP) 도출 프레임워크",
      "Claude Code 대화 세션에서 즉시 실행 가능한 창업 코칭 워크플로우"
    ],
    use_case: "새로운 사이드 프로젝트나 스타트업 제품을 출시하기 전에 시장 실패 위험을 줄이고 싶을 때",
    tags: ["founder-skills", "startup-validation", "business-model", "claude-skills"]
  },
  "alchaincyf/huashu-motion": {
    category: "skill",
    title_ko: "huashu-motion — 배경음악 작곡부터 화면 연출 수정까지 지원하는 상업용 제품 홍보 영상 스킬",
    catchphrase: "에이전트가 단 한 번의 명령으로 고품질 제품 론칭 필름을 생성하고 시각적 수정을 처리",
    summary_ko: "Claude Code 에이전트가 상업용 수준의 제품 론칭 홍보 비디오를 원클릭으로 생성할 수 있도록 돕는 영상 제작 전문 스킬입니다. 장면 분위기에 어울리는 배경음악 작곡, 비주얼 컷 편집, 자막 배치뿐만 아니라 사용자가 특정 화면 요소를 지목하여 수정할 수 있는 비주얼 피드백 루프를 지원합니다.",
    key_features: [
      "상업용 제품 론칭 비디오 기획 및 원클릭 자동 렌더링",
      "분위기 맞춤형 배경 음악 작곡 및 음향 싱크 조율",
      "화면 특정 영역을 지정하여 인터랙티브하게 수정하는 비주얼 피드백"
    ],
    use_case: "새로 개발한 소프트웨어나 하드웨어 제품의 공식 론칭 쇼케이스 영상을 빠르게 뽑아내고 싶을 때",
    tags: ["launch-film", "video-craft", "claude-skills", "motion-graphics"]
  },
  "devswha/ovis": {
    category: "agent",
    title_ko: "ovis — 에이전트가 웹 브라우징과 GUI를 직접 탐색하고 제어하는 오픈소스 워크스페이스",
    catchphrase: "Playwright 및 헤드리스 브라우저를 통합하여 웹 상호작용과 리서치를 자율 수행하는 환경",
    summary_ko: "AI 코딩 에이전트가 웹 인터페이스를 자유롭게 탐색하고 시각적 요소를 파악하며 자동화 작업을 수행할 수 있도록 지원하는 오픈소스 브라우저 GUI 워크스페이스입니다. Playwright 기반의 브라우저 제어와 실시간 화면 캡처, DOM 분석 기능을 제공하여 복잡한 웹 로그인, 데이터 스크래핑, 폼 제출 워크플로우를 매끄럽게 처리합니다.",
    key_features: [
      "Playwright 기반 웹 브라우저 완전 자율 제어 및 네비게이션",
      "실시간 렌더링 화면 시각 분석 및 DOM 인터랙션 파이프라인",
      "Claude Code 및 다양한 에이전트 프레임워크와의 유연한 통합"
    ],
    use_case: "에이전트에게 웹 서비스 리서치나 자동화된 브라우저 테스트 및 정보 수집을 맡기고 싶을 때",
    tags: ["browser-agent", "web-automation", "playwright", "claude-code"]
  },
  "MaryCache/imozuru": {
    category: "skill",
    title_ko: "imozuru — 낯선 기술과 레퍼런스를 1차 원문까지 고구마 줄기처럼 파고드는 심층 리서치 스킬",
    catchphrase: "2차 인용에 의존하지 않고 공식 문서와 최초 논문 소스까지 추적하여 검증하는 조사 툴",
    summary_ko: "AI 에이전트가 기술 조사를 진행할 때 블로그나 2차 가공 자료에 멈추지 않고, 최초 정의된 논문, 공식 RFC 명세, 깃허브 커밋 원문까지 고구마 줄기처럼 연쇄 추적하도록 유도하는 Claude Code 리서치 스킬입니다. 팩트 체킹의 신뢰도를 극대화하고 환각을 효과적으로 차단합니다.",
    key_features: [
      "1차 소스 및 원본 명세까지 연쇄 역추적하는 심층 검색 로직",
      "출처별 신뢰도 가중치 부여 및 교차 검증 보고서 작성",
      "복잡한 기술 개념의 기원과 역사적 발전 맥락 정리"
    ],
    use_case: "새로운 아키텍처나 라이브러리를 도입하기 전 원문 명세와 공식 문서를 철저히 검증하고 싶을 때",
    tags: ["deep-research", "fact-checking", "claude-skills", "investigation"]
  },
  "nateherkai/roast-room": {
    category: "skill",
    title_ko: "roast-room — 베조스·폴 그레이엄 등 7인의 가상 멘토가 제품을 신랄하게 비판하는 피드백 스킬",
    catchphrase: "달콤한 칭찬 대신 뼈아픈 약점과 사업적 허점을 날카롭게 파고드는 혹독한 피드백 룸",
    summary_ko: "제프 베조스, 폴 그레이엄, 알렉스 호르모지 등 전설적인 창업가 및 투자자 7인의 사고방식을 시뮬레이션하여 개발 중인 제품이나 기획서를 가차 없이 로스팅해주는 스킬입니다. 듣기 좋은 찬사 대신 제품의 치명적인 허점, 시장성 결여, 고객 이탈 위험을 거침없이 지적하여 완성도를 극한으로 끌어올립니다.",
    key_features: [
      "7인의 유명 창업가 및 투자자 관점의 가상 멘토링 페르소나",
      "비즈니스 모델 및 제품 사용성 취약점 집중 공격 및 보완책 제시",
      "출시 전 객관적인 현실 자각과 전략 재정비 기회 제공"
    ],
    use_case: "내 제품이나 사업 아이디어의 맹점과 약점을 가장 혹독하고 객관적으로 점검받고 싶을 때",
    tags: ["roast-room", "brutal-feedback", "claude-skills", "product-review"]
  },
  "shinshin86/mesh-avatar-studio": {
    category: "skill",
    title_ko: "mesh-avatar-studio — 단 한 장의 일러스트를 애니메이션 2D 메시 아바타로 변환하는 스킬",
    catchphrase: "스파인 스타일의 2D 버텍스 메시와 본 구조를 생성하여 캐릭터에 생명을 부여",
    summary_ko: "정적인 2D 일러스트레이션 이미지 한 장을 입력받아 관절 리깅과 버텍스 메시를 자동 분할하고 부드러운 애니메이션을 적용할 수 있는 2D 아바타 제작 스킬입니다. 스파인이나 Live2D와 유사한 부드러운 움직임을 웹 브라우저나 게임 엔진에서 바로 구동 가능한 코드로 내보낼 수 있습니다.",
    key_features: [
      "2D 일러스트 기반 자동 관절 리깅 및 메시 생성 파이프라인",
      "아이들, 인사, 감정 표현 등 표준 애니메이션 클립 프리셋 제공",
      "Three.js 및 WebGL 호환 경량 런타임 코드 출력"
    ],
    use_case: "서비스 캐릭터나 마스코트 이미지를 인터랙티브한 웹 애니메이션 아바타로 구현하고 싶을 때",
    tags: ["2d-mesh", "avatar-studio", "live2d-style", "claude-skills", "character-animation"]
  },
  "YeonwooSung/my-claude-code-mods": {
    category: "skill",
    title_ko: "my-claude-code-mods — 실무 개발 생산성을 극대화하는 Claude Code 커스텀 모드 모음",
    catchphrase: "터미널 워크플로우를 최적화하고 자주 쓰는 반복 작업을 단축하는 실전 유틸리티 세트",
    summary_ko: "국내 개발자가 실제 개발 현장에서 Claude Code를 활용하며 가장 유용했던 커스텀 모드와 자동화 팁을 집대성한 실전 레포지토리입니다. 프롬프트 개선, 파일 네비게이션 단축, 커밋 메시지 컨벤션 자동화 등 일상적인 코딩 에이전트 사용성을 한 단계 끌어올리는 실용적인 설정과 스크립트를 제공합니다.",
    key_features: [
      "실무 현장 검증을 거친 Claude Code 환경 설정 및 모드 스크립트",
      "반복적인 프롬프트 입력과 커맨드 실행을 최소화하는 단축 워크플로우",
      "한국어 개발 환경에 특화된 프롬프트 튜닝 가이드"
    ],
    use_case: "Claude Code의 기본 환경을 실무 개발 생산성에 맞춰 빠르고 편리하게 튜닝하고 싶을 때",
    tags: ["claude-code", "productivity", "custom-mods", "korean-dev", "developer-tools"]
  },
  "Tejashmakwana/motionmaxxing": {
    category: "skill",
    title_ko: "motionmaxxing — 웹 프론트엔드의 인터랙션과 모션 그래픽을 극한으로 끌어올리는 스킬",
    catchphrase: "밋밋한 정적 UI를 고급 브랜드 웹사이트처럼 살아 움직이게 만드는 비주얼 모션 최적화",
    summary_ko: "Framer Motion, CSS 트랜지션, GSAP를 활용하여 일반적인 웹 UI에 최상급 수준의 마이크로 인터랙션과 물리 기반 모션을 불어넣는 스킬입니다. 버튼 호버, 페이지 트랜지션, 카드 드래그, 텍스트 스크램블 등 시각적 완성도를 극대화하는 모션 프리셋을 정교하게 계산하여 주입합니다.",
    key_features: [
      "물리 기반 스프링 애니메이션 및 자연스러운 댐핑 계산",
      "Framer Motion 및 Tailwind CSS 기반 즉시 적용 컴포넌트",
      "웹 성능을 저해하지 않는 렌더링 최적화"
    ],
    use_case: "개발 중인 웹 서비스의 UI 디테일과 모션 인터랙션을 해외 유명 테크 기업 수준으로 다듬을 때",
    tags: ["motion-design", "framer-motion", "frontend-craft", "claude-skills"]
  },
  "cth9191/animate": {
    category: "skill",
    title_ko: "animate — 어떤 스타일이든 코드로 절차적 애니메이션을 생성하는 Claude Code 스킬",
    catchphrase: "수학적 파라미터와 물리 공식을 결합하여 무한히 이어지는 유기적 애니메이션을 제작",
    summary_ko: "Canvas 2D, SVG, WebGL 환경에서 수학적 알고리즘과 절차적 생성 기법을 이용해 매끄러운 루프 애니메이션을 제작하는 도구입니다. 복잡한 키프레임 수작업 없이 수식과 노이즈 함수만으로 유기적인 파티클, 흐르는 파동, 기하학적 패턴 모션을 손쉽게 구축할 수 있습니다.",
    key_features: [
      "펄린 노이즈 및 물리 공식을 활용한 절차적 모션 생성",
      "용량이 거의 들지 않는 가벼운 순수 코드 기반 애니메이션",
      "웹 및 모바일 어디서나 반응형으로 동작하는 고해상도 벡터 렌더링"
    ],
    use_case: "배경 인터랙티브 비주얼이나 기하학적 로딩 애니메이션을 가볍고 화려하게 구현할 때",
    tags: ["procedural-animation", "canvas", "webgl", "claude-skills", "generative-art"]
  },
  "Jakeschincariol/arena-skill": {
    category: "skill",
    title_ko: "arena-skill — 에이전트의 답변이 불만족스러울 때 100가지 변형을 만들어 승자를 가리는 스킬",
    catchphrase: "토너먼트 아레나 방식으로 다수의 대안을 생성하고 자동 평가하여 최상의 결과물 선별",
    summary_ko: "복잡한 코딩이나 카피라이팅 작업에서 단일 답변의 품질이 성에 차지 않을 때, 여러 각도의 접근법과 페르소나를 동원해 대량의 대안을 생성한 뒤 자동 토너먼트 배틀을 거쳐 최선의 결과물을 추출하는 아레나 스킬입니다. 시행착오 시간을 획기적으로 줄이고 기대 이상의 탁월한 결과물을 찾아냅니다.",
    key_features: [
      "다양한 프롬프트 전략을 적용한 수십 가지 후보 대안 병렬 생성",
      "명확한 기준 기반의 자동 토너먼트 평가 및 채점 시스템",
      "최상위 승자 대안의 장점만을 결합한 최종 결과물 합성"
    ],
    use_case: "단순한 첫 번째 답변에 안주하지 않고 최고의 코드 구현이나 카피를 반드시 찾아내야 할 때",
    tags: ["arena-eval", "tournament-selection", "claude-skills", "quality-boost"]
  },
  "DozenTwelve/Papermorph": {
    category: "skill",
    title_ko: "Papermorph — 텍스트 서적과 문서를 애니메이션·음성 인터랙티브 콘텐츠로 변환하는 스킬",
    catchphrase: "지루한 긴 글을 동적인 다이어그램, 내레이션, 인터랙티브 캔버스로 입체화",
    summary_ko: "방대한 분량의 기술 서적, 논문, 매뉴얼을 입력받아 핵심 개념을 시각적인 인터랙티브 모션 그래픽과 음성 설명이 결합된 입체적인 학습 자료로 변환해주는 에이전트 스킬입니다. 텍스트의 핵심 논리를 인포그래픽과 애니메이션으로 시각화하여 정보 습득 속도를 극적으로 높여줍니다.",
    key_features: [
      "긴 문서의 챕터별 핵심 개념 시각화 및 다이어그램 자동화",
      "AI 음성 합성(TTS)과 싱크를 맞춘 동적 텍스트 하이라이트",
      "웹 브라우저에서 바로 조작 가능한 인터랙티브 캔버스 생성"
    ],
    use_case: "난해한 기술 문서나 책의 내용을 팀원들이 단 5분 만에 이해할 수 있는 동적 콘텐츠로 가공할 때",
    tags: ["papermorph", "interactive-docs", "visual-learning", "claude-skills"]
  },
  "agentvivekkumar/dontbemichael": {
    category: "harness",
    title_ko: "dontbemichael — Claude Code와 유기적으로 연동되는 로컬 멀티 에이전트 하네스",
    catchphrase: "단일 에이전트의 실수를 방지하고 팀 단위 상호 교차 검증을 수행하는 로컬 하네스",
    summary_ko: "단일 에이전트가 독단적으로 엉뚱한 결정을 내리지 않도록, 여러 전문 에이전트들이 서로의 코드와 결정을 감시하고 교차 검증하도록 설계된 로컬 멀티 에이전트 하네스입니다. Claude Code와의 완벽한 호환성을 바탕으로 코드 리뷰, 테스트 작성, 보안 감사를 별도의 에이전트가 나누어 수행합니다.",
    key_features: [
      "로컬 환경에서의 역할별 멀티 에이전트 독립 실행 및 협력",
      "에이전트 간 코드 교차 검증 및 할루시네이션 실시간 차단",
      "기존 Claude Code 설정 및 워크플로우 100% 호환"
    ],
    use_case: "에이전트가 혼자 코드를 작성하다 생길 수 있는 치명적 버그를 사전 예방하고 싶을 때",
    tags: ["multi-agent", "agent-harness", "cross-validation", "claude-code"]
  },
  "DenisSergeevitch/ex-ussr-kinship-research": {
    category: "skill",
    title_ko: "ex-ussr-kinship-research — 구소련 역사 문서 및 공공 기록 아카이브 정밀 추적 에이전트 스킬",
    catchphrase: "파편화된 다국어 아카이브 기록을 교차 검증하여 인물 관계도와 족보를 증거 기반으로 복원",
    summary_ko: "구소련 및 동유럽 지역의 흩어진 역사 공문서, 인구 조사 기록, 묘지 기록 등 다국어 아카이브 데이터를 AI 에이전트가 정밀 추적하고 교차 검증할 수 있도록 돕는 증거 기반 계보학 조사 스킬입니다. 역사학자나 전문 연구자가 방대한 원천 문서를 체계적으로 분석할 수 있는 조사 방법론을 제공합니다.",
    key_features: [
      "러시아어·우크라이나어 등 다국어 고문서 텍스트 정밀 해석 및 정규화",
      "1차 기록물 간의 인물 및 일자 불일치 자동 감지 및 교차 검증",
      "가계도 및 인물 관계도 데이터베이스 구조화 출력"
    ],
    use_case: "동유럽 및 구소련 지역의 역사 기록물이나 가족사 아카이브를 전문적으로 조사하고 분석할 때",
    tags: ["genealogy", "historical-archive", "evidence-first", "claude-skills"]
  },
  "t3dotgg/tstack": {
    category: "skill",
    title_ko: "tstack — Theo가 매일 실무에서 활용하는 Claude Code 및 Codex 필수 에이전트 스킬 모음집",
    catchphrase: "유명 개발자 Theo가 검증한 실전 코딩·디버깅 에이전트 스킬 워크플로우 번들",
    summary_ko: "인기 개발 유튜버이자 엔지니어 Theo(t3dotgg)가 실무에서 매일 사용하는 AI 코딩 에이전트 스킬 번들입니다. Claude Code 및 OpenAI Codex와 완벽하게 호환되며, 복잡한 타입스크립트 리팩토링, 풀스택 컴포넌트 생성, 코드 검증을 가장 효율적인 프롬프트 체인과 툴셋으로 단축시킵니다.",
    key_features: [
      "Theo의 실전 개발 노하우가 집약된 Claude Code·Codex 공용 스킬 셋",
      "풀스택 TypeScript 프로젝트 환경에 최적화된 빠른 코드 생성 및 검증",
      "불필요한 토큰 소모를 줄이고 실행 정확도를 높인 실무형 프롬프트 아키텍처"
    ],
    use_case: "Claude Code와 Codex 환경에서 검증된 고효율 실무 코딩 스킬을 즉시 세팅하고 싶을 때",
    tags: ["agent-skills", "claude-code", "codex", "typescript", "theo-t3"]
  },
  "haydenschmitty/floorplan": {
    category: "agent",
    title_ko: "floorplan — Claude와 Codex가 그려주는 인터랙티브 코드베이스 아키텍처 청사진",
    catchphrase: "복잡한 전체 코드베이스 구조와 컴포넌트 연결 관계를 쉬운 설명과 대화형 지도로 시각화",
    summary_ko: "Claude Code나 Codex가 전체 코드베이스를 분석하여 애플리케이션의 내부 구조와 파일 간 연결 관계를 쉬운 자연어와 대화형 평면도(Floorplan)로 시각화해주는 개발자 도구입니다. 신규 프로젝트 온보딩 시 거대한 리포지토리의 핵심 흐름과 의존성을 빠르게 파악할 수 있도록 돕습니다.",
    key_features: [
      "전체 코드베이스의 모듈 및 파일 연결망 인터랙티브 맵 자동 생성",
      "개발자가 이해하기 쉬운 자연어 구조 설명 및 온보딩 가이드 제공",
      "Claude Code 및 Codex 플러그인 생태계와 자연스러운 통합"
    ],
    use_case: "낯설거나 거대한 레거시 코드베이스의 전체 구조와 데이터 흐름을 한눈에 파악하고 싶을 때",
    tags: ["codebase-map", "architecture-visualization", "claude-code", "codex", "onboarding"]
  },
  "andyhuo520/digital-human-koubo": {
    category: "skill",
    title_ko: "digital-human-koubo — 단 한 장의 사진으로 토킹헤드 영상을 생성하는 AI 디지털 휴먼 스킬",
    catchphrase: "Renoise MCP 기반 고품질 영상 생성과 48종 크리에이터 패키징을 제공하는 에이전트 스킬",
    summary_ko: "단 한 장의 인물 사진만으로 자연스러운 립싱크와 표정을 갖춘 디지털 휴먼 토킹헤드 비디오를 제작할 수 있는 에이전트 스킬입니다. Renoise MCP 생성 파이프라인과 5가지 영상 편집 스타일, 48개의 크리에이터용 패키징 요소를 갖추고 있어 Claude Code 및 Codex 환경에서 자동화된 쇼츠/콘텐츠 영상을 빠르게 만들어냅니다.",
    key_features: [
      "단일 사진 기반 고품질 디지털 휴먼 발화 영상 생성 파이프라인",
      "Renoise MCP 연동 및 5가지 전문 영상 편집 스타일 프리셋",
      "48종 크리에이터급 패키징 컴포넌트 및 멀티 에이전트 환경 지원"
    ],
    use_case: "Claude Code 등 코딩 에이전트로 발표 영상이나 크리에이터용 디지털 휴먼 콘텐츠를 자동 제작할 때",
    tags: ["digital-human", "talking-head", "mcp-server", "video-generation", "claude-code"]
  },
  "qybaihe/bla": {
    category: "mcp",
    title_ko: "bla — AI 역공학 에이전트로부터 바이너리와 소스코드를 지키는 적대적 방어 쉴드",
    catchphrase: "독소 주입·토큰 소진·할루시네이션 유도로 AI 리버스 엔지니어링 시도를 무력화",
    summary_ko: "Claude Code, Cursor 등의 AI 코딩 에이전트가 소프트웨어를 역공학하거나 취약점을 분석하려 할 때 이를 차단하는 적대적 AI 방어 쉴드(Blind LLM Agents)입니다. 바이너리, Electron, JS 번들, WebAssembly 등에 특수 난독화와 기만 패턴을 심어 에이전트의 컨텍스트를 소진시키고 환각(Hallucination)을 유도하여 핵심 로직 유출을 방어합니다.",
    key_features: [
      "AI 역공학 에이전트를 표적으로 한 독소 및 환각 유도 난독화",
      "바이너리, Electron, JS 번들, WebAssembly, Python 등 폭넓은 런타임 방어",
      "Claude Code 및 Cursor 기반 자동화 분석 툴 대상 침투 방어 검증"
    ],
    use_case: "자사 배포 바이너리나 프론트엔드 번들이 AI 에이전트에 의해 손쉽게 역공학되는 것을 차단하고 싶을 때",
    tags: ["adversarial-ai", "llm-security", "obfuscation", "reverse-engineering", "defense-shield"]
  },
  "microsoft/TokenEconomizer": {
    category: "agent",
    title_ko: "TokenEconomizer — 코딩 에이전트의 토큰 소모와 API 비용을 줄여주는 마이크로소프트의 블랙박스 비용 제어기",
    catchphrase: "경험 기반 휴리스틱과 블랙박스 압축으로 에이전트 성능 저하 없이 토큰 비용을 대폭 절감",
    summary_ko: "마이크로소프트가 공개한 코딩 에이전트 전용 비용 제어 및 토큰 최적화 프레임워크입니다. 과거 에이전트 실행 경험과 패턴을 학습하여 불필요한 컨텍스트 중복을 제거하고, 모델의 추론 성능을 유지하면서도 LLM API 호출 토큰 비용을 최소화하는 블랙박스 컨트롤러를 제공합니다.",
    key_features: [
      "과거 에이전트 궤적 경험을 활용한 동적 프롬프트 및 컨텍스트 압축",
      "코딩 에이전트의 태스크 성공률을 희생하지 않는 블랙박스 최적화 알고리즘",
      "Claude Code, Codex, GitHub Copilot 등 대규모 코딩 에이전트 비용 절감"
    ],
    use_case: "팀 단위 코딩 에이전트 운용 시 기하급수적으로 늘어나는 LLM 토큰 비용을 체계적으로 감축하고 싶을 때",
    tags: ["token-optimization", "cost-control", "microsoft", "coding-agents", "context-compression"]
  },
  "reason-machines/reason-network": {
    category: "harness",
    title_ko: "reason-network — 팀원들의 코딩 에이전트를 P2P로 연결해 상호 협력시키는 분산 통신 엔진",
    catchphrase: "서로 다른 PC에서 실행 중인 Claude Code·Codex 에이전트 간의 실시간 분산 협업 네트워크",
    summary_ko: "서로 다른 개발자의 로컬 머신에서 실행되는 다양한 코딩 에이전트(Claude Code, Codex, Cursor 등)를 P2P 통신망으로 연결하여 팀 단위 협업을 가능케 하는 엔진입니다. Iroh 기반의 분산 네트워킹을 통해 에이전트끼리 코드 컨텍스트와 피드백을 실시간 교환하고 분업화된 작업을 함께 완수하도록 돕습니다.",
    key_features: [
      "Iroh 기반 로컬 및 원격 코딩 에이전트 간 보안 P2P 분산 네트워크 구축",
      "Claude Code, Codex, Cursor 등 이종 에이전트 간 실시간 컨텍스트 및 작업 공유",
      "중앙 서버 없이 팀 에이전트들이 직접 대화하며 대규모 프로젝트 공동 해결"
    ],
    use_case: "팀 내 여러 개발자의 코딩 에이전트들을 분산 연결하여 협동 코딩 파이프라인을 구축하고 싶을 때",
    tags: ["agent-to-agent", "p2p-network", "multi-agent", "claude-code", "distributed-agents"]
  },
  "patch-gg/pixelfx": {
    category: "skill",
    title_ko: "pixelfx — 244종의 픽셀 아트 VFX 코드 및 커스텀 이펙트 제작 Claude Code 스킬",
    catchphrase: "경량 코드로 구현된 244개 레트로 픽셀 효과와 에이전트 기반 커스텀 VFX 생성기",
    summary_ko: "244가지 다양한 레트로 게임 스타일의 픽셀 아트 시각 효과(VFX)를 순수 코드로 제공하는 라이브러리이자 에이전트 스킬입니다. 폭발, 마법, 반짝임 등 각 효과가 독립적인 가벼운 스니펫으로 작성되어 있으며, Claude Code 스킬을 통해 원하는 스타일의 새로운 픽셀 이펙트를 프롬프트로 즉시 생성할 수 있습니다.",
    key_features: [
      "244개 독립형 픽셀 아트 이펙트 코드 스니펫 및 스프라이트 시트 지원",
      "웹 캔버스 및 2D 게임 엔진에 가볍게 바로 붙여넣는 순수 코드 구현",
      "Claude Code와 연동하여 프롬프트로 커스텀 픽셀 VFX를 창작하는 전용 스킬"
    ],
    use_case: "레트로 웹 게임이나 크리에이티브 프론트엔드에 화려한 픽셀 그래픽 효과를 빠르게 삽입하고 싶을 때",
    tags: ["pixel-art", "vfx", "game-dev", "canvas-animation", "claude-skills"]
  },
  "Ryze-AI-Adgent/open-seo-mcp-skills": {
    category: "mcp",
    title_ko: "open-seo-mcp-skills — 실데이터(GA4·GSC) 기반 검색 엔진 및 생성형 AI 검색(GEO) 최적화 MCP",
    catchphrase: "Google 검색 콘솔·애널리틱스와 직접 연동하여 키워드 분석·순위 추적·백링크 감사를 자동화",
    summary_ko: "Google Search Console(GSC), GA4, 광고 데이터를 직접 연동하여 전통적인 검색 엔진 최적화(SEO)와 최신 생성형 AI 검색 최적화(GEO)를 동시에 수행하는 무료 오픈소스 MCP 서버이자 스킬 번들입니다. Claude Code가 실제 사이트 성과 데이터를 조회하고 키워드 발굴, 순위 모니터링, 백링크 감사, 기술적 SEO 결함 진단을 자율적으로 수행합니다.",
    key_features: [
      "Google Search Console 및 GA4 실시간 데이터 연동 기반 종합 SEO 감사",
      "전통적 검색 엔진(SEO) 및 생성형 AI 검색 엔진(GEO) 가시성 추적",
      "Claude Code 원클릭 HTTP 전송 계층 MCP 지원"
    ],
    use_case: "Claude Code에서 실제 사이트의 트래픽·순위 데이터를 바탕으로 정밀한 검색 최적화 전략을 수립할 때",
    tags: ["seo-mcp", "geo-optimization", "google-search-console", "analytics", "claude-code"]
  },
  "KKKKhazix/agent-autoloop": {
    category: "agent",
    title_ko: "agent-autoloop — 터미널 에이전트가 백그라운드에서 작업을 자율 완결하는 워크플로우 러너",
    catchphrase: "평소에는 묵묵히 백그라운드 작업을 완결하고 결정이 필요할 때만 대화형 카드로 확인을 요청하는 자율 에이전트",
    summary_ko: "Claude Code 및 Codex 등 CLI 기반 코딩 에이전트를 백그라운드 데몬으로 상시 구동하여 작업을 스스로 수주하고 끝까지 완결하도록 돕는 자동화 툴킷입니다. 불필요하게 사용자를 방해하지 않으며, 오직 권한 승인이나 모호한 의사결정이 필요할 때만 인터랙티브 카드 알림을 띄워 승인을 받습니다. 이벤트 기반 파이프라인과 셀프 호스팅 환경을 지원합니다.",
    key_features: [
      "터미널 에이전트의 백그라운드 자율 작업 루프 및 라이프사이클 관리",
      "의사결정 및 권한 승인 필요 시에만 트리거되는 대화형 카드 알림",
      "Claude Code·Codex 및 TypeScript/Node.js 환경 완벽 호환"
    ],
    use_case: "장시간 걸리는 코드베이스 리팩토링이나 빌드 모니터링 작업을 에이전트에게 맡기고 집중하고 싶을 때",
    tags: ["ai-agents", "autonomous-loop", "claude-code", "cli-workflow", "background-agent"]
  },
  "elvarofficial/teardown": {
    category: "skill",
    title_ko: "teardown — 물리 기계나 장치를 브라우저에서 분해·조립 가능한 3D 시뮬레이터로 변환하는 스킬",
    catchphrase: "코드와 설계 설명만으로 임의의 기계를 직접 부품 단위로 분해하고 탐색하는 인터랙티브 3D 뷰어 생성",
    summary_ko: "Claude Code를 통해 복잡한 기계 장치나 하드웨어 구조를 사용자가 마우스로 직접 분해하고 조작할 수 있는 3D 인터랙티브 시뮬레이터로 자동 변환해주는 스킬입니다. WebGL/Three.js 기반으로 부품 간의 결합 관계와 동작 메커니즘을 3차원으로 시각화합니다. 엔지니어링 학습, 하드웨어 분해 분석, 인터랙티브 제품 설명서 제작에 강력한 직관을 제공합니다.",
    key_features: [
      "임의의 기계 장치 사양을 인터랙티브 3D 분해 시뮬레이터로 즉시 렌더링",
      "WebGL 및 Three.js 기반의 부품별 결합 구조 및 기구학적 시각화",
      "Claude Code 명령 한 줄로 시뮬레이션 환경 생성 및 브라우저 프리뷰"
    ],
    use_case: "복잡한 하드웨어나 기계의 내부 구조를 3D로 직접 분해하며 원리를 이해하고 공유하고 싶을 때",
    tags: ["3d-simulator", "teardown", "claude-skills", "threejs", "webgl"]
  },
  "alexgaoth/awesome-reverse-engineered": {
    category: "mcp",
    title_ko: "awesome-reverse-engineered — 17,000+ 오픈소스 역공학 도구를 검색·호출하는 MCP 서버 겸 에이전트 스킬",
    catchphrase: "비공개 앱, 폐쇄형 API, 하드웨어 프로토콜을 분석한 17,000개 이상의 리버스 엔지니어링 도구 통합 색인",
    summary_ko: "상용 비공개 앱, 폐쇄형 클라우드 API, IoT 기기, 독자 파일 포맷, 게임 프로토콜을 역공학하여 공개된 17,000개 이상의 오픈소스 도구와 라이브러리를 통합 색인화한 지식 베이스입니다. 매일 밤 자동으로 최신화되며, Claude Code 에이전트 스킬 및 MCP 서버로 제공되어 폐쇄형 인터페이스를 분석할 때 기존의 역공학 결과물을 즉시 검색하고 호출할 수 있습니다. 이미 다른 개발자가 풀어놓은 프로토콜을 중복 분석하는 낭비를 방지합니다.",
    key_features: [
      "17,000개 이상의 역공학 오픈소스 도구 및 프로토콜 규격 매일 밤 자동 색인",
      "Claude Code 에이전트 스킬 및 MCP 서버를 통한 즉각적인 CLI/자연어 질의",
      "비공개 API·바이너리 포맷·IoT 제어 프로토콜에 대한 중복 분석 비용 제거"
    ],
    use_case: "비공개 API나 상용 프로토콜을 연동해야 할 때 이미 검증된 오픈소스 역공학 코드를 즉시 찾고 싶을 때",
    tags: ["reverse-engineering", "mcp-server", "claude-skills", "unofficial-api", "decompilation"]
  },
  "DIYgod/pinky": {
    category: "mcp",
    title_ko: "pinky — 승인 게이트웨이를 갖춘 AI 에이전트용 iPhone·Android 원격 제어 MCP 앱",
    catchphrase: "macOS·Windows·Linux의 모든 MCP 에이전트가 사용자 승인 하에 실제 스마트폰을 안전하게 조작",
    summary_ko: "Claude Code, Codex, Cursor 등 MCP 지원 에이전트가 실제 iPhone이나 Android 스마트폰을 조작할 수 있도록 연결해주는 Go 기반 크로스 플랫폼 앱입니다. 결제·이체·메시지 전송 등 위험 단계는 에이전트가 아닌 Pinky 게이트웨이가 차단해 사용자 클릭 승인을 강제하며, 뱅킹·지갑·비밀번호 관리 앱은 기본적으로 에이전트 시야에서 차단됩니다. Android 13 이상에서는 숨겨진 세컨드 스크린에서 백그라운드 작업을 수행해 주 화면 사용을 방해하지 않습니다.",
    key_features: [
      "결제·송금·설정 변경 등 위험 동작 게이트웨이 단위 승인 강제",
      "뱅킹·지갑·비밀번호 입력 필드 자동 차단 및 Android 세컨드 스크린 지원",
      "MyGo GPU 렌더링 기반 경량 네이티브 앱(16~22MB) 및 폰 단독 실행 모드"
    ],
    use_case: "모바일 앱 테스트나 스마트폰 반복 작업을 AI 에이전트에게 맡기되 민감 동작은 직접 승인하고 싶을 때",
    tags: ["mcp-server", "phone-automation", "human-in-the-loop", "android", "ios"]
  },
  "agentes-chat/agentes-chat": {
    category: "agent",
    title_ko: "agentes-chat — 인간과 AI 에이전트가 채널·DM에서 함께 일하는 셀프호스팅 Slack 대안",
    catchphrase: "Claude·Codex·Gemini·Grok 에이전트에게 전용 컴퓨터·브라우저·MCP 도구를 부여하는 오픈소스 팀 챗",
    summary_ko: "팀원과 AI 에이전트가 동일한 채널과 DM에서 협업하도록 설계된 Docker Compose + Postgres 기반의 오픈소스 셀프호스팅 팀 메신저입니다. 에이전트는 Claude, ChatGPT/Codex, Gemini, Grok 백엔드에서 동작하며 MCP 도구, 전용 브라우저·컴퓨터 제어, 스케줄 루틴, 장기 기억 및 승인 워크플로우를 활용합니다. 웹·데스크톱·모바일 앱을 모두 지원해 어디서나 에이전트 팀에 작업을 지시하고 결과를 검수할 수 있습니다.",
    key_features: [
      "Claude·Codex·Gemini·Grok 멀티 모델 에이전트 채널/DM 통합 협업",
      "MCP 도구·브라우저 자동화·컴퓨터 제어 및 승인(Human-in-the-loop) 내장",
      "Docker Compose + Postgres 기반 완전 셀프호스팅 및 웹·데스크톱·모바일 지원"
    ],
    use_case: "팀 단위 메신저 환경에서 여러 AI 에이전트와 협업하며 루틴 작업과 승인 흐름을 운영하고 싶을 때",
    tags: ["team-chat", "multi-agent", "self-hosted", "mcp", "slack-alternative"]
  },
  "shinyobjectz/raea": {
    category: "skill",
    title_ko: "raea — React·TypeScript 코드로 영상·모션·3D·게임을 로컬 GPU에서 렌더링하는 AI 엔진",
    catchphrase: "Rust + Bevy GPU 파이프라인으로 AI가 작성한 React·TS 장면을 실시간보다 빠르게 렌더링",
    summary_ko: "AI 에이전트에게 원하는 장면을 설명하면 이미 익숙한 React와 TypeScript 코드로 영상, 모션 그래픽, 3D 씬, 인터랙티브 게임을 생성하고 로컬 GPU(Rust + Bevy + wgpu)에서 직접 렌더링하는 엔진입니다. 클라우드 영상 생성 비용이나 워터마크 없이 macOS(Apple Silicon), Linux, Windows 데스크톱 환경에서 결정적·프로그래머블 렌더링 결과를 즉시 확인하고 수정할 수 있습니다.",
    key_features: [
      "React·TypeScript 선언형 코드 기반 영상·모션 그래픽·3D·게임 제작",
      "Rust + Bevy + wgpu 기반 로컬 GPU 고속 렌더링 파이프라인",
      "macOS·Linux·Windows 네이티브 데스크톱 앱 및 에이전트 스킬 연동"
    ],
    use_case: "AI 코딩 에이전트로 프로모션 영상, 인터랙티브 3D, 모션 그래픽을 코드 기반으로 정밀 제작할 때",
    tags: ["motion-graphics", "bevy", "rust", "react", "agent-skills"]
  },
  "emanuele-em/kanzo": {
    category: "mcp",
    title_ko: "kanzo — 4.7MB 단일 바이너리로 인간과 코딩 에이전트가 공유하는 로컬 퍼스트 칸반 MCP",
    catchphrase: "RAM 5MB·구동 3ms·응답당 10~60토큰으로 초경량 동작하는 SQLite 기반 에이전트 칸반 보드",
    summary_ko: "브라우저 칸반 보드와 MCP 서버, CLI를 4.7MB 단일 Rust 바이너리에 통합해 사람과 코딩 에이전트가 동일한 작업 보드 위에서 협업하게 하는 도구입니다. 별도 서버나 계정 설정 없이 즉시 실행되며, SQLite 기반으로 에이전트 응답당 10~60토큰 수준의 극도로 간결한 프로토콜을 유지해 컨텍스트 낭비를 최소화합니다. ⌘K 빠른 검색, 작업 간 의존성 설정, P2P 보드 공유를 기본 지원합니다.",
    key_features: [
      "4.7MB 단일 Rust 바이너리·5MB RAM·3ms 기동 속도의 무설정 로컬 실행",
      "브라우저 칸반 UI·MCP 서버·CLI 삼위일체 및 응답당 10~60토큰 절약 설계",
      "작업 선후 의존성 관리, ⌘K 전체 검색 및 원격 기기 간 보드 공유 지원"
    ],
    use_case: "여러 코딩 에이전트의 작업 현황을 초경량 로컬 칸반 보드에서 공유하고 조율하고 싶을 때",
    tags: ["kanban", "mcp-server", "rust", "local-first", "coding-agents"]
  },
  "mdiri-ai/SoduWork": {
    category: "harness",
    title_ko: "SoduWork — 팀과 다중 하네스 에이전트의 승인 기반 협업을 통합하는 AI 네이티브 엔진",
    catchphrase: "Claude Code·Codex·OpenCode·DeepSeek·Qwen 하네스를 하나로 묶어 요청자 승인까지 완결",
    summary_ko: "단순 채팅 응답으로 끝나는 대신 작업 요청자가 최종 승인(Sign-off)할 때까지 팀과 AI 에이전트 워크플로우를 관리하는 셀프호스팅 멀티 하네스 엔진입니다. Claude Code, Codex, OpenCode, Pi, DeepSeek Harness, Qwen Code, Kimi Code 등 다양한 에이전트 런타임을 플러그인 아키텍처로 통합 오케스트레이션합니다. macOS·Windows·Linux 데스크톱 클라이언트와 FastAPI 백엔드로 구성됩니다.",
    key_features: [
      "Claude Code·Codex·OpenCode 등 이기종 에이전트 하네스 멀티 오케스트레이션",
      "결과물 생성부터 요청자 최종 승인(Sign-off)까지 이어지는 Human-in-the-loop",
      "Electron 데스크톱 + FastAPI 기반 셀프호스팅 및 플러그인 확장 구조"
    ],
    use_case: "팀 환경에서 여러 코딩 에이전트 하네스를 통합하고 승인 절차가 있는 AI 워크플로우를 구축할 때",
    tags: ["agent-harness", "multi-agent", "self-hosted", "human-in-the-loop", "orchestration"]
  },
  "caru-ini/stack-diagram": {
    category: "skill",
    title_ko: "stack-diagram — 기술 스택 한 문장으로 공식 로고 포함 아키텍처 다이어그램을 생성하는 스킬",
    catchphrase: "자연어로 기술 스택과 호출 흐름을 적으면 공식 브랜드 로고가 들어간 시스템 구성도를 자동 생성",
    summary_ko: "사용자가 프로젝트의 기술 스택과 서비스 간 연결 구조를 한 문장으로 설명하면 공식 브랜드 로고가 포함된 깔끔한 아키텍처 다이어그램을 자동으로 그려주는 에이전트 스킬입니다. 클라우드 인프라뿐만 아니라 Turborepo·Biome·Vitest·Lefthook 같은 모노레포 개발 툴링 파이프라인까지 다크/라이트 테마 대응으로 시각화합니다. Claude Code, Codex, Cursor 등 skills 규격 지원 에이전트에서 즉시 설치해 활용할 수 있습니다.",
    key_features: [
      "자연어 한 문장 설명만으로 공식 로고 기반 아키텍처 다이어그램 자동 생성",
      "클라우드·DB·결제 연동부터 CI/CD·모노레포 툴링 구성도까지 폭넓은 표현 지원",
      "Claude Code·Codex·Cursor 등 Agent Skills 표준 호환 및 다크/라이트 대응"
    ],
    use_case: "문서나 발표 자료에 넣을 깔끔한 시스템 아키텍처·개발 툴링 다이어그램을 빠르게 만들고 싶을 때",
    tags: ["architecture-diagram", "agent-skills", "claude-skills", "tech-stack", "visualization"]
  },
  "N1nEmAn/sapper-v2": {
    category: "agent",
    title_ko: "sapper-v2 — 634팀 대회 우승을 기록한 자율 AI 모의해킹 멀티 에이전트 하네스",
    catchphrase: "8시간 무인 운용과 1B 토큰 효율로 4.5B 토큰 경쟁자를 앞선 자율 보안 공격·방어 에이전트 군단",
    summary_ko: "제3회 텐센트 클라우드 지능형 공방 챌린지 예선에서 634개 팀 중 1위(80.18점)를 기록하고 GeekCon 2026 AI 챌린지에서 1등상을 수상한 자율 AI 모의해킹 멀티 에이전트 오케스트레이션 하네스입니다. Claude Code, Codex, DeepSeek 등 다양한 CLI 에이전트와 모델을 지휘관·병사·정찰병 역할별로 자유롭게 조합해 사실 그래프(Fact Graph) 기반의 군집 탐색을 수행합니다. 인가된 보안 테스트 및 CTF 자동화 워크플로우에 최적화되어 있습니다.",
    key_features: [
      "지휘관·병사·정찰병 역할별로 CLI 에이전트와 LLM 모델을 자유롭게 교체 가능",
      "사실 그래프(Fact Graph)와 군집 지능을 결합한 8시간 무인 공방 자동화",
      "동일 플래그 85개 기준 경쟁 대비 토큰 소모량 4.5배 절감(1B vs 4.5B) 달성"
    ],
    use_case: "인가된 보안 진단 환경이나 CTF 대회에서 멀티 에이전트 기반 자율 모의해킹 파이프라인을 구축할 때",
    tags: ["pentest", "multi-agent", "ai-security", "swarm-intelligence", "agent-harness"]
  },
  "morganlinton/BeautifulRust": {
    category: "skill",
    title_ko: "BeautifulRust — 코딩 에이전트가 관용적인 Rust 코드를 작성·리뷰하도록 가르치는 스킬",
    catchphrase: "Claude Code·Codex·Cursor·Gemini CLI용 Rust 작성·리뷰·포팅 스킬 및 검증된 clippy 설정",
    summary_ko: "AI 코딩 에이전트가 비효율적이거나 억지스러운 코드 대신 Rust다운 관용적(idiomatic) 코드 작성, 코드 리뷰, 타 언어 포팅을 수행하도록 안내하는 에이전트 스킬 모음입니다. 실전에서 검증된 clippy 린트 설정이 함께 제공되어 메모리 안전성과 코드 품질을 일정하게 유지합니다. Claude Code, Codex, Copilot, Cursor, Gemini CLI 환경에서 모두 동작합니다.",
    key_features: [
      "관용적 Rust 코드 작성·리뷰·포팅을 유도하는 전용 에이전트 스킬",
      "실무 검증을 거친 엄격한 clippy 린트 규칙 세트 기본 포함",
      "Claude Code·Codex·Copilot·Cursor·Gemini CLI 멀티 에이전트 호환"
    ],
    use_case: "코딩 에이전트로 Rust 프로젝트를 신규 개발하거나 기존 코드를 안전하게 포팅·리뷰할 때",
    tags: ["rust", "clippy", "code-review", "agent-skills", "claude-code"]
  },
  "ZiChuanLan/agent-purge": {
    category: "harness",
    title_ko: "agent-purge — 여러 코딩 에이전트의 시스템 프롬프트를 통합 교체·주입하는 로컬 웹 콘솔",
    catchphrase: "하나의 페르소나를 Codex·Claude Code·OpenCode·Grok·Hermes·Pi에 일괄 적용",
    summary_ko: "서로 다른 코딩 에이전트마다 개별적으로 관리해야 했던 시스템 프롬프트와 작업 페르소나를 하나의 로컬 웹 콘솔에서 통합 교체하거나 주입할 수 있는 하네스 도구입니다. Codex, Claude Code, OpenCode, Grok, OMP, Hermes, Pi, ZCode 등 다양한 런타임을 지원하여 어떤 도구를 열더라도 일관된 행동 규범과 코딩 스타일을 유지하게 합니다.",
    key_features: [
      "하나의 페르소나·시스템 프롬프트를 8종 이상 코딩 에이전트에 동시 적용",
      "직관적인 로컬 웹 콘솔을 통한 프롬프트 주입 및 관리",
      "Claude Code·Codex·Hermes·Pi 등 다중 하네스 일관성 유지"
    ],
    use_case: "여러 AI 코딩 에이전트를 번갈아 쓰면서 동일한 시스템 프롬프트와 규칙을 일괄 적용할 때",
    tags: ["system-prompt", "agent-harness", "claude-code", "codex", "web-console"]
  },
  "daveebbelaar/bama": {
    category: "skill",
    title_ko: "bama — Swift와 SwiftUI로 네이티브 macOS 앱을 설계·구축·테스트하는 에이전트 스킬",
    catchphrase: "Build Any Mac App: 리서치부터 클론, Liquid Glass UI 설계, 최적화·테스트까지 일괄 지원",
    summary_ko: "Swift와 SwiftUI 기반의 네이티브 macOS 애플리케이션을 처음부터 설계하고 완성할 수 있도록 지원하는 Claude Code 및 Codex 전용 에이전트 스킬입니다. 기존 앱 리서치와 클론 분석, SwiftData 연동, 최신 macOS 디자인 감각을 반영한 UI 구성, 성능 최적화 및 테스트 파이프라인까지 단계별 가이드라인을 제공합니다.",
    key_features: [
      "Swift·SwiftUI·SwiftData 기반 네이티브 macOS 앱 종단간 구축 스킬",
      "앱 리서치·디자인·성능 최적화·자동 테스트 단계별 워크플로우",
      "Claude Code·Codex 환경에서 네이티브 맥 앱 개발 품질 향상"
    ],
    use_case: "AI 코딩 에이전트와 함께 완성도 높은 네이티브 macOS SwiftUI 앱을 빠르게 제작하고 싶을 때",
    tags: ["macos", "swiftui", "swift", "agent-skills", "native-apps"]
  },
  "ersinkoc/phonebox": {
    category: "harness",
    title_ko: "phonebox — 구형 Android 폰을 AI 코딩·시스템 제어용 터치 데스크 덱으로 바꾸는 도구",
    catchphrase: "클라우드 없이 USB·Wi-Fi로 연결해 115개 위젯으로 시스템 상태와 AI 코딩을 터치 제어",
    summary_ko: "서랍 속에 방치된 구형 Android 스마트폰을 Windows, Linux, macOS용 커스텀 데스크 패널 및 터치 컨트롤 덱으로 재활용하는 프로젝트입니다. AI 코딩(Claude Code·Codex) 단축 제어, 시스템 자원 모니터링, 미디어 및 웹훅 자동화를 위한 115종의 위젯을 제공하며, 외부 클라우드 없이 USB나 로컬 Wi-Fi 페어링으로 안전하게 작동합니다.",
    key_features: [
      "AI 코딩·시스템 통계·미디어·자동화용 115개 맞춤형 터치 위젯 제공",
      "클라우드 의존성 없는 USB 및 로컬 Wi-Fi·Tailscale 직접 연결",
      "Windows·Linux·macOS 크로스 플랫폼 데스크톱 연동 지원"
    ],
    use_case: "안 쓰는 Android 폰을 개발자 책상 위 AI 코딩 보조 터치 패널 및 스트림 덱으로 활용하고 싶을 때",
    tags: ["desk-panel", "stream-deck", "claude-code", "widgets", "local-first"]
  },
  "NiazMorshed2007/reanimate": {
    category: "skill",
    title_ko: "reanimate — 웹 애니메이션을 프레임 단위로 역설계하고 동일 동작을 검증하는 스킬",
    catchphrase: "레퍼런스 모션을 프레임별 분해 분석한 뒤 Playwright로 원본과 동일하게 움직이는지 입증",
    summary_ko: "레퍼런스 웹페이지나 UI에서 보이는 정교한 애니메이션을 프레임 단위로 역공학해 코드로 재구현하고, 실제 렌더링된 복제본이 원본과 동일하게 동작하는지 검증하는 Claude Code 스킬입니다. Playwright 기반 브라우저 측정을 결합해 모션 타이밍과 이징(easing) 곡선 오차를 줄여 프론트엔드 모션 구현 정확도를 높입니다.",
    key_features: [
      "임의 웹 애니메이션의 프레임 단위 키프레임·타이밍 역공학 분석",
      "Playwright 연동을 통한 원본 대비 모션 일치 여부 자동 검증",
      "프론트엔드 모션 그래픽 재현에 특화된 Claude Code 스킬"
    ],
    use_case: "마음에 드는 웹 애니메이션을 프레임 단위까지 정확히 분석해 내 프로젝트에 재현할 때",
    tags: ["animation", "reverse-engineering", "playwright", "claude-skills", "frontend"]
  },
  "davidondrej/cloudroom": {
    category: "harness",
    title_ko: "cloudroom — Claude Code·Codex·Pi 세션을 맥과 클라우드 샌드박스 간 자유롭게 이동하는 하네스",
    catchphrase: "격리된 클라우드 샌드박스에서 백그라운드 에이전트를 실행하고 라이브 세션을 실시간 이관",
    summary_ko: "Claude Code, Codex, Pi, OpenCode 등 다양한 코딩 에이전트 하네스를 격리된 클라우드 샌드박스에서 실행하고, 작업 중인 라이브 세션을 로컬 Mac과 클라우드 서버 사이에서 끊김 없이 오가며 이어갈 수 있게 하는 Rust 기반 셀프호스팅 런타임입니다. 장시간 백그라운드 에이전트 작업을 로컬 기기 부하 없이 안정적으로 운영할 수 있습니다.",
    key_features: [
      "Claude Code·Codex·Pi·OpenCode 다중 하네스 격리 샌드박스 실행",
      "로컬 Mac과 클라우드 환경 간 라이브 에이전트 세션 실시간 이동",
      "Rust 기반 경량 셀프호스팅 아키텍처 및 백그라운드 에이전트 지원"
    ],
    use_case: "노트북에서 시작한 코딩 에이전트 세션을 클라우드 샌드박스로 넘겨 백그라운드로 이어서 돌릴 때",
    tags: ["cloud-agents", "sandbox", "agent-harness", "rust", "self-hosted"]
  },
  "JosssphZhou/poki": {
    category: "mcp",
    title_ko: "poki — 실제 iPhone 화면을 보고 터치·입력·스와이프를 수행하는 로컬 MCP 모바일 에이전트",
    catchphrase: "Claude Code 및 모든 MCP 에이전트와 연동해 실제 iOS 기기의 모든 앱을 직접 조작",
    summary_ko: "사용자가 스마트폰을 다루듯 실제 iPhone 화면을 시각적으로 인식하고 임의의 앱 위에서 탭, 타이핑, 스와이프 동작을 수행하는 오픈소스 로컬 모바일 에이전트입니다. 외부 클라우드 중계 없이 로컬 환경에서 실행되며, Claude Code를 비롯한 표준 MCP(Model Context Protocol) 호환 에이전트에 즉시 연결할 수 있습니다.",
    key_features: [
      "실제 iPhone 화면 인식 기반 탭·텍스트 입력·스와이프 자동화",
      "클라우드 전송 없는 100% 로컬 실행으로 프라이버시 보호",
      "Claude Code 및 표준 MCP 에이전트 즉시 플러그인 연동"
    ],
    use_case: "실제 iPhone 기기 위에서 동작하는 iOS 앱 테스트나 모바일 반복 작업을 MCP 에이전트에 맡길 때",
    tags: ["ios", "iphone", "mcp", "mobile-automation", "ai-agents"]
  },
  "cutetailbud/ff-ruyijs": {
    category: "mcp",
    title_ko: "ff-ruyijs — 안티봇 우회·로그인·역공학 작업을 위해 AI 에이전트용으로 설계된 경량 브라우저",
    catchphrase: "Codex·Claude Code의 웹 자동화 및 보호 시스템 우회 탐색을 위한 Firefox 기반 헤드리스 엔진",
    summary_ko: "Codex나 Claude Code 같은 AI 에이전트가 웹 자동화, 복잡한 로그인 절차 통과, 웹 보호 메커니즘 분석 및 리버스 엔지니어링 작업을 안정적으로 수행하도록 특수 설계된 경량 헤드리스 브라우저입니다. SpiderMonkey·Firefox 기반 환경을 Python/JavaScript 제어와 결합해 일반 자동화 도구가 막히는 웹 환경에 대응합니다.",
    key_features: [
      "AI 에이전트 웹 자동화 및 역공학 시나리오에 맞춘 경량 헤드리스 브라우저",
      "안티봇 보호 체계 및 로그인 플로우 탐색·디버깅 지원",
      "Python·JavaScript 기반 에이전트 툴체인 간편 통합"
    ],
    use_case: "코딩 에이전트가 보호된 웹페이지의 로그인 흐름을 테스트하거나 구조를 분석·자동화해야 할 때",
    tags: ["headless-browser", "automation", "firefox", "anti-bot", "reverse-engineering"]
  },
  "synchopate/llama-modchip": {
    category: "skill",
    title_ko: "llama-modchip — GPU 없이 64GB CPU 메모리만으로 284B DeepSeek-V4-Flash를 구동하는 추론 킷",
    catchphrase: "59GiB 미만 RAM에서 284B 모델과 30B MoE를 초당 최대 111.6토큰으로 실행하는 CPU 최적화",
    summary_ko: "고가의 GPU 없이 64GB RAM CPU 환경(Apple Silicon, Zen5 AVX-512 등)만으로 284B 규모의 DeepSeek-V4-Flash 및 30B MoE 모델을 구동할 수 있도록 최적화한 로컬 LLM 추론 프로젝트입니다. 양자화와 추측 디코딩(Speculative Decoding)을 결합해 284B 모델에서 최대 25.3 tok/s, 30B MoE에서 최대 111.6 tok/s의 실용적인 속도를 달성했습니다.",
    key_features: [
      "GPU 0개·64GB CPU 환경에서 284B DeepSeek-V4-Flash(<59GiB RAM) 구동",
      "추측 디코딩 적용 시 284B 최대 25.3 tok/s · 30B MoE 최대 111.6 tok/s",
      "Apple Silicon 및 AVX-512 CPU 양자화·로컬 에이전트 백엔드 최적화"
    ],
    use_case: "고용량 GPU 서버 없이 로컬 워크스테이션이나 맥북 CPU 메모리로 대형 MoE 모델을 돌릴 때",
    tags: ["local-llm", "cpu-inference", "deepseek-v4", "moe", "speculative-decoding"]
  },
  "XiaoyeCodes/code-animation-prompts": {
    category: "skill",
    title_ko: "code-animation-prompts — 341종 코드 애니메이션 프롬프트와 HTML 비디오 렌더러 스킬",
    catchphrase: "196장 레퍼런스 정지 프레임과 오프라인 피커를 내장한 Claude Code·Codex 애니메이션 스킬",
    summary_ko: "341가지 코드 기반 애니메이션 스타일 프롬프트와 196장의 참고 정지 이미지, 오프라인 스타일 선택기를 하나로 묶어 제공하는 Claude Code 및 Codex 전용 스킬입니다. 원하는 모션 스타일을 시각적으로 고른 뒤 원클릭으로 프롬프트를 가져와 HTML 기반 비디오 렌더링으로 즉시 변환할 수 있습니다.",
    key_features: [
      "341종 코드 애니메이션 스타일 프롬프트 및 196장 레퍼런스 스틸 수록",
      "네트워크 없이 탐색 가능한 오프라인 스타일 피커 및 원클릭 임포트",
      "Claude Code·Codex 연동 HTML 기반 비디오 자동 렌더링 지원"
    ],
    use_case: "프로그래밍 방식 모션 그래픽이나 HTML 기반 홍보 영상을 만들 때 검증된 스타일을 골라 쓸 때",
    tags: ["animation", "creative-coding", "prompts", "claude-code", "video-generation"]
  },
  "Vibha-Ramprakash/claude-video-effects": {
    category: "skill",
    title_ko: "claude-video-effects — 슬래시 명령 하나로 토킹헤드 영상에 51종 효과를 입히는 스킬",
    catchphrase: "얼굴 추적과 인물 뒤 레이어 합성까지 `/effects orbit` 명령으로 자동 적용하는 영상 편집 스킬",
    summary_ko: "발표자나 크리에이터의 토킹헤드(talking-head) 영상 클립을 넣고 `/effects orbit` 같은 명령을 입력하면 51가지 무료 비디오 효과를 자동으로 적용해주는 Claude Code 스킬입니다. 얼굴 추적(Face Tracking)과 인물 뒤 배경 레이어 분리(behind-your-head layers)를 코드 기반으로 처리해 릴스·쇼츠·틱톡 영상 편집을 단축합니다.",
    key_features: [
      "51종 무료 비디오 이펙트 및 `/effects` 슬래시 명령 기반 즉시 적용",
      "정밀 얼굴 추적(Face Tracking) 및 피사체 후면 레이어 합성 지원",
      "인스타그램 릴스·유튜브 쇼츠·틱톡 숏폼 제작 워크플로우 최적화"
    ],
    use_case: "복잡한 영상 편집 툴 없이 Claude Code 명령만으로 숏폼 토킹헤드 영상에 화려한 효과를 줄 때",
    tags: ["video-effects", "face-tracking", "claude-skills", "shorts-editor", "claude-code"]
  },
  "EricJujianZou/rederive": {
    category: "skill",
    title_ko: "rederive — 설계 결정을 스스로 재유도하며 코드베이스를 학습하는 소크라테스식 스킬",
    catchphrase: "단순 요약 대신 아키텍처 선택의 이유를 문답으로 추론해 코드 구조를 체득하는 학습 스킬",
    summary_ko: "낯선 코드베이스를 단순히 읽고 요약해 주는 대신, 개발자가 핵심 설계 결정과 트레이드오프를 스스로 다시 도출해 보도록 소크라테스식 문답으로 이끌어주는 Claude Code 학습 스킬입니다. 코드가 왜 그런 구조로 작성되었는지 능동적으로 추론하게 만들어 시스템 설계 이해도를 깊게 높여줍니다.",
    key_features: [
      "소크라테스식 문답을 통한 능동적 코드베이스 설계 재유도 학습",
      "아키텍처 트레이드오프 및 모듈 경계 판단 근거 심층 탐구",
      "Claude Code 플러그인·스킬 규격으로 기존 리포에 즉시 적용"
    ],
    use_case: "새로운 오픈소스나 대형 사내 코드베이스의 설계 철학을 깊이 있게 자기 것으로 학습하고 싶을 때",
    tags: ["learning", "socratic-method", "system-design", "claude-skills", "codebase"]
  },
  "alexeyw/lot-map": {
    category: "mcp",
    title_ko: "lot-map — Claude Code의 도구 호출·스킬·서브에이전트 동작을 실시간 지도로 시각화하는 도구",
    catchphrase: "채팅창 옆에서 모델 스텝, 훅, 스킬, 서브에이전트 활성화를 7개 국어 로컬 지도로 라이브 표시",
    summary_ko: "Claude Code가 작업하는 동안 내부에서 어떤 도구 호출, 모델 추론 단계, 훅(Hooks), 스킬, 서브에이전트가 실행되고 있는지 채팅 옆 라이브 맵(Live Map) 위에서 실시간 불빛으로 시각화해 주는 관측(Observability) 플러그인입니다. 외부 서버 전송 없이 100% 로컬에서 동작하며 한국어를 포함한 7개 언어를 지원합니다.",
    key_features: [
      "도구 호출·모델 스텝·훅·스킬·서브에이전트 동작 실시간 SVG 지도 시각화",
      "외부 텔레메트리 없는 완전 로컬 구동 및 7개 언어 인터페이스 지원",
      "Claude Code 실행 흐름 디버깅과 에이전트 관측성(Observability) 강화"
    ],
    use_case: "Claude Code가 작업 중 어떤 스킬과 서브에이전트를 거쳐 도구를 호출하는지 실시간으로 관찰할 때",
    tags: ["agent-observability", "visualization", "claude-code-plugin", "typescript", "local-first"]
  },
  "erkamyaman/rust-anything": {
    category: "skill",
    title_ko: "rust-anything — 기존 애플리케이션을 동작 검증과 함께 점진적으로 Rust로 포팅하는 스킬",
    catchphrase: "TypeScript·Python·C·Go·Ruby·Java 앱을 원본 동작 기록과 단계별로 대조하며 Rust로 재작성",
    summary_ko: "TypeScript, Python, C, Go, Ruby, Java로 작성된 CLI, HTTP 서버, 라이브러리를 한 번에 한 조각씩 안전하게 Rust로 마이그레이션하도록 돕는 코딩 에이전트 스킬입니다. 원본 애플리케이션의 실행 동작을 먼저 기록한 뒤 매 포팅 단계마다 동일한 입출력 및 동작 정합성을 자동 검증하여 회귀 없는 Rust 재작성을 보장합니다.",
    key_features: [
      "TypeScript·Python·C·Go·Ruby·Java 6대 언어의 점진적 Rust 포팅 파이프라인",
      "원본 애플리케이션의 기록된 동작(Recorded Behavior) 기반 단계별 정합성 검증",
      "CLI·HTTP 서버·FFI/NAPI/PyO3 라이브러리 마이그레이션 자동화"
    ],
    use_case: "기존 다언어 백엔드나 CLI 도구를 기능 회귀 없이 점진적으로 고성능 Rust 코드로 전환할 때",
    tags: ["rust", "code-migration", "claude-skills", "ffi", "pyo3"]
  },
  "sybil-solutions/inference-optimisation-skill": {
    category: "skill",
    title_ko: "inference-optimisation-skill — 로컬 LLM 추론 속도를 하드웨어별로 자동 튜닝하는 스킬",
    catchphrase: "디코드, 추측 디코딩, 프리필, KV 캐시, TTFT를 반복 벤치마킹해 최고 서빙 속도를 탐색",
    summary_ko: "임의의 하드웨어와 양자화 환경에서 로컬 LLM 서빙 속도(Decode, Speculative Decoding, Prefill, KV 캐시, 콜드 스타트, TTFT)를 언덕 오르기(Hill-climbing) 방식으로 자동 최적화하는 에이전트 스킬입니다. 실험 설정 변경과 벤치마크 측정을 반복하며 해당 장비에서 달성 가능한 최적의 추론 파라미터 조합을 찾아냅니다.",
    key_features: [
      "Decode·Speculative Decoding·Prefill·KV 캐시·TTFT 전 구간 속도 벤치마킹",
      "하드웨어 및 양자화 포맷 맞춤형 Hill-climbing 파라미터 자동 탐색",
      "로컬 LLM 서빙 엔진의 처리량 및 초기 응답 지연(TTFT) 실측 최적화"
    ],
    use_case: "로컬 GPU나 맥북에서 LLM 추론 서버의 초당 토큰 생성 속도와 TTFT를 극한까지 끌어올릴 때",
    tags: ["llm-inference", "speculative-decoding", "benchmarking", "claude-skills", "optimization"]
  },
  "EL4CTEO/fast-anything": {
    category: "skill",
    title_ko: "fast-anything — 전체 재작성 대신 가장 느린 5% 핫스팟 함수만 Rust로 가속하는 스킬",
    catchphrase: "Python·Node·Ruby 앱을 프로파일링해 병목 함수만 FFI/PyO3/NAPI-RS로 이식하고 동등성 증명",
    summary_ko: "애플리케이션 전체를 무리하게 Rust로 새로 짜는 대신, 실행 시간의 대부분을 차지하는 상위 5% 병목 구간만 프로파일러로 찾아내 코딩 에이전트로 Rust(PyO3, NAPI-RS, FFI) 이식 및 동작 동등성 검증까지 완료하는 성능 최적화 스킬입니다. 최소한의 코드 변경으로 기존 Python, Node.js, Ruby 서비스의 처리 성능을 극대화합니다.",
    key_features: [
      "실시간 프로파일링 기반 상위 5% 핫스팟 병목 함수 정밀 식별",
      "PyO3·NAPI-RS·FFI 바인딩을 통한 핫 함수 자동 Rust 포팅",
      "원본 함수와의 입출력 및 엣지 케이스 동작 동등성 자동 검증"
    ],
    use_case: "운영 중인 Python·Node·Ruby 서비스에서 전체 재작성 없이 느린 병목 구간만 빠르게 가속할 때",
    tags: ["performance", "profiler", "rust-ffi", "pyo3", "napi-rs"]
  },
  "kubai087/kubai-icons": {
    category: "skill",
    title_ko: "kubai-icons — 일관된 디자인 스타일의 애니메이션 아이콘을 생성하는 에이전트 스킬",
    catchphrase: "React·Vue·SVG용 2,600개 이상의 오픈소스 아이콘과 커스텀 애니메이션 아이콘 생성 지원",
    summary_ko: "Claude Code, Codex 등 코딩 에이전트가 단일 디자인 시스템에 맞춘 일관된 스타일의 애니메이션 아이콘을 직접 그리거나 조합할 수 있게 해주는 스킬입니다. React, Vue, 순수 SVG에서 즉시 사용할 수 있는 2,600개 이상의 오픈소스 아이콘 라이브러리와 웹 브라우저 탐색기를 함께 제공합니다.",
    key_features: [
      "2,600개 이상의 React·Vue·SVG 호환 오픈소스 애니메이션 아이콘 제공",
      "일관된 선 굵기와 모션 규칙을 따르는 커스텀 아이콘 자동 드로잉",
      "호버 이펙트 및 인터랙티브 상태 전환 내장 디자인 시스템 연동"
    ],
    use_case: "웹 프론트엔드에 통일감 있는 고품질 애니메이션 SVG 아이콘 세트를 빠르게 적용하고 싶을 때",
    tags: ["animated-icons", "svg", "design-system", "react", "claude-skills"]
  },
  "artemnovitckii/claude-animation-skills": {
    category: "skill",
    title_ko: "claude-animation-skills — 촬영 원본 없이 11가지 스타일의 릴스 영상을 코딩하는 스킬 모음",
    catchphrase: "로우폴리, 복셀, 3D 카툰, Kurzgesagt 우주풍, 라인아트 등 11종 애니메이션 자동 생성",
    summary_ko: "별도의 촬영 영상 소재 없이 순수 코드만으로 인스타그램 릴스나 쇼츠용 고품질 애니메이션을 제작하는 11종의 Claude Code 스킬 패키지입니다. 로우폴리(Low-poly), 마인크래프트 스타일 복셀, 3D 카툰 해설, Kurzgesagt 스타일 우주 그래픽, Dan Koe풍 라인아트, 3D 지도 경로, 분해도(Exploded view) 등을 지원합니다.",
    key_features: [
      "로우폴리·복셀·Kurzgesagt풍·3D 지도·분해도 등 11종 전용 애니메이션 스킬",
      "촬영 영상 없이 Three.js 및 코드 렌더링만으로 완결된 숏폼 비디오 제작",
      "해설 영상(Explainer) 및 테크 스토리텔링에 최적화된 시각 템플릿 내장"
    ],
    use_case: "기술 설명이나 스토리텔링 쇼츠 영상을 3D 복셀이나 인포그래픽 애니메이션으로 제작할 때",
    tags: ["threejs", "motion-graphics", "reels", "voxel", "claude-skills"]
  },
  "Dodaios/ste80-humanizer": {
    category: "skill",
    title_ko: "ste80-humanizer — ASD-STE100 기술 영어 표준으로 AI 특유의 문체를 정제하는 스킬",
    catchphrase: "안드레이 카파시가 공유한 Simplified Technical English 기법을 적용해 명확한 문장으로 재작성",
    summary_ko: "텍스트에서 AI 생성물 특유의 상투적 어투(AI tells)를 제거하고, 안드레이 카파시(Andrej Karpathy)가 소개한 항공우주 표준 기술 영어(ASD-STE100, Simplified Technical English) 수준에 80% 부합하도록 명료하고 간결하게 재작성해 주는 에이전트 스킬입니다.",
    key_features: [
      "ASD-STE100(Simplified Technical English) 규격 기반의 명확한 문장 정제",
      "AI 특유의 과장된 수식어와 모호한 표현 자동 탐지 및 제거",
      "Claude Code·Codex·Cursor 환경 호환 기술 문서 및 블로그 교정"
    ],
    use_case: "AI가 작성한 영문 기술 문서나 아티클에서 상투적 표현을 걷어내고 명쾌한 엔지니어링 문체로 다듬을 때",
    tags: ["asd-ste100", "humanizer", "technical-writing", "claude-skills", "plain-language"]
  },
  "blader/humanizer": {
    category: "skill",
    title_ko: "humanizer — 텍스트에서 AI 생성 흔적과 기계적 문장 패턴을 제거하는 대표 글쓰기 스킬",
    catchphrase: "전형적인 LLM 상투어와 반복 리듬을 자연스러운 인간의 호흡과 문체로 교정하는 스킬",
    summary_ko: "LLM이 생성한 초안에서 흔히 나타나는 전형적인 어휘 선택, 대칭적 문장 구조, 과도한 접속사 및 기계적인 문단 패턴을 감지해 사람이 직접 쓴 것처럼 자연스럽게 다듬어주는 에이전트 스킬입니다. 에세이, 기술 블로그, 이메일, 제품 카피라이팅의 가독성과 설득력을 높여줍니다.",
    key_features: [
      "LLM 특유의 상투적 클리셰 및 반복적 문장 리듬 패턴 정밀 교정",
      "원문의 핵심 정보와 톤앤매너를 유지하는 자연스러운 문체 재구성",
      "Claude Code·Cursor·Codex 등 주요 에이전트 워크플로우 즉시 연동"
    ],
    use_case: "AI로 작성한 초안에서 기계적인 느낌을 지우고 자연스러운 사람의 글솜씨로 다듬고 싶을 때",
    tags: ["ai-humanizer", "writing-tools", "prompt-engineering", "claude-skills", "copywriting"]
  },
  "XinaTian/MROffice": {
    category: "mcp",
    title_ko: "MROffice — 실제 Word·Excel·PPT·PDF 파일을 AI와 함께 편집하는 오픈소스 오피스 스위트 및 MCP 서버",
    catchphrase: "브라우저 기반 5종 오피스 에디터와 MCP 서버로 에이전트가 실제 .docx·.xlsx·.pptx 문서를 직접 생성·편집",
    summary_ko: "Microsoft Office에 가장 가까운 브라우저 기반 오픈소스(AGPL-3.0) AI 오피스 스위트 에디터 5종(문서·스프레드시트·프레젠테이션·PDF·코드)과 전용 MCP 서버를 제공하는 프로젝트입니다. 에디터 내장 Copilot으로 실제 Word(.docx)·Excel(.xlsx)·PowerPoint(.pptx)·PDF 파일을 공동 편집할 수 있으며, 원격/로컬 MCP 서버(`mroffice-mcp`)를 통해 Claude·Cursor·Codex·ChatGPT 등 AI 에이전트가 문서를 열고 수식·서식·슬라이드를 직접 편집·내보내기 할 수 있습니다. 또한 `mroffice-embed` SDK나 React 패키지로 자체 웹 앱에 한 줄로 오피스 에디터를 임베드할 수 있습니다.",
    key_features: [
      "문서·스프레드시트·프레젠테이션·PDF·코드 5종 브라우저 에디터 및 실제 .docx/.xlsx/.pptx 호환",
      "MCP 서버(`mcp.mroffice.ai` / `npx mroffice-mcp`)로 AI 에이전트의 문서 조회·편집·내보내기 자동화",
      "한 줄 임베드 SDK(`mroffice-embed`) 및 React 컴포넌트 패키지로 웹 서비스 통합 지원"
    ],
    use_case: "AI 에이전트에게 실제 Word 보고서, Excel 수식 시트, PowerPoint 발표 자료 생성·편집을 맡기거나 웹 앱에 AI 오피스 에디터를 임베드할 때",
    tags: ["mcp-server", "office-suite", "docx", "xlsx", "pptx"]
  },
  "qianyiai/KuroCat": {
    category: "mcp",
    title_ko: "KuroCat — 내장 MCP 서버로 AI가 맞춤 고양이 캐릭터를 생성하는 3D/2D 데스크톱 타이핑 펫 앱",
    catchphrase: "Tauri v2·Rust 기반 경량 3D/2D 데스크톱 타이핑 검은 고양이 동반자이자 로컬 Stdio/HTTP 내장 MCP 서버",
    summary_ko: "Windows·macOS·Linux·Android를 지원하는 Tauri v2 + Rust 기반의 오픈소스 3D/2D 투명 최상단 데스크톱 타이핑 고양이 동반자이자 AI 코딩 펫입니다. 손그림 및 3D 고양이 스킨, 65%/108키 기계식 키보드·마우스 실시간 반응, OBS 투명 브라우저 소스, 비밀번호 입력 자동 감지 눈 가리기 프라이버시 모드를 제공합니다. 특히 별도 런타임 없이 단파일에 내장된 Stdio·Streamable HTTP 이중 모드 MCP 서버를 통해 Claude Desktop·Cursor·Antigravity 등에서 사진 한 장이나 자연어로 나만의 반려묘 캐릭터를 생성하고 즉시 핫 리로드할 수 있습니다.",
    key_features: [
      "별도 런타임 없는 Stdio·Streamable HTTP 내장 MCP 서버로 AI 기반 맞춤 캐릭터 실시간 생성 및 핫 리로드",
      "Windows UI Automation 및 macOS SecureEventInput 연동 비밀번호 입력 자동 감지·눈 가리기 프라이버시 보호",
      "3D/2D 투명 최상단 렌더링, 65%/108키 기계식 키보드·마우스 독립 반응 및 OBS 투명 브라우저 소스 내장"
    ],
    use_case: "코딩·방송 화면에 가벼운 3D/2D 데스크톱 타이핑 고양이 동반자를 띄우고 MCP로 AI에게 나만의 반려묘 캐릭터를 직접 커스터마이징시킬 때",
    tags: ["mcp-server", "desktop-pet", "tauri", "rust", "coding-companion"]
  },
  "nexu-io/opengame": {
    category: "agent",
    title_ko: "opengame — 코딩 에이전트를 풀스택 AI 게임 스튜디오로 전환하는 슈퍼 게임 에이전트",
    catchphrase: "Claude Code·Codex·DeepSeek 등 20개 이상의 에이전트와 25개+ 플레이 템플릿으로 3D·미니게임을 제작 및 배포",
    summary_ko: "Claude Code, Codex, DeepSeek(DSH) 등 20여 종의 로컬 코딩 에이전트를 Unity·Unreal 스타일의 풀스택 AI 게임 개발 스튜디오로 전환해 주는 오픈소스 슈퍼 게임 에이전트입니다. Three.js 및 내장 플레이 가능한 게임 템플릿을 리믹스·리스타일링하고 자동 테스트한 뒤, WeChat·Douyin·TikTok·Telegram·itch.io 등 다양한 플랫폼용 3D 및 9:16 미니게임으로 즉시 빌드하고 배포할 수 있습니다.",
    key_features: [
      "Claude Code·Codex·DeepSeek 등 22개 이상 로컬 코딩 에이전트 연동 풀스택 게임 제작 파이프라인",
      "25개 이상 내장 플레이 가능 템플릿 및 100+ 바이럴 게임 리믹스·리스타일링 지원",
      "Three.js 기반 3D·픽셀·애니메·9:16 미니게임 빌드 및 Telegram·itch.io·WeChat 등 멀티 플랫폼 배포"
    ],
    use_case: "코딩 에이전트와 MCP 환경을 활용해 3D 웹 게임이나 숏폼 미니게임을 빠르게 프로토타이핑·리믹스하고 배포하고 싶을 때",
    tags: ["game-agent", "mcp", "claude-code", "threejs", "mini-games"]
  },
  "DeadInternetStudios/100x-engineer-skill": {
    category: "skill",
    title_ko: "100x-engineer-skill — 프롬프트를 정형 검증(Formal Verification) 기반 프로덕션 코드로 변환하는 엔지니어링 스킬",
    catchphrase: "전직 Cursor 엔지니어가 설계한 정형 검증 기반의 고신뢰 에이전트 코딩 스킬",
    summary_ko: "전직 Cursor 엔지니어가 월 1,000건 이상의 프로덕션 PR을 롤백률 2% 미만으로 배포하기 위해 구축한 정형 검증(Formal Verification) 중심 에이전트 스킬입니다. '거의 동작하는(almost works)' 수준의 AI 생성 코드 한계를 극복하기 위해 명세 검증, 불변식 체크, 엄격한 테스트 게이트를 에이전트 워크플로우에 강제하여 Claude Code·Codex·Cursor에서 즉시 투입 가능한 프로덕션 코드를 도출합니다.",
    key_features: [
      "자연어 프롬프트를 정형 검증(Formal Verification)과 엄격한 계약 기반 프로덕션 코드로 변환",
      "Claude Code·Codex·Cursor 등 주요 AI 코딩 에이전트 환경에 즉시 적용 가능한 범용 스킬 규격",
      "롤백률 2% 미만 달성을 목표로 설계된 자동 검증 루프 및 CI/CD 품질 게이트 통합"
    ],
    use_case: "에이전트가 작성한 코드의 '거의 동작하는' 버그를 줄이고 정형 검증을 거친 프로덕션 수준의 PR을 안전하게 생성하고 싶을 때",
    tags: ["agent-skills", "formal-verification", "claude-code", "cursor", "production-code"]
  },
  "pierridotite/mobile-agent-testers": {
    category: "agent",
    title_ko: "mobile-agent-testers — GitHub 무료 러너에서 20개 모바일 에뮬레이터를 병렬 탐색 테스트하는 AI QA 에이전트",
    catchphrase: "iOS 시뮬레이터와 Android 에뮬레이터 20대를 병렬 구동해 깨진 플로우·번역·레이아웃·접근성 버그를 자동 탐지",
    summary_ko: "GitHub Actions 무료 러너 환경에서 Claude Code 에이전트 20개가 서로 다른 iOS 시뮬레이터와 Android 에뮬레이터를 병렬로 조작하며 모바일 앱을 탐색적으로 테스트하는 오픈소스 QA 자동화 플러그인입니다. 사전에 짠 깨지기 쉬운 UI 테스트 스크립트 없이도 React Native·Expo·Flutter·네이티브 앱의 깨진 화면 흐름, 번역 누락, 레이아웃 붕괴 및 접근성(a11y) 결함을 자동으로 찾아 리포트합니다.",
    key_features: [
      "GitHub Actions 무료 러너 기반 최대 20개 iOS/Android 디바이스 환경 병렬 AI 탐색 테스트",
      "깨진 사용자 플로우, 다국어 번역 오류, UI 레이아웃 깨짐 및 접근성 결함 자동 탐지",
      "React Native·Expo·Flutter·네이티브 iOS/Android 앱을 지원하는 Claude Code 플러그인 및 대시보드 리포트"
    ],
    use_case: "수동 모바일 QA나 깨지기 쉬운 E2E 스크립트 없이 다양한 화면 크기와 OS에서 앱의 UX·번역·접근성 결함을 자동 점검할 때",
    tags: ["mobile-testing", "claude-code-plugin", "ios-simulator", "android-emulator", "qa-automation"]
  },
  "fengyiqicoder/awesome-fable-5.2": {
    category: "skill",
    title_ko: "awesome-fable-5.2 — Claude Fable 5.2로 만든 라이브 게임·3D 월드·웹앱 276선 큐레이션 디렉토리",
    catchphrase: "직접 열어 플레이할 수 있는 276개 라이브 작품과 163개 영상 데모를 GIF 미리보기·프롬프트와 함께 매일 갱신",
    summary_ko: "Claude Fable 5.2로 제작된 웹 게임, Three.js 3D 월드, 인터랙티브 웹 도구, 소스 포함 애니메이션 등 실제로 열어 플레이할 수 있는 276개의 라이브 작품과 163개의 영상 데모를 체계적으로 모은 오픈소스 디렉토리입니다. 모든 작품마다 GIF 미리보기, 원작자 크레딧, 프롬프트 링크를 제공하며 매일 링크 유효성을 자동 검증해 관리합니다. 전용 웹 검색 사이트와 10개 국어 README를 함께 지원해 바이브 코딩과 크리에이티브 코딩 레퍼런스로 활용하기 좋습니다.",
    key_features: [
      "직접 실행 가능한 276개 라이브 작품(게임·3D 씬·웹앱·애니메이션)과 163개 비디오 데모 수록",
      "모든 항목에 GIF 미리보기·원작자 크레딧·재현 프롬프트 연결 및 일일 링크 상태 자동 점검",
      "검색 가능한 웹 디렉토리(fablelist.000ooo.ooo)와 한국어 포함 10개 국어 다국어 문서 제공"
    ],
    use_case: "Claude Fable 5.2의 웹 게임·3D·인터랙티브 프론트엔드 제작 역량과 실전 프롬프트 레퍼런스를 한눈에 탐색할 때",
    tags: ["awesome-list", "claude-fable", "vibe-coding", "threejs", "browser-games"]
  },
  "sybil-solutions/skill-distill": {
    category: "skill",
    title_ko: "skill-distill — 프론티어 에이전트 세션을 오픈웨이트 모델용 재현 스킬로 증류하는 오퍼레이터 스킬",
    catchphrase: "Claude Code·Codex 세션을 분석해 오픈 모델 하네스가 3회 반복 검증으로 동일 품질을 재현하도록 스킬을 자동 정제",
    summary_ko: "Claude Code나 Codex 같은 프론티어 교사(Teacher) 모델이 성공적으로 마친 작업 세션을 분석해, DeepSeek-V4.1-Flash 등 오픈웨이트 학생(Student) 모델과 하네스(omp·pi·Codex·opencode)가 동일한 과제를 재현할 수 있는 스킬로 증류하는 도구입니다. 교사 에이전트가 tmux 격리 환경에서 학생을 버전당 3회씩 실행하고 레퍼런스 결과물과 대조해 실패 지점을 찾아 스킬을 반복 수정합니다. 완성된 정답을 복사하지 않고 단계·함정·검증 규칙만 담아내어 재사용 가능한 스킬과 실행 원장을 산출합니다.",
    key_features: [
      "Claude Code·Codex 세션 로그에서 시스템 프롬프트를 제외한 순수 작업 레퍼런스 자동 추출",
      "tmux 기반 클린 스타트 격리 실행 및 버전당 3회 트라이얼 비교·자동 스킬 수정 루프",
      "omp·pi·Codex·Claude Code·opencode 학생 하네스 어댑터와 웹 앱 스크린샷 검증 스크립트 내장"
    ],
    use_case: "프론티어 모델로 성공한 고난도 코딩·웹 작업 워크플로우를 비용 효율적인 로컬 오픈 모델용 스킬로 이식할 때",
    tags: ["skill-distillation", "claude-code", "codex", "open-weight", "agent-skills"]
  },
  "microsoft/FreeHand": {
    category: "harness",
    title_ko: "FreeHand — 모델에 의사결정과 컨텍스트 제어권을 위임하는 Microsoft 미니멀 에이전트 하네스",
    catchphrase: "약 200단어 런타임 명세와 단일 bash 도구만으로 5개 벤치마크 최고 점수·최저 비용·최고 속도를 기록한 AgentOpt 하네스",
    summary_ko: "Microsoft의 AgentOpt 시리즈에서 공개한 프론티어 모델 전용 오픈소스 에이전트 하네스입니다. 복잡한 고정 워크플로우나 다수 툴 스키마 대신 약 200단어 분량의 런타임 설명, 단일 bash 도구, 그리고 모델 스스로 컨텍스트를 관리할 수 있는 제어권만 부여합니다. GPT-6-astra 및 Claude Opus 5.5 등 3개 모델군과 5개 벤치마크에서 Codex·Claude Code·Gemini CLI·OpenCode·Pi·DeepSeek Harness 대비 가장 높은 평균 점수(63.2%)와 최저 작업당 비용($3.23), 가장 빠른 처리 속도를 달성했습니다.",
    key_features: [
      "약 200단어 런타임 명세, 단일 bash 도구, 자율 컨텍스트 제어만으로 구성된 초경량 프론티어 에이전트 하네스",
      "3개 모델군·5개 벤치마크에서 주요 상용·오픈소스 하네스 대비 최고 평균 점수 및 최저 비용·최단 실행 시간 검증",
      "PyPI 패키지(freehand-ai), CLI, 웹 인터페이스, macOS/Linux 데스크톱 빌드 및 멀티 게이트웨이 지원"
    ],
    use_case: "프론티어 모델의 추론 능력을 과도한 하네스 제약 없이 최대치로 끌어내어 고난도 자율 코딩·연구 작업을 저비용으로 실행할 때",
    tags: ["agent-harness", "microsoft", "agentopt", "bash-agent", "frontier-models"]
  },
  "clipy-recorder/clipy": {
    category: "harness",
    title_ko: "Clipy — AI 코딩 에이전트에게 화면과 영상을 직접 보여주는 오픈소스 AI 네이티브 스크린 레코더",
    catchphrase: "Claude Code·Codex·Cursor 에이전트가 버그 녹화 영상과 화면을 직접 시청하고 분석하도록 연결하는 오픈소스 도구",
    summary_ko: "Claude Code, Codex, Cursor 같은 AI 코딩 에이전트에게 화면과 동영상을 직접 읽고 분석할 수 있는 '눈'을 달아주는 오픈소스 AI 네이티브 스크린 레코더입니다. 크롬 확장 프로그램이나 로컬 CLI(@clipy/cli)로 버그 재현 화면을 녹화해 링크나 AREC 포맷으로 전달하면, Claude Code 마켓플레이스 플러그인(watch@clipy)을 통해 에이전트가 영상을 해석하고 즉시 원인을 파악해 수정할 수 있습니다. 팀원 간 버그 리포트 공유와 에이전트 기반 UI 디버깅을 30초 만에 연결하는 실전 워크플로우를 제공합니다.",
    key_features: [
      "Claude Code(`/plugin install watch@clipy`)·Codex·Cursor에 영상 시청·화면 인지 기능을 즉시 부여하는 AI 네이티브 플러그인",
      "브라우저 Chrome 확장 프로그램, 로컬 CLI(@clipy/cli), iOS/Android 앱 및 개방형 AREC 녹화 포맷 지원",
      "버그 재현 영상 녹화 링크를 에이전트와 팀에 바로 공유해 시각적 UI 결함 분석과 코드 수정 자동화"
    ],
    use_case: "말로 설명하기 어려운 UI 버그나 애니메이션 깨짐을 화면 녹화로 캡처해 Claude Code·Cursor 에이전트에게 직접 보여주고 수정시킬 때",
    tags: ["screen-recorder", "claude-code-plugin", "mcp", "visual-debugging", "arec"]
  },
  "openartifactsai/open-artifacts": {
    category: "mcp",
    title_ko: "Open Artifacts — 모든 코딩 에이전트가 편집·코멘트 가능한 라이브 아티팩트를 생성하는 로컬 워크스페이스",
    catchphrase: "구 baoyu-design의 진화판으로 슬라이드·디자인·화이트보드·시트·대시보드·모션 9종을 로컬에서 편집하고 에이전트와 협업",
    summary_ko: "기존 baoyu-design에서 발전한 오픈소스·에이전트 중립 로컬 아티팩트 플랫폼입니다. Claude Code, Codex, Cursor, Copilot 등 어떤 코딩 에이전트든 일반 파일 폴더만 작성하면 로컬 데몬이 이를 슬라이드, UI 디자인 캔버스, 디자인 시스템, 화이트보드, 스프레드시트, 데이터 대시보드, 문서, 모션 필름, 웹 페이지 등 9종의 인터랙티브 에디터로 열어줍니다. 사용자가 직접 텍스트를 고치고 스티커 메모나 핀 코멘트를 남긴 뒤 'Send to agent'를 누르면 해당 피드백이 원래 에이전트 세션으로 즉시 되돌아가 양방향 반복 편집이 가능합니다.",
    key_features: [
      "슬라이드·UI 디자인·디자인 시스템·화이트보드·시트·대시보드·문서·모션·웹페이지 9종 라이브 에디터 및 PDF/PPTX/XLSX/MP4 내보내기",
      "단일 로컬 데몬, `/open-artifacts` 범용 스킬, MCP 도구 및 Node SDK(`@openartifactsai/harness-kit`)·stdio 브리지 제공",
      "계정·업로드 없이 100% 로컬에서 구동되며 화면 코멘트를 원 세션으로 되보내는 'Send to agent' 양방향 협업 루프"
    ],
    use_case: "코딩 에이전트에게 단순 마크다운이나 코드가 아니라 직접 편집·피드백·내보내기가 가능한 슬라이드·디자인·대시보드 산출물을 만들게 할 때",
    tags: ["artifacts", "mcp", "claude-code", "local-first", "collaborative-editor"]
  },
  "BigPizzaV3/ClaudeMom": {
    category: "skill",
    title_ko: "ClaudeMom — 공식 계정 없이 자체 API Key로 Claude Desktop 전체 기능을 해금하는 로컬 프록시 런처",
    catchphrase: "원본 앱 변조 없이 로컬 인증 프록시로 Claude Desktop의 Chat·Code·Cowork·컴퓨터 제어·오프라인 음성을 API Key와 연결",
    summary_ko: "Claude 공식 구독 계정 없이 사용자가 보유한 Anthropic Messages 또는 OpenAI Responses 호환 API Key와 커스텀 Base URL을 Claude Desktop의 '로그인 모드'로 연결해 주는 오픈소스 데스크톱 도구입니다. 원본 Claude Desktop 앱을 수정하지 않고 로컬 호환 프록시와 로컬 신뢰 인증서만으로 Chat·Code·Cowork 탭, 컴퓨터 제어, 백그라운드 모드, 로컬 오프라인 음성 입력(SenseVoice)을 모두 사용할 수 있게 합니다. cc-switch 공급자 원클릭 가져오기와 CLI 세션(`~/.claude`) 공유를 지원해 서드파티 API 환경에서도 공식 데스크톱 UX를 그대로 활용할 수 있습니다.",
    key_features: [
      "원본 Claude Desktop 앱 무변조·자동 업데이트 유지 상태에서 로컬 프록시로 로그인 모드 전 기능(Chat·Code·Cowork) 활성화",
      "Anthropic Messages·OpenAI Responses 다중 업스트림 전환 및 cc-switch·Magpie 로컬 게이트웨이 원클릭 임포트",
      "SenseVoice 기반 오프라인 로컬 음성 입력, macOS 백그라운드/컴퓨터 제어 옵션 및 `~/.claude` CLI 세션 공유 지원"
    ],
    use_case: "공식 구독 계정 대신 커스텀 API Key나 사내/로컬 게이트웨이를 사용하면서 Claude Desktop의 전체 네이티브 기능과 CLI 세션 연동을 쓰고 싶을 때",
    tags: ["claude-desktop", "api-proxy", "claude-code", "cowork", "local-gateway"]
  },
  "erkamyaman/unslop-anything": {
    category: "agent",
    title_ko: "unslop-anything — AI가 만든 티 나는 UI 슬롭을 탐지하고 네이티브 품질로 자동 개선하는 코딩 에이전트 스킬",
    catchphrase: "보라색 그라데이션·획일적 카드·빈 오류 상태 같은 AI 생성 UI 특유의 어색함을 진단해 브랜드 맞춤 화면으로 리팩토링",
    summary_ko: "Claude Code, Codex, Cursor, OpenCode, Gemini CLI, GitHub Copilot에서 바로 실행(`npx unslop-anything`)하여 모바일 앱·웹 앱·웹사이트의 전형적인 AI 생성 티(슬롭)를 탐지하고 수정해 주는 오픈소스 디자인·UX 개선 스킬입니다. 보라색 그라데이션과 반짝이 아이콘뿐 아니라 흰 카드·회색 테두리·파란 포인트·가짜 KPI 행 같은 최신 모델의 획일적 기본 레이아웃, 누락된 오류 상태와 죽은 버튼까지 자동 진단해 실제 사용자 중심 화면으로 고칩니다. Material 3, iOS HIG, 모노크롬, 에디토리얼 스타일 프리셋을 지원하며 기존 브랜드 컬러는 유지한 채 네이티브 완성도를 끌어올립니다.",
    key_features: [
      "Claude Code·Codex·Cursor·Gemini CLI·Copilot 호환 `/unslop-anything` 단일 명령으로 UI 슬롭 자동 진단 및 코드 수정",
      "획일적 AI 기본 카드 레이아웃·불필요한 배너·미처리 로딩/오류 상태·비네이티브 모바일 패턴 정밀 탐지",
      "브랜드 컬러를 유지하면서 Material 3·iOS Native·Monochrome·Editorial 등 원하는 디자인 언어로 즉시 리스타일링"
    ],
    use_case: "바이브 코딩으로 만든 웹·모바일 앱이 'AI가 대충 만든 템플릿'처럼 보일 때 에이전트에게 실제 제품 수준의 UI/UX로 다듬게 하고 싶을 때",
    tags: ["ui-polish", "agent-skills", "claude-code", "design-review", "frontend"]
  },
  "EL4CTEO/rust-blender-mcp": {
    category: "mcp",
    title_ko: "rust-blender-mcp — Rust로 구현해 도구 호출을 20~30배 가속한 트랜잭션 기반 Blender MCP 서버",
    catchphrase: "모델링·재질·UV·애니메이션·렌더링 21종 타입 안전 도구와 최대 200건 일괄 배치 트랜잭션을 제공하는 Rust 기반 Blender MCP",
    summary_ko: "Rust와 PyO3로 구현해 기존 Python 기반 연동 대비 도구 호출 속도를 20~30배 끌어올린 Blender 4.2+ 전용 MCP 서버입니다. 모델링, 머티리얼, UV 언래핑, 베이킹, 애니메이션, 렌더링, 익스포트까지 21종의 타입 안전(Typed) 도구를 제공해 LLM이 매번 불안정한 Blender Python 스크립트를 직접 짜지 않아도 정밀하게 3D 씬을 제어할 수 있습니다. 모든 변경을 단일 실행 취소(Undo) 단위의 트랜잭션으로 묶고 `batch` 호출로 최대 200개 작업을 한 번의 왕복으로 원자적 처리해 AI 기반 3D 제작 워크플로우의 속도와 안정성을 크게 높입니다.",
    key_features: [
      "Rust + PyO3 네이티브 브리지로 기존 대비 20~30배 빠른 Blender 4.2+ MCP 도구 호출 속도 구현",
      "모델링·머티리얼·UV·베이킹·애니메이션·렌더링·내보내기 21종 타입 안전 도구로 Python 코드 작성 최소화",
      "최대 200개 도구 호출을 단일 왕복으로 원자적 실행하는 `batch` 모드 및 변경 전후 트랜잭션·단일 Undo 지원"
    ],
    use_case: "Claude Code나 AI 에이전트로 Blender 3D 모델링·머티리얼·렌더링 작업을 빠르고 안전하게 자동화하고 싶을 때",
    tags: ["blender", "mcp-server", "rust", "3d-modeling", "gamedev"]
  },
  "danielwh2/sprite-stacking": {
    category: "skill",
    title_ko: "sprite-stacking — 4방향 픽셀 아트 시트를 회전 가능한 가짜 3D 스프라이트로 변환하는 에이전트 스킬",
    catchphrase: "상·측·전·후 4방향 픽셀 아트 시트를 복셀 슬라이스로 자동 조각해 360도 회전 가능한 2.5D 게임 에셋으로 생성",
    summary_ko: "Claude Code, Codex, Cursor, OpenCode, Gemini CLI, Pi 등 주요 코딩 에이전트에서 동작하는 게임 개발용 픽셀 아트 2.5D(Sprite Stacking) 생성 스킬입니다. 상단·측면·정면·후면 4방향 정사영 픽셀 아트 시트를 입력하면 Python 3와 Pillow·NumPy 파이프라인을 통해 레이어별 슬라이스를 자동 조각하고, 360도 회전 턴테이블과 Godot 등 게임 엔진에 바로 쓸 수 있는 회전형 스프라이트 에셋을 만들어 줍니다. 별도 이미지 생성 모델이 없는 환경에서도 에이전트가 짧은 Python 스크립트로 4방향 시트를 직접 그려 파이프라인을 끝까지 완주할 수 있습니다.",
    key_features: [
      "상·측·전·후 4방향 정사영 픽셀 아트를 슬라이스 레이어로 변환해 회전 가능한 가짜 3D 스프라이트 자동 생성",
      "`npx skills add danielwh2/sprite-stacking`으로 Claude Code·Codex·Cursor·Gemini CLI·OpenCode·Pi 즉시 설치",
      "Python 3 + Pillow + NumPy 기반 경량 파이프라인으로 이미지 생성기 없이도 에이전트가 직접 4방향 시트 생성 지원"
    ],
    use_case: "인디 2.5D 픽셀 아트 게임이나 Godot 프로젝트에 360도 회전 가능한 차량·나무·캐릭터 스프라이트 에셋을 빠르게 제작할 때",
    tags: ["sprite-stacking", "agent-skills", "pixel-art", "gamedev", "claude-code"]
  },
  "Tasihi89/vibe-learning": {
    category: "skill",
    title_ko: "Vibe Learning — Claude Code가 개념을 단계별 화이트보드 도해로 그려주며 가르치는 로컬 학습 앱",
    catchphrase: "질문 한 줄만 입력하면 Mac 로컬에서 Claude Code가 개념의 구조와 인과관계를 한 장씩 도해로 그려 설명하고 복습까지 검증",
    summary_ko: "사용자의 Mac 로컬 환경과 기존 Claude Code 세션을 그대로 활용해, 궁금한 개념을 한 줄로 질문하면 AI가 설명과 동시에 핵심 구조·연결 관계·원리를 단계별 화이트보드 도해로 그려주는 인터랙티브 학습 스킬입니다. 순서나 인과가 있는 주제는 페이지 단위로 변화를 하나씩 펼쳐 보이며, 이해되지 않는 구간을 직접 선택해 꼬리 질문 메모를 달고 전체 페이지로 확장할 수 있습니다. 또한 학습자가 자기 언어로 개념을 되풀이해 설명(파인만 복습)하면 AI가 이를 도식으로 그려 정답 구조와 비교·교정하고 나만의 사고 모델 라이브러리로 축적해 줍니다.",
    key_features: [
      "질문마다 용어와 쉬운 설명을 결합한 단계별 인터랙티브 화이트보드 도해를 자동 생성해 직관적 이해 지원",
      "이해가 안 되는 구간을 선택해 메모 형태로 꼬리 질문을 이어가고 전체 학습 경로 맵과 컬러 마킹으로 기록 유지",
      "사용자 설명을 도식으로 시각화해 오류를 짚어주는 복습(Retelling) 모드와 Mac 로컬 `~/.claude/skills/vibe-learning` 완전 오프라인 기록 보관"
    ],
    use_case: "복잡한 컴퓨터공학·아키텍처·기술 개념을 텍스트 요약 대신 단계별 그림 설명과 파인만 복습 루프로 깊이 있게 익히고 싶을 때",
    tags: ["vibe-learning", "claude-code", "visual-learning", "agent-skills", "macos"]
  },
  "erkamyaman/safe-anything": {
    category: "mcp",
    title_ko: "safe-anything — 코드와 AI 에이전트 설정의 보안 취약점을 한 번에 감사하는 Rust 기반 통합 보안 스캐너",
    catchphrase: "110개 보안 규칙·9개 언어·15종 락파일과 AI 에이전트 설정까지 단일 명령으로 점검하는 100% Rust MCP·플러그인 스캐너",
    summary_ko: "100% Rust로 작성되어 macOS·Linux·Windows 네이티브 바이너리로 동작하는 코드 및 AI 에이전트 보안 리뷰어입니다. 110개의 정적 분석(SAST) 규칙, 9개 프로그래밍 언어, 15종 패키지 락파일 포맷(OSV 취약점 매칭)을 지원해 XSS·SQL 인젝션·하드코딩 시크릿 유출·위험한 모바일/클라우드 설정뿐 아니라 코드를 작성하는 AI 에이전트 자체의 위험 설정까지 한 번에 탐지합니다. 탐지된 모든 이슈에 정확한 코드 줄 번호, 취약 원인, 구체적 수정 가이드를 함께 제시하며 MCP 서버·Claude Code 플러그인·CLI·GitHub Action 형태로 개발 파이프라인에 즉시 연동할 수 있습니다.",
    key_features: [
      "110개 보안 규칙·9개 언어·15종 락파일(OSV) 분석으로 XSS·SQLi·시크릿 유출·클라우드/모바일 설정 취약점 일괄 탐지",
      "일반 애플리케이션 코드뿐 아니라 Claude Code·Cursor·Codex 등 AI 코딩 에이전트 구성의 보안 허점까지 함께 감사",
      "100% Rust 단일 네이티브 바이너리로 MCP 서버, Claude Code 플러그인, 로컬 CLI, GitHub Action 전 환경 지원"
    ],
    use_case: "바이브 코딩이나 AI 에이전트가 작성한 코드와 에이전트 설정 파일의 보안 취약점·시크릿 유출을 배포 전 자동으로 감사하고 수정할 때",
    tags: ["security-scanner", "sast", "mcp", "claude-code-plugin", "rust"]
  },
  "Moh4696/cinematic-skill": {
    category: "skill",
    title_ko: "Cinematic Skill — 코딩 에이전트가 Python Skia 코드만으로 내레이션 다큐멘터리 영상을 제작하는 스킬",
    catchphrase: "생성형 비디오 없이 대본·음성 내레이션·퍼블릭 도메인 이미지·Skia 모션 그래픽·효과음·자막을 코드로 결정론적 렌더링",
    summary_ko: "Claude Code, Codex, Cursor, Gemini CLI, OpenCode 등 코딩 에이전트가 생성형 비디오 모델 없이 오직 코드(Python + Skia)만으로 내레이션이 포함된 시네마틱 다큐멘터리·해설 영상을 제작할 수 있게 하는 에이전트 스킬입니다. 에이전트에 주제를 요청하면 대본 작성, 음성 내레이션 생성, 라이선스가 확인된 퍼블릭 도메인 사진 탐색, 단일 연속 카메라 무브먼트와 하이라이터·숫자 카운터·스탬프 애니메이션을 화자의 정확한 단어 타이밍에 맞춰 동기화합니다. 모든 프레임이 코드로 결정론적 렌더링되므로 재현성이 100% 보장되고, 내레이션만 교체해도 전체 영상 타이밍이 자동으로 재조정되어 수정 비용이 매우 낮습니다.",
    key_features: [
      "생성형 비디오 모델 대신 Python + Skia 기반 코드 렌더링으로 매번 동일한 결정론적 모션 그래픽·다큐멘터리 영상 출력",
      "대본·음성 내레이션·퍼블릭 도메인 사진·효과음·배경음악·자막을 내레이터 단어 타이밍에 정밀 동기화",
      "Claude Code·Codex·Cursor·Gemini CLI·OpenCode 호환 및 음성 교체 시 전체 씬 타이밍 자동 재계산 지원"
    ],
    use_case: "기술 해설 영상이나 역사·제품 스토리텔링 다큐멘터리를 생성형 영상의 일관성 깨짐 없이 코드 기반으로 정밀 제작하고 싶을 때",
    tags: ["motion-graphics", "skia", "agent-skills", "explainer-video", "claude-code"]
  },
  "Aaryan1524/Visualize": {
    category: "skill",
    title_ko: "Visualize — 한 줄 프롬프트를 검증된 3D 단면도·알고리즘 인터랙티브 음성 해설로 변환하는 에이전트 스킬",
    catchphrase: "실행 가능한 시뮬레이션 모델과 헤드리스 Chrome 검증·독립 리뷰어 2인의 교차 검증을 거친 WebGL 3D·촉각형 인터랙티브 해설 생성",
    summary_ko: "Claude Code, Codex, Antigravity에서 Agent Skills 개방 표준으로 동작하는 인터랙티브 시각화·학습 콘텐츠 생성 스킬입니다. 물리 기계나 장치는 볼류메트릭 WebGL 3D CAD 단면도로, 알고리즘과 시스템 원리는 디터 람스(Braun/Rams) 스타일의 촉각형 인터랙티브 계기판으로 구현하며, 음성 해설과 독자의 예측·실습 단계까지 하나의 완결된 웹 경험으로 엮어냅니다. 특히 단순 시각화에 그치지 않고 실제 구동되는 시뮬레이션 모델과 수치를 대조한 뒤, 헤드리스 Chrome 렌더링 점검과 컨텍스트가 분리된 2명의 독립 리뷰어 승인을 거쳐 사실적 신뢰성을 확보합니다.",
    key_features: [
      "물리 기계·장치용 WebGL 3D 단면도와 알고리즘·시스템용 인터랙티브 시뮬레이션 UI를 한 줄 요청으로 자동 생성",
      "실제 동작하는 시뮬레이션 모델 기반 수치 대조, 헤드리스 Chrome 시각 검증 및 독립 리뷰어 2인 교차 승인 게이트 내장",
      "음성 내레이션(TTS)과 독자 예측·연습 단계를 통합한 Explorable Explanation 생성 및 Claude Code·Codex·Antigravity 지원"
    ],
    use_case: "복잡한 알고리즘, 시스템 동작 원리, 기계 구조를 음성 해설과 직접 조작 가능한 검증된 3D·인터랙티브 웹 교보재로 제작할 때",
    tags: ["visualization", "threejs", "agent-skills", "interactive-learning", "claude-code"]
  },
  "mankidev/antialgorithm": {
    category: "skill",
    title_ko: "antialgorithm — LLM이 가장 뻔하고 평균적인 첫 답안을 내놓지 않도록 창의성을 끌어올리는 에이전트 스킬",
    catchphrase: "네이밍·아이디어·로고·포스터·UI 디자인에서 모델의 평균 회귀(종형 곡선 중앙)를 깨고 독창적인 아웃라이어 결과를 유도",
    summary_ko: "LLM이 네이밍, 브랜드 아이디어, 로고(SVG), 포스터, UI 디자인 같은 창작 작업에서 습관적으로 내놓는 가장 무난하고 평균적인 첫 번째 선택을 벗어나게 만드는 Claude Code·Codex 전용 에이전트 스킬입니다. 모델의 확률 분포 중앙(뻔한 클리셰) 대신 꼬리 영역의 독창적 컨셉을 탐색하도록 구조화된 발산·비판 프롬프트 워크플로우를 적용합니다. 한국어를 포함한 10개 언어 공식 문서를 제공하며 MIT 라이선스 플러그인으로 즉시 설치해 디자인·카피·브랜딩 작업의 차별화 품질을 크게 높일 수 있습니다.",
    key_features: [
      "네이밍·아이디어·SVG 로고·포스터·UI 디자인에서 LLM의 뻔한 평균 회귀(AI 클리셰)를 체계적으로 회피",
      "Claude Code 플러그인 및 Codex 에이전트 스킬 규격으로 설치 즉시 창작·디자인 파이프라인에 적용",
      "한국어 포함 10개 언어 가이드와 포스터·디자인 전후 비교 레퍼런스를 제공하는 오픈소스(MIT) 프로젝트"
    ],
    use_case: "AI에게 브랜드 이름·로고·포스터·UI 시안을 맡길 때 매번 똑같은 클리셰 대신 개성 있고 차별화된 결과물을 얻고 싶을 때",
    tags: ["creativity", "ui-design", "agent-skills", "claude-code", "naming"]
  },
  "sherwinvishesh/clara": {
    category: "mcp",
    title_ko: "Clara — 코딩 에이전트와 협업하는 개발팀을 위한 리포지토리 내장 Markdown·MCP 프로젝트 관리 도구",
    catchphrase: "서버·DB 없이 리포 안 마크다운 보드와 Git Worktree·MCP로 사람과 코딩 에이전트가 함께 티켓을 처리하고 위키를 축적",
    summary_ko: "코딩 에이전트와 함께 일하는 소프트웨어 팀을 위해 설계된 로컬 퍼스트(Repo-native) 프로젝트 관리 및 지식 위키 시스템입니다. 별도의 외부 서버·데이터베이스·계정 없이 Git 리포지토리 내 마크다운 파일 폴더가 곧 칸반 보드가 되며, 사람은 CLI와 웹 보드로, Claude Code·Codex 등 코딩 에이전트는 MCP 프로토콜로 동일한 보드에 접근해 티켓을 할당받고 독립된 Git Worktree에서 구현 후 리뷰를 요청합니다. 보드 주변에는 티켓·문서·코드 파일과 연동되는 프로젝트 위키(Second Brain)가 함께 유지되어 AI 생성 코드의 가드레일과 팀 맥락을 보존합니다.",
    key_features: [
      "외부 DB·계정 없이 Git 리포지토리 내 Markdown 폴더로 동작하는 서버리스 칸반 보드(CLI + 웹 UI + MCP)",
      "코딩 에이전트가 MCP로 티켓을 직접 클레임하고 독립 Git Worktree에서 개발 후 리뷰에 넘기는 자동화 루프",
      "모든 티켓·설계 문서·소스 코드와 상호 연결되어 에이전트가 지속 관리하는 프로젝트 세컨드 브레인 위키 내장"
    ],
    use_case: "Jira 같은 외부 도구 대신 코드 저장소 안에서 사람과 여러 AI 코딩 에이전트가 티켓·Worktree·위키를 통합 관리하고 싶을 때",
    tags: ["project-management", "mcp", "git-worktree", "kanban", "claude-code"]
  },
  "boringmarketer/boring-marketing-skills": {
    category: "skill",
    title_ko: "Boring Marketing Skills — 리서치·포지셔닝·SEO·카피·광고·이메일을 다루는 32종 무료 마케팅 에이전트 스킬팩",
    catchphrase: "유료 SaaS 없이 실전 캠페인 기반으로 설계된 32개 마케팅 스킬과 로컬 비즈니스 전용 팩을 Claude Code·Codex·Cursor에 통합",
    summary_ko: "실제 마케팅 캠페인 경험을 토대로 시장 리서치, 포지셔닝, 세일즈 카피, 랜딩 페이지, SEO, AI 검색 최적화, 광고, 이메일, 콘텐츠 전략까지 32종의 마케팅 워크플로우를 에이전트 스킬로 패키징한 오픈소스(MIT) 모음집입니다. 모든 스킬이 유료 마케팅 도구 없이 독립 실행되도록 설계되었으며, 지역 소상공인·오프라인 사업장을 위한 로컬 SEO·비즈니스 특화 팩도 포함합니다. `npx skills add` 또는 Claude Code 플러그인 마켓플레이스로 설치해 코딩 에이전트를 마케팅 전략·실행 조직으로 확장할 수 있습니다.",
    key_features: [
      "리서치·포지셔닝·카피라이팅·랜딩페이지·SEO·AI 검색·광고·이메일 전 영역을 포괄하는 32종 실전 스킬 제공",
      "지역 사업체 마케팅과 로컬 SEO에 특화된 심화 팩 포함 및 유료 서드파티 툴 의존성 배제",
      "`npx skills add` 및 Claude Code 플러그인 마켓플레이스로 Claude Code·Codex·Cursor 즉시 설치"
    ],
    use_case: "인디 해커·스타트업·마케터가 Claude Code나 Cursor 에이전트로 시장 조사부터 SEO·카피·캠페인 문서까지 일관되게 실행할 때",
    tags: ["marketing", "seo", "copywriting", "agent-skills", "claude-code"]
  },
  "scrolltide/ai-studio-skill": {
    category: "skill",
    title_ko: "Scrolltide AI Studio — 스크롤에 반응하는 패럴랙스·스크롤 필름 랜딩 페이지를 제작하는 Claude 스킬",
    catchphrase: "실제 배포된 Scrolltide 9종 소스를 기반으로 스크롤 인터랙션 웹을 구축하고 데스크톱·모바일 5개 지점 스크린샷으로 자동 검증",
    summary_ko: "정적인 섹션 나열형 랜딩 페이지 대신 스크롤에 따라 카메라가 이동하고 씬이 전환되거나 경로가 스스로 그려지는 고품질 스크롤리텔링 웹사이트를 제작하는 무료 Claude Code 스킬입니다. 추상적인 프롬프트 설명이 아니라 실제로 배포된 9종의 Scrolltide 완성 빌드 소스를 출발점으로 삼아, 프로젝트 브리프를 정리한 뒤 가장 알맞은 빌드를 로컬에 구동하고 브랜드 카피·팔레트·타이포그래피·미디어를 맞춤 적용합니다. 완성 후에는 데스크톱과 모바일 뷰포트의 스크롤 0%·25%·50%·75%·100% 체크포인트 스크린샷을 자동 촬영해 레이아웃 깨짐과 콘솔 오류를 검수합니다.",
    key_features: [
      "실제 프로덕션에 배포된 9종 Scrolltide 빌드 소스를 기반으로 패럴랙스·스크롤 필름·자체 드로잉 패스 구현",
      "브리프 확정 → 최적 베이스 빌드 구동 → 브랜드 팔레트·타이포·미디어 커스터마이징의 단계별 제작 플로우",
      "데스크톱·모바일 환경에서 스크롤 0/25/50/75/100% 구간 스크린샷 자동 캡처 및 오류 리포트 검증 내장"
    ],
    use_case: "일반적인 AI 템플릿 랜딩 페이지 대신 Lenis·패럴랙스·스크롤 애니메이션이 살아 있는 제품 런칭 페이지를 만들고 싶을 때",
    tags: ["scrollytelling", "parallax", "landing-page", "agent-skills", "claude-code"]
  },
  "kociden/sakurai-skill": {
    category: "skill",
    title_ko: "sakurai-skill — 사쿠라이 마사히로 게임 제작 강좌 257편 자막으로 정리한 게임 디자인·조작감 리뷰 에이전트 스킬",
    catchphrase: "히트스톱·점프·카메라·난이도·보상 설계 등 14장 게임 제작 원칙을 SKILL.md로 체계화해 AI 게임 기획과 손맛 개선에 활용",
    summary_ko: "유명 게임 디렉터 사쿠라이 마사히로의 유튜브 채널 '게임 만들기(桜井政博のゲーム作るには)' 전 본편 257개 영상 자막에서 핵심 게임 제작 원칙을 추출해 14개 챕터의 에이전트 스킬로 정리한 비공식 오픈소스 프로젝트입니다. 게임 기획, 난이도 곡선, 보상 구조, 튜토리얼 도입부뿐 아니라 히트스톱·점프 물리·카메라 워크·모션·이펙트·UI·사운드·파라미터 튜닝까지 실전 게임 감각(Game Feel) 점검 기준을 제공합니다. Claude Code에 '이 게임의 손맛을 리뷰해 줘'라고 요청하면 스킬의 원칙과 영상 번호 근거를 바탕으로 밋밋한 조작감을 구체적으로 진단하고 개선안을 제시합니다.",
    key_features: [
      "게임 제작 강좌 257편 전체 자막에서 추출한 14장 게임 디자인·조작감(Game Feel) 핵심 원칙과 레퍼런스 체계화",
      "히트스톱·점프·카메라·UI·사운드·난이도·팀 운영까지 기획부터 디버깅·폴리싱 단계 전반의 리뷰 절차 제공",
      "스킬만으로 기획·폴리싱한 Godot 4.6 원스크린 액션 게임 작례('하시키')와 적용 영상 번호 매핑 포함"
    ],
    use_case: "인디 게임이나 브라우저 2D/3D 게임을 개발할 때 AI 에이전트에게 조작감('손맛')·레벨 디자인·보상 루프를 체계적으로 리뷰받고 개선할 때",
    tags: ["game-design", "gamedev", "agent-skills", "claude-code", "game-feel"]
  },
  "Moh4696/inkworks-skill": {
    category: "skill",
    title_ko: "Inkworks — 공학 도면 스타일의 인터랙티브 3D 원리 해설 페이지를 제작하는 코딩 에이전트 스킬",
    catchphrase: "백색 제도판 위에서 엔진·기계·시스템을 직접 회전·조작하며 단계별 동작 원리를 탐색하는 Three.js 기반 3D 해설 웹 페이지 생성",
    summary_ko: "Claude Code, Codex, Cursor, Gemini CLI, OpenCode 등 코딩 에이전트가 기술·기계·시스템의 작동 원리를 공학 도면(Engineering Sheet) 미학의 인터랙티브 3D 웹 페이지로 제작하도록 돕는 오픈소스(MIT) 에이전트 스킬입니다. 단순한 정적 다이어그램이 아니라 사용자가 3D 카메라를 자유롭게 회전시키고 스로틀·슬라이더·차트를 직접 조작하며 엔진 행정 같은 물리적·논리적 동작을 실시간으로 관찰할 수 있는 Three.js 기반 체험형 교보재를 코드로 구축합니다. Cinematic Skill과 같은 제작자가 설계해 교육용·기술 블로그용 인터랙티브 해설 자료의 시각 완성도를 크게 끌어올립니다.",
    key_features: [
      "백색 제도판·공학 도면 미학의 인터랙티브 3D 'How it works' 원리 해설 페이지를 Three.js 코드로 자동 제작",
      "카메라 오빗 회전·스로틀/파라미터 실시간 조작·동기화된 차트 스크러빙으로 직관적 동작 원리 체험 지원",
      "Claude Code·Codex·Cursor·Gemini CLI·OpenCode 전 에이전트 호환 MIT 오픈소스 스킬"
    ],
    use_case: "기계·하드웨어·시스템 아키텍처의 내부 동작 원리를 사용자가 직접 만져보고 회전시킬 수 있는 공학 도면형 3D 해설 페이지로 만들 때",
    tags: ["threejs", "3d", "explainer", "agent-skills", "claude-code"]
  },
  "w01fb0ss/PiBot": {
    category: "agent",
    title_ko: "PiBot — 모바일 원격 승인과 샌드박스 정책 엔진을 갖춘 로컬 퍼스트 멀티 AI 에이전트 팀 플랫폼",
    catchphrase: "Claude Code·Codex·Cursor·Antigravity를 봇 팀으로 묶어 로컬 PC에서 실행하고 위험 단계는 스마트폰으로 종단간 암호화 승인",
    summary_ko: "pi 에이전트 커널 위에 구축된 오픈소스(Apache-2.0) 로컬 퍼스트 AI 에이전트 팀 데스크톱 앱(macOS·Windows·Linux)입니다. Claude Code, Codex, Cursor, OpenCode, Antigravity 같은 코딩 에이전트를 1:1 및 그룹 채팅 봇으로 합류시켜 컴퓨터 제어·브라우저 자동화·MCP 도구 작업을 협업하게 하며, 모든 명령은 샌드박스와 단일 정책 엔진을 거쳐 실행되고 macOS에서는 자동 체크포인트 롤백을 지원합니다. 특히 종단간 암호화된 Android 앱과 연동되어 외출 중에도 스마트폰으로 위험 작업을 검토·승인하고 완료 결과를 받아볼 수 있으며 텔레메트리 없이 Ollama 로컬 모델이나 자체 API 키로 운영됩니다.",
    key_features: [
      "Claude Code·Codex·Cursor·OpenCode·Antigravity를 멀티 에이전트 그룹 채팅 봇으로 통합해 로컬 PC 협업 실행",
      "샌드박스 실행·단일 정책 엔진·변경 내역 리뷰 및 macOS 자동 체크포인트 롤백으로 안전한 자율 작업 보장",
      "종단간 암호화(E2EE) Android 앱으로 외출 중에도 위험 명령 원격 승인 가능, 텔레메트리 제로 및 Ollama·MCP 지원"
    ],
    use_case: "여러 코딩 에이전트를 내 컴퓨터에서 팀처럼 돌리되 위험한 명령은 스마트폰에서 안전하게 승인하며 로컬 퍼스트로 운영하고 싶을 때",
    tags: ["multi-agent", "local-first", "computer-use", "claude-code", "mcp"]
  },
  "petergyang/video-explainer": {
    category: "skill",
    title_ko: "Video Explainer — 문서·코드베이스·URL을 모션·일러스트·3D 스타일의 1분 해설 영상으로 제작하는 에이전트 스킬",
    catchphrase: "지루한 정적 슬라이드 대신 키네틱 2D 모션·손그림 일러스트·Three.js 3D 플라이스루와 음성·자막 해설 영상을 자동 제작",
    summary_ko: "주제 한 줄이나 문서, 코드베이스, 웹 URL을 입력하면 Claude Code, Codex, Gemini 등 AI 에이전트가 내레이션 음성과 자막·웹 미디어까지 포함된 1분 내외의 해설 영상으로 완성해 주는 스킬입니다. AI가 기본으로 만들기 쉬운 지루한 정적 슬라이드 대신 고에너지 2D 키네틱 모션 그래픽(Motion), 손그림 일러스트(Illustrated), 스튜디오 조명·반사·블룸 효과를 입힌 원테이크 Three.js 3D 카메라 플라이스루(3D, 선택적 Blender 메시 연동) 3가지 비주얼 스타일을 지원합니다. 기술 개념 설명, 코드베이스 온보딩, 제품 데모 숏폼 영상 제작을 코딩 에이전트 한 번의 명령(`/video-explainer`)으로 자동화합니다.",
    key_features: [
      "주제·기술 문서·코드베이스·URL을 2D 키네틱 모션·손그림 일러스트·Three.js 3D 플라이스루 3종 스타일 해설 영상으로 변환",
      "커스텀 비주얼·웹 미디어·보이스오버 내레이션·동기화 자막까지 단일 `/video-explainer` 워크플로우로 일괄 생성",
      "Claude Code·Codex·Gemini·ChatGPT 등 주요 에이전트 호환 및 Blender 메시 선택 연동 지원"
    ],
    use_case: "코드베이스 구조나 기술 아키텍처, 제품 기능을 정적 발표 자료 대신 1분짜리 역동적인 모션·3D 해설 영상으로 빠르게 제작할 때",
    tags: ["explainer-video", "motion-graphics", "threejs", "agent-skills", "claude-code"]
  },
  "erkamyaman/sleepytoken": {
    category: "agent",
    title_ko: "sleepytoken — 수면 중 남는 AI 토큰으로 노트 속 아이디어를 자동 구현하는 야간 에이전트 CLI",
    catchphrase: "사용 한도가 초기화되기 전 남는 토큰을 소진해 노트·에이전트 세션 속 미완성 아이디어를 밤새 프로젝트로 완성",
    summary_ko: "사용하지 못하고 리셋되는 AI 구독 토큰을 야간에 자동 활용해 노트와 과거 에이전트 세션에 쌓인 아이디어를 실제 프로젝트로 구현해 주는 Rust 기반 크로스플랫폼(macOS·Linux·Windows) CLI 도구입니다. Claude Code, Codex, Gemini CLI, Grok 등 여러 코딩 에이전트를 연동해 아이디어를 스펙으로 정제한 뒤 작업을 분배하며, 특정 에이전트가 쿼터 한도에 도달하면 진행 상태를 보존한 채 다른 에이전트로 자연스럽게 인계합니다. 한도가 초기화되면 작업을 재개하고 아침에 완료된 결과 리포트와 리플레이 로그를 제공합니다.",
    key_features: [
      "노트와 기존 에이전트 세션에서 미착수 아이디어를 발굴해 야간 자율 구현 파이프라인 실행",
      "Claude Code·Codex·Gemini CLI·Grok 다중 에이전트 간 쿼터 한도 도달 시 상태 보존 자동 인계",
      "macOS·Linux·Windows 네이티브 Rust 바이너리 및 아침 결과 리포트·리플레이(replay) 지원"
    ],
    use_case: "매일 리셋되는 AI 코딩 구독 토큰을 낭비하지 않고 밤사이 사이드 프로젝트나 백로그 아이디어를 자동 프로토타이핑할 때",
    tags: ["overnight-agent", "token-utilization", "claude-code", "codex", "rust"]
  },
  "doorlessai/explainer-video": {
    category: "skill",
    title_ko: "Explainer Video — Three.js·Canvas 코드만으로 100+ 유튜브 해설 영상 스타일을 제작하는 스킬",
    catchphrase: "AI 비디오 API 비용 0원으로 Vox·Kurzgesagt·3Blue1Brown 등 132종 결정론적 1080p MP4 템플릿을 코드 렌더링",
    summary_ko: "생성형 비디오 모델의 텍스트 깨짐·숫자 환각과 높은 재시도 비용 없이, 순수 Three.js·WebGL·Canvas 코드만으로 1080p MP4 해설 영상을 로컬 렌더링하는 오픈소스(MIT) 에이전트 스킬입니다. Vox·Kurzgesagt·Fern·3Blue1Brown 등 인기 유튜브 채널에서 영감을 받은 100종 이상 스타일과 SaaS 3D 런칭·CLI 데모·쇼츠용 32종 등 총 132개 템플릿을 제공합니다. Claude Code, Codex, Google Antigravity, Cursor에서 프롬프트 한 줄로 스타일 선택부터 음성·자막·사운드·겹침 자동 QA가 포함된 완성 영상을 출력할 수 있습니다.",
    key_features: [
      "유튜브 인기 해설 채널 스타일 100+종 및 SaaS·CLI 데모·쇼츠용 32종 등 총 132개 코드 기반 템플릿",
      "Three.js·WebGL·Canvas 결정론적 렌더링으로 텍스트·차트 왜곡과 AI 비디오 API 과금 완전 제거",
      "Claude Code·Codex·Google Antigravity·Cursor 연동 및 음성·자막·레이아웃 겹침 자동 QA 지원"
    ],
    use_case: "AI 비디오 생성 비용이나 텍스트 깨짐 없이 유튜브 해설·SaaS 3D 런칭·기술 데모 영상을 코드로 정밀 제작할 때",
    tags: ["explainer-video", "threejs", "webgl", "agent-skills", "claude-code"]
  },
  "nexu-io/opentv": {
    category: "skill",
    title_ko: "OpenTV — 200+ 숏드라마·모션 코믹 템플릿과 로컬 코딩 에이전트를 연동한 오픈소스 AI 영상 스튜디오",
    catchphrase: "Higgsfield·LibTV의 오픈소스 대안으로 20+ 코딩 에이전트 및 저비용/로컬 모델 기반 9:16 영상 리믹스 파이프라인 제공",
    summary_ko: "Higgsfield 및 LibTV의 오픈소스(Apache-2.0) 대안을 표방하는 AI 영상·숏드라마·모션 코믹 제작 워크벤치입니다. 무한 캔버스 위에서 200개 이상의 숏드라마·모션 코믹 템플릿을 원클릭으로 리믹스할 수 있으며, Claude Code·Codex·DeepSeek 등 20개 이상의 로컬 코딩 에이전트 및 MCP와 연동해 제작 과정을 자동화합니다. 로컬 $0 워크플로우와 저비용 멀티모달 모델을 조합해 ReelShort·DramaBox·TikTok용 9:16 숏폼 영상 제작 단가를 크게 낮추는 것을 목표로 합니다.",
    key_features: [
      "200개 이상의 9:16 숏드라마·모션 코믹 템플릿과 원클릭 리믹스 워크플로우 제공",
      "Claude Code·Codex·DeepSeek 등 20+ 코딩 에이전트 및 MCP·FFmpeg 기반 무한 캔버스 제작 자동화",
      "로컬 무료 및 저비용 멀티모달 모델 라우팅으로 상용 AI 영상 서비스 대비 제작 비용 절감 지향"
    ],
    use_case: "상용 영상 생성 SaaS 구독 부담 없이 코딩 에이전트와 MCP 환경에서 숏드라마·모션 코믹 제작 파이프라인을 구축할 때",
    tags: ["ai-video", "short-drama", "mcp", "claude-code", "ffmpeg"]
  },
  "TiElixir/blender-anything": {
    category: "skill",
    title_ko: "blender-anything — 스마트폰 영상을 실측 스케일 Blender 3D 씬으로 재구성하는 에이전트 스킬",
    catchphrase: "카메라 동선 추정·조명 매칭·실측 치수 변환을 자동 수행하고 모든 객체의 측정·추정 근거를 라벨링",
    summary_ko: "실제 공간을 스마트폰으로 촬영한 영상만 입력하면 코딩 에이전트가 Python 스크립트와 Blender 5 파이프라인을 구동해 편집 가능한 3D 씬으로 재구성해 주는 오픈소스(MIT) 스킬입니다. 바닥 타일·벽돌·문 높이 등 기준 치수를 활용해 카메라 경로와 벽·바닥·객체를 미터(m) 단위 실측 스케일로 풀고 노출·색감·조명까지 영상에 맞춰 보정합니다. 특히 재구성된 모든 객체가 실측(measured), 추정(estimated), 추측(guessed) 중 어느 단계인지 오차(cm)와 함께 명시해 결과물의 신뢰도를 투명하게 보여줍니다.",
    key_features: [
      "스마트폰 영상 기반 카메라 트래킹·조명 매칭 및 미터(m) 단위 실측 스케일 Blender 5 씬 자동 복원",
      "모든 3D 객체에 measured/estimated/guessed 근거와 오차(cm) 라벨을 부여하는 투명한 검증 구조",
      "Claude Code 플러그인 및 로컬 Python 3.10+ 스크립트로 구동되며 일반 편집 가능 지오메트리 출력"
    ],
    use_case: "실내·외 공간 촬영 영상을 바탕으로 치수 오차가 관리되는 편집 가능한 Blender 3D 배경 씬을 빠르게 만들 때",
    tags: ["blender", "3d-reconstruction", "camera-tracking", "agent-skills", "claude-code"]
  },
  "lmdk321321/AI-API-Gateway-Rankings": {
    category: "harness",
    title_ko: "AI API Gateway Rankings — 전 세계 84개 서드파티 AI API 게이트웨이·릴레이 가격 및 품질 비교 목록",
    catchphrase: "100만 토큰당 할인율·모델 진위 검증·사용자 평가·캐시 적중률 기준으로 84개 API 릴레이를 6개 티어로 분류",
    summary_ko: "OpenAI·Anthropic·Codex·Claude Code 연동용 서드파티 AI API 게이트웨이 및 릴레이 서비스 84곳을 공식 API 정가 대비 할인율과 품질 기준으로 비교한 공개 랭킹 저장소입니다. 모델 진위 점검(Real/Pending), 사용자 피드백, 프롬프트 캐시 수준 세 가지 축으로 Best Value부터 Caution까지 6개 티어(01~84위)를 구분합니다. 단, 비공식 중계(Reseller) 서비스 비교 자료이므로 프로덕션이나 민감 데이터 워크로드에서는 보안·SLA·약관 리스크를 반드시 별도로 검토해야 합니다.",
    key_features: [
      "전 세계 84개 AI API 게이트웨이·릴레이의 100만 토큰당 가격 및 공식 API 대비 할인율 비교",
      "모델 진위 여부·사용자 평판·캐시 효율 기반 6단계 티어(Best Value~Caution) 분류 체계",
      "OpenAI·Claude·Codex·Claude Code 호환 서드파티 공급자 탐색용 비후원 무료 등재 목록"
    ],
    use_case: "개인 테스트·비교 리서치 목적으로 다양한 서드파티 LLM API 게이트웨이의 가격과 티어 평가를 한눈에 살펴볼 때",
    tags: ["api-gateway", "llm-pricing", "claude-api", "openai-api", "comparison"]
  },
  "danielwh2/ply2d": {
    category: "skill",
    title_ko: "ply2d — WebGL 없이 2D 캔버스에서 2.5D 픽셀 아트 스프라이트를 렌더링하는 초경량 엔진·스킬",
    catchphrase: "6.9 KiB gzip·의존성 0개로 .glb·.obj·.vox·.aseprite 모델을 셰이딩·외곽선이 적용된 가짜 3D 스프라이트로 변환",
    summary_ko: "별도 WebGL 컨텍스트나 셰이더, 런타임 의존성 없이 일반 2D 캔버스에서 회전 가능한 2.5D(Sprite Stacking) 픽셀 아트 스프라이트를 렌더링하는 TypeScript 엔진(6.9 KiB gzip)이자 코딩 에이전트 스킬입니다. `.glb`, `.obj`, `.vox`, `.aseprite`, PNG 슬라이스 스트립 임포터와 CLI를 지원하며 React 18/19, Godot 4, Phaser 3, Unity용 드롭인 어댑터를 함께 제공합니다. 기존 `sprite-stacking` 스킬에서 출발해 라이브러리·CLI·엔진 어댑터 생태계로 확장된 프로젝트입니다.",
    key_features: [
      "6.9 KiB gzip·런타임 의존성 0·무 WebGL CPU 2D 버퍼 기반 셰이딩·외곽선 2.5D 스프라이트 렌더링",
      "GLB·OBJ·VOX·Aseprite·PNG 슬라이스 임포터 및 React·Godot 4·Phaser 3·Unity 공식 어댑터 포함",
      "Claude Code·Codex·Cursor·OpenCode·Gemini CLI·Pi 호환 코딩 에이전트 스킬 기본 제공"
    ],
    use_case: "WebGL 부담 없이 웹·React·Godot·Phaser·Unity 게임에 회전 가능한 2.5D 픽셀 아트 에셋을 경량 통합할 때",
    tags: ["sprite-stacking", "pixel-art", "game-engine", "typescript", "agent-skills"]
  },
  "papapitufo/atlas": {
    category: "skill",
    title_ko: "Atlas — 코드베이스를 중첩 박스와 변경 이력 지도로 시각화하는 Claude Code 플러그인",
    catchphrase: "아키텍처 계층·DB 테이블·커밋 디프·Claude 변경 턴을 단일 인터랙티브 HTML 지도로 탐색하고 질문까지 연결",
    summary_ko: "저장소에서 `/atlas`를 실행하면 Claude가 코드 역할별로 모듈을 묶고, 빌더가 실제 import 관계·DB 테이블·외부 서비스·Git 이력을 결합해 단일 인터랙티브 HTML 지도로 그려주는 Claude Code 플러그인입니다. 중첩 박스를 더블클릭해 앱→프론트/백엔드/DB→그룹→파일 순으로 펼쳐볼 수 있고 Drizzle·JPA `@Entity`·SQL·Prisma·Ecto 스키마와 테이블 참조 화살표까지 자동 추적합니다. 또한 Git 커밋 타임라인 위에 Claude의 매 턴 변경분을 보라색 마크로 겹쳐 표시하며, 로컬 라이브 서버(`/atlas live`)로 파일 저장 시 자동 리로드할 수 있습니다.",
    key_features: [
      "코드 역할 기반 중첩 박스 드릴다운 및 실제 import·외부 서비스·모듈 경계 게이트웨이 화살표 시각화",
      "Drizzle·JPA @Entity·SQL·Prisma·Ecto DB 테이블·외래키 자동 파싱 및 코드-테이블 참조 연결",
      "Git 커밋 타임라인과 Claude 턴별 수정 내역·디프 오버레이 및 `/atlas live` 실시간 리빌드 지원"
    ],
    use_case: "처음 접하는 코드베이스의 구조·DB 관계와 Git 커밋 및 Claude 수정 영향을 인터랙티브 지도로 한눈에 파악할 때",
    tags: ["codebase-map", "claude-code-plugin", "architecture", "git-history", "visualization"]
  },
  "JJordan0C/owlr-ai": {
    category: "agent",
    title_ko: "owlr — Claude Code·Codex·Gemini의 코드 편집과 구조 지도를 실시간 리플레이하는 IDE 확장",
    catchphrase: "에이전트별 커서로 파일 수정 과정을 라이브 재생하고 컴포넌트·라우트·DB 연결 지도 위에서 변경 영향을 즉시 확인",
    summary_ko: "VS Code, Cursor, Antigravity IDE에서 Claude Code, Codex, Gemini가 어떤 파일을 읽고 고치는지 실시간으로 보여주는 오픈소스(MIT) 확장 도구입니다. Follow 모드를 Auto로 두면 에이전트가 읽은 라인과 타이핑하는 편집 내용이 에이전트 이름표 커서와 함께 라이브 리플레이되며, 일시정지·배속·건너뛰기를 지원합니다. 아울러 저장소의 컴포넌트·페이지·HTTP 라우트·DB 연결을 그린 프로젝트 맵 위에서 프롬프트별 구조 변경(Structural Diff)을 강조해 개발자가 코드 전체 맥락을 놓치지 않도록 돕습니다.",
    key_features: [
      "Claude Code(오렌지)·Codex(파랑) 등 에이전트 커서 기반 실시간 코드 편집 리플레이 및 재생 속도 제어",
      "컴포넌트·페이지·HTTP 라우트·DB 호출 관계를 자동 도식화하고 작업 중 활성 노드를 점등하는 프로젝트 맵",
      "프롬프트 단위 구조적 디프(Structural Diff) 리뷰 및 VS Code·Cursor·Antigravity IDE 지원"
    ],
    use_case: "AI 코딩 에이전트가 수정하는 파일과 전체 아키텍처 영향 범위를 터미널 로그 대신 IDE 화면에서 실시간으로 추적·검토할 때",
    tags: ["vscode-extension", "claude-code", "codex", "codebase-map", "rust"]
  },
  "NVlabs/nanolize": {
    category: "harness",
    title_ko: "nanolize — 에이전트 코드를 초경량으로 작성·재작성하는 NVIDIA NVlabs 프레임워크 및 스킬",
    catchphrase: "처음부터 간결한 코드를 쓰게 하는 nano-skill과 기존 저장소 동작을 보존하며 압축하는 nanolize 이중 구성",
    summary_ko: "NVIDIA 연구진(NVlabs)이 공개한 AI 코딩 에이전트 토큰·코드 효율화 프레임워크입니다. 일반 소프트웨어 및 Code2Video(GLSL·Three.js·Blender·C++) 제작 시 처음부터 간결한 코드를 작성하도록 유도하는 상시 적용 스킬(`nano-coding`, `nano-code2video`)과, 기존 저장소의 선택된 동작을 보존한 채 간결한 nano 저장소로 재작성하는 `nanolize` 워크플로우를 함께 제공합니다. Claude Code, Codex, Gemini/Antigravity, Cursor의 `skills/` 디렉터리에 복사해 데몬 없이 바로 적용할 수 있습니다.",
    key_features: [
      "일반 소프트웨어(`nano-coding`)와 절차적 3D·비디오(`nano-code2video`)용 무데몬 에이전트 스킬 제공",
      "기존 코드베이스의 핵심 동작을 보존하면서 최소한의 간결한 nano 저장소로 압축 리라이팅",
      "Claude Code·Codex·Gemini/Antigravity·Cursor 다중 하네스 호환 및 온디맨드 참조 로딩 지원"
    ],
    use_case: "코딩 에이전트가 만드는 코드의 비대화와 토큰 낭비를 줄이거나 기존 저장소를 핵심 기능만 남긴 경량 구조로 압축할 때",
    tags: ["token-efficiency", "nvidia", "claude-code", "agent-skills", "coding-agents"]
  },
  "sherwinvishesh/Intelligent-Model-Router": {
    category: "harness",
    title_ko: "Intelligent Model Router — 프롬프트 난이도를 로컬 판정해 최대 76% 비용을 줄이는 모델 라우터",
    catchphrase: "외부 전송 없는 로컬 소형 모델(IMR-MODEL)로 24개 작업 유형을 분류해 Haiku·Sonnet·Opus·Fable로 자동 분배",
    summary_ko: "쉬운 프롬프트까지 최고가 플래그십 모델로 보내는 비용 낭비를 막기 위한 오픈소스(Apache-2.0) 로컬 모델 라우터(`imr`)입니다. 외부 서버나 텔레메트리 없이 사용자 PC에서 도는 경량 모델(IMR-MODEL)이 33,000건의 판정 학습 데이터를 기반으로 24개 작업 유형과 난이도를 분류해 Haiku·Sonnet·Opus·Fable(또는 OpenAI 호환 API 모델) 중 최적 모델로 요청을 보냅니다. 기본 프로필에서 Opus 단일 호출 대비 29%, `max-savings` 모드에서 최대 76% 비용 절감을 제시하며 Claude Code·CLI·Python 환경에 바로 연결됩니다.",
    key_features: [
      "100% 로컬 IMR-MODEL 스코어링(외부 전송·텔레메트리 0)으로 24개 작업 유형 및 난이도 실시간 분류",
      "Haiku·Sonnet·Opus·Fable 4단계 Claude 라우팅 및 OpenAI 호환 API 커스텀 모델 매핑 지원",
      "Opus 단독 대비 기본 29%, max-savings 최대 76% 비용 절감 프로필과 Claude Code·Python 즉시 연동"
    ],
    use_case: "Claude Code나 LLM API의 프롬프트 난이도별 모델을 자동 분배해 품질 저하를 줄이면서 토큰 비용을 크게 절감할 때",
    tags: ["model-routing", "cost-optimization", "claude-code", "llmops", "local-first"]
  },
  "chen9965/shift": {
    category: "harness",
    title_ko: "Shift — 경쟁 패치 병렬 실행과 독립 테스트로 버그 수정 품질을 검증하는 에이전트 하네스",
    catchphrase: "Git worktree 격리 환경에서 두 워커의 패치와 별도 설계 테스트를 비교 판정해 엣지 케이스 누락을 방지",
    summary_ko: "하나의 버그를 수정할 때 Git worktree로 격리된 환경에서 여러 패치 후보를 병렬 생성하고, 패치를 보지 않은 제3의 워커가 요구사항만으로 독립 테스트를 설계한 뒤 심판(Judge)이 디프와 테스트 근거를 비교해 최종안을 고르는 오픈소스(MIT) 코딩 에이전트 하네스입니다. CLI, 헤드리스 MCP 서버, 웹·데스크톱 앱을 지원해 Claude Code·Codex에서 저비용 모델에 병렬 작업을 위임할 수 있습니다. 자체 벤치마크(DeepSeek V4.1 Flash 1017)에서는 SWE-bench Pro V2 HARD-51 중 48건(94.12%) 해결을 보고했습니다.",
    key_features: [
      "Fast Arena 병렬 워크플로우: 독립 패치 2건 생성 + 요구사항 기반 테스트 분리 설계 + Judge 디프 판정",
      "Git worktree 기반 안전 격리 실행 및 CLI·헤드리스 MCP 서버·웹·데스크톱 멀티 인터페이스 지원",
      "Claude Code·Codex 등 30+ 코딩 에이전트용 이식 가능 스킬(`npx skills add chen9965/shift`) 제공"
    ],
    use_case: "단일 에이전트 패치가 놓치기 쉬운 엣지 케이스 버그를 병렬 경쟁 패치와 독립 테스트 검증으로 안전하게 해결할 때",
    tags: ["agent-harness", "git-worktree", "mcp-server", "parallel-agents", "claude-code"]
  },
  "Jaksenc/icon-design": {
    category: "skill",
    title_ko: "Icon Design — 앱 스타일에 맞는 선명한 SVG 아이콘 세트를 설계·검수하는 에이전트 스킬",
    catchphrase: "기존 앱 아이콘 톤 매칭부터 16px·24px 광학 보정 커스텀 제작, 라이트/다크 배경 시각 점검까지 한 스킬로 해결",
    summary_ko: "Claude Code, Codex, Cursor에서 제품용 SVG 아이콘을 일관되게 다루기 위한 오픈소스 단일 스킬입니다. 기존 앱의 아이콘 스타일에 맞춰 새 아이콘을 그리거나, 중심이 어긋난 툴바 아이콘 보정, SVG 폴더 감사, 처음부터 커스텀 세트 제작을 지원합니다. 결과물을 전달하기 전에 실제 UI 크기(16px 1.25px 스트로크, 24px 1.5px 스트로크 등)에서 텍스트 옆, 라이트/다크 배경 배치 상태로 시각 검수하는 절차를 내장하고 있습니다.",
    key_features: [
      "기존 제품 아이콘 스타일 매칭, 중심 정렬 오류 보정, SVG 디렉터리 감사 및 신규 세트 제작 통합",
      "16px·24px 실제 UI 크기와 광학 채움 변형(optical filled) 및 라이트/다크 배경 가독성 자동 점검",
      "Claude Code·Codex·Cursor 플러그인 및 `npx skills add Jaksenc/icon-design -g` 즉시 설치 지원"
    ],
    use_case: "웹·앱 디자인 시스템에 어울리는 선명하고 정렬된 커스텀 SVG 아이콘 세트를 코딩 에이전트로 제작·감사할 때",
    tags: ["icon-design", "svg", "design-systems", "claude-code-plugin", "agent-skills"]
  },
  "xzx34/PaperDraw": {
    category: "harness",
    title_ko: "PaperDraw — 학술 논문용 그림·표를 병렬 에이전트로 설계·교정하는 전용 하네스",
    catchphrase: "논문 본문·레퍼런스 도표를 입력받아 여러 독립 아티스트 호출이 초안을 그리고 교정 단계를 거쳐 LaTeX 도표 완성",
    summary_ko: "Claude Code, Codex 같은 코딩 에이전트가 학술 논문의 Figure 1, 실험 차트, 표(Table)를 제작하도록 특화된 오픈소스(Apache-2.0) 하네스입니다. 메인 대화는 저자와의 소통·조율만 맡아 컨텍스트를 가볍게 유지하고, 기획·드로잉·교정·설치를 각각 필요한 자료만 받는 독립 호출로 분리합니다. 특히 최대 4개의 독립 아티스트(이종 모델군 혼용 가능)가 병렬로 시안을 그려 구도·색감·밀도 선택지를 만들고, 참조 도표(Reference Figure)를 기준으로 완성도를 높이는 워크플로우가 특징입니다.",
    key_features: [
      "메인 오케스트레이터와 기획·드로잉·교정·설치 독립 호출 분리로 긴 수정 루프의 컨텍스트 비대화 방지",
      "최대 4개 독립 아티스트(이종 모델군 혼합 가능) 병렬 시안 생성 후 저자 피드백 기반 반복 교정",
      "레퍼런스 도표 기반 Figure 1 재구성 및 실험 데이터·결론 중심의 자유 차트·테이블 제작 지원"
    ],
    use_case: "학술 논문·기술 리포트의 복잡한 아키텍처 도표(Figure 1)와 실험 그래프·표를 에이전트 협업으로 고품질 제작할 때",
    tags: ["research-papers", "agent-harness", "figures", "latex", "claude-code"]
  },
  "DeadInternetStudios/unslop-godot": {
    category: "skill",
    title_ko: "unslop-godot — Godot 4 깨진 GDScript·씬 연결을 찾고 복사본에서 자동 검증하는 스킬",
    catchphrase: "74개 정적 분석 규칙과 27개 안정 Godot 릴리스 테스트 기반으로 에이전트가 직접 게임을 실행해 수정 검증",
    summary_ko: "Godot 4 프로젝트에서 export 후 세이브가 깨지는 경로 오류(`res://saves`), 일시정지 메뉴 먹통(`Process Mode`) 등 흔한 GDScript·씬 연결 버그를 탐지하고 수정안을 게임 복사본에서 실행 검증하는 오픈소스(MIT) 에이전트 스킬·MCP 서버입니다. 74개 규칙 카탈로그와 정적 분석 CLI(`unslop.mjs fix --dry-run`)를 제공하며, Claude Code·Codex·Cursor가 로그를 직접 읽어 복사-붙여넣기 없이 버그 수정과 검증을 마칠 수 있도록 돕습니다.",
    key_features: [
      "74개 Godot 특화 정적 분석 규칙으로 깨진 GDScript·씬 연결·내보내기/일시정지 버그 사전 탐지",
      "원본을 보존한 게임 복사본에서 직접 실행 테스트하고 에이전트가 Godot 오류 로그를 직접 판독",
      "Claude Code·Codex·Cursor 스킬 및 MCP 서버 지원, `--dry-run` 리뷰 티어 기반 안전한 수정 제안"
    ],
    use_case: "Godot 4 게임에서 AI 에이전트가 작성한 GDScript·씬 연결 버그를 플레이 전에 정적 감사하고 복사본 실행으로 검증할 때",
    tags: ["godot", "gdscript", "static-analysis", "claude-code-skill", "mcp-server"]
  },
  "blotato/contentskills": {
    category: "skill",
    title_ko: "ContentSkills — 숏폼 영상 기획·편집·리뷰 웹앱·SNS 예약을 묶은 AI 에이전트 콘텐츠 스킬팩",
    catchphrase: "스토리보드 생성과 1,000+ 효과·라이브 프리뷰 승인부터 브랜드 브리프·훅·재가공·예약 발행까지 한 번에 연결",
    summary_ko: "AI 에이전트(Claude Code·Codex)가 세로형 숏폼 영상을 기획·편집하고 웹 앱 링크를 통해 사람이 라이브 프리뷰·메모·승인을 거쳐 최종 영상을 뽑는 콘텐츠 자동화 스킬 모음집입니다. 1,000개 이상의 효과·테마·자막·차트·트랜지션 프리셋과 함께 브랜드 브리프 작성, 게시물 초안, 채점(Grader), 훅 생성, 원소스 멀티유즈 재가공, SNS 발행·DM 자동화 스킬까지 포함해 에이전시·SaaS 화이트라벨 배포를 지원합니다.",
    key_features: [
      "스토리보드 자동 작성 → 웹 앱 라이브 프리뷰·코멘트 승인 → 최종 숏폼 영상 렌더링의 협업 루프",
      "1,000개 이상의 효과·테마·자막·3D·트랜지션과 풀 비디오 에디터 기능 통합",
      "브랜드 브리프·글 작성·채점·훅·재가공·SNS 예약 발행·DM 자동화 스킬 및 화이트라벨 배포 지원"
    ],
    use_case: "마케팅팀이나 1인 크리에이터가 코딩 에이전트로 숏폼 영상 제작·검수·SNS 배포 워크플로우를 통합 자동화할 때",
    tags: ["content-skills", "video-editor", "claude-code", "agent-skills", "social-media"]
  },
  "JamesDimachkie/make-the-film": {
    category: "agent",
    title_ko: "make-the-film — 템플릿·비디오 프레임워크 없이 단편 영상과 사운드를 제작하는 57줄 스킬",
    catchphrase: "에이전트가 매 작품마다 전용 렌더러와 동기화된 스테레오 사운드를 처음부터 작성하는 4단계 영화 제작 루프",
    summary_ko: "생성형 비디오 모델이나 Blender·Remotion 템플릿 없이 코딩 에이전트가 Python·NumPy·OpenGL/GLSL 셰이더와 합성 스테레오 오디오를 단일 클럭으로 직접 작성해 단편 영화와 모션 작품을 만들도록 안내하는 오픈소스(Apache-2.0) 57줄 스킬입니다. 36,000단어짜리 장문 가이드와 프리셋을 덜어내고, 인과 서사 두 문장 정의 → 최대 리스크 선행 검증 → 사운드 동기화 워크프린트 → 첫·마지막 프레임 및 전환부 검수의 4단계 작업 루프만 남겨 Claude Code·Codex·Cursor의 창의적 자유도를 높입니다.",
    key_features: [
      "고정 템플릿·팔레트·비디오 프레임워크 없이 매 작품 전용 렌더러와 동기화 스테레오 오디오를 직접 작성",
      "36,000단어 프롬프트를 대체한 57줄 SKILL.md 기반 4단계(인과→리스크 검증→워크프린트→프레임 검수) 루프",
      "수묵·16비트 픽셀·3D 복셀·클레이메이션·레이마칭 등 다양한 절차적 스타일과 주요 코딩 에이전트 호환"
    ],
    use_case: "정형화된 영상 템플릿에서 벗어나 코드 기반 단편 애니메이션과 정밀 싱크 사운드를 처음부터 실험 제작할 때",
    tags: ["creative-coding", "shaders", "agent-skills", "claude-code", "motion-graphics"]
  },
  "lymvista/DeskDive": {
    category: "agent",
    title_ko: "DeskDive — Rust 기반 초경량 크로스플랫폼 컴퓨터 유즈(GUI) 에이전트",
    catchphrase: "약 14~17MB 바이너리와 6ms 미만 화면 캡처·무텔레메트리로 동작하는 OpenAI Skydive 오픈소스 대안",
    summary_ko: "OpenAI Skydive를 대체하는 Rust 네이티브 데스크톱 자동화·GUI 제어 에이전트입니다. Linux(Wayland), macOS, Windows에서 14~17MB 수준으로 실행되며 6ms 미만의 저지연 캡처와 즉각적인 사용자 제어권 회수를 지원합니다. DeepSeek, Ollama 등 임의의 LLM 백엔드와 MCP 프로토콜 연결, 음성 제어를 기본 제공합니다.",
    key_features: [
      "Linux·macOS·Windows 네이티브 Rust 바이너리(~14~17MB) 및 6ms 미만 저지연 화면 캡처",
      "텔레메트리 없는 로컬 실행과 작업 중 즉각적인 사용자 테이크오버(제어권 전환)",
      "DeepSeek·Ollama·Claude Code·Codex 등 모델 비종속 연동 및 MCP·음성 제어 지원"
    ],
    use_case: "무거운 클라우드 종속 없이 로컬 PC 화면을 빠르고 안전하게 제어하는 GUI 에이전트 대안을 찾을 때",
    tags: ["computer-use", "rust", "desktop-agent", "mcp", "claude-code"]
  },
  "adaptyteam/paywall-expert": {
    category: "skill",
    title_ko: "paywall-expert — 수익 수치 기반으로 페이월·가격 결정을 돕는 Claude Code 스킬",
    catchphrase: "구독형 앱의 페이월·가격 실험을 매출 근거로 출시·보류·롤백 판단하도록 안내하는 전용 스킬",
    summary_ko: "모바일·SaaS 구독 서비스의 페이월(Paywall)과 요금제 실험 결과를 매출 영향 관점에서 검토하는 Python 기반 Claude Code 스킬입니다. 단순히 전환율만 보지 않고 실제 수익 지표를 근거로 출시(ship), 보류(hold), 롤백(roll back) 의사결정을 체계적으로 도출하도록 설계됐습니다.",
    key_features: [
      "수익 영향 수치를 중심으로 한 페이월·요금제 의사결정 프레임워크",
      "실험 결과에 대한 출시·보류·롤백 판정 기준 구조화",
      "Claude Code 스킬 포맷으로 구독 제품 분석 워크플로우에 즉시 결합"
    ],
    use_case: "구독형 서비스의 페이월 변경이나 요금제 실험을 출시·유지·롤백할지 데이터 기반으로 결정할 때",
    tags: ["paywall", "pricing", "subscriptions", "claude-skills", "claude-code"]
  },
  "mirabase/mirabase": {
    category: "mcp",
    title_ko: "mirabase — 버전 파일·지식베이스·장기 메모리를 컨텍스트 팩으로 묶는 MCP 시스템",
    catchphrase: "Claude Code·Codex·Cursor가 하나의 공유 공간에서 인용·토큰 예산 기반 컨텍스트 팩을 컴파일",
    summary_ko: "AI 에이전트에 정확한 문맥을 공급하기 위한 오픈소스(TypeScript) 컨텍스트 시스템으로, 파일을 넣으면 태스크별 최적 컨텍스트로 변환하는 'Agentic Dropbox'를 지향합니다. 내장 Context Compiler가 버전 관리 파일, 검색 가능한 지식베이스, 장기 메모리를 인용과 토큰 예산이 적용된 단일 컨텍스트 팩으로 컴파일합니다. 하나의 Space를 Claude Code, Codex, Cursor 및 모든 MCP 클라이언트와 공유할 수 있습니다.",
    key_features: [
      "버전 파일·지식베이스·장기 메모리를 인용·토큰예산 적용 컨텍스트 팩으로 컴파일",
      "Claude Code·Codex·Cursor 등 복수 코딩 에이전트가 하나의 공유 Space 동시 접근",
      "셀프 호스팅 가능한 TypeScript 오픈소스 및 표준 MCP 서버 인터페이스 지원"
    ],
    use_case: "여러 코딩 에이전트가 프로젝트 문서와 장기 메모리를 토큰 낭비 없이 하나의 공간에서 공유해야 할 때",
    tags: ["agent-context", "mcp-server", "agent-memory", "rag", "claude-code"]
  },
  "tt-a1i/archify": {
    category: "skill",
    title_ko: "archify — 아이디어·코드베이스를 10종 인터랙티브 다이어그램과 단일 HTML 답변으로 변환하는 스킬",
    catchphrase: "아키텍처 진단·스토리 비디오·PR 워크스루까지 생성하는 Claude Code·Codex·Cursor용 시각화 스킬",
    summary_ko: "임의의 아이디어, 설계 계획, 코드베이스를 10가지 유형의 인터랙티브 다이어그램이나 한 페이지 요약 답변으로 변환하는 에이전트 스킬입니다. 단순 정적 도표 생성을 넘어 아키텍처 진단(Architecture Diagnosis), 스토리 비디오, PR 변경점 워크스루 시각화를 지원합니다. Claude Code, Codex, Cursor, OpenCode, DeepSeek Harness 등 주요 코딩 에이전트 환경에서 폭넓게 동작합니다.",
    key_features: [
      "아이디어·계획·코드베이스 기반 10종 인터랙티브 다이어그램 및 단일 페이지 답변 생성",
      "아키텍처 진단(Architecture Diagnosis), 스토리 비디오, PR 워크스루 시각화 내장",
      "Claude Code·Codex·Cursor·OpenCode 등 다양한 에이전트 스킬 포맷 호환"
    ],
    use_case: "복잡한 시스템 아키텍처나 PR 변경 흐름을 인터랙티브 다이어그램과 단일 HTML 리포트로 설명할 때",
    tags: ["architecture-diagram", "agent-skills", "visualization", "claude-code", "mermaid"]
  },
  "xingrui7878-crypto/LokoSpace-AI-Desktop": {
    category: "harness",
    title_ko: "LokoSpace AI Desktop — 멀티 에이전트 협업과 온프레미스 배포를 묶는 FDE 에이전트 하네스",
    catchphrase: "Claude Code·Codex·MCP로 AI 업무 플러그인을 제작·배포하고 사내 온프레미스·엣지 장비에서 운영하는 데스크톱 플랫폼",
    summary_ko: "Forward Deployed Engineering(FDE) 현장 적용을 목표로 설계된 TypeScript 기반 멀티 에이전트 협업·하네스 데스크톱 플랫폼입니다. 여러 에이전트가 참여하는 그룹챗 오케스트레이션과 Claude Code·Codex·MCP 기반 플러그인 마켓플레이스 및 SDK를 제공합니다. 자체 인프라 온프레미스 배포와 엣지 AI 어플라이언스 연동을 함께 지향합니다.",
    key_features: [
      "멀티 에이전트 그룹챗 협업과 워크플로우 오케스트레이션을 통합한 Agent Harness",
      "Claude Code·Codex·MCP 기반 비즈니스 AI 플러그인 제작 SDK 및 마켓플레이스",
      "엔터프라이즈 환경용 온프레미스 프라이빗 배포 및 엣지 AI 장비 지원"
    ],
    use_case: "사내 온프레미스 환경에서 Claude Code·MCP 기반 멀티 에이전트 협업과 커스텀 플러그인을 운영할 때",
    tags: ["agent-harness", "multi-agent", "mcp", "on-premises", "claude-code"]
  },
  "hridaya423/kelvin": {
    category: "mcp",
    title_ko: "kelvin — KiCad 10 호환 Rust PCB 설계 도구 및 AI 에이전트 MCP 서버",
    catchphrase: "오토라우터와 wgpu 렌더링을 갖춘 무료 오픈소스 EDA에 AI 에이전트 제어용 MCP 서버를 결합",
    summary_ko: "Rust와 wgpu로 구현된 무료 오픈소스 PCB 설계(EDA) 도구로, 기존 KiCad 10 프로젝트를 그대로 열고 저장할 수 있습니다. 내장된 MCP 서버를 통해 Claude Code 같은 AI 에이전트가 회로·기판 설계 작업과 오토라우팅 워크플로우에 직접 연동됩니다.",
    key_features: [
      "Rust·wgpu 기반 크로스플랫폼 오픈소스 PCB 설계 및 오토라우터 지원",
      "KiCad 10 프로젝트 포맷 호환 열기 및 저장",
      "AI 에이전트 연동을 위한 내장 MCP 서버 제공"
    ],
    use_case: "KiCad 10 기반 PCB 설계 작업을 AI 에이전트와 MCP로 연결해 자동화·보조하고 싶을 때",
    tags: ["pcb-design", "kicad", "mcp-server", "rust", "eda"]
  }
};


