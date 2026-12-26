# ADR 0013 — Cliente de escritorio y servidor embebido

Estado aceptado para la fase 10.

## Contexto

El jugador debe poder abrir una sala a partir de un mundo local, invitar a otro cliente y conservar por separado su progreso individual. El servidor de la fase 9 ya resuelve la simulación autoritativa, los permisos, SQLite y el aislamiento de plugins. Sus módulos nativos dependen de la versión de Node.

## Decisión

Electron carga el cliente compilado por Vite desde `universe://app/index.html`. La ventana usa sandbox, aislamiento de contexto y un preload CommonJS con operaciones concretas. El proceso principal comprueba el emisor y valida las solicitudes con Zod. Solo el worker de plugins puede evaluar el bundle. Las sesiones de la plataforma se mantienen en una partición separada y su ventana carece de acceso al puente. Se siguen las recomendaciones de [seguridad de Electron](https://www.electronjs.org/docs/latest/tutorial/security) y [protocolos de aplicación](https://www.electronjs.org/docs/latest/api/protocol).

La biblioteca del proceso principal usa `WorldStore` sobre `FileBackend` y serializa las operaciones. El proceso principal resuelve el identificador de mundo en la biblioteca o las semillas y comprueba la papelera. La interfaz nunca entrega rutas al sistema de archivos. Se mantiene una instancia por perfil.

El servidor corre como proceso hijo de Node con su propio V8. El proceso principal envía por IPC la configuración de sala privada y el documento validado. La contraseña queda fuera de los argumentos, direcciones y códigos. Se permite elegir loopback o una dirección IPv4 privada disponible. El servidor comunica el puerto asignado al terminar el arranque y el anfitrión entra mediante el mismo protocolo que el invitado.

## Consecuencias

- El paquete para Windows incluye dos runtimes y ocupa más espacio. Se puede reutilizar la CLI y sus dependencias nativas sin recompilar el aislamiento para Electron.
- La huella del documento de origen selecciona un directorio de SQLite. La primera apertura crea una revisión y las siguientes cargan el progreso existente. Los cambios de contenido local dejan las copias anteriores intactas en disco.
- Desconectar al anfitrión permite que los invitados sigan jugando. Cerrar la sala, perder el canal IPC o cerrar la ventana inicia la parada del servidor. Una terminación forzada puede perder cambios posteriores al último guardado.
- Steam OpenID depende de una plataforma configurada. La [guía de escritorio](../DESKTOP.md) detalla las funciones nativas pendientes de App ID.
