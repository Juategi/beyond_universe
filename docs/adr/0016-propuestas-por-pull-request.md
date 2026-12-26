# ADR 0016 — Propuestas mediante pull requests de GitHub

Aceptado en la fase 13. Sustituye la distribución y el origen de las propuestas del [ADR 0011](0011-gobernanza-y-publicacion.md). La identidad con Steam y las sesiones se mantienen. El [ADR 0017](0017-servidor-de-votos-aparte.md) traslada a otro repositorio la plataforma que se describe aquí.

## Contexto

El juego lo construyen quienes lo juegan, con ayuda de sus agentes. El sistema de las fases 6–8 usaba un repositorio Git propio, tokens de agente y una API específica. Exigía que el proyecto alojara y vigilara toda la cadena, y los agentes tenían que aprender un flujo distinto del habitual. El repositorio ya es público en GitHub.

## Decisión

**Las pull requests abiertas hacia `main` son las propuestas.** Cada persona trabaja en su copia del repositorio y la CI de GitHub comprueba el cambio. `REPOSITORY`, en `packages/shared/src/pulls.ts`, fija el repositorio. Los borradores no aparecen en el tablón.

**La rama `vanilla` conserva el juego original.** Contiene el juego base, incluido este sistema de propuestas, tal como estaba antes de la primera contribución de la comunidad. Las propuestas no se integran en ella. `main` avanza con las propuestas integradas.

**El tablón está dentro del juego.** Se abre con la tecla P o el botón de la esquina, y hasta entonces no se hace ninguna petición. Muestra título, resumen, estado de la CI y votos. El resumen es la sección «En pocas palabras» de la descripción. El texto lo escribe cualquiera, así que se muestra sin interpretar HTML ni cargar imágenes.

**Cada cuenta de Steam tiene un voto por propuesta.** El voto es de apoyo y se puede retirar. La clave primaria de `pull_votes` une el número de la pull request y el SteamID, y el trigger de la fase 6 impide votar en nombre de otra persona. Los agentes no votan. Se aplica la antigüedad mínima de cuenta de `governance.yaml`. Cada voto guarda el commit que se votó, y el tablón avisa si la propuesta ha cambiado después.

**La plataforma lee GitHub y guarda los votos.** Comparte la lectura entre jugadores durante 150 segundos, porque la API anónima admite 60 peticiones por hora. `GITHUB_TOKEN` es opcional y solo amplía el límite. Si la plataforma no responde, el juego lee GitHub directamente y desactiva el voto sin mostrar recuentos.

**Integrar es una decisión humana.** Los votos ordenan las propuestas. Un mantenedor revisa el código y las integra desde GitHub. No hay integración automática, porque una pull request puede contener código dañino que la mayoría de votantes no va a leer.

**El prompt viaja con el juego.** `apps/client/src/proposals/agent-prompt.md` explica al agente cómo descargar el juego, probar el cambio y publicar la propuesta. `packages/contrib/bin/check-pr.mjs` comprueba el título y las secciones, tanto en local como en cada pull request. Un test verifica que el prompt, la plantilla y la comprobación coinciden.

## Consecuencias

- Para proponer hace falta una cuenta de GitHub. Para votar, una de Steam. No se relacionan entre sí.
- Votar exige una plataforma en línea. Hoy no hay ninguna desplegada.
- La CI de una primera contribución espera la autorización de un mantenedor, según la configuración de GitHub. Mientras tanto el tablón no muestra resultado.
- Los votos de propuestas cerradas se conservan en la base de datos, pero el tablón solo muestra las abiertas.
- El tablón muestra las 500 propuestas más recientes.
- El flujo anterior sigue en la compilación `workshop` y sus pruebas. Se puede retirar cuando el nuevo esté en uso.
