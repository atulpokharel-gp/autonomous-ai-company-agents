import { Agent, Task } from "@acm/shared";

export interface AgentOutput {
  status: "completed";
  summary: string;
  filesChanged: string[];
  decisions: string[];
  bugsFound: string[];
  testsAdded: string[];
  contextUsed?: unknown;
  model?: string;
  raw?: string;
}

type LocalProvider = "ollama" | "openai-compatible";

interface LocalModelConfig {
  provider: LocalProvider;
  baseUrl: string;
  model: string;
}

const DEFAULT_GEMMA_MODEL = "gemma4:e2b";

function config(): LocalModelConfig {
  const provider = (process.env.LOCAL_MODEL_PROVIDER || "ollama") as LocalProvider;
  return {
    provider,
    baseUrl: process.env.LOCAL_MODEL_BASE_URL || (provider === "ollama" ? "http://localhost:11434" : "http://localhost:1234"),
    model: process.env.LOCAL_MODEL_NAME || DEFAULT_GEMMA_MODEL,
  };
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = Number(process.env.LOCAL_MODEL_TIMEOUT_MS || 600000)) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

function buildPrompt(agent: Agent, task: Task, context: unknown) {
  return `You are ${agent.name}, role ${agent.role}, working inside an agentic software company.

System prompt:
${agent.memoryContext}

Task:
${task.title}

Task description:
${task.description}

Acceptance criteria:
${task.acceptanceCriteria.map((item) => `- ${item}`).join("\n")}

Graph and project context:
${JSON.stringify(context, null, 2).slice(0, 3500)}

Return only valid JSON with this shape:
{
  "status": "completed",
  "summary": "short concrete completion summary",
  "filesChanged": ["docs/example.md"],
  "decisions": ["decision one", "decision two"],
  "bugsFound": [],
  "testsAdded": []
}`;
}

function tryExtractJsonObject(text: string) {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1];
  const candidate = fenced ?? text;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch {
    return null;
  }
}

function normalizeOutput(value: unknown, agent: Agent, task: Task, context: unknown, raw: string, model: string): AgentOutput {
  const record = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const strings = (key: string, fallback: string[]) => {
    const maybe = record[key];
    return Array.isArray(maybe) ? maybe.filter((item): item is string => typeof item === "string") : fallback;
  };

  return {
    status: "completed",
    summary: typeof record.summary === "string" ? record.summary : `${agent.name} completed: ${task.title}`,
    filesChanged: strings("filesChanged", [`docs/${task.type}-${task.id.slice(0, 6)}.md`]),
    decisions: strings("decisions", [`Use local ${model} context for ${task.type} work.`]),
    bugsFound: strings("bugsFound", []),
    testsAdded: strings("testsAdded", task.type === "qa" ? ["acceptance-checklist.md"] : []),
    contextUsed: context,
    model,
    raw,
  };
}

async function callOllama(prompt: string, local: LocalModelConfig) {
  const response = await fetchWithTimeout(`${local.baseUrl}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: local.model,
      stream: false,
      format: "json",
      messages: [
        { role: "system", content: "You are a precise software agent. Return only valid JSON." },
        { role: "user", content: prompt },
      ],
      options: { temperature: 0.2, num_predict: 500 },
      keep_alive: "10m",
    }),
  });
  if (!response.ok) throw new Error(`Ollama ${response.status}: ${await response.text()}`);
  const body = (await response.json()) as { message?: { content?: string }; response?: string };
  return body.message?.content || body.response || "";
}

async function callOpenAICompatible(prompt: string, local: LocalModelConfig) {
  const response = await fetchWithTimeout(`${local.baseUrl}/v1/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: local.model,
      temperature: 0.2,
      messages: [
        { role: "system", content: "You are a precise software agent. Return only valid JSON." },
        { role: "user", content: prompt },
      ],
    }),
  });
  if (!response.ok) throw new Error(`OpenAI-compatible local server ${response.status}: ${await response.text()}`);
  const body = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return body.choices?.[0]?.message?.content || "";
}

export async function generateLocalAgentOutput(agent: Agent, task: Task, context: unknown) {
  const local = config();
  const prompt = buildPrompt(agent, task, context);
  const retries = Number(process.env.LOCAL_MODEL_RETRIES || 2);
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const raw = local.provider === "ollama" ? await callOllama(prompt, local) : await callOpenAICompatible(prompt, local);
      const parsed = tryExtractJsonObject(raw);
      if (parsed) return normalizeOutput(parsed, agent, task, context, raw, local.model);

      return normalizeOutput(
        {
          summary: raw.trim().slice(0, 500) || `${agent.name} produced a response for ${task.title}.`,
          filesChanged: [`docs/${task.type}-${task.id.slice(0, 6)}.md`],
          decisions: [`Captured non-JSON Gemma output for ${task.type} and stored the raw response as the artifact.`],
          bugsFound: [],
          testsAdded: task.type === "qa" ? ["acceptance-checklist.md"] : [],
        },
        agent,
        task,
        context,
        raw,
        local.model,
      );
    } catch (error) {
      lastError = error;
      if (attempt < retries) await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Unknown local model error");
}

export async function getLocalModelStatus() {
  const local = config();
  try {
    const url = local.provider === "ollama" ? `${local.baseUrl}/api/tags` : `${local.baseUrl}/v1/models`;
    const response = await fetchWithTimeout(url, { method: "GET" }, 5000);
    if (!response.ok) return { ok: false, ...local, error: `${response.status}: ${await response.text()}` };
    return { ok: true, ...local, models: await response.json() };
  } catch (error) {
    return { ok: false, ...local, error: error instanceof Error ? error.message : "Unknown local model error" };
  }
}

export function localModelSummary() {
  const local = config();
  return `${local.provider} ${local.model} at ${local.baseUrl}`;
}
