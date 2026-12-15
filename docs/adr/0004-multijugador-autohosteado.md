# ADR 0004 — Multijugador en servidores alojados por los jugadores

- Estado: aceptada
- Fecha: 2026-12-15

## Contexto

No se va a operar infraestructura de juego centralizada. Los jugadores alojan sus servidores y deciden si son privados o públicos y su capacidad.

## Decisión

- Servidor dedicado autocontenido (`apps/dedicated-server`): Node + Colyseus + `NullEngine` + Havok + SQLite. Sin Postgres ni Redis para el operador.
- Distribución como CLI (`universe-server`), imagen Docker y servidor embebido en la app Electron («Hostear partida»).
- Configuración en `server.yaml`: visibilidad (`private` | `unlisted` | `public`), contraseña, capacidad, tick rate, mundo, Game Mode, plugins, autenticación, admins, whitelist, backups.
- Un servidor público no puede usar `auth: none`.
- Identidad solo de Steam ([ADR 0009](0009-cuentas-solo-steam.md)): tokens firmados por la plataforma con el SteamID como sujeto, verificables offline, y Steam session tickets cuando haya App ID. Admins y whitelist por SteamID64.
- La plataforma solo mantiene un directorio de servidores públicos (latido), sin transportar tráfico de juego.
- Los mundos multijugador se guardan en el servidor del operador. Backup obligatorio antes de actualizar.

## Consecuencias

- El coste de infraestructura propia no escala con los jugadores conectados.
- La seguridad del cliente frente a servidores desconocidos depende del sandbox de plugins (ADR 0003).
- Conectividad: conexión directa con puerto abierto en el MVP; Steam Datagram Relay más adelante.
- Fragmentación de versiones: el cliente comprueba la compatibilidad de protocolo antes de conectar.
