# Universe en escritorio

## Abrir el juego

En Windows x64, abre `Universe.exe` y conserva junto a él el resto de la carpeta. Es una compilación local de prueba sin firma ni instalador. Incluye Electron y el juego. No hace falta servidor, conexión a Internet ni cuenta para jugar.

El juego abre directamente al personaje. Usa WASD o las flechas, mantén Mayús para correr y pulsa Espacio para saltar. Arrastra el ratón para girar la cámara y usa la rueda para acercarla. No hay menús, editor, objetos interactivos ni audio. La escena usa un perfil independiente en `%APPDATA%/Universe/movement` y no abre los mundos guardados.

La tecla P abre las propuestas. Se leen de GitHub y necesitan conexión. Para votar, define `UNIVERSE_PLATFORM` en el entorno con el origen del servidor de votos, por ejemplo `http://localhost:5170` en el despliegue local. Usa HTTPS excepto en localhost o 127.0.0.1. El acceso con Steam se abre en una ventana separada y los enlaces a GitHub, en el navegador del sistema. [ADR 0016](adr/0016-propuestas-por-pull-request.md).

Desde el repositorio con Node 24 y pnpm 10 ejecuta `pnpm install` y después `pnpm desktop`. Para crear una carpeta nueva en `dist/Universe-win32-x64-*/`, usa `pnpm desktop:package` en Windows x64. Las carpetas anteriores se conservan.

Para verificar la escena con renderizado gráfico, ejecuta `pnpm desktop:graphics`. Usa perfiles temporales en modo automático y WebGL2. Las capturas quedan en `apps/client/test-results/` hasta la siguiente prueba de Playwright. Puedes indicar un ejecutable empaquetado con `UNIVERSE_EXE`.

Con Chromium instalado mediante `pnpm --filter @universe/client e2e:install`, `pnpm desktop:test` comprueba el arranque sin acceso a mundos y con el audio silenciado, y el tablón con el acceso de Steam, el voto y la copia del prompt. Por separado prueba la sala privada de fases anteriores. Usa perfiles temporales y comparte puertos con `pnpm e2e`, por lo que las suites se ejecutan por separado. [ADR 0015](adr/0015-personaje.md).

## Referencia histórica de las fases 10 y 11

Las secciones siguientes documentan la aplicación anterior. Estas opciones quedan fuera de la versión jugable de la fase 12.

### Jugar con otra persona

1. Abre **PLAY → HOSTEAR PARTIDA**. Elige un mundo de la biblioteca o una plantilla. Para llevar un mundo del navegador al escritorio, expórtalo como `.world` e impórtalo desde **MUNDOS LOCALES**.
2. Deja **Solo este equipo** para probar con otro cliente en el mismo ordenador. Para jugar en la misma red, selecciona la IPv4 privada de tu adaptador de red. El puerto 0 elige un puerto libre. Ajusta el aforo y, si quieres, escribe una contraseña de acceso.
3. Pulsa **Abrir sala**. Comparte la dirección o el código que aparece. El código solo contiene la dirección. Comunica la contraseña por separado. El anfitrión debe pulsar **Entrar en mi partida** para ocupar una plaza.
4. En el segundo cliente abre **PLAY → CONECTAR A SERVIDOR**, pega el código, pulsa **Consultar servidor**, revisa los permisos y entra. Si usas un navegador, abre el cliente local de desarrollo con HTTP. Una página HTTPS puede bloquear una sala HTTP.
5. **Desconectar** deja la sala disponible para el resto. **Cerrar sala** guarda la copia multijugador y desconecta a todos. Cerrar la ventana de Universe también detiene el servidor.

La sala es privada, admite invitados y queda fuera del directorio. La contraseña solo controla la entrada. El transporte HTTP/WebSocket va sin cifrar, así que usa una red de confianza. Si la partida no aparece, comprueba la dirección, la red de ambos equipos y los permisos del cortafuegos para el puerto elegido. Para servidores públicos consulta la [guía del operador](SELF_HOSTING.md).

### Datos y copias

En Windows, los datos están en `%APPDATA%/Universe`. Haz una copia de la carpeta con la aplicación cerrada antes de cambiar de equipo.

- `library/worlds/<id>/` contiene el índice y hasta 20 revisiones de cada mundo individual. `library/library/meta.json` guarda la plantilla y la papelera. El navegador mantiene su propia biblioteca en IndexedDB.
- `hosted/<huella>/<id>/world.sqlite` y los archivos `backup-*.sqlite` corresponden al servidor. Volver a alojar un documento idéntico recupera su copia. Editar el original y guardarlo con contenido distinto genera otra huella. Las copias anteriores se conservan y no se mezclan con el historial individual. Eliminar un mundo de la papelera deja sus copias multijugador en disco.
- Se guarda el mundo persistente. Los jugadores, las entidades transitorias y la cuenta atrás de la carrera se recrean al iniciar una sala.

### Comunidad y Steam OpenID

El juego individual y las salas privadas funcionan sin plataforma. Para COMMUNITY, CONTRIBUTE, el directorio y los servidores con Steam, define `UNIVERSE_PLATFORM` en el entorno de la aplicación con el mismo origen que `CLIENT_ORIGIN` de la plataforma, sin ruta ni barra final. Usa HTTPS excepto en localhost o 127.0.0.1. El origen debe servir las rutas `/api`. El acceso Steam se abre en una ventana separada.

### Steamworks pendiente

La cuenta sigue identificada por el SteamID64. La integración nativa requiere una decisión del responsable del proyecto y pruebas con Steam real.

1. Tramitar [Steam Direct y el App ID](https://partner.steamgames.com/doc/gettingstarted/appfee). Configurar la aplicación y un depósito de pruebas para Windows, incluir toda la distribución y definir el ejecutable de arranque. Verificar los enlaces nativos del SDK con la versión de Electron antes de incorporarlos.
2. Para la [autenticación de Steamworks](https://partner.steamgames.com/doc/features/auth), solicitar un ticket con `ISteamUser::GetAuthTicketForWebApi` desde el proceso de confianza. Esperar la respuesta y enviar el ticket hexadecimal por HTTPS a la plataforma. Validarlo allí con `ISteamUserAuth/AuthenticateUserTicket`, el App ID y la misma identidad de servicio. Mantener la clave del editor en el servidor. Usar solo el SteamID64 verificado, comprobar la propiedad cuando corresponda y emitir la sesión habitual. Cancelar los tickets que ya no se usen y probar rechazos y caducidad.
3. Para el [navegador de servidores de Steam](https://partner.steamgames.com/doc/api/ISteamMatchmakingServers), registrar y anunciar servidores compatibles mediante el SDK de servidor. Consultar `RequestInternetServerList` con el App ID, cancelar consultas al salir y validar versión, huellas y permisos antes de entrar.
4. Para [Steam Datagram Relay](https://partner.steamgames.com/doc/features/multiplayer/steamdatagramrelay), implementar un transporte compatible con Steam Networking y probar el establecimiento de conexiones, la identidad y el tráfico entre redes diferentes. El transporte actual de Colyseus usa WebSocket. Activar el App ID por sí solo no lo convierte en tráfico SDR.

Consulta también [ADR 0013](adr/0013-escritorio.md).
