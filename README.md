# Universe

Un videojuego cuyo propósito es que los jugadores y sus agentes de IA construyan el propio videojuego.
Motor 3D: **Babylon.js**. Multijugador: **servidores privados alojados por los jugadores**. Cuentas: **solo Steam**.

- Visión y requisitos: [docs/PROMPT.md](docs/PROMPT.md)
- Plan por fases: [docs/PLAN.md](docs/PLAN.md)
- Arquitectura: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Decisiones: [docs/adr/](docs/adr/)
- Qué es cada parte del proyecto y cómo trabajar en él: [AGENTS.md](AGENTS.md)
- Progreso y fase actual: [PROGRESO.md](PROGRESO.md)
- Escribir plugins: [docs/PLUGINS.md](docs/PLUGINS.md)

## Requisitos

- Node.js ≥ 22.12
- pnpm 10 (`corepack enable` lo activa a partir de `packageManager` en `package.json`).
  Si Node está instalado en el sistema (`/usr/bin/node`), `corepack enable` necesitaría sudo; en su lugar:
  `corepack enable --install-directory ~/.local/bin pnpm`
- Docker (solo para la base de datos de la plataforma)

## Comandos

```bash
pnpm install
pnpm build        # compila todos los paquetes (Turborepo)
pnpm test         # tests de todos los paquetes
pnpm check        # lint + formato + typecheck + tests + build
pnpm dev          # cliente (http://localhost:5173 → PLAY), plataforma (:3000) y servidor dedicado (:7777)
pnpm db:up        # PostgreSQL de la plataforma (todavía no se usa en la Fase 0)
```

Servidor dedicado por separado:

```bash
pnpm --filter @universe/dedicated-server build
node apps/dedicated-server/dist/cli.js --config apps/dedicated-server/server.example.yaml
```

## Estado

**Fase 4 completada**: Game Modes. PLAY ofrece modo libre (Genesis, editable, con plugins) o una carrera de anillos con cronómetro y victoria (Circuito, Game Mode `checkpoint-race`). Tab alterna entre jugar y editar. Para escribir un plugin: [docs/PLUGINS.md](docs/PLUGINS.md). Consulta la sección «Estado por fase» de
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) para ver qué funciona y qué está pendiente.
