# Alojar una partida de Universe

Una instancia sirve un mundo. Los clientes se conectan directamente al operador por HTTP y WebSocket. Para varias salas, usa procesos con puertos y directorios de datos distintos. La plataforma solo interviene al iniciar sesión y al consultar o actualizar el directorio.

## Probar en este equipo

Desde la raíz, con Node 24, pnpm 10 y las dependencias instaladas, ejecuta `pnpm dev`. En http://localhost:5173 abre PLAY → CONECTAR A SERVIDOR, escribe `127.0.0.1:7777`, pulsa «Consultar servidor», revisa los permisos y elige «Aceptar y entrar». Puedes repetirlo en otra ventana. El ejemplo usa Genesis en privado con invitados y sin contraseña. La CLI escucha por defecto en la interfaz local. El juego directo con invitados funciona aunque la plataforma esté apagada.

Para jugar una carrera guarda este ejemplo en un archivo nuevo `server.yaml` y ejecuta la CLI por separado con el puerto libre.

```yaml
name: Circuito entre amigos
port: 7777
visibility: private
auth: none
maxPlayers: 8
world: circuito
gameMode: checkpoint-race
universeVersion: "0.1.0"
plugins:
  jump-pads: "1.0.0"
  checkpoint-race: "1.0.0"
backups: { everyMinutes: 30, keep: 20 }
```

```sh
pnpm exec turbo run build --filter=@universe/dedicated-server...
node --no-node-snapshot apps/dedicated-server/dist/cli.js -c server.yaml --data data
```

La ruta de datos se resuelve desde donde ejecutas la CLI. En `pnpm dev` se usa `apps/dedicated-server/data`. Se han probado Windows x64 y Linux x64 con Node 24.13. La CLI usa `node:sqlite` y el módulo nativo [isolated-vm](https://github.com/laverdet/isolated-vm#requirements). Si usas Node 22, emplea al menos la versión 22.13 para SQLite sin la opción experimental. Deja activo `--no-node-snapshot`.

## Docker y paquete CLI

```sh
pnpm server:image
docker run --rm -it -p 127.0.0.1:7777:7777 -v universe-data:/data universe-server:local
```

El contenedor trae el [ejemplo privado](../apps/dedicated-server/server.example.yaml). Para sustituirlo usa un archivo local con permiso de lectura para el usuario del contenedor. En PowerShell ejecuta lo siguiente desde la carpeta que contiene el YAML.

```powershell
docker run --rm -it -p 127.0.0.1:7777:7777 -v universe-data:/data --mount "type=bind,source=$PWD/server.yaml,target=/server.yaml,readonly" universe-server:local -c /server.yaml --data /data
```

El volumen conserva el mundo después de detener el contenedor. Para usar la CLI sin clonar el repositorio, `pnpm server:package` genera `dist/universe-server.tar.gz` mediante Docker. Extrae el archivo en una carpeta vacía y ejecuta allí los siguientes comandos. Se necesitan acceso al registro de npm y los binarios nativos de la plataforma compatible.

```sh
pnpm --filter @universe/dedicated-server... install --prod --frozen-lockfile --ignore-scripts
node --no-node-snapshot apps/dedicated-server/dist/cli.js -c apps/dedicated-server/server.example.yaml --data data
```

## Red y control de acceso

- Para la LAN, configura `SERVER_BIND` con la IP de la interfaz del servidor o publica el puerto de Docker en esa IP. Permite TCP al puerto elegido en el cortafuegos solo para los clientes previstos. Usa la dirección del equipo anfitrión desde el otro dispositivo.
- Para Internet, coloca el servidor detrás de un proxy HTTPS con certificado válido. Reenvía HTTP y las actualizaciones de WebSocket al mismo puerto interno. Si hay NAT, dirige TCP 443 al proxy. Mantén el puerto interno fuera de Internet. Una web HTTPS requiere HTTPS y WSS para jugar. La CLI no termina TLS.
- `private` permite conexión directa. `unlisted` añade un código si defines `SERVER_ADDRESS`. El código contiene la dirección y cualquiera puede leerlo. Para limitar el acceso utiliza `password` o `whitelist`. HTTP en claro deja expuestas las credenciales de juego.
- `auth: none` permite invitados solo en privado o sin listar. Si omites `auth` se exige Steam. `password` es una contraseña de acceso compartida de 4 a 128 caracteres, adicional a la identidad. No uses la contraseña de Steam. Mantén el YAML privado fuera de Git.
- Con `auth: steam` configura `SERVER_ADDRESS` con el origen exacto que escriben los clientes, por ejemplo `https://juego.example.org`, sin barra final. Configura `PLATFORM_PUBLIC_KEY` con la clave pública PEM Ed25519 de `GET /api/key` de la plataforma de confianza. Admite saltos de línea o `\n`. En producción la plataforma debe conservar su clave privada entre reinicios. Nunca la copies al servidor de juego.
- `admins`, `whitelist` y `bans` son listas de SteamID64 entre comillas. Una lista de acceso vacía permite cualquier cuenta sin veto. Si está activa, incluye también a los administradores. Solo puede entrar una sesión simultánea por SteamID.
- Los jugadores se identifican en COMMUNITY o desde la pantalla de permisos. La plataforma emite un token de cinco minutos ligado al origen elegido. El servidor comprueba la firma y la vigencia localmente. Mantén el reloj del equipo sincronizado.

## Publicar y retirar

1. En PLAY → EXPLORAR SERVIDORES → Publicar mi servidor, inicia sesión y crea una clave. Guarda el valor al momento. Cada cuenta admite hasta cinco claves.
2. Configura `visibility: public`, `auth: steam`, `SERVER_ADDRESS`, `PLATFORM_PUBLIC_KEY`, `DIRECTORY_URL` (origen HTTPS de la plataforma) y `DIRECTORY_TOKEN` (la clave del paso anterior). En Docker puedes pasar las variables con `--env-file` antes del nombre de la imagen. Usa un archivo privado fuera de Git.
3. Comprueba `GET /health` y `GET /info`. El directorio verifica el origen anunciado mediante HTTPS en el puerto 443, resolución IPv4 pública y un desafío en `/probe/`. El simulador local permite además la dirección de bucle local para pruebas. El anuncio se renueva cada 20 segundos y caduca a los 60 segundos sin renovación.
4. Para retirarlo, detén la instancia, cambia la visibilidad y vuelve a arrancar. Se solicita la baja al cerrar y al arrancar en privado con las mismas credenciales. También puedes revocar la clave desde PLAY.

## Mundo y plugins

Al primer arranque se carga `worlds/<world>.world.json`. En los siguientes se abre la última revisión de SQLite. `plugins: {}` hereda el lockfile del mundo. Si especificas versiones, indica el conjunto completo con versiones exactas, incluido el Game Mode salvo en `free`. Para plugins propios activa `allowUnofficialPlugins` y coloca `plugin.json`, `dist/meta.json` y `dist/index.js` en `<data>/plugins/<id>/`. Los incluidos en el paquete tienen prioridad. Usa solo paquetes de procedencia conocida. La comparación de huellas declaradas en PLAY no certifica el código que ejecuta una máquina ajena.

La simulación avanza a 60 Hz. `tickRate` regula la frecuencia de envío, con un máximo efectivo de 60 Hz. Al quedar vacía la sala se reinicia la partida del Game Mode. El resultado y los jugadores son transitorios. La edición multijugador, los modelos glTF remotos y la reconexión automática están pendientes.

## Operación y restauración

Usa la consola de la CLI o, con una cuenta de administrador, el campo de comandos dentro del juego.

| Comando                   | Efecto                                                                  |
| ------------------------- | ----------------------------------------------------------------------- |
| `players`                 | Muestra los identificadores de partida y las cuentas de los conectados. |
| `kick P1`                 | Desconecta a P1. También acepta SteamID64.                              |
| `ban 76561198000000001`   | Expulsa y veta esa cuenta en la base de este mundo.                     |
| `unban 76561198000000001` | Quita el veto de SQLite. Los vetos del YAML siguen vigentes.            |
| `restart`                 | Reinicia la partida con los jugadores conectados.                       |
| `save`                    | Crea una revisión.                                                      |
| `backup`                  | Guarda y genera una copia SQLite.                                       |

El servidor guarda al cerrar normalmente. Conserva 20 revisiones en `<data>/<world>/world.sqlite`. Crea copias al arrancar sobre datos previos y según `backups.everyMinutes`, con rotación según `backups.keep`. Antes de actualizar ejecuta `backup` y conserva una copia aparte del volumen. Para restaurar, detén primero el servidor e indica un archivo de copia del mismo mundo.

```sh
node --no-node-snapshot apps/dedicated-server/dist/cli.js -c server.yaml --data data --restore copia.sqlite
```

La restauración conserva una copia previa, crea una revisión nueva del mundo y mantiene los vetos vigentes. El comando termina sin servir partidas. Arranca de nuevo con la configuración habitual.

## Comprobación reproducible

`pnpm e2e` usa Node y dos contextos de Chromium con `?renderer=null`. Para repetir la prueba con el servidor en Docker, ejecuta `pnpm server:image` y después `pnpm e2e` con la variable `DOCKER_MULTIPLAYER=1`. Usa Steam simulado, una base temporal y los puertos 5180, 3180, 3181 y 7781. El puerto 3181 se usa solo para recibir el latido autenticado del contenedor de prueba.
