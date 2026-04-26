import { Agent, AutopilotState, ExternalAction, GraphEdge, GraphNode, Project, Task, Team, WalletTransaction, WorkEvent } from "@acm/shared";

export const db = {
  projects: [] as Project[],
  teams: [] as Team[],
  agents: [] as Agent[],
  tasks: [] as Task[],
  graphNodes: [] as GraphNode[],
  graphEdges: [] as GraphEdge[],
  activity: [] as { id: string; projectId: string; message: string; createdAt: string }[],
  artifacts: [] as { id: string; projectId: string; taskId: string; filePath: string; content: string; createdAt: string }[],
  workEvents: [] as WorkEvent[],
  externalActions: [] as ExternalAction[],
  walletTransactions: [] as WalletTransaction[],
  autopilots: [] as AutopilotState[],
};
