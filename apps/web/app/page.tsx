"use client";

import { FormEvent, ReactNode, useEffect, useMemo, useState } from "react";
import { io } from "socket.io-client";
import { Agent, AutopilotState, ExternalAction, GraphEdge, GraphNode, Project, Task, Team, WalletTransaction, WorkEvent } from "@acm/shared";
import {
  Activity as ActivityIcon,
  Bot,
  BrainCircuit,
  Building2,
  CheckCircle2,
  FileText,
  GitBranch,
  Megaphone,
  Pause,
  Play,
  Plus,
  ShieldCheck,
  Terminal,
  Users,
  Wallet,
  Workflow,
  Zap,
} from "lucide-react";
import { Card } from "@/components/Card";
import { KnowledgeGraph } from "@/components/KnowledgeGraph";
import { API, api } from "@/lib/api";

type ActivityEntry = { id: string; projectId: string; message: string; createdAt: string };
type Artifact = { id: string; projectId: string; taskId: string; filePath: string; content: string; createdAt: string };
type ChatMessage = { id: string; role: "user" | "assistant"; content: string; createdAt: string };
type FileItem = { path: string; source: "artifact" | "work" | "task"; detail: string };

const taskColumns = ["ready", "in_progress", "in_review", "done", "blocked", "failed"];

function fallbackProgress(task: Task) {
  if (typeof task.progress === "number") return task.progress;
  if (task.status === "done") return 100;
  if (task.status === "in_review") return 90;
  if (task.status === "in_progress") return 40;
  if (task.status === "failed") return 100;
  return 0;
}

function money(value: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
}

export default function Home() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [teams, setTeams] = useState<Team[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [artifacts, setArtifacts] = useState<Artifact[]>([]);
  const [workEvents, setWorkEvents] = useState<WorkEvent[]>([]);
  const [externalActions, setExternalActions] = useState<ExternalAction[]>([]);
  const [walletTransactions, setWalletTransactions] = useState<WalletTransaction[]>([]);
  const [autopilot, setAutopilot] = useState<AutopilotState | null>(null);
  const [graphNodes, setGraphNodes] = useState<GraphNode[]>([]);
  const [graphEdges, setGraphEdges] = useState<GraphEdge[]>([]);
  const [name, setName] = useState("Smart365Guide Agent Build");
  const [description, setDescription] = useState("Build a customer onboarding tool where admins record workflows, capture UI components, create graph memory, and play AI multilingual narration with voice recording.");
  const [loading, setLoading] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [selectedFile, setSelectedFile] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      content: "Tell the company what to do, then run the AI company or switch on autopilot.",
      createdAt: new Date().toISOString(),
    },
  ]);

  async function refreshProjects() {
    const response = await api.get<Project[]>("/projects");
    setProjects(response.data);
    if (!selectedProjectId && response.data[0]) setSelectedProjectId(response.data[0].id);
  }

  async function refreshProjectData(projectId: string) {
    if (!projectId) return;
    const [teamRes, agentRes, taskRes, graphRes, activityRes, artifactRes, workRes, actionRes, walletRes, autopilotRes] = await Promise.all([
      api.get<Team[]>(`/projects/${projectId}/teams`),
      api.get<Agent[]>(`/projects/${projectId}/agents`),
      api.get<Task[]>(`/projects/${projectId}/tasks`),
      api.get<{ nodes: GraphNode[]; edges: GraphEdge[] }>(`/projects/${projectId}/graph`),
      api.get<ActivityEntry[]>(`/projects/${projectId}/activity`),
      api.get<Artifact[]>(`/projects/${projectId}/artifacts`),
      api.get<WorkEvent[]>(`/projects/${projectId}/work-events`),
      api.get<ExternalAction[]>(`/projects/${projectId}/external-actions`),
      api.get<WalletTransaction[]>(`/projects/${projectId}/wallet-transactions`),
      api.get<AutopilotState>(`/projects/${projectId}/autopilot`),
    ]);
    setTeams(teamRes.data);
    setAgents(agentRes.data);
    setTasks(taskRes.data);
    setGraphNodes(graphRes.data.nodes);
    setGraphEdges(graphRes.data.edges);
    setActivity(activityRes.data);
    setArtifacts(artifactRes.data);
    setWorkEvents(workRes.data);
    setExternalActions(actionRes.data);
    setWalletTransactions(walletRes.data);
    setAutopilot(autopilotRes.data);
  }

  useEffect(() => {
    refreshProjects();
    const socket = io(API.replace("/api", ""));
    socket.on("activity:new", (item: ActivityEntry) => setActivity((items) => [...items, item].slice(-100)));
    socket.on("work:new", (item: WorkEvent) => setWorkEvents((items) => [...items, item].slice(-200)));
    socket.on("external-action:new", (item: ExternalAction) => setExternalActions((items) => [...items, item]));
    socket.on("wallet:new", (item: WalletTransaction) => setWalletTransactions((items) => [...items, item]));
    socket.on("task:updated", (task: Task) => {
      setTasks((items) => (items.some((item) => item.id === task.id) ? items.map((item) => (item.id === task.id ? task : item)) : [...items, task]));
    });
    socket.on("agent:updated", (agent: Agent) => setAgents((items) => items.map((item) => (item.id === agent.id ? agent : item))));
    socket.on("graph:updated", (graph: { nodes: GraphNode[]; edges: GraphEdge[] }) => {
      setGraphNodes(graph.nodes);
      setGraphEdges(graph.edges);
    });
    socket.on("autopilot:updated", (item: AutopilotState) => setAutopilot(item));
    socket.on("project:updated", (project: Project) => setProjects((items) => items.map((item) => (item.id === project.id ? project : item))));
    socket.on("project:created", refreshProjects);
    return () => {
      socket.disconnect();
    };
  }, []);

  useEffect(() => {
    refreshProjectData(selectedProjectId);
  }, [selectedProjectId]);

  async function createProject() {
    setLoading(true);
    try {
      const response = await api.post("/projects", { name, description });
      await refreshProjects();
      setSelectedProjectId(response.data.project.id);
      await refreshProjectData(response.data.project.id);
    } finally {
      setLoading(false);
    }
  }

  async function runProject() {
    if (selectedProjectId) await api.post(`/projects/${selectedProjectId}/run`);
  }

  async function startAutopilot() {
    if (selectedProjectId) await api.post(`/projects/${selectedProjectId}/autopilot/start`);
  }

  async function stopAutopilot() {
    if (selectedProjectId) await api.post(`/projects/${selectedProjectId}/autopilot/stop`);
  }

  function submitChat(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = chatInput.trim();
    if (!text) return;
    const userMessage: ChatMessage = { id: crypto.randomUUID(), role: "user", content: text, createdAt: new Date().toISOString() };
    const lower = text.toLowerCase();
    let answer = "Command received. Add it to the project brief or run the company so the local model agents can turn it into work.";
    if (lower.includes("autopilot")) {
      startAutopilot();
      answer = "Autopilot start command sent. The company will continue through operating cycles until it reaches the limit or you stop it.";
    } else if (lower.includes("run")) {
      runProject();
      answer = "Run command sent. Watch the workbench for model calls, file reads, artifact writes, and approvals.";
    } else if (lower.includes("stop")) {
      stopAutopilot();
      answer = "Stop command sent. Autopilot will finish the current safe step and pause.";
    }
    const assistantMessage: ChatMessage = { id: crypto.randomUUID(), role: "assistant", content: answer, createdAt: new Date().toISOString() };
    setMessages((items) => [...items, userMessage, assistantMessage].slice(-30));
    setChatInput("");
  }

  const selectedProject = projects.find((project) => project.id === selectedProjectId);
  const stats = useMemo(
    () => ({
      agents: agents.length,
      teams: teams.length,
      done: tasks.filter((task) => task.status === "done").length,
      active: tasks.filter((task) => task.status === "in_progress" || task.status === "in_review").length,
      graph: graphNodes.length,
      approvals: externalActions.filter((action) => action.requiresHumanApproval).length,
    }),
    [agents, teams, tasks, graphNodes, externalActions],
  );
  const totalProgress = tasks.length ? Math.round(tasks.reduce((sum, task) => sum + fallbackProgress(task), 0) / tasks.length) : 0;
  const walletBalance = walletTransactions.reduce((sum, item) => sum + (item.type === "budget" || item.type === "revenue" ? item.amount : -item.amount), 0);
  const runningAgents = agents.filter((agent) => agent.status === "working");
  const latestEvents = workEvents.slice().reverse().slice(0, 80);
  const files = useMemo<FileItem[]>(() => {
    const map = new Map<string, FileItem>();
    for (const artifact of artifacts) map.set(artifact.filePath, { path: artifact.filePath, source: "artifact", detail: "Generated artifact" });
    for (const event of workEvents) {
      if (event.filePath) map.set(event.filePath, { path: event.filePath, source: "work", detail: event.title });
    }
    for (const task of tasks) {
      for (const file of task.filesTouched ?? []) map.set(file, { path: file, source: "task", detail: task.title });
    }
    return Array.from(map.values()).sort((a, b) => a.path.localeCompare(b.path));
  }, [artifacts, workEvents, tasks]);
  const activeFilePath = selectedFile || files[0]?.path || "";
  const activeArtifact = artifacts.find((artifact) => artifact.filePath === activeFilePath);
  const activeFile = files.find((file) => file.path === activeFilePath);

  return (
    <main className="shell">
      <div className="wrap">
        <header className="topbar">
          <div className="brand">
            <div className="brand-mark"><Building2 /></div>
            <div>
              <h1>Autonomous AI Company Agents</h1>
              <p>Local Gemma agents run product, engineering, sales, marketing, finance, hiring, and operations.</p>
            </div>
          </div>
          <div className="button-row">
            <button className="button secondary" onClick={stopAutopilot} disabled={!selectedProjectId || !autopilot?.enabled}><Pause size={18} /> Stop</button>
            <button className="button secondary" onClick={startAutopilot} disabled={!selectedProjectId || autopilot?.enabled}><Zap size={18} /> Autopilot</button>
            <button className="button" onClick={runProject} disabled={!selectedProjectId || selectedProject?.status === "active"}><Play size={18} /> Run AI Company</button>
          </div>
        </header>

        <section className="grid">
          <Card>
            <h2><Plus size={18} /> Create Product Project</h2>
            <div className="field">
              <input className="input" value={name} onChange={(event) => setName(event.target.value)} placeholder="Project name" />
              <textarea className="textarea" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Describe the product you want agents to build" />
              <button className="button" onClick={createProject} disabled={loading}>{loading ? "Creating..." : "Generate AI Company Plan"}</button>
            </div>
          </Card>

          <Card>
            <h2>Project Selector</h2>
            <select className="select" value={selectedProjectId} onChange={(event) => setSelectedProjectId(event.target.value)}>
              <option value="">No project selected</option>
              {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
            </select>
            {selectedProject && (
              <>
                <p style={{ marginTop: 14 }}>{selectedProject.description}</p>
                <span className={`pill ${selectedProject.status}`}>{selectedProject.status}</span>
              </>
            )}
          </Card>
        </section>

        <section className="stats">
          <Stat icon={<Bot />} label="Agents" value={stats.agents} />
          <Stat icon={<Building2 />} label="Teams" value={stats.teams} />
          <Stat icon={<Workflow />} label="Active Tasks" value={stats.active} />
          <Stat icon={<CheckCircle2 />} label="Completed" value={stats.done} />
          <Stat icon={<ShieldCheck />} label="Approvals" value={stats.approvals} />
        </section>

        <section className="progress-layout">
          <Card className="progress-card">
            <div className="progress-head">
              <div>
                <h2><ActivityIcon size={18} /> Company Progress</h2>
                <p>{runningAgents.length ? `${runningAgents.map((agent) => agent.name).join(", ")} working now` : "No agent is currently working"}</p>
              </div>
              <strong>{totalProgress}%</strong>
            </div>
            <div className="progress-shell"><div className="progress-fill" style={{ width: `${totalProgress}%` }} /></div>
            <div className="progress-meta">
              <span>{autopilot?.enabled ? "Autopilot running" : "Autopilot paused"}</span>
              <span>{autopilot ? `${autopilot.cyclesCompleted}/${autopilot.maxCycles} cycles` : "0 cycles"}</span>
              <span>{workEvents.length} work events</span>
            </div>
          </Card>

          <Card>
            <h2><Wallet size={18} /> Operating Wallet</h2>
            <div className="wallet-balance">{money(walletBalance)}</div>
            <p>Real payments, wallets, ads, and hiring stay approval-gated.</p>
          </Card>
        </section>

        <section className="console-grid">
          <Card className="chat-panel">
            <h2><Terminal size={18} /> Operator Chat</h2>
            <div className="messages">
              {messages.map((message) => (
                <div className={`message ${message.role}`} key={message.id}>
                  <span>{message.role}</span>
                  <p>{message.content}</p>
                </div>
              ))}
            </div>
            <form className="chat-form" onSubmit={submitChat}>
              <input className="input" value={chatInput} onChange={(event) => setChatInput(event.target.value)} placeholder="Ask the company to run, start autopilot, or stop" />
              <button className="button" type="submit">Send</button>
            </form>
          </Card>

          <Card className="file-panel">
            <h2><FileText size={18} /> Files</h2>
            <div className="file-list">
              {files.length === 0 && <p>No files yet.</p>}
              {files.map((file) => (
                <button className={`file-row ${activeFilePath === file.path ? "active" : ""}`} key={file.path} onClick={() => setSelectedFile(file.path)}>
                  <span>{file.path}</span>
                  <small>{file.source}</small>
                </button>
              ))}
            </div>
          </Card>

          <Card className="preview-panel">
            <h2>Preview</h2>
            {activeFilePath ? (
              <div className="preview">
                <strong>{activeFilePath}</strong>
                <p>{activeFile?.detail}</p>
                <pre>{activeArtifact?.content || "This file was accessed during live work. Generated content appears here when the agent writes an artifact."}</pre>
              </div>
            ) : (
              <p>Select a generated artifact or context file to preview it.</p>
            )}
          </Card>
        </section>

        <section className="ops-grid">
          <Card>
            <h2><Terminal size={18} /> Software Engineer Workbench</h2>
            <div className="workbench">
              {latestEvents.length === 0 && <p>No work events yet. Run a task to see files, model calls, writes, and reviews.</p>}
              {latestEvents.map((event) => (
                <div className={`event-row ${event.type}`} key={event.id}>
                  <div>
                    <strong>{event.title}</strong>
                    <p>{event.detail}</p>
                    {event.filePath && <span className="file-chip">{event.filePath}</span>}
                  </div>
                  <div className="event-meta">
                    <span>{event.type.replace("_", " ")}</span>
                    {typeof event.progress === "number" && <b>{event.progress}%</b>}
                    <small>{new Date(event.createdAt).toLocaleTimeString()}</small>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <h2><Megaphone size={18} /> Real-World Action Queue</h2>
            <div className="action-list">
              {externalActions.length === 0 && <p>Sales, marketing, finance, and hiring actions appear after related tasks run.</p>}
              {externalActions.slice().reverse().map((action) => (
                <div className="action-item" key={action.id}>
                  <div>
                    <strong>{action.title}</strong>
                    <p>{action.description}</p>
                    <span className={`pill ${action.status}`}>{action.status}</span>
                  </div>
                  <div className="action-side">
                    <span>{action.platform || action.type}</span>
                    {action.amount && <b>{money(action.amount)}</b>}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </section>

        <section className="split">
          <Card>
            <h2><GitBranch size={18} /> Knowledge Graph</h2>
            <KnowledgeGraph nodes={graphNodes} edges={graphEdges} />
          </Card>
          <Card>
            <h2>Live Activity</h2>
            <div className="activity">
              {activity.length === 0 && <p>No activity yet. Create a project and run the AI company.</p>}
              {activity.slice().reverse().map((item) => (
                <div className="activity-item" key={item.id}>
                  <p>{item.message}</p>
                  <span className="small">{new Date(item.createdAt).toLocaleTimeString()}</span>
                </div>
              ))}
            </div>
          </Card>
        </section>

        <section>
          <h2><Users size={18} /> Agent Teams</h2>
          <div className="team-grid">
            {teams.map((team) => (
              <Card className="team-card" key={team.id}>
                <h3>{team.name}</h3>
                <p>{team.description}</p>
                <div className="agent-list">
                  {agents.filter((agent) => agent.teamId === team.id).map((agent) => (
                    <div className="agent-item" key={agent.id}>
                      <strong>{agent.name}</strong>
                      <p className="small">{agent.role}</p>
                      <span className={`pill ${agent.status}`}>{agent.status}</span>
                    </div>
                  ))}
                </div>
              </Card>
            ))}
          </div>
        </section>

        <section>
          <h2>Task Board</h2>
          <div className="task-board">
            {taskColumns.map((column) => (
              <div className="column" key={column}>
                <div className="column-title">{column.replace("_", " ")}</div>
                <div className="task-list">
                  {tasks.filter((task) => task.status === column).map((task) => (
                    <div className="task-card" key={task.id}>
                      <h4>{task.title}</h4>
                      <p>{task.description}</p>
                      <div className="mini-progress"><span style={{ width: `${fallbackProgress(task)}%` }} /></div>
                      <div className="task-step">{task.currentStep || "Queued"}</div>
                      <div className="task-files">
                        {(task.filesTouched ?? []).slice(-3).map((file) => <span className="file-chip" key={file}>{file}</span>)}
                      </div>
                      <span className="pill">{task.priority}</span>
                      <button className="button secondary" style={{ width: "100%", marginTop: 10 }} onClick={() => api.post(`/tasks/${task.id}/run`)}>Run Task</button>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="artifact-grid">
          <Card>
            <h2><ShieldCheck size={18} /> Security + DevOps Guardrails</h2>
            <p>The company can draft social accounts, ads, worker hiring, wallet records, and payment proposals, but real-world execution stays gated for approval.</p>
          </Card>
          <Card>
            <h2>Wallet Ledger</h2>
            <div className="artifact-list">
              {walletTransactions.length === 0 && <p>Wallet activity appears after finance, sales, marketing, and hiring tasks run.</p>}
              {walletTransactions.slice().reverse().map((item) => (
                <div className="wallet-row" key={item.id}>
                  <div>
                    <strong>{item.description}</strong>
                    <p>{item.walletName}</p>
                  </div>
                  <div>
                    <b>{money(item.amount)}</b>
                    <span className={`pill ${item.status}`}>{item.status}</span>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </section>
      </div>
    </main>
  );
}

function Stat({ icon, label, value }: { icon: ReactNode; label: string; value: number }) {
  return (
    <Card>
      <div className="stat-icon">{icon}</div>
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
    </Card>
  );
}
