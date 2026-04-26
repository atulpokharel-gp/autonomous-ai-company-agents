import { Server } from "socket.io";
import { v4 as uuid } from "uuid";
import { Agent, AgentRole, ExternalActionType, Task, WorkEventType } from "@acm/shared";
import { roleTemplates } from "../agents/agentRoles.js";
import { generateLocalAgentOutput, localModelSummary } from "../agents/localModel.js";
import { db } from "../db/memoryDb.js";
import { graphService } from "../graph/graphService.js";

const now = () => new Date().toISOString();
const runningProjects = new Set<string>();

function activity(io: Server, projectId: string, message: string) {
  const item = { id: uuid(), projectId, message, createdAt: now() };
  db.activity.push(item);
  io.emit("activity:new", item);
}

function workEvent(
  io: Server,
  projectId: string,
  type: WorkEventType,
  title: string,
  detail: string,
  options: { taskId?: string; agentId?: string; filePath?: string; progress?: number } = {},
) {
  const item = { id: uuid(), projectId, type, title, detail, createdAt: now(), ...options };
  db.workEvents.push(item);
  io.emit("work:new", item);
  return item;
}

function updateTask(io: Server, task: Task, progress: number, currentStep: string, filePath?: string) {
  task.progress = Math.max(task.progress ?? 0, progress);
  task.currentStep = currentStep;
  task.filesTouched ??= [];
  if (filePath && !task.filesTouched.includes(filePath)) task.filesTouched.push(filePath);
  task.updatedAt = now();
  io.emit("task:updated", task);
}

function proposeExternalAction(
  io: Server,
  agent: Agent,
  task: Task,
  type: ExternalActionType,
  title: string,
  description: string,
  options: { platform?: "instagram" | "facebook" | "meta_ads" | "wallet" | "marketplace" | "bank" | "other"; amount?: number; currency?: string; simulated?: boolean } = {},
) {
  const action = {
    id: uuid(),
    projectId: task.projectId,
    taskId: task.id,
    agentId: agent.id,
    type,
    title,
    description,
    platform: options.platform,
    amount: options.amount,
    currency: options.currency,
    status: options.simulated ? "simulated" : "proposed",
    requiresHumanApproval: !options.simulated,
    createdAt: now(),
  } as const;
  db.externalActions.push(action);
  io.emit("external-action:new", action);
  workEvent(io, task.projectId, "external_action", title, description, { taskId: task.id, agentId: agent.id });
}

function walletTransaction(
  io: Server,
  agent: Agent,
  task: Task,
  type: "budget" | "hold" | "payment" | "revenue",
  amount: number,
  description: string,
  status: "simulated" | "requires_approval" | "approved" | "rejected" = "requires_approval",
) {
  const transaction = {
    id: uuid(),
    projectId: task.projectId,
    walletName: "Company Operating Wallet",
    agentId: agent.id,
    type,
    amount,
    currency: "USD",
    status,
    description,
    createdAt: now(),
  };
  db.walletTransactions.push(transaction);
  io.emit("wallet:new", transaction);
  workEvent(io, task.projectId, "wallet", `${type} $${amount}`, description, { taskId: task.id, agentId: agent.id });
}

export function createDefaultCompany(projectId: string) {
  const teamDefs = [
    ["Product Team", "product", "Transforms ideas into requirements and roadmap."],
    ["Design Team", "design", "Creates UX flows and interface plans."],
    ["Engineering Team", "engineering", "Builds frontend, backend, graph, and integrations."],
    ["Quality Team", "quality", "Tests and validates the product."],
    ["DevOps Team", "devops", "Builds, runs, and deploys safely."],
    ["Security Team", "security", "Reviews safety, permissions, and command risk."],
    ["Documentation Team", "docs", "Writes product and technical docs."],
    ["Sales Team", "sales", "Builds pipeline, pricing, outreach, and revenue plans."],
    ["Marketing Team", "marketing", "Creates content, social, paid ads, and brand campaigns."],
    ["Finance Team", "finance", "Owns simulated wallets, budgets, payments, and revenue ledger."],
    ["People Ops", "people", "Plans hiring, human worker contracts, and contractor pay proposals."],
    ["Business Operations", "operations", "Keeps the autonomous company cadence running."],
    ["Leadership", "leadership", "Strategy, supervision, and final approval."],
  ];

  const teams = teamDefs.map(([name, type, description]) => ({ id: uuid(), projectId, name, type, description }));
  db.teams.push(...teams);
  const teamByType = Object.fromEntries(teams.map((team) => [team.type, team.id]));
  const roleToTeam: Record<AgentRole, string> = {
    CEO_STRATEGY: teamByType.leadership,
    PRODUCT_MANAGER: teamByType.product,
    PROJECT_MANAGER: teamByType.product,
    UI_UX_DESIGNER: teamByType.design,
    TECH_LEAD: teamByType.engineering,
    FRONTEND_ENGINEER: teamByType.engineering,
    BACKEND_ENGINEER: teamByType.engineering,
    KNOWLEDGE_GRAPH_ENGINEER: teamByType.engineering,
    QA_ENGINEER: teamByType.quality,
    DEVOPS_ENGINEER: teamByType.devops,
    SECURITY_REVIEWER: teamByType.security,
    DOCUMENTATION_WRITER: teamByType.docs,
    SALES_AGENT: teamByType.sales,
    MARKETING_AGENT: teamByType.marketing,
    FINANCE_AGENT: teamByType.finance,
    HR_RECRUITER: teamByType.people,
    BUSINESS_OPERATIONS_AGENT: teamByType.operations,
    SUPERVISOR: teamByType.leadership,
  };

  const agents: Agent[] = (Object.keys(roleTemplates) as AgentRole[]).map((role) => ({
    id: uuid(),
    projectId,
    teamId: roleToTeam[role],
    name: roleTemplates[role].name,
    role,
    skills: roleTemplates[role].skills,
    status: "idle",
    modelProvider: "local",
    permissions: roleTemplates[role].permissions,
    memoryContext: roleTemplates[role].systemPrompt,
  }));
  db.agents.push(...agents);

  const projectNode = graphService.addNode(projectId, "Project", "Agentic Company Project", { projectId });
  for (const team of teams) {
    const teamNode = graphService.addNode(projectId, "Team", team.name, team);
    graphService.addEdge(projectId, projectNode.id, teamNode.id, "RELATED_TO");
  }
  for (const agent of agents) {
    const agentNode = graphService.addNode(projectId, "Agent", agent.name, { ...agent });
    const team = teams.find((item) => item.id === agent.teamId);
    const teamNode = db.graphNodes.find((node) => node.projectId === projectId && node.type === "Team" && node.label === team?.name);
    if (teamNode) graphService.addEdge(projectId, teamNode.id, agentNode.id, "RELATED_TO");
  }

  return { teams, agents };
}

export function generateInitialTasks(projectId: string, description: string) {
  const agentByRole = (role: AgentRole) => db.agents.find((agent) => agent.projectId === projectId && agent.role === role);
  const taskDefs: Array<[string, string, string, AgentRole, string[]]> = [
    ["Create Product Requirements Document", "Turn the product vision into PRD, user stories, and acceptance criteria.", "planning", "PRODUCT_MANAGER", ["PRD exists", "User stories exist"]],
    ["Create Go-To-Market Plan", "Define market segment, positioning, lead channels, and launch cadence.", "marketing", "MARKETING_AGENT", ["Campaign brief exists", "Social channel plan exists", "Ad proposal is approval-gated"]],
    ["Create Sales Pipeline", "Build ICP, prospecting plan, pricing assumptions, and outreach scripts.", "sales", "SALES_AGENT", ["Lead stages defined", "Outreach scripts created", "Revenue assumptions documented"]],
    ["Create Company Wallet and Budget Ledger", "Create a simulated operating wallet, budget holds, and approval-gated payment policies.", "finance", "FINANCE_AGENT", ["Wallet ledger exists", "Budget holds proposed", "No real payment is executed"]],
    ["Plan Human Worker Hiring", "Identify roles for human workers, draft job posts, rates, and approval-gated hiring actions.", "hiring", "HR_RECRUITER", ["Job post drafts exist", "Worker pay proposals exist", "Human approval required"]],
    ["Create Autonomous Operating Cadence", "Define the continuous operating loop across product, engineering, sales, marketing, finance, and hiring.", "operations", "BUSINESS_OPERATIONS_AGENT", ["Daily cadence exists", "Next-cycle tasks defined", "Risk checks included"]],
    ["Create Technical Architecture", "Define full-stack architecture, APIs, data models, and orchestration services.", "architecture", "TECH_LEAD", ["Architecture documented", "Service boundaries defined"]],
    ["Create UI/UX Design Plan", "Design dashboard, task board, graph view, agent console, and review center.", "design", "UI_UX_DESIGNER", ["Main pages defined", "Component hierarchy defined"]],
    ["Create Knowledge Graph Model", "Create node and edge schema for memory and agent context retrieval.", "graph", "KNOWLEDGE_GRAPH_ENGINEER", ["Node types created", "Context retrieval defined"]],
    ["Build Backend API Layer", "Implement project, team, agent, task, graph, review, and devops APIs.", "backend", "BACKEND_ENGINEER", ["REST APIs exist", "Socket events exist"]],
    ["Build Frontend Dashboard", "Implement dashboard, task board, graph visualization, and logs.", "frontend", "FRONTEND_ENGINEER", ["Dashboard renders", "Graph renders"]],
    ["Create QA Validation Plan", "Create test cases and acceptance validation logic.", "qa", "QA_ENGINEER", ["Test plan exists", "Acceptance checks exist"]],
    ["Create Security Review", "Review command safety, permissions, audit logs, and agent boundaries.", "security", "SECURITY_REVIEWER", ["Unsafe commands blocked", "Permission model reviewed"]],
    ["Create README and Setup Docs", "Write setup, architecture, API, and usage documentation.", "docs", "DOCUMENTATION_WRITER", ["README exists", "Architecture explained"]],
  ];

  const tasks: Task[] = taskDefs.map(([title, summary, type, role, acceptanceCriteria]) => {
    const agent = agentByRole(role);
    return {
      id: uuid(),
      projectId,
      title,
      description: `${summary}\n\nOriginal project idea: ${description}`,
      type,
      priority: "high",
      status: "ready",
      assignedAgentId: agent?.id,
      dependsOn: [],
      acceptanceCriteria,
      reviewStatus: "pending",
      progress: 0,
      currentStep: "Queued",
      filesTouched: [],
      createdAt: now(),
      updatedAt: now(),
    };
  });

  db.tasks.push(...tasks);
  addTasksToGraph(projectId, tasks);

  return tasks;
}

function addTasksToGraph(projectId: string, tasks: Task[]) {
  const projectNode = db.graphNodes.find((node) => node.projectId === projectId && node.type === "Project");
  for (const task of tasks) {
    const taskNode = graphService.addNode(projectId, "Task", task.title, { ...task });
    if (projectNode) graphService.addEdge(projectId, projectNode.id, taskNode.id, "HAS_TASK");
    const agent = db.agents.find((item) => item.id === task.assignedAgentId);
    const agentNode = db.graphNodes.find((node) => node.projectId === projectId && node.type === "Agent" && node.label === agent?.name);
    if (agentNode) graphService.addEdge(projectId, taskNode.id, agentNode.id, "ASSIGNED_TO");
  }
}

export function generateGrowthTasks(projectId: string, cycle: number) {
  const agentByRole = (role: AgentRole) => db.agents.find((agent) => agent.projectId === projectId && agent.role === role);
  const taskDefs: Array<[string, string, string, AgentRole, string[]]> = [
    [`Growth Cycle ${cycle}: Build Lead Magnet`, "Create a new customer acquisition asset, landing page copy, and measurement plan.", "marketing", "MARKETING_AGENT", ["Lead magnet drafted", "Metrics defined"]],
    [`Growth Cycle ${cycle}: Prospect and Qualify Leads`, "Create a lead batch, qualification criteria, and outreach scripts.", "sales", "SALES_AGENT", ["Lead batch plan exists", "Outreach scripts exist"]],
    [`Growth Cycle ${cycle}: Budget and Payment Controls`, "Review campaign budget, worker payment reserves, and revenue assumptions.", "finance", "FINANCE_AGENT", ["Budget updated", "Payment controls documented"]],
    [`Growth Cycle ${cycle}: Hire External Help`, "Identify a human worker task, write the job post, and propose payment terms.", "hiring", "HR_RECRUITER", ["Job post exists", "Approval-gated payment proposal exists"]],
    [`Growth Cycle ${cycle}: Operations Retrospective`, "Review output, risks, bottlenecks, and next actions for the autonomous company.", "operations", "BUSINESS_OPERATIONS_AGENT", ["Retrospective exists", "Next actions defined"]],
  ];

  const tasks: Task[] = taskDefs.map(([title, description, type, role, acceptanceCriteria]) => {
    const agent = agentByRole(role);
    return {
      id: uuid(),
      projectId,
      title,
      description,
      type,
      priority: "high",
      status: "ready",
      assignedAgentId: agent?.id,
      dependsOn: [],
      acceptanceCriteria,
      reviewStatus: "pending",
      progress: 0,
      currentStep: "Queued",
      filesTouched: [],
      createdAt: now(),
      updatedAt: now(),
    };
  });

  db.tasks.push(...tasks);
  addTasksToGraph(projectId, tasks);
  return tasks;
}

function simulatedAgentOutput(agent: Agent, task: Task, context: unknown) {
  return {
    status: "completed",
    summary: `${agent.name} completed: ${task.title}`,
    filesChanged: [`docs/${task.type}-${task.id.slice(0, 6)}.md`],
    decisions: [`Use graph context before executing ${task.type} work.`, `Link ${task.type} output to task and agent nodes.`],
    bugsFound: [],
    testsAdded: task.type === "qa" ? ["acceptance-checklist.md"] : [],
    contextUsed: context,
  };
}

async function agentOutput(agent: Agent, task: Task, context: unknown) {
  if (process.env.ACM_AGENT_MODE === "simulated") return simulatedAgentOutput(agent, task, context);
  return generateLocalAgentOutput(agent, task, context);
}

function createBusinessOperations(io: Server, agent: Agent, task: Task) {
  if (task.type === "marketing") {
    proposeExternalAction(io, agent, task, "create_social_account", "Reserve Instagram business identity", "Prepare an Instagram business profile draft. This does not create a real account until approved.", { platform: "instagram" });
    proposeExternalAction(io, agent, task, "run_ad_campaign", "Launch Meta awareness ad", "Draft a Meta/Facebook ad campaign with creative, audience, and budget. Real ad spend requires approval.", { platform: "meta_ads", amount: 250, currency: "USD" });
    walletTransaction(io, agent, task, "hold", 250, "Proposed launch ad budget hold for Meta campaign.");
  }

  if (task.type === "sales") {
    proposeExternalAction(io, agent, task, "register_vendor", "Create CRM lead workspace", "Prepare a lead pipeline workspace and outreach queue. No real outreach is sent without approval.", { platform: "other" });
    walletTransaction(io, agent, task, "revenue", 1200, "Projected first-cycle sales pipeline value.", "simulated");
  }

  if (task.type === "finance") {
    proposeExternalAction(io, agent, task, "create_wallet", "Create operating wallet", "Create a controlled company operating wallet record. Real wallet custody stays outside agent control.", { platform: "wallet", simulated: true });
    walletTransaction(io, agent, task, "budget", 10000, "Simulated operating budget assigned to the company wallet.", "simulated");
  }

  if (task.type === "hiring") {
    proposeExternalAction(io, agent, task, "hire_worker", "Hire contractor for design QA", "Draft a human contractor job post and payment terms. Hiring and payment require approval.", { platform: "marketplace", amount: 300, currency: "USD" });
    proposeExternalAction(io, agent, task, "send_payment", "Reserve contractor payment", "Propose contractor payment after accepted work is reviewed.", { platform: "bank", amount: 300, currency: "USD" });
    walletTransaction(io, agent, task, "payment", 300, "Approval-gated contractor payment proposal.");
  }

  if (task.type === "operations") {
    proposeExternalAction(io, agent, task, "register_vendor", "Open operations vendor checklist", "Prepare vendor/account setup checklist for social, ads, analytics, payment, and worker marketplaces.", { platform: "other" });
  }
}

export async function runTask(io: Server, taskId: string) {
  const task = db.tasks.find((item) => item.id === taskId);
  if (!task) throw new Error("Task not found");
  const agent = db.agents.find((item) => item.id === task.assignedAgentId);
  if (!agent) throw new Error("Assigned agent not found");

  task.status = "in_progress";
  task.updatedAt = now();
  agent.status = "working";
  agent.currentTaskId = task.id;
  activity(io, task.projectId, `${agent.name} started ${task.title} using ${process.env.ACM_AGENT_MODE === "simulated" ? "simulation" : localModelSummary()}`);
  updateTask(io, task, 5, "Claimed task and loaded assignment");
  workEvent(io, task.projectId, "think", `${agent.name} claimed task`, `Planning work for ${task.title}.`, { taskId: task.id, agentId: agent.id, progress: 5 });
  io.emit("task:updated", task);
  io.emit("agent:updated", agent);

  let output;
  try {
    const contextFile = `graph/context/${task.id}.json`;
    updateTask(io, task, 15, "Reading graph context", contextFile);
    workEvent(io, task.projectId, "read_file", "Read task context", `Loaded project, graph, decisions, activity, and assigned agent memory for ${task.title}.`, { taskId: task.id, agentId: agent.id, filePath: contextFile, progress: 15 });
    const context = graphService.getContextForTask(task.projectId, task.id);

    updateTask(io, task, 35, "Calling local model");
    workEvent(io, task.projectId, "model_call", "Local Gemma model call", `${agent.name} is asking ${localModelSummary()} to produce task output.`, { taskId: task.id, agentId: agent.id, progress: 35 });
    output = await agentOutput(agent, task, context);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown local model error";
    if (process.env.LOCAL_MODEL_REQUIRED === "1") {
      task.output = JSON.stringify({ status: "failed", error: message, model: localModelSummary() }, null, 2);
      task.status = "failed";
      task.progress = 100;
      task.currentStep = `Failed: ${message}`;
      task.updatedAt = now();
      agent.status = "blocked";
      agent.currentTaskId = undefined;
      activity(io, task.projectId, `${agent.name} failed ${task.title}: ${message}`);
      io.emit("task:updated", task);
      io.emit("agent:updated", agent);
      return task;
    }

    activity(io, task.projectId, `${agent.name} local model call failed for ${localModelSummary()}; falling back to simulation.`);
    output = simulatedAgentOutput(agent, task, graphService.getContextForTask(task.projectId, task.id));
    output.decisions.push(`Local model fallback used because ${localModelSummary()} returned: ${message}`);
  }

  const artifactPath = output.filesChanged[0];
  updateTask(io, task, 72, "Writing artifact", artifactPath);
  workEvent(io, task.projectId, "write_file", "Write artifact", `${agent.name} is writing ${artifactPath}.`, { taskId: task.id, agentId: agent.id, filePath: artifactPath, progress: 72 });
  task.output = JSON.stringify(output, null, 2);
  task.status = "in_review";
  task.updatedAt = now();
  agent.status = "idle";
  agent.currentTaskId = undefined;
  const rawOutput = "raw" in output && typeof output.raw === "string" ? output.raw : "";
  db.artifacts.push({
    id: uuid(),
    projectId: task.projectId,
    taskId: task.id,
    filePath: artifactPath,
    content: `# ${task.title}\n\n${output.summary}\n\n## Decisions\n${output.decisions.map((decision) => `- ${decision}`).join("\n")}${rawOutput ? `\n\n## Raw Gemma Response\n\n${rawOutput}` : ""}`,
    createdAt: now(),
  });
  createBusinessOperations(io, agent, task);
  updateTask(io, task, 90, "Submitted for supervisor review", artifactPath);

  const taskNode = db.graphNodes.find((node) => node.projectId === task.projectId && node.type === "Task" && node.label === task.title);
  for (const decision of output.decisions) {
    const decisionNode = graphService.addNode(task.projectId, "Decision", decision, { taskId: task.id, agentId: agent.id });
    if (taskNode) graphService.addEdge(task.projectId, taskNode.id, decisionNode.id, "RELATED_TO");
  }

  activity(io, task.projectId, `${agent.name} completed ${task.title}. Waiting for supervisor review.`);
  io.emit("task:updated", task);
  io.emit("agent:updated", agent);
  io.emit("graph:updated", graphService.getGraph(task.projectId));
  await supervisorReview(io, task.id);
  return task;
}

export async function supervisorReview(io: Server, taskId: string) {
  const task = db.tasks.find((item) => item.id === taskId);
  if (!task) throw new Error("Task not found");

  await new Promise((resolve) => setTimeout(resolve, 500));
  task.status = "done";
  task.reviewStatus = "approved";
  task.progress = 100;
  task.currentStep = "Supervisor approved";
  task.updatedAt = now();
  const taskNode = db.graphNodes.find((node) => node.projectId === task.projectId && node.type === "Task" && node.label === task.title);
  const approvedNode = graphService.addNode(task.projectId, "Decision", `Supervisor approved ${task.title}`, { taskId: task.id });
  if (taskNode) graphService.addEdge(task.projectId, taskNode.id, approvedNode.id, "APPROVED_BY");

  activity(io, task.projectId, `Supervisor approved ${task.title}`);
  workEvent(io, task.projectId, "review", "Supervisor approval", `Approved ${task.title}.`, { taskId: task.id, progress: 100 });
  io.emit("task:updated", task);
  io.emit("graph:updated", graphService.getGraph(task.projectId));
}

export async function runProject(io: Server, projectId: string, options: { shouldStop?: () => boolean } = {}) {
  const project = db.projects.find((item) => item.id === projectId);
  if (!project) throw new Error("Project not found");
  if (runningProjects.has(projectId)) {
    activity(io, projectId, `Project ${project.name} is already running.`);
    return;
  }

  runningProjects.add(projectId);
  project.status = "active";
  activity(io, projectId, `Project ${project.name} started.`);
  io.emit("project:updated", project);

  try {
    const ready = db.tasks.filter((task) => task.projectId === projectId && task.status === "ready");
    const concurrency = process.env.ACM_AGENT_MODE === "simulated" ? ready.length : Number(process.env.LOCAL_MODEL_CONCURRENCY || 1);
    for (let index = 0; index < ready.length; index += concurrency) {
      if (options.shouldStop?.()) {
        activity(io, projectId, `Project ${project.name} paused after the current safe step.`);
        break;
      }
      await Promise.all(ready.slice(index, index + concurrency).map((task) => runTask(io, task.id)));
    }

    const hasReadyWork = db.tasks.some((task) => task.projectId === projectId && task.status === "ready");
    project.status = db.tasks.some((task) => task.projectId === projectId && task.status === "failed") ? "failed" : hasReadyWork ? "review" : "done";
    project.updatedAt = now();
    activity(io, projectId, project.status === "failed" ? `Project ${project.name} stopped with failed tasks.` : project.status === "review" ? `Project ${project.name} paused with ready work remaining.` : `Project ${project.name} completed all available tasks.`);
    io.emit("project:updated", project);
  } finally {
    runningProjects.delete(projectId);
  }
}

function getOrCreateAutopilot(projectId: string) {
  let autopilot = db.autopilots.find((item) => item.projectId === projectId);
  if (!autopilot) {
    autopilot = {
      projectId,
      enabled: false,
      cyclesCompleted: 0,
      maxCycles: Number(process.env.ACM_AUTOPILOT_MAX_CYCLES || 3),
      updatedAt: now(),
    };
    db.autopilots.push(autopilot);
  }
  return autopilot;
}

export function getAutopilot(projectId: string) {
  return getOrCreateAutopilot(projectId);
}

export function stopAutopilot(io: Server, projectId: string) {
  const autopilot = getOrCreateAutopilot(projectId);
  autopilot.enabled = false;
  autopilot.updatedAt = now();
  activity(io, projectId, "Autopilot stopped.");
  io.emit("autopilot:updated", autopilot);
  return autopilot;
}

export async function startAutopilot(io: Server, projectId: string) {
  const project = db.projects.find((item) => item.id === projectId);
  if (!project) throw new Error("Project not found");
  const autopilot = getOrCreateAutopilot(projectId);
  if (autopilot.enabled) return autopilot;

  autopilot.enabled = true;
  autopilot.updatedAt = now();
  activity(io, projectId, `Autopilot started for ${project.name}.`);
  workEvent(io, projectId, "think", "Autopilot started", "The company will keep generating growth, sales, finance, hiring, and operations cycles until stopped or the cycle limit is reached.");
  io.emit("autopilot:updated", autopilot);

  while (autopilot.enabled && autopilot.cyclesCompleted < autopilot.maxCycles) {
    const hasOpenWork = db.tasks.some((task) => task.projectId === projectId && ["ready", "in_progress", "in_review"].includes(task.status));
    if (!hasOpenWork) {
      const cycle = autopilot.cyclesCompleted + 1;
      const growthTasks = generateGrowthTasks(projectId, cycle);
      activity(io, projectId, `Autopilot created growth cycle ${cycle} with ${growthTasks.length} new tasks.`);
      workEvent(io, projectId, "think", `Growth cycle ${cycle}`, "Created new marketing, sales, finance, hiring, and operations tasks for the next company loop.");
      for (const task of growthTasks) io.emit("task:updated", task);
      io.emit("graph:updated", graphService.getGraph(projectId));
    }

    await runProject(io, projectId, { shouldStop: () => !autopilot.enabled });
    if (!autopilot.enabled) break;
    if (db.tasks.some((task) => task.projectId === projectId && task.status === "failed")) break;

    autopilot.cyclesCompleted += 1;
    autopilot.updatedAt = now();
    io.emit("autopilot:updated", autopilot);
  }

  autopilot.enabled = false;
  autopilot.updatedAt = now();
  activity(io, projectId, `Autopilot finished after ${autopilot.cyclesCompleted} cycle${autopilot.cyclesCompleted === 1 ? "" : "s"}.`);
  io.emit("autopilot:updated", autopilot);
  return autopilot;
}
