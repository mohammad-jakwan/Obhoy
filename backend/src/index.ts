import "dotenv/config";
import { createServer } from "node:http";
import cors from "cors";
import express from "express";
import { Server } from "socket.io";

const port = Number(process.env.PORT ?? 4000);
const frontendOrigin = process.env.FRONTEND_ORIGIN ?? "http://localhost:3000";

const app = express();
app.use(cors({ origin: frontendOrigin }));
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "obhoy-backend" });
});

const httpServer = createServer(app);

// Live help status and the Triage bell will run over this socket.
const io = new Server(httpServer, {
  cors: { origin: frontendOrigin },
});

io.on("connection", (socket) => {
  console.log(`socket connected: ${socket.id}`);
  socket.on("disconnect", () => {
    console.log(`socket disconnected: ${socket.id}`);
  });
});

httpServer.listen(port, () => {
  console.log(`Obhoy backend listening on http://localhost:${port}`);
});
