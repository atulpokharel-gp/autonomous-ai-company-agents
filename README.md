# Autonomous AI Company Agents

Autonomous AI Company Agents is a local-first AI company simulator. It creates role-based agents, assigns work, calls a local Gemma model through Ollama, streams progress into the UI, writes task artifacts, updates a knowledge graph, and keeps an approval-gated queue for business actions like ads, social accounts, hiring, wallets, and payments.

The app is an MVP for exploring how an AI-run company could coordinate product, engineering, sales, marketing, finance, hiring, operations, QA, security, docs, and supervisor review.

## What It Does

- Creates a project from a product idea
- Builds company teams and role-based agents
- Generates product, engineering, sales, marketing, finance, hiring, and operations tasks
- Runs agents with a local model, defaulting to Ollama `gemma4:e2b`
- Shows task progress, current step, and touched files
- Streams live work events: thinking, file reads, model calls, artifact writes, reviews, wallet events, and external-action proposals
- Shows a ChatGPT-style operator area with chat, file list, and preview pane
- Tracks artifacts, activity, task board status, and a React Flow knowledge graph
- Runs an autopilot loop that can keep creating growth-cycle work
- Keeps real-world actions approval-gated instead of executing them directly

## Safety Boundary

The system can propose real-world business actions, but it does not actually create accounts, run ads, custody wallets, hire workers, or send payments.

Examples of approval-gated actions:

- Reserve an Instagram business identity
- Draft a Meta or Facebook ad campaign
- Create a simulated operating wallet record
- Reserve campaign budget
- Draft human contractor job posts
- Propose contractor payments
- Prepare vendor or marketplace setup checklists

Anything involving real money, real accounts, real ads, real outreach, hiring, or payment execution must be approved and performed outside this MVP.

## Tech Stack

- Monorepo with npm workspaces
- API: Express, Socket.IO, TypeScript, in-memory database
- Web: Next.js App Router, React, Socket.IO client, React Flow, Lucide icons
- Shared package: common TypeScript domain types
- Local AI: Ollama or an OpenAI-compatible local server

## Project Structure

```txt
autonomous-ai-company-agents/
  apps/
    api/        Express API, orchestration, local model calls
    web/        Next.js UI
  packages/
    shared/     Shared project, task, agent, graph, wallet, and event types
```

## Requirements

- Node.js 20 or newer
- npm
- Ollama, if using local Gemma
- A local model such as `gemma4:e2b` or `gemma3:4b`

Install or verify the Ollama model:

```bash
ollama pull gemma4:e2b
ollama list
```

## Run

Install dependencies:

```bash
npm install
```

Start the API and web app:

```bash
npm run dev
```

Open:

- Web: `http://localhost:3000`
- API health: `http://localhost:4000/api/health`
- Local model status: `http://localhost:4000/api/model/status`

## Local Model Config

The API defaults to Ollama with Gemma:

```bash
LOCAL_MODEL_PROVIDER=ollama
LOCAL_MODEL_BASE_URL=http://localhost:11434
LOCAL_MODEL_NAME=gemma4:e2b
LOCAL_MODEL_CONCURRENCY=1
LOCAL_MODEL_TIMEOUT_MS=600000
LOCAL_MODEL_RETRIES=2
LOCAL_MODEL_REQUIRED=1
ACM_AUTOPILOT_MAX_CYCLES=3
```

For LM Studio or another OpenAI-compatible local server:

```bash
LOCAL_MODEL_PROVIDER=openai-compatible
LOCAL_MODEL_BASE_URL=http://localhost:1234
LOCAL_MODEL_NAME=your-local-model-id
```

For fast testing without model calls:

```bash
ACM_AGENT_MODE=simulated
```

## How To Use

1. Open the web app.
2. Create a project from a product idea.
3. Click `Run AI Company` to run the current task list.
4. Click `Autopilot` to let the company continue operating through growth cycles.
5. Watch the workbench for file reads, model calls, artifact writes, reviews, wallet events, and action proposals.
6. Use the file list and preview pane to inspect generated artifacts and accessed context files.
7. Click `Stop` to pause autopilot after the current safe step.

## Main API Routes

```txt
GET  /api/health
GET  /api/model/status

POST /api/projects
GET  /api/projects
GET  /api/projects/:id
GET  /api/projects/:id/teams
GET  /api/projects/:id/agents
GET  /api/projects/:id/tasks
GET  /api/projects/:id/activity
GET  /api/projects/:id/artifacts
GET  /api/projects/:id/work-events
GET  /api/projects/:id/external-actions
GET  /api/projects/:id/wallet-transactions
GET  /api/projects/:id/autopilot
GET  /api/projects/:id/graph

POST /api/tasks/:id/run
POST /api/projects/:id/run
POST /api/projects/:id/autopilot/start
POST /api/projects/:id/autopilot/stop
POST /api/projects/:id/run-command
```

## Build

```bash
npm run build
```

Builds both workspaces:

- `apps/api`
- `apps/web`

## Notes

This is an in-memory MVP. Data resets when the API restarts. For a real deployment, replace the memory database with persistent storage, add authentication, add approval workflows, and connect business actions to real providers only behind explicit human approval.
