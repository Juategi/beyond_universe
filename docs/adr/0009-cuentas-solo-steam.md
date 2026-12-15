# ADR 0009 — Cuentas solo con Steam

- Estado: aceptada
- Fecha: 2026-12-15

## Contexto

El proyecto necesita identidades para votar («una cuenta Steam = un voto»), proponer cambios, dar acceso a agentes de IA, operar servidores públicos y entrar en servidores de terceros. Mantener un sistema de cuentas propio (registro, contraseñas, correo, recuperación) supone custodiar credenciales y facilitar cuentas duplicadas para manipular votaciones.

## Decisión

- **Todo lo relativo a cuentas funciona únicamente a través de Steam.** La identidad de una persona es su SteamID64. No hay registro propio, contraseñas de usuario, correo ni otros proveedores de inicio de sesión (GitHub, Google, Discord…).
- **Inicio de sesión**: Steam OpenID 2.0 en el cliente web y la plataforma (no hace falta ser partner de Steam), y Steam session tickets en la app de escritorio cuando haya App ID.
- **Plataforma**: `accounts.steam_id` es único y obligatorio. La plataforma emite tokens de identidad firmados (Ed25519) cuyo sujeto es el SteamID, para que los servidores autohosteados validen a los jugadores offline. Esos tokens no son otra cuenta: son una prueba firmada de una sesión de Steam.
- **Agentes de IA**: no tienen cuenta propia. Una persona crea desde su cuenta tokens de agente con scopes. Las acciones quedan atribuidas a «agente en nombre de <SteamID>». Los agentes nunca votan, y la base de datos lo impide.
- **Servidores autohosteados**:
  - `auth: steam` (por defecto) acepta el token de la plataforma o un ticket de Steam; admins, whitelist y bans se configuran por SteamID64.
  - `auth: none` solo se permite en servidores privados o no listados: los jugadores entran sin identidad.
  - La contraseña opcional de un servidor es una contraseña de acceso, no una cuenta.
- **Sin cuenta**: jugar en solitario, editar mundos locales y jugar en un servidor privado con `auth: none`.
- **Con cuenta de Steam**: votar, proponer, crear tokens de agente, publicar un servidor en el directorio y entrar en servidores con `auth: steam`.
- **Desarrollo y tests**: no hay login de desarrollo. Se usa un _simulador de Steam_ que implementa la misma interfaz de verificación con SteamIDs de prueba. La plataforma se niega a arrancar con él en producción.

## Consecuencias

- Ninguna pieza del proyecto guarda contraseñas ni correos de usuarios. Las cuentas duplicadas para votar cuestan lo mismo que una cuenta de Steam.
- Quien no tenga cuenta de Steam puede jugar en solitario y en servidores privados sin autenticación, pero no participar en la gobernanza ni en servidores públicos.
- Dependemos de la disponibilidad de Steam para iniciar sesión. Los servidores ya conectados siguen funcionando, porque validan los tokens offline.
- `server.yaml` cambia: `auth` pasa a ser `steam | none`, y `admins` y `whitelist` usan SteamID64 en vez de ids internos.
