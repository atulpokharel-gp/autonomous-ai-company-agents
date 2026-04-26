import { v4 as uuid } from "uuid";
import { GraphEdgeType, GraphNodeType } from "@acm/shared";
import { db } from "../db/memoryDb.js";

const now = () => new Date().toISOString();

export const graphService = {
  addNode(projectId: string, type: GraphNodeType, label: string, metadata: Record<string, unknown> = {}) {
    const node = { id: uuid(), projectId, type, label, metadata, createdAt: now(), updatedAt: now() };
    db.graphNodes.push(node);
    return node;
  },

  addEdge(projectId: string, sourceNodeId: string, targetNodeId: string, type: GraphEdgeType, metadata: Record<string, unknown> = {}) {
    const edge = { id: uuid(), projectId, sourceNodeId, targetNodeId, type, metadata, createdAt: now() };
    db.graphEdges.push(edge);
    return edge;
  },

  getGraph(projectId: string) {
    return {
      nodes: db.graphNodes.filter((node) => node.projectId === projectId),
      edges: db.graphEdges.filter((edge) => edge.projectId === projectId),
    };
  },

  getContextForTask(projectId: string, taskId: string) {
    const task = db.tasks.find((item) => item.id === taskId && item.projectId === projectId);
    const project = db.projects.find((item) => item.id === projectId);
    const assignedAgent = task?.assignedAgentId ? db.agents.find((agent) => agent.id === task.assignedAgentId) : undefined;
    const graph = this.getGraph(projectId);

    return {
      project,
      task,
      assignedAgent,
      relatedNodes: graph.nodes.filter((node) => task && JSON.stringify(node).toLowerCase().includes(task.type.toLowerCase())),
      recentDecisions: graph.nodes.filter((node) => node.type === "Decision").slice(-10),
      knownBugs: graph.nodes.filter((node) => node.type === "Bug").slice(-10),
      recentActivity: db.activity.filter((item) => item.projectId === projectId).slice(-20),
    };
  },
};
