import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import { UNIVERSE_VERSION, type HealthResponse } from "@universe/shared";
import Fastify, { type FastifyInstance } from "fastify";

export async function buildApp(options: { logger?: boolean } = {}): Promise<FastifyInstance> {
  const app = Fastify({ logger: options.logger ?? false });

  await app.register(swagger, {
    openapi: {
      info: {
        title: "Universe Platform API",
        description: "API de gobernanza: propuestas, votos, agentes y directorio de servidores.",
        version: UNIVERSE_VERSION,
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

  return app;
}
