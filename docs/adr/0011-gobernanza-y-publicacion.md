# ADR 0011 — Sesiones, votaciones y publicación de propuestas

Estado propuesto para las fases 6–8, aplicado en el entorno local el 21 de diciembre de 2026. El [ADR 0016](0016-propuestas-por-pull-request.md) sustituye el origen de las propuestas y su distribución.

## Identidad y permisos

El navegador accede a la plataforma por `/api` desde el origen del cliente. Vite reenvía esas peticiones en desarrollo. En producción el proxy debe conservar la ruta y el origen público HTTPS. Una cookie HttpOnly con SameSite=Lax permite el retorno de Steam y caduca a las 24 horas. Las escrituras exigen una cabecera propia y se comprueba Origin cuando está presente. No se habilita CORS.

La verificación sigue la [guía de Steam](https://partner.steamgames.com/doc/features/auth) y [OpenID 2.0](https://openid.net/specs/openid-authentication-2_0.html). Se comprueban proveedor fijo, identificador, campos firmados, fecha, retorno y respuesta directa del proveedor. Cada retorno incluye un valor aleatorio ligado al navegador que se consume una sola vez en la base de datos. El simulador solo permite el SteamID configurado por el operador en local. Hay que separar sus datos y claves de los de producción.

Si está configurada la clave de la Web API, se consulta [GetPlayerSummaries](https://partner.steamgames.com/doc/webapi/ISteamUser). Si se desconoce la fecha de creación, se calcula una cota inferior de antigüedad a partir de la primera sesión confirmada. Una cuenta privada debe esperar el plazo configurado desde esa sesión. Se conserva la fecha verificada si el perfil deja de publicarla.

Las sesiones, los desafíos y los tokens de agente se buscan por su huella SHA-256. El agente usa Bearer y tiene permisos explícitos durante 30 días como máximo. Una petición con Authorization siempre se trata como petición de agente, incluso si trae cookie. Solo una sesión humana puede crear o revocar tokens, votar, revisar, publicar o solicitar una credencial de juego. El JWT de juego dura cinco minutos, se firma con Ed25519 y lleva el SteamID64 como sujeto.

## Cierre y concurrencia

Al abrir la votación se valida el YAML y se copian las reglas de la categoría. Las modificaciones posteriores solo afectan a nuevas votaciones. Arquitectura requiere la revisión de otro mantenedor. Un nuevo commit invalida la revisión previa. No se aceptan cambios de código desde la apertura.

El voto y el cierre bloquean la fila de la propuesta antes del recuento. La clave primaria de votos une propuesta y SteamID. Un trigger comprueba que la transacción se haya identificado con el mismo SteamID humano. En el instante de cierre ya no se admiten votos. La primera consulta o acción posterior calcula el resultado. Sin quórum expira. Con quórum se aprueba si la fracción de votos a favor alcanza el umbral, sin redondear.

## Distribución

Se sigue la opción del plan de mantener Git propio. La plataforma administra un repositorio bare independiente con rama principal `main`. El repositorio de desarrollo y su remoto quedan fuera de ese flujo. Las propuestas añaden archivos de texto o los reemplazan. Para plugins nuevos, el servicio genera la configuración del workspace y la entrada del lockfile a partir de la plantilla oficial. El autor no puede enviar scripts de instalación.

La CI recibe el archivo Git del commit por la entrada estándar. Los contenedores Linux usan un usuario sin privilegios, sin red ni montajes del anfitrión, con el sistema de archivos de solo lectura y espacio temporal limitado. El build arranca desde otra copia del commit para descartar escrituras de los tests. La imagen se prepara por separado con dependencias de confianza. Los paquetes de preview y release contienen una compilación completa, lo que permite probar también cambios del cliente. Cada firma cubre el identificador de versión o revisión y los bytes del archivo.

Tras la aprobación, un mantenedor solicita la publicación. Se vuelve a aplicar el cambio sobre main, se incrementa la versión de parche, se registra el cambio y se repite la CI. Git publica la rama y la etiqueta juntas. La API ofrece la descarga tras registrar el resultado. Los operadores deben revisar cualquier interrupción entre Git, el almacén de paquetes y PostgreSQL. Quedan pendientes la recuperación automática de esos casos, una cola de trabajos persistente y la gestión de conflictos de rebase desde la interfaz.
