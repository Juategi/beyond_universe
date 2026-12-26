import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import { UNIVERSE_VERSION, type HealthResponse } from "@universe/shared";
import Fastify, { type FastifyInstance } from "fastify";

import { z } from "zod";
import { authRoutes, settings, type Settings } from "./auth.js";
import { connect, type Database } from "./database.js";
import { Problem } from "./governance.js";
import { Repository } from "./repository.js";
import { directoryRoutes } from "./directory.js";
import { pullRoutes, pullSource, type PullSource } from "./pulls.js";
import { routes } from "./routes.js";

export async function buildApp(
  options: {
    logger?: boolean;
    db?: Database;
    cfg?: Settings;
    repo?: Repository;
    config?: string;
    pulls?: PullSource;
  } = {},
): Promise<FastifyInstance> {
  const cfg = options.cfg ?? settings();
  const app = Fastify({
    logger: options.logger ?? false,
    logController: new Fastify.LogController({ disableRequestLogging: true }),
    ajv: { customOptions: { removeAdditional: false, coerceTypes: false } },
  });
  app.setErrorHandler((error, req, reply) => {
    if (error instanceof Problem) return reply.code(error.statusCode).send({ message: error.message });
    if (
      error instanceof z.ZodError ||
      (error instanceof Error && "statusCode" in error && error.statusCode === 400)
    )
      return reply.code(400).send({ message: "Datos no válidos. Revisa los campos." });
    req.log.error({ name: error instanceof Error ? error.name : "Error" }, "Error de plataforma");
    return reply.code(500).send({ message: "No se pudo completar la operación." });
  });

  await app.register(swagger, {
    openapi: {
      info: {
        title: "Universe Platform API",
        description:
          "Propuestas, votos y agentes. Las escrituras humanas exigen la cookie de Steam y X-Universe con valor 1. Los agentes usan Bearer y nunca votan.",
        version: UNIVERSE_VERSION,
      },
      components: {
        securitySchemes: {
          agent: { type: "http", scheme: "bearer" },
          session: { type: "apiKey", in: "cookie", name: "universe" },
          csrf: { type: "apiKey", in: "header", name: "X-Universe" },
        },
      },
    },
  });
  await app.register(swaggerUi, { routePrefix: "/docs" });

  app.get(
    "/health",
    {
      schema: {
        tags: ["system"],
        summary: "Estado del servicio",
        response: {
          200: {
            type: "object",
            required: ["status", "service", "version"],
            properties: {
              status: { type: "string", enum: ["ok"] },
              service: { type: "string", enum: ["platform"] },
              version: { type: "string" },
            },
          },
        },
      },
    },
    async (): Promise<HealthResponse> => ({ status: "ok", service: "platform", version: UNIVERSE_VERSION }),
  );

  const connection = options.db ? { db: options.db, close: async () => {} } : await connect();
  app.addHook("onClose", () => connection.close());
  const repo =
    options.repo ??
    (!options.db && process.env.UNIVERSE_REPO
      ? new Repository(process.env.UNIVERSE_REPO, process.env.ARTIFACTS_DIR ?? "data/artifacts", cfg.key)
      : undefined);
  await authRoutes(app, connection.db, cfg);
  directoryRoutes(app, connection.db, cfg);
  routes(app, connection.db, cfg, repo, options.config);
  pullRoutes(app, connection.db, cfg, options.pulls ?? pullSource(cfg.now), options.config);
  return app;
}
