# Cómo proponer un cambio

Universe lo construyen quienes lo juegan. Cada propuesta es una pull request hacia `main`. Las abiertas aparecen en el tablón del juego y cada persona vota las que le gustan.

## Con un agente de IA

1. Abre el juego y pulsa **P**.
2. En **Crear la mía**, escribe tu idea y pulsa **Copiar el prompt**.
3. Pégalo en un agente que pueda usar tu equipo, como Claude Code o Codex.

El agente descarga el juego, hace el cambio contigo y publica la pull request cuando le des el visto bueno. El texto completo está en [agent-prompt.md](apps/client/src/proposals/agent-prompt.md).

## Por tu cuenta

1. Haz una copia del repositorio y crea una rama desde `main`.
2. Lee [AGENTS.md](AGENTS.md), haz el cambio con sus pruebas y ejecuta `pnpm check`.
3. Abre la pull request hacia `main` y rellena la plantilla. No la dejes como borrador, porque no saldría en el tablón.

## El título y el resumen

La mayoría vota leyendo solo eso.

- **Título.** Entre 15 y 90 caracteres. Di qué notará quien juegue, sin prefijos como `feat:`. Por ejemplo, «Lluvia suave que moja el suelo cada pocos minutos».
- **En pocas palabras.** Entre 40 y 280 caracteres, sin términos técnicos.

GitHub comprueba ambos en cada pull request. También puedes hacerlo antes de publicar.

```sh
node packages/contrib/bin/check-pr.mjs "Título de la propuesta" descripcion.md
```

## Cómo llega al juego

Las propuestas se ordenan por votos. Un mantenedor revisa el código de las más votadas y las integra en `main` si pasan las pruebas. Los votos orientan, pero no integran nada por sí solos.

La rama `vanilla` guarda el juego original, sin contribuciones, y no admite cambios. El razonamiento está en el [ADR 0016](docs/adr/0016-propuestas-por-pull-request.md).

## Probar el tablón en local

El servidor de votos está en otro repositorio y no se modifica con propuestas ([ADR 0017](docs/adr/0017-servidor-de-votos-aparte.md)). Para desarrollar el tablón hay uno ficticio, con dos propuestas inventadas y Steam simulado. No guarda nada.

```sh
pnpm build
pnpm --filter @universe/client votes
```

En otra terminal ejecuta `pnpm dev`, abre http://localhost:5173 y pulsa **P**.
