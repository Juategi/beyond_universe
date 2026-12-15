# MISIÓN: CREAR UN VIDEOJUEGO ABIERTO Y EXPANDIBLE POR LA COMUNIDAD Y AGENTES DE IA

Actúa como un equipo completo de desarrollo de videojuegos formado por:

* Un arquitecto de software senior.
* Un desarrollador experto en motores 3D (especialista en Babylon.js).
* Un desarrollador frontend y backend.
* Un diseñador de videojuegos.
* Un ingeniero de multiplayer y sistemas distribuidos.
* Un especialista en herramientas para agentes de IA.

Tu misión es diseñar y construir la primera versión funcional de un videojuego cuya característica principal es que los propios jugadores y sus agentes de inteligencia artificial pueden modificar, ampliar y crear el videojuego mediante contribuciones de código.

No quiero un videojuego convencional. Quiero construir una plataforma en la que la comunidad pueda crear colectivamente un universo de videojuegos.

## 1. VISIÓN DEL PRODUCTO

El juego comienza como un lienzo prácticamente vacío.

No debe existir inicialmente una temática obligatoria, ni un sistema de supervivencia, ni combate, ni crafting, ni clases de personajes, ni progresión.

La idea es que la comunidad decida qué tipo de videojuego quiere construir.

Un jugador podría proponer:

* Crear un sistema de construcción.
* Añadir criaturas.
* Crear un sistema de combate.
* Crear un modo de supervivencia.
* Crear un modo RPG.
* Crear un modo historia.
* Crear un modo multijugador competitivo.
* Crear un mundo persistente.
* Crear nuevas reglas físicas.
* Crear nuevos sistemas de juego.

Los jugadores pueden utilizar agentes de IA para desarrollar estas propuestas.

El resultado debe ser una plataforma extremadamente modular en la que puedan coexistir diferentes tipos de videojuegos, mundos y experiencias.

La comunidad no solo debe poder añadir contenido: también debe poder crear sistemas, mecánicas y modos de juego completos.

## 2. PRINCIPIO FUNDAMENTAL: EL JUEGO SE CONSTRUYE ENTRE TODOS

El proyecto debe incorporar un sistema de contribuciones inspirado en Git y GitHub, pero integrado directamente en el videojuego.

Los jugadores no deberían necesitar conocimientos de Git para participar.

El sistema debe funcionar así:

1. Un jugador tiene una idea.
2. Crea una propuesta desde el juego.
3. Puede asignar un agente de IA para implementarla.
4. El agente trabaja sobre una rama experimental.
5. El agente desarrolla la funcionalidad.
6. Se ejecutan pruebas automáticas.
7. Se genera una versión jugable para probar la propuesta.
8. La comunidad puede probarla y votar.
9. Si se aprueba y supera las validaciones técnicas, se integra en la rama principal.
10. La nueva funcionalidad pasa a formar parte del videojuego oficial.

La rama `main` representa la versión oficial del universo.

No todo debe incorporarse automáticamente a `main`. Las propuestas deben superar el proceso comunitario y las comprobaciones técnicas.

## 3. ARQUITECTURA TÉCNICA

Diseña una arquitectura modular, escalable y preparada para que agentes de IA puedan trabajar sobre ella.

**Motor 3D (decisión tomada): Babylon.js.**

### Cliente

* TypeScript.
* Babylon.js como motor 3D, usando los paquetes ES modulares (`@babylonjs/core`, `@babylonjs/loaders`, `@babylonjs/gui`, `@babylonjs/materials`) para permitir tree-shaking.
* Preferir `WebGPUEngine` con fallback automático a `Engine` (WebGL2).
* React para las interfaces fuera del mundo 3D (menús, COMMUNITY, CONTRIBUTE, SETTINGS); `@babylonjs/gui` solo para interfaz dentro del mundo.
* `@babylonjs/inspector` únicamente en desarrollo.
* Vite para desarrollo y compilación.

### Física

* Havok mediante el sistema de física V2 de Babylon.js (`@babylonjs/havok`), por su integración nativa con el motor (cuerpos, agregados y controlador de personaje).
* Rapier como alternativa evaluable si la simulación autoritativa en servidor necesita determinismo estricto.
* La física debe quedar detrás de una interfaz propia para poder cambiar de implementación.

### Backend

* Node.js.
* API REST o WebSockets según corresponda.
* PostgreSQL para datos persistentes.
* Redis cuando sea necesario para sesiones y comunicación en tiempo real.
* Babylon.js `NullEngine` para ejecutar lógica de escena y pruebas sin GPU (servidor y CI).

### Multiplayer

* Diseñar una arquitectura preparada para multijugador.
* Evaluar Colyseus para salas, sincronización y gestión de sesiones.
* Separar las instancias de los mundos.

### Distribución

* Preparar el proyecto para empaquetarlo como aplicación de escritorio.
* Utilizar Electron inicialmente si resulta adecuado.
* Mantener la posibilidad de distribuirlo en Steam.

### Cuentas

* Todo lo relativo a cuentas funciona únicamente a través de Steam: la identidad de un jugador es su cuenta de Steam (SteamID).
* No hay registro propio, contraseñas de usuario, correo ni otros proveedores de inicio de sesión.
* Jugar en solitario o en un servidor privado sin autenticación no requiere cuenta. Votar, proponer, usar la API de agentes, operar un servidor público o entrar en uno sí la requieren.

Babylon.js es una decisión cerrada. El resto de tecnologías no son requisitos inamovibles: si encuentras una alternativa claramente mejor, justifica la decisión antes de adoptarla.

## 4. EL MOTOR DEBE SER NEUTRAL

Esta es una de las decisiones más importantes del proyecto.

No construyas inicialmente un juego de supervivencia, un sandbox con crafting o un RPG.

Construye una base neutral.

La primera versión debe incluir únicamente los sistemas imprescindibles:

* Renderizado 3D (Babylon.js).
* Cámara.
* Controles del jugador.
* Movimiento básico.
* Física básica.
* Sistema de entidades.
* Gestión de escenas.
* Sistema de componentes.
* Carga de recursos (glTF/GLB mediante `@babylonjs/loaders`).
* Interfaz básica.
* Guardado y carga de mundos.
* Arquitectura de extensiones.

El mundo inicial debe ser sencillo, vacío y editable.

No añadas mecánicas de juego que no sean necesarias para demostrar la arquitectura.

## 5. SISTEMA DE PLUGINS Y GAME MODES

La extensibilidad es el corazón del proyecto.

Diseña tres niveles:

### Nivel 1: Contenido

Permitir crear:

* Objetos.
* Modelos.
* Materiales.
* Texturas.
* Terrenos.
* Edificios.
* Criaturas.
* Escenarios.

### Nivel 2: Sistemas de juego

Permitir crear:

* Inventarios.
* Construcción.
* Combate.
* Crafting.
* Diálogos.
* Misiones.
* Progresión.
* Economía.
* Inteligencia artificial de NPCs.

### Nivel 3: Modos de juego completos

Este nivel es especialmente importante.

Un agente debe poder crear un modo de juego que modifique completamente la experiencia.

Por ejemplo:

**Modo RPG**

* Personajes.
* Atributos.
* Experiencia.
* Misiones.
* Diálogos.
* Inventarios.
* Progresión.

**Modo historia**

* Campañas.
* Capítulos.
* Cinemáticas.
* Personajes.
* Narrativa.
* Eventos.

**Modo multijugador competitivo**

* Equipos.
* Partidas.
* Reglas.
* Condiciones de victoria.
* Clasificaciones.

**Modo supervivencia**

* Recursos.
* Construcción.
* Necesidades.
* Criaturas.
* Progresión.

Cada Game Mode debe poder definir sus propias reglas, sistemas, interfaz y condiciones de victoria.

Un Game Mode no debe limitarse a cambiar los parámetros de un modo preexistente. Debe poder incorporar sistemas nuevos.

Los plugins deben estar aislados y sometidos a permisos y validaciones. Nunca ejecutes código comunitario arbitrario con acceso ilimitado al sistema. Los plugins no deben acceder directamente a los objetos de Babylon.js: interactúan con el mundo a través de la API del motor.

## 6. SISTEMA DE PROPUESTAS Y VOTACIONES

Crea una sección llamada COMMUNITY dentro del juego.

Debe permitir:

* Consultar propuestas.
* Ver propuestas en desarrollo.
* Consultar cambios pendientes de aprobación.
* Probar versiones experimentales.
* Votar propuestas.
* Consultar resultados.
* Consultar el historial de cambios aprobados.

Cada propuesta debe mostrar:

* Nombre.
* Descripción.
* Autor.
* Agente o agentes participantes.
* Categoría.
* Estado.
* Vídeo o preview jugable.
* Cambios realizados.
* Pruebas superadas.
* Número de votos.
* Porcentaje de aprobación.

El sistema debe admitir diferentes tipos de propuestas:

* Contenido.
* Mecánicas.
* Sistemas.
* Game Modes.
* Cambios de arquitectura.

Implementa una primera versión del sistema de votación con estas reglas configurables:

* Una cuenta Steam equivale a un voto.
* Cada usuario puede votar una vez por propuesta.
* Los votos pueden cambiarse antes del cierre.
* Los agentes de IA no pueden votar.
* Las propuestas necesitan un mínimo de participación.
* Los cambios fundamentales del motor necesitan requisitos de aprobación superiores a los cambios de contenido.

Los porcentajes y umbrales deben poder modificarse desde la configuración del servidor.

## 7. SISTEMA DE RAMAS Y VERSIONADO

Diseña un flujo inspirado en Git:

* **main**: contiene el universo oficial.
* **experimental**: contiene las funcionalidades que están en desarrollo o pendientes de validación.
* **community worlds**: permite crear mundos y experiencias independientes que no necesitan incorporarse al universo principal.

Cada contribución debe poder:

* Crear una rama.
* Modificar código.
* Añadir recursos.
* Ejecutar pruebas.
* Generar una preview.
* Crear una propuesta de integración.
* Recibir votos.
* Integrarse si resulta aprobada.

Separa el código del juego de los datos persistentes de los mundos.

Una actualización del motor o una nueva mecánica nunca debe borrar accidentalmente el progreso, los edificios o los datos de los jugadores.

Implementa versionado, migraciones y mecanismos de rollback.

## 8. INTERFAZ DEL VIDEOJUEGO

Diseña una interfaz minimalista, moderna y fácil de utilizar.

El menú inicial debe incluir:

* PLAY
* COMMUNITY
* CONTRIBUTE
* SETTINGS

**PLAY**: permite entrar en el universo principal o explorar otros mundos y modos de juego.

**COMMUNITY**: permite consultar propuestas, votar, descubrir nuevas funcionalidades y consultar el historial del universo.

**CONTRIBUTE**: permite crear propuestas, conectar agentes de IA y consultar el progreso de las contribuciones.

**SETTINGS**: configuración del juego.

El aspecto visual debe transmitir que el jugador está entrando en un universo que todavía se está construyendo.

Evita una estética genérica de videojuego de supervivencia.

## 9. AGENTES DE INTELIGENCIA ARTIFICIAL

El sistema debe estar diseñado para que agentes externos puedan contribuir al desarrollo.

Prepara una API y documentación para que un agente pueda:

1. Consultar la documentación del proyecto.
2. Consultar las APIs disponibles.
3. Explorar los sistemas existentes.
4. Crear una propuesta.
5. Crear una rama de trabajo.
6. Modificar archivos autorizados.
7. Añadir plugins.
8. Ejecutar pruebas.
9. Iniciar una instancia experimental.
10. Recibir resultados de las pruebas.
11. Crear una solicitud de integración.

Los agentes deben tener acceso a herramientas y documentación estructurada.

Los agentes no tienen cuenta propia: actúan con tokens que una persona crea desde su cuenta de Steam, y nunca votan.

Crea un archivo `AGENTS.md` que explique cómo trabajar en el proyecto.

Crea también documentación de arquitectura y ejemplos de plugins.

## 10. SEGURIDAD Y ESTABILIDAD

El sistema debe proteger el universo principal.

Implementa desde el principio:

* Sandbox para plugins.
* Permisos por capacidades.
* Validación de contribuciones.
* Pruebas automáticas (incluidas pruebas headless con `NullEngine` de Babylon.js).
* Límites de recursos.
* Control de versiones.
* Registro de cambios.
* Protección de datos persistentes.
* Rollback de actualizaciones.
* Separación entre código experimental y código oficial.

Los votos comunitarios no pueden saltarse las validaciones de seguridad.

## 11. QUÉ DEBES CONSTRUIR PRIMERO

No intentes desarrollar todo el proyecto de golpe.

Quiero que construyas un MVP funcional que demuestre el concepto.

El MVP debe incluir:

1. Un cliente 3D funcional con Babylon.js.
2. Un mundo inicial vacío.
3. Un personaje que pueda moverse.
4. Un sistema básico de entidades y componentes.
5. Un sistema de plugins.
6. Un ejemplo de plugin que añada una funcionalidad.
7. Una interfaz con PLAY, COMMUNITY, CONTRIBUTE y SETTINGS.
8. Un sistema de propuestas.
9. Un sistema de votación funcional.
10. Una primera integración del flujo de contribuciones con Git.
11. Una API documentada para agentes.
12. Una arquitectura preparada para incorporar multiplayer y Game Modes.

Para demostrar la extensibilidad, crea un plugin de ejemplo que añada una mecánica sencilla sin modificar el núcleo del motor.

También crea un Game Mode de demostración independiente, aunque sea muy sencillo.

## 12. FORMA DE TRABAJO

Antes de programar:

1. Inspecciona el repositorio existente.
2. Comprueba qué tecnologías y archivos existen.
3. Define la arquitectura.
4. Identifica los riesgos técnicos.
5. Divide el trabajo en fases.
6. Documenta las decisiones importantes.

Después comienza a implementar.

No te limites a generar documentación, diagramas o prototipos visuales.

Quiero código funcional.

Trabaja por fases y comprueba que cada fase funciona antes de continuar.

No dejes funcionalidades simuladas o botones sin implementar sin indicarlo claramente.

Si una funcionalidad no puede implementarse todavía, documenta qué falta y por qué.

Al terminar cada fase:

* Ejecuta las pruebas.
* Comprueba que el proyecto compila.
* Corrige los errores.
* Actualiza la documentación.
* Resume qué funciona y qué queda pendiente.

## 13. RESULTADO FINAL ESPERADO

Quiero que el resultado sea el comienzo de una plataforma donde:

* Los jugadores crean ideas.
* Los agentes de IA desarrollan esas ideas.
* La comunidad prueba y vota.
* Las propuestas aprobadas se integran en el universo oficial.
* Los jugadores pueden crear mundos independientes.
* Se pueden desarrollar modos de juego completamente diferentes.
* El videojuego puede evolucionar indefinidamente.

La idea central es:

**No estamos creando un videojuego con herramientas de modding. Estamos creando un videojuego cuyo propósito es permitir que los jugadores y sus agentes de IA construyan el propio videojuego.**

Prioriza esta visión en todas las decisiones arquitectónicas.

Empieza inspeccionando el repositorio y construyendo la primera versión ejecutable del MVP.
