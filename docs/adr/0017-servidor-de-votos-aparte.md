# ADR 0017 — El servidor de votos vive en su propio repositorio

Aceptado en la fase 13. Completa el [ADR 0016](0016-propuestas-por-pull-request.md), que situaba los votos en `apps/platform`.

## Contexto

Cualquiera puede proponer cambios a este repositorio, y el recuento de votos decide qué propuestas se revisan antes. El servidor que cuenta los votos no debe poder cambiarse con una de esas propuestas. Además es un programa pequeño que se espera que siempre sea igual, mientras que el juego cambia continuamente.

## Decisión

**Los votos se separan en [`Juategi/beyond_universe_votes`](https://github.com/Juategi/beyond_universe_votes), un repositorio privado.** Contiene el acceso con Steam, el recuento, la base de datos, el despliegue y las copias. No depende de los paquetes de este repositorio.

**Solo lleva lo que necesita el tablón.** Atiende `/api/pulls`, `/api/pulls/:number/vote`, `/api/steam` y `/api/logout`. La API de agentes, el directorio de servidores y las propuestas de las fases 6–8 se quedan en `apps/platform`, que solo se usa en las pruebas de `workshop` y no se despliega.

**El despliegue sirve también el juego.** La sesión de Steam usa una cookie del mismo origen, así que el juego y los votos comparten dirección. El repositorio de votos descarga y compila la rama `main` del juego. Las dos compilaciones están aisladas.

**El contrato se comprueba en ambos lados.** `packages/shared/src/pulls.ts` describe las respuestas que espera el juego. Las pruebas del juego usan un servidor ficticio (`apps/client/e2e/votes.mjs`) que las valida. Las del repositorio de votos abren el juego de `main` contra el servidor real, con Steam simulado.

## Consecuencias

- Cambiar el formato de las respuestas exige actualizar los dos repositorios, primero el servidor.
- `pulls.ts` está duplicado. El juego lo necesita para leer GitHub si los votos no responden.
- El juego que se sirve a los jugadores todavía podría enviar votos en nombre de quien tenga la sesión abierta. La revisión humana antes de integrar en `main` sigue siendo imprescindible.
