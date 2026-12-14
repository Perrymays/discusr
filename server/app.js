import path from "node:path";
import express from "express";
import { receiveStripeWebhook } from "./billing.js";
import { config } from "./config.js";
import { closeDb } from "./db.js";
import { HttpError } from "./http.js";
import { api } from "./routes.js";
import { migrate } from "./schema.js";
import { seedIfEmpty } from "./seed.js";
import { prepareProduction } from "./production.js";
import { postPageHtml } from "./share-page.js";
import { readStoredImage } from "./storage.js";

export async function createApp({ vite = process.env.NODE_ENV !== "production" && process.env.NODE_ENV !== "test" } = {}) {
  await migrate();
  // Production never seeds demo users or demo content, and removes any that an earlier boot created.
  if (!config.isProd && process.env.DISCUSR_SKIP_SEED !== "1" && process.env.NODE_ENV !== "test") await seedIfEmpty();
  await prepareProduction();

  const app = express();
  app.disable("x-powered-by");
  if (config.isProd) app.set("trust proxy", 1);
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "same-origin");
    res.setHeader("X-Frame-Options", "DENY");
    next();
  });
  // Stripe signs the exact bytes. This has to run before the JSON parser.
  app.post(
    "/api/stripe/webhook",
    express.raw({ type: "application/json", limit: "1mb" }),
    (req, res, next) => {
      receiveStripeWebhook(req, res).catch(next);
    },
  );
  app.use(express.json({ limit: "8mb" }));
  app.get(/^\/uploads\/(.+)$/, async (req, res, next) => {
    try {
      const image = await readStoredImage(req.params[0]);
      if (!image) {
        res.status(404).end();
        return;
      }
      res.setHeader("Content-Type", image.contentType);
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      res.setHeader("Content-Length", String(image.data.length));
      res.end(image.data);
    } catch (error) {
      next(error);
    }
  });
  app.use("/api", api);

  let viteServer = null;
  app.get("/post/:id", async (req, res, next) => {
    try {
      const html = await postPageHtml(req.params.id);
      if (viteServer) {
        const transformed = await viteServer.transformIndexHtml(req.originalUrl, html);
        res.status(200).type("html").send(transformed);
        return;
      }
      res.status(200).type("html").send(html);
    } catch (error) {
      next(error);
    }
  });
  if (config.isProd) {
    const dist = path.join(config.root, "dist");
    app.use(express.static(dist, { index: false }));
    app.get(/.*/, (req, res, next) => {
      if (req.path.startsWith("/api") || req.path.startsWith("/uploads")) return next();
      res.sendFile(path.join(dist, "index.html"));
    });
  } else if (vite) {
    const { createServer: createViteServer } = await import("vite");
    viteServer = await createViteServer({
      root: config.root,
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(viteServer.middlewares);
  }

  app.use((error, req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    if (error instanceof HttpError) {
      res.status(error.status).json({ error: error.message, ...error.extra });
      return;
    }
    if (error?.type === "entity.parse.failed") {
      res.status(400).json({ error: "That request could not be read." });
      return;
    }
    if (error?.status && error.status < 500) {
      res.status(error.status).json({ error: error.message || "Request failed." });
      return;
    }
    console.error(error);
    res.status(500).json({ error: "Something went wrong." });
  });

  return {
    app,
    async close() {
      if (viteServer) await viteServer.close();
      await closeDb();
    },
  };
}
