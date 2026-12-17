import { createServer } from "node:http";
import { Server } from "socket.io";
import { config } from "./config.js";
import { prisma } from "./db.js";
import { createApp } from "./app.js";
import { attachSockets } from "./socket.js";

const app = createApp({ prisma });
const httpServer = createServer(app);

// Live help status (family, by case code) and the Triage bell (staff, by hospital).
const io = new Server(httpServer, { cors: { origin: config.frontendOrigin } });
attachSockets(io, prisma);

httpServer.listen(config.port, () => {
  console.log(`Obhoy backend listening on http://localhost:${config.port}`);
});
