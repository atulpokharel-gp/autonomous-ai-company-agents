import express from "express";
import { Server } from "socket.io";
import { v4 as uuid } from "uuid";
import { createDefaultCompany, generateInitialTasks, getAutopilot, runProject, runTask, startAutopilot, stopAutopilot } from "../orchestration/orchestrator.js";
import { runSafeCommand } from "../devops/commandRunner.js";
import { db } from "../db/memoryDb.js";
import { graphService } from "../graph/graphService.js";
import { getLocalModelStatus } from "../agents/localModel.js";

const now = () => new Date().toISOString();

export function createRoutes(io: Server) {
  const router = express.Router();

  router.get("/health", (_req, res) => res.json({ ok: true, service: "autonomous-ai-company-agents-api" }));
  router.get("/model/status", async (_req, res) => res.json(await getLocalModelStatus()));

  router.post("/projects", (req, res) => {
    const { name, description } = req.body;
    if (!name || !description) return res.status(400).json({ error: "name and description are required" });
    const project = { id: uuid(), name, description, status: "planning" as const, createdAt: now(), updatedAt: now() };
    db.projects.push(project);
    const company = createDefaultCompany(project.id);
    const tasks = generateInitialTasks(project.id, description);
    io.emit("project:created", project);
    res.status(201).json({ project, company, tasks });
  });

  router.get("/projects", (_req, res) => res.json(db.projects));
  router.get("/projects/:id", (req, res) => res.json(db.projects.find((project) => project.id === req.params.id) ?? { error: "Project not found" }));
  router.get("/projects/:id/teams", (req, res) => res.json(db.teams.filter((team) => team.projectId === req.params.id)));
  router.get("/projects/:id/agents", (req, res) => res.json(db.agents.filter((agent) => agent.projectId === req.params.id)));
  router.get("/projects/:id/tasks", (req, res) => res.json(db.tasks.filter((task) => task.projectId === req.params.id)));
  router.get("/projects/:id/activity", (req, res) => res.json(db.activity.filter((item) => item.projectId === req.params.id).slice(-100)));
  router.get("/projects/:id/artifacts", (req, res) => res.json(db.artifacts.filter((item) => item.projectId === req.params.id)));
  router.get("/projects/:id/work-events", (req, res) => res.json(db.workEvents.filter((item) => item.projectId === req.params.id).slice(-200)));
  router.get("/projects/:id/external-actions", (req, res) => res.json(db.externalActions.filter((item) => item.projectId === req.params.id)));
  router.get("/projects/:id/wallet-transactions", (req, res) => res.json(db.walletTransactions.filter((item) => item.projectId === req.params.id)));
  router.get("/projects/:id/autopilot", (req, res) => res.json(getAutopilot(req.params.id)));
  router.get("/projects/:id/graph", (req, res) => res.json(graphService.getGraph(req.params.id)));
  router.get("/projects/:id/graph/context/:taskId", (req, res) => res.json(graphService.getContextForTask(req.params.id, req.params.taskId)));

  router.post("/tasks/:id/run", async (req, res) => {
    try {
      res.json(await runTask(io, req.params.id));
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : "Unknown error" });
    }
  });

  router.post("/projects/:id/run", (req, res) => {
    runProject(io, req.params.id).catch((error) => console.error(error));
    res.json({ ok: true, message: "Project run started" });
  });

  router.post("/projects/:id/autopilot/start", (req, res) => {
    startAutopilot(io, req.params.id).catch((error) => console.error(error));
    res.json({ ok: true, message: "Autopilot started" });
  });

  router.post("/projects/:id/autopilot/stop", (req, res) => {
    res.json(stopAutopilot(io, req.params.id));
  });

  router.post("/projects/:id/run-command", async (req, res) => {
    const result = await runSafeCommand(req.body.command);
    db.activity.push({ id: uuid(), projectId: req.params.id, message: `DevOps command: ${req.body.command} -> ${result.ok ? "ok" : "failed"}`, createdAt: now() });
    res.json(result);
  });

  return router;
}
