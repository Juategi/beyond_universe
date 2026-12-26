# ADR 0015 — Escena individual de movimiento

Aceptado en la fase 12.

## Contexto

La versión jugable debe permitir observar y controlar a un humano en tercera persona, sin herramientas, retos, objetos interactivos ni sonido. Hay mundos guardados y pruebas de sistemas anteriores que conviene conservar.

## Decisión

El cliente entra en `Player` y crea en memoria una superficie y un punto de aparición. La cámara sigue al humano. Al alejarse del origen, el desplazamiento del jugador y la cámara coincide con un múltiplo del patrón del suelo. La panorámica de la fase 11 es decorativa.

El [modelo de Quaternius](../../apps/client/src/assets/CREDITS.md) se incluye en el cliente como glTF binario local. El mundo guarda solo una referencia corta. El motor proporciona la instancia con esqueleto y mezcla sus pistas. El cliente calcula las fases de marcha y carrera según la velocidad, orienta el cuerpo y elige el salto. Havok determina el desplazamiento vertical para evitar que se sume dos veces la altura del salto.

La aplicación de Windows carga únicamente el cliente local, con un perfil propio, sin puente de archivos ni procesos de servidor y con la salida de audio silenciada. Las pruebas del cliente histórico usan una compilación independiente con el modo de Vite `workshop`. No se ofrece un selector en la interfaz.

## Consecuencias

No se leen mundos ni se guardan revisiones al moverse. El formato de mundo se conserva. Los controles se prueban con Havok y con Playwright en web y escritorio. Las pruebas gráficas del ejecutable cubren el modo automático y WebGL2.
