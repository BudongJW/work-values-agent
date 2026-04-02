# Work Values Agent (WVA)

**AI-powered work activity tracker that evaluates your daily contributions against customizable core values.**

> Built with [Claude Agent SDK](https://github.com/anthropics/claude-code) + MCP (Model Context Protocol)

[English](#overview) | [한국어](#개요)

---

## Overview

Work Values Agent automatically collects your daily work activities from Google Workspace, Notion, and Slack, then uses Claude to analyze how well they align with your team's core values. It generates daily/weekly reports with actionable insights and supports self-evaluation for personal growth.

### How It Works

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│   Collect    │────▶│   Analyze   │────▶│   Report    │
│              │     │             │     │             │
│ Calendar     │     │ Core Value  │     │ Daily/      │
│ Gmail        │     │ Tagging     │     │ Weekly      │
│ Drive        │     │ Scoring     │     │ Reports     │
│ Notion       │     │ Categorize  │     │ Notion      │
│ Slack        │     │             │     │ Export      │
└─────────────┘     └─────────────┘     └─────────────┘
      ↓                    ↓                    ↓
   Claude Agent +     Claude Agent       Claude Agent
   MCP Servers        (analysis)         (generation)
```

### Key Features

- **Multi-source collection** — Google Calendar, Gmail, Drive, Notion, Slack
- **Customizable core values** — define your own or use built-in presets
- **AI-powered analysis** — Claude evaluates each activity against your values
- **Self-evaluation** — compare your own scores with AI assessment
- **Gap analysis** — identify blind spots between perceived and actual performance
- **Notion export** — one-command report generation to Notion pages
- **CLI-first** — simple commands for automation and scripting

## Quick Start

### 1. Install

```bash
git clone https://github.com/BudongJW/work-values-agent.git
cd work-values-agent
npm install
```

### 2. Configure

```bash
cp .env.example .env
# Edit .env with your API keys
```

**Required:** `ANTHROPIC_API_KEY` ([Get one here](https://console.anthropic.com/settings/keys))

**Optional:** Google OAuth, Notion token, Slack token (see [Configuration](#configuration))

### 3. Run

```bash
# Full pipeline: collect → analyze → report
npx tsx src/index.ts run

# Or step by step
npx tsx src/index.ts collect --date 2025-04-01
npx tsx src/index.ts analyze --date 2025-04-01
npx tsx src/index.ts report --date 2025-04-01
```

## CLI Commands

| Command | Description |
|---------|-------------|
| `wva run` | Full pipeline (collect → analyze → report) |
| `wva collect` | Collect activities from connected services |
| `wva analyze` | Analyze activities against core values |
| `wva report` | Generate daily report |
| `wva report --weekly` | Generate weekly report |
| `wva report --export` | Generate and export to Notion |
| `wva evaluate` | View/submit self-evaluation scores |
| `wva info` | Show configuration and connected services |

All commands accept `--date YYYY-MM-DD` (defaults to today).

## Custom Core Values

Create your own values preset as a JSON file:

```json
{
  "name": "My Team Values",
  "description": "Our engineering team's core values",
  "language": "en",
  "values": [
    {
      "key": "ownership",
      "name": "Ownership",
      "description": "Take full responsibility for outcomes",
      "keywords": ["led", "owned", "drove", "resolved"]
    },
    {
      "key": "speed",
      "name": "Bias for Action",
      "description": "Move fast, iterate, ship",
      "keywords": ["shipped", "launched", "deployed", "iterated"]
    }
  ]
}
```

Then set in `.env`:

```
VALUES_PRESET=custom
VALUES_FILE=./my-values.json
```

### Built-in Presets

| Preset | Description | Language |
|--------|-------------|----------|
| `example` | Generic professional values (6 values) | English |

## Configuration

### Google Workspace

1. Create a project in [Google Cloud Console](https://console.cloud.google.com/)
2. Enable Calendar, Gmail, and Drive Activity APIs
3. Create OAuth 2.0 credentials (Desktop app type)
4. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` in `.env`

### Notion

1. Create an [internal integration](https://www.notion.so/my-integrations)
2. Share your target pages/databases with the integration
3. Set `NOTION_TOKEN` in `.env`

### Slack

1. Create a [Slack app](https://api.slack.com/apps) with user token scopes: `channels:read`, `channels:history`, `search:read`
2. Install to your workspace
3. Set `SLACK_USER_TOKEN` in `.env`

## Architecture

```
work-values-agent/
├── src/
│   ├── index.ts              # CLI entry point (commander)
│   ├── config.ts             # Configuration loader
│   ├── types.ts              # TypeScript type definitions
│   ├── agents/
│   │   ├── collector.ts      # Activity collection agent (Claude + MCP)
│   │   ├── analyzer.ts       # Core value analysis agent
│   │   └── reporter.ts       # Report generation + Notion export agent
│   └── tools/
│       └── database.ts       # SQLite database (activities, summaries, evals)
├── presets/                   # Built-in value presets
│   └── example.json
├── .env.example               # Configuration template
└── package.json
```

### Agent Architecture

Each pipeline stage uses a dedicated Claude agent via the Agent SDK:

1. **Collector Agent** — spawns with MCP servers (Google, Notion, Slack) to gather raw activities
2. **Analyzer Agent** — receives activities + values preset, outputs per-activity scoring and daily summary
3. **Reporter Agent** — generates formatted markdown reports, optionally exports to Notion via MCP

Agents are stateless and idempotent — you can re-run any stage safely.

## Security Notes

- **All data stays local** — activities are stored in a local SQLite database (`data/wva.db`)
- **API keys are never logged** — only loaded from `.env` at runtime
- **MCP servers are ephemeral** — spawned per-session, no persistent connections
- **Notion export is opt-in** — only triggered with `--export` flag
- **`.gitignore` covers** — `.env`, `data/`, `tokens.json`, all credential files

---

## 개요

Work Values Agent(WVA)는 Google Workspace, Notion, Slack에서 일일 업무 활동을 자동 수집하고, Claude AI로 팀의 핵심가치에 얼마나 부합하는지 분석하는 도구입니다.

### 주요 기능

- **멀티소스 수집** — 캘린더, Gmail, Drive, Notion, Slack
- **맞춤형 핵심가치** — 팀에 맞는 가치 프리셋 정의 가능
- **AI 분석** — 활동별 핵심가치 매칭 + 점수 산출 (0-100)
- **자기평가** — AI 점수와 본인 평가 비교 (갭 분석)
- **Notion 내보내기** — 원클릭 리포트 생성
- **CLI 기반** — 자동화/스크립트 연동 용이

### 빠른 시작

```bash
git clone https://github.com/BudongJW/work-values-agent.git
cd work-values-agent
npm install
cp .env.example .env
# .env 파일에 ANTHROPIC_API_KEY 설정

# 전체 파이프라인 실행
npx tsx src/index.ts run --date 2025-04-01

# 커스텀 프리셋 사용
# .env에 VALUES_PRESET=custom, VALUES_FILE=./my-values.json 설정
```

### 나만의 핵심가치 만들기

`presets/` 폴더에 JSON 파일을 만들거나, `.env`에서 `VALUES_FILE` 경로를 지정하세요.

```json
{
  "name": "우리팀 핵심가치",
  "description": "우리팀만의 핵심가치 프리셋",
  "language": "ko",
  "values": [
    {
      "key": "ownership",
      "name": "주인의식",
      "description": "업무의 결과에 끝까지 책임지는 태도",
      "keywords": ["주도", "책임", "완수", "해결"]
    }
  ]
}
```

## Contributing

PRs welcome! Please ensure:
- No credentials or personal data in commits
- New presets are generic (no company-specific data)
- Tests pass before submitting

## License

MIT
