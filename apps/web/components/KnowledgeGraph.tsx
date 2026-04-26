"use client";

import { Background, Controls, MiniMap, ReactFlow } from "@xyflow/react";
import { GraphEdge, GraphNode } from "@acm/shared";

export function KnowledgeGraph({ nodes, edges }: { nodes: GraphNode[]; edges: GraphEdge[] }) {
  const flowNodes = nodes.map((node, index) => ({
    id: node.id,
    position: { x: (index % 5) * 235, y: Math.floor(index / 5) * 145 },
    data: { label: `${node.type}: ${node.label}` },
    style: {
      background: "#151a17",
      color: "#f3f7f1",
      border: "1px solid #334139",
      borderRadius: 8,
      padding: 10,
      width: 190,
    },
  }));

  const flowEdges = edges.map((edge) => ({
    id: edge.id,
    source: edge.sourceNodeId,
    target: edge.targetNodeId,
    label: edge.type,
  }));

  return (
    <div className="graph">
      <ReactFlow nodes={flowNodes} edges={flowEdges} fitView>
        <MiniMap />
        <Controls />
        <Background />
      </ReactFlow>
    </div>
  );
}
