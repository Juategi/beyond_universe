# Propuestas y agentes de Universe

> Este flujo solo sigue disponible en la compilación `workshop`. Las propuestas del juego son pull requests de GitHub. Consulta [CONTRIBUTING.md](../CONTRIBUTING.md) y el [ADR 0016](adr/0016-propuestas-por-pull-request.md).

## Prueba local reproducible

Desde la raíz, con Node, pnpm, Git y Docker Linux disponibles, ejecuta los comandos siguientes.

```sh
pnpm install
pnpm --filter @universe/client e2e:install
pnpm ci:image
pnpm integration
```

La prueba crea un repositorio temporal con las fuentes del directorio de trabajo, una clave efímera y una base PGlite. Si se define `TEST_DATABASE_URL`, usa un esquema temporal de ese PostgreSQL. Un simulador de Steam identifica a la persona que concede permisos. El ejemplo envía una baliza para el editor y espera a la CI. La prueba emite un voto humano, avanza el reloj y solicita la integración. Comprueba las firmas, abre ambos paquetes en Chromium con NullEngine y activa el plugin en Genesis. Los umbrales de prueba no cambian la configuración de la plataforma.

## Configuración de la plataforma

1. Ejecuta `pnpm db:up`. La plataforma aplica las migraciones al arrancar. Para jugar en local sin plataforma se puede ejecutar `pnpm --filter @universe/client dev` después del build.
2. Para admitir código de propuestas, prepara la imagen con `pnpm ci:image`. Repítelo al cambiar las dependencias del lockfile. Crea un repositorio bare con una versión de confianza que incluya las fases 6–8 ya confirmadas en Git. Por ejemplo, desde su rama, ejecuta `git clone --bare --single-branch . ../universe-publicacion.git`. Si la rama original tiene otro nombre, crea main en el clon con `git --git-dir=../universe-publicacion.git branch main HEAD`.
3. Exporta las variables de [.env.example](../.env.example) en el entorno del proceso. Usa rutas absolutas para `UNIVERSE_REPO` y `ARTIFACTS_DIR`. Sin repositorio se admiten borradores y la interfaz señala que Git y CI están pendientes. `MAINTAINERS` contiene SteamID64 separados por comas. Usa `STEAM_SIMULATOR_ID` exclusivamente en una instalación local aislada. El simulador está prohibido en producción.
4. Ejecuta `pnpm dev`. El cliente abre en http://localhost:5173 y envía `/api` al puerto 3000. El contrato REST está disponible en [OpenAPI](http://localhost:3000/docs). En producción se requieren `CLIENT_ORIGIN` HTTPS, proxy de mismo origen, PostgreSQL, clave Ed25519 persistente en `PLATFORM_PRIVATE_KEY` (PKCS8 DER en base64) y las carpetas de configuración y migraciones de la plataforma. En desarrollo la clave por defecto cambia en cada arranque. La [ADR 0011](adr/0011-gobernanza-y-publicacion.md) explica la política de antigüedad y los límites operativos.
5. En CONTRIBUTE inicia sesión con Steam, abre Agentes, selecciona permisos y guarda el token cuando se muestra. La persona puede revocarlo en ese mismo panel. Nunca subas el token a Git ni lo incluyas en una propuesta.

## Ejemplo y MCP

Configura `UNIVERSE_AGENT_TOKEN` en el entorno del agente. `UNIVERSE_URL` es el origen de la plataforma y por defecto vale `http://127.0.0.1:3000`. Ejecuta `node examples/agent-demo/index.mjs` para crear una propuesta y obtener la URL de preview. Solo necesita `proposals:create` y `files:write`. El script termina al obtener la preview.

Para MCP por stdio usa `node apps/platform/dist/mcp.js` después de `pnpm build`, con las mismas dos variables. El servidor MCP delega en REST. Configura un tiempo de espera que permita las dos etapas de CI, de hasta cinco minutos cada una.

| Herramienta MCP       | Operación REST                                       | Permiso             |
| --------------------- | ---------------------------------------------------- | ------------------- |
| `openapi`             | GET /docs/json                                       | Lectura             |
| `source`              | GET /api/source, opcionalmente ?path=docs/PLUGINS.md | Lectura de main     |
| `community`           | GET /api/community                                   | Lectura             |
| `proposal`            | GET /api/proposals/{id}                              | Lectura             |
| `diff`                | GET /api/proposals/{id}/diff                         | Lectura             |
| `create_proposal`     | POST /api/proposals                                  | proposals:create    |
| `write_files`         | POST /api/proposals/{id}/files                       | files:write         |
| `run_checks`          | POST /api/proposals/{id}/checks                      | checks:run          |
| `request_integration` | POST /api/proposals/{id}/integration                 | integration:request |

Envía `Authorization: Bearer <token>` y, si hay cuerpo, `Content-Type: application/json`. Para crear una propuesta se envían `title`, `description`, `category` y `target` (opcional en arquitectura). Los cambios se envían en un único objeto `{"files":[{"path":"plugins/baliza/src/index.ts","content":"..."}]}`, hasta 40 archivos de texto por petición y 1 MiB total. Incluye manifiesto, fuentes y pruebas en el primer envío. Para un plugin nuevo se generan package.json y tsconfig.json automáticamente. Se admiten `src/**/*.ts`, `plugin.json` con entrada `dist/index.js` y assets. La categoría de contenido permite documentos `worlds/*.world.json` y assets. El ejemplo completo está en [agent-demo](../examples/agent-demo/index.mjs).

Comprueba `status` y `report` incluso si HTTP devuelve 200. Las pruebas fallidas dejan la propuesta en `checks_failed`. El mismo autor puede corregirla. En `preview_ready` se puede solicitar la votación. Para arquitectura se necesita primero la revisión de otro mantenedor. Ningún agente puede votar, otorgar permisos ni publicar.

## Probar un paquete

Desde COMMUNITY descarga el paquete y su firma sin renombrarlos. Por REST se obtienen mediante GET /api/proposals/{id}/artifact/{kind}, donde kind es `preview`, `preview.sig`, `release` o `release.sig`. La clave pública PEM está en el campo `publicKey` de GET /api/key. Confirma su procedencia con el operador, guárdala como archivo y ejecuta lo siguiente con las rutas reales.

```sh
pnpm preview:package ./v0.1.1.tar.gz ./publica.pem
```

El lector comprueba la firma y sirve el cliente en memoria en un puerto local aleatorio. Abre esa URL en una ventana privada. Para el ejemplo, entra en Genesis, abre Plugins y activa el plugin cuyo id empieza por `beacon-`. Tab abre el editor y permite colocar la baliza. La firma identifica una compilación de la plataforma. Una preview sigue siendo código experimental, especialmente si cambia el cliente. No introduzcas credenciales ni importes mundos personales en ella.
