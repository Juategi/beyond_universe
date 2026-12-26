# Universe

**Fase 13.** El juego abre directamente una escena vacía con un personaje humano en tercera persona. Usa WASD o las flechas para caminar, Mayús para correr y Espacio para saltar. Arrastra el ratón para girar la cámara y usa la rueda para acercarla. No hay menús, construcción, objetos interactivos, objetivos ni audio. Eso lo deciden quienes lo juegan.

Pulsa **P** para ver las propuestas de la comunidad, votarlas o copiar un prompt con el que tu agente de IA prepara la tuya. Cada propuesta es una pull request. Consulta [cómo proponer un cambio](CONTRIBUTING.md).

- Visión y requisitos: [docs/PROMPT.md](docs/PROMPT.md)
- Plan por fases: [docs/PLAN.md](docs/PLAN.md)
- Arquitectura: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Decisiones: [docs/adr/](docs/adr/)
- Qué es cada parte del proyecto y cómo trabajar en él: [AGENTS.md](AGENTS.md)
- Progreso y fase actual: [PROGRESO.md](PROGRESO.md)
- [Flujo de propuestas anterior y su API](docs/AGENT_API.md)
- Escribir plugins: [docs/PLUGINS.md](docs/PLUGINS.md)

## Requisitos

- Node.js 24 recomendado. Para el servidor con SQLite usa al menos 22.13.
- pnpm 10 (`corepack enable` lo activa a partir de `packageManager` en `package.json`).
  Si Node está instalado en el sistema (`/usr/bin/node`), `corepack enable` necesitaría sudo; en su lugar:
  `corepack enable --install-directory ~/.local/bin pnpm`
- Git y Docker Linux para probar la publicación. PostgreSQL para la plataforma de las fases 6–8.

## Comandos

```bash
pnpm install
pnpm build        # compila todos los paquetes (Turborepo)
pnpm test         # tests de todos los paquetes
pnpm check        # lint + formato + typecheck + tests + build
pnpm e2e          # tests e2e de la interfaz con Playwright (antes, una vez: pnpm --filter @universe/client e2e:install)
pnpm db:up        # PostgreSQL local para la plataforma
pnpm dev          # personaje en http://localhost:5173
pnpm desktop          # inicia el juego en Electron
pnpm desktop:test     # prueba el personaje y la regresión del taller
pnpm desktop:package  # carpeta de distribución para Windows x64
pnpm server:image    # imagen Docker universe-server:local
pnpm server:package  # distribución de la CLI
pnpm ci:image     # prepara las dependencias de la CI sin red
pnpm integration  # propuesta, preview, voto y publicación en un repositorio temporal
```

Servidor dedicado por separado:

```bash
pnpm exec turbo run build --filter=@universe/dedicated-server...
node --no-node-snapshot apps/dedicated-server/dist/cli.js --config apps/dedicated-server/server.example.yaml
```

## Estado

En Windows x64, abre `Universe.exe` dentro de la carpeta que genera `pnpm desktop:package`. Consulta la [guía de escritorio](docs/DESKTOP.md).

El repositorio conserva el trabajo de fases anteriores, incluidas las herramientas de creación, las cuentas Steam y el multijugador. Las pruebas de regresión usan una compilación aparte. Los mundos guardados quedan intactos. Consulta la [arquitectura](docs/ARCHITECTURE.md) y el [ADR 0015](docs/adr/0015-personaje.md).
