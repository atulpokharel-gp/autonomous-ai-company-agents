export type ProjectStatus = "planning" | "active" | "review" | "done" | "failed";
export type TaskStatus = "backlog" | "ready" | "in_progress" | "in_review" | "blocked" | "done" | "failed";
export type AgentStatus = "idle" | "working" | "reviewing" | "blocked" | "offline";
export type AgentRole =
  | "CEO_STRATEGY"
  | "PRODUCT_MANAGER"
  | "PROJECT_MANAGER"
  | "UI_UX_DESIGNER"
  | "TECH_LEAD"
  | "FRONTEND_ENGINEER"
  | "BACKEND_ENGINEER"
  | "KNOWLEDGE_GRAPH_ENGINEER"
  | "QA_ENGINEER"
  | "DEVOPS_ENGINEER"
  | "SECURITY_REVIEWER"
  | "DOCUMENTATION_WRITER"
  | "SALES_AGENT"
  | "MARKETING_AGENT"
  | "FINANCE_AGENT"
  | "HR_RECRUITER"
  | "BUSINESS_OPERATIONS_AGENT"
  | "SUPERVISOR";
export type GraphNodeType = "Project" | "Task" | "Agent" | "Team" | "File" | "Decision" | "Bug" | "Test" | "Build" | "Deployment" | "UserRequirement";
export type GraphEdgeType = "HAS_TASK" | "ASSIGNED_TO" | "DEPENDS_ON" | "IMPLEMENTS" | "MODIFIES" | "VALIDATED_BY" | "APPROVED_BY" | "REJECTED_BY" | "RELATED_TO";
export type WorkEventType = "think" | "read_file" | "write_file" | "model_call" | "external_action" | "wallet" | "hiring" | "review";
export type ExternalActionType = "create_social_account" | "run_ad_campaign" | "create_wallet" | "hire_worker" | "send_payment" | "register_vendor";
export type ExternalActionStatus = "proposed" | "approved" | "rejected" | "simulated";

export interface Project {
  id: string;
  name: string;
  description: string;
  status: ProjectStatus;
  createdAt: string;
  updatedAt: string;
}

export interface Team {
  id: string;
  projectId: string;
  name: string;
  type: string;
  description: string;
}

export interface Agent {
  id: string;
  projectId: string;
  teamId: string;
  name: string;
  role: AgentRole;
  skills: string[];
  status: AgentStatus;
  modelProvider: "claude" | "codex" | "openai" | "local" | "simulated";
  permissions: string[];
  memoryContext: string;
  currentTaskId?: string;
}

export interface Task {
  id: string;
  projectId: string;
  parentTaskId?: string;
  title: string;
  description: string;
  type: string;
  priority: "low" | "medium" | "high" | "critical";
  status: TaskStatus;
  assignedAgentId?: string;
  dependsOn: string[];
  acceptanceCriteria: string[];
  output?: string;
  reviewStatus?: "pending" | "approved" | "rejected";
  progress: number;
  currentStep: string;
  filesTouched: string[];
  createdAt: string;
  updatedAt: string;
}

export interface GraphNode {
  id: string;
  projectId: string;
  type: GraphNodeType;
  label: string;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface GraphEdge {
  id: string;
  projectId: string;
  sourceNodeId: string;
  targetNodeId: string;
  type: GraphEdgeType;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface WorkEvent {
  id: string;
  projectId: string;
  taskId?: string;
  agentId?: string;
  type: WorkEventType;
  title: string;
  detail: string;
  filePath?: string;
  progress?: number;
  createdAt: string;
}

export interface ExternalAction {
  id: string;
  projectId: string;
  taskId?: string;
  agentId?: string;
  type: ExternalActionType;
  title: string;
  description: string;
  platform?: "instagram" | "facebook" | "meta_ads" | "wallet" | "marketplace" | "bank" | "other";
  amount?: number;
  currency?: string;
  status: ExternalActionStatus;
  requiresHumanApproval: boolean;
  createdAt: string;
}

export interface WalletTransaction {
  id: string;
  projectId: string;
  walletName: string;
  agentId?: string;
  type: "budget" | "hold" | "payment" | "revenue";
  amount: number;
  currency: string;
  status: "simulated" | "requires_approval" | "approved" | "rejected";
  description: string;
  createdAt: string;
}

export interface AutopilotState {
  projectId: string;
  enabled: boolean;
  cyclesCompleted: number;
  maxCycles: number;
  updatedAt: string;
}
