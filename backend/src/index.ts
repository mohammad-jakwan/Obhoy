import { createServer } from "node:http";
import { Server } from "socket.io";
import { config } from "./config.js";
import { prisma } from "./db.js";
import { createApp } from "./app.js";
import { CaseService } from "./cases/service.js";
import { classifierFromEnv } from "./ai/classify.js";
import { socketNotifier } from "./notify.js";
import { attachSockets } from "./socket.js";

// Express is handed to the server up front (Socket.io then serves only its own path);
// it is built below, once the case service exists.
let app: ReturnType<typeof createApp> | undefined;
const httpServer = createServer((req, res) => app!(req, res));

// Live help status (family, by case code) and the Triage bell (staff, by hospital).
const io = new Server(httpServer, { cors: { origin: config.frontendOrigins } });
attachSockets(io, prisma);

const cases = new CaseService(prisma, { notifier: socketNotifier(io), demoMode: config.demoMode, classifier: classifierFromEnv() });
app = createApp({ prisma, cases });

// Round time-outs and bed holds run out on this timer (every second, never overlapping).
let ticking = false;
setInterval(() => {
  if (ticking) return;
  ticking = true;
  cases
    .tick()
    .catch((err) => console.error("tick failed", err))
    .finally(() => (ticking = false));
}, 1000);

httpServer.listen(config.port, () => {
  console.log(`Obhoy backend listening on http://localhost:${config.port} (${config.demoMode ? "demo mode: 20 s rounds" : "180 s rounds"})`);
});
