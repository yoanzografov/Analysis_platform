import express from "express";
import path from "path";
import dotenv from "dotenv";
import apiHandler from "./api/[...path]";

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.set("trust proxy", 1);
app.use(express.json({ limit: "5mb" }));

// Lightweight health check endpoint for Render / load balancers (zero external API usage)
app.get("/healthz", (_req, res) => {
  res.status(200).json({ ok: true, uptimeSec: Math.round(process.uptime()), timestamp: new Date().toISOString() });
});

// Unified API Router — delegates ALL /api/* routes to the single source of truth (api/[...path].ts)
// Ensures 100% parity across Render, local dev, and Vercel with persistent in-memory RAM caching on Render.
app.all("/api/*", async (req, res) => {
  try {
    await apiHandler(req as any, res as any);
  } catch (err: any) {
    console.error("[Express API Error]", req.url, err?.message || err);
    if (!res.headersSent) {
      res.status(500).json({ error: err?.message || "Internal Server Error" });
    }
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    // Dynamically import Vite only in development so production never requires devDependencies at runtime
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    // Cache hashed Vite assets aggressively; keep index.html fresh
    app.use(
      "/assets",
      express.static(path.join(distPath, "assets"), {
        maxAge: "1y",
        immutable: true,
      })
    );
    app.use(express.static(distPath, { maxAge: "1h" }));
    app.get("*", (_req, res) => {
      res.setHeader("Cache-Control", "no-cache");
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  // Listen on 0.0.0.0:$PORT for Render & local runs (skip only inside Vercel serverless runtime)
  if (!process.env.VERCEL) {
    app.listen(PORT, "0.0.0.0", () => {
      console.log(`[RayVes Server] Listening on http://0.0.0.0:${PORT} (NODE_ENV=${process.env.NODE_ENV || "development"})`);
    });
  }
}

startServer();

export default app;
