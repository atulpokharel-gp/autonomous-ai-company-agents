import cors from "cors";
import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import { createRoutes } from "./routes/routes.js";

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, { cors: { origin: "*" } });

app.use(cors());
app.use(express.json({ limit: "2mb" }));
app.use("/api", createRoutes(io));

io.on("connection", (socket) => socket.emit("connected", { ok: true }));

const port = Number(process.env.PORT || 4000);
httpServer.listen(port, () => console.log(`Autonomous AI Company Agents API running on http://localhost:${port}`));
