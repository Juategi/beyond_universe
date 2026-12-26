# ADR 0012 — Simulación autoritativa por mundo

Estado aceptado para la fase 9.

## Decisión

Cada proceso mantiene una [sala Colyseus](https://docs.colyseus.io/server/room) y un runtime headless. El reloj avanza solo con jugadores. La API propia de reserva comprueba versión, instancia, contraseña, SteamID y vetos antes de pedir una plaza en la única sala. Los identificadores P1, P2 y siguientes mantienen los SteamID fuera de los plugins y de la réplica pública.

La identidad lleva emisor, audiencia de juego y origen de destino. El servidor valida Ed25519 con la clave pública configurada por el operador y rechaza tokens destinados a otro origen, conforme al principio de [validación de audiencia de JWT](https://www.rfc-editor.org/rfc/rfc8725.html#section-3.9). La plataforma verifica por separado los anuncios, con clave revocable por servidor, comprobación de alcance y caducidad.

Los clientes solo envían acciones numeradas. La réplica interpola posiciones y anticipa hasta 150 ms de movimiento horizontal sin confirmar. La física, la altura y los resultados de partida siempre vienen del servidor. Se envían las transformaciones y solo las representaciones visuales modificadas. El SDK permite dirigir el HUD a un jugador por su identificador.

Los plugins de la sala se ejecutan una sola vez en el servidor. Cada uno tiene un aislamiento V8, un límite de ejecución y un presupuesto de memoria. El intercambio usa texto JSON validado, sin referencias al host, siguiendo las [precauciones de isolated-vm](https://github.com/laverdet/isolated-vm#security). El límite de memoria no es absoluto. Conviene mantener el proceso separado de otros servicios y limitar los recursos del contenedor.

## Consecuencias

Se evita ejecutar código de terceros en el navegador. PLAY compara versiones, permisos y huellas con el catálogo de su propia distribución antes de reservar. La insignia indica coincidencia de metadatos declarados. La firma de la distribución se verifica al abrir el paquete de la fase 7. Un operador puede modificar su servidor y declarar datos falsos. Quedan fuera de esta versión los plugins exclusivos de cliente en red y los modelos glTF remotos.

La plataforma no transporta tráfico de partida. Para alojar mundos independientes se usan procesos distintos porque el gestor de salas de Colyseus comparte estado global. SQLite implementa el backend de WorldStore y usa transacciones por revisión. Las copias físicas y la restauración como revisión adicional separan los datos del mundo de las decisiones actuales de moderación. Ver la [guía del operador](../SELF_HOSTING.md).
