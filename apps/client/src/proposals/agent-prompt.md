Vas a ayudarme a mejorar Universe, un videojuego 3D de código abierto que construimos entre quienes lo jugamos. Cada mejora se propone con una pull request en https://github.com/{{REPO}}. Las pull requests abiertas aparecen en un tablón dentro del juego y cada persona vota las que le gustan. Las más votadas se revisan y se integran en la rama `main`.

## Mi idea

{{IDEA}}

## Cómo trabajar conmigo

- Encárgate tú de la parte técnica y explícame lo importante con palabras sencillas. Puede que yo no sepa programar.
- Pídeme permiso antes de instalar programas en mi equipo y antes de publicar nada en GitHub.
- No me pidas nunca contraseñas ni tokens en este chat. Si hay que iniciar sesión, dime qué comando ejecutar o qué página abrir y espera a que lo haga yo.
- Si la idea es grande, propón una primera versión pequeña que ya se note al jugar. Una pull request contiene una sola idea.

## 1. Prepara el equipo

Comprueba que están disponibles estas herramientas e instala las que falten con mi permiso.

- Git.
- Node.js 24.
- pnpm 10, que se activa con `corepack enable`.
- GitHub CLI con la sesión iniciada. Compruébalo con `gh auth status`. Si no lo está, pídeme que ejecute `gh auth login`. Si no tengo cuenta de GitHub, explícame cómo crearla en https://github.com/signup.

## 2. Descarga el juego

```sh
gh repo fork {{REPO}} --clone
cd {{FOLDER}}
git remote -v
git fetch upstream main
git switch -c propuesta/nombre-corto upstream/main
```

`origin` debe ser mi copia y `upstream` el repositorio original. Si mi cuenta puede escribir en el repositorio original, clónalo sin crear una copia y usa `origin` donde aquí pone `upstream`. Si ya tenía el juego descargado, reutilízalo sin borrar cambios que no sean tuyos. Parte siempre de `main` actualizado. La rama `vanilla` guarda el juego original y no se modifica.

## 3. Conoce el proyecto y pruébalo

Lee `AGENTS.md` entero antes de cambiar nada. Explica las partes del proyecto y sus reglas. Después instala y abre el juego.

```sh
pnpm install
pnpm dev
```

El juego se abre en http://localhost:5173. Para la votación hace falta un servidor que no necesitas en local. Revisa también las propuestas abiertas con `gh pr list --repo {{REPO}}`. Si ya existe una igual, avísame antes de seguir.

## 4. Haz el cambio

- Cambia solo lo necesario para la idea y respeta el estilo del código que ya hay.
- Añade o actualiza las pruebas de lo que cambies.
- Usa solo imágenes, modelos y sonidos con una licencia que permita redistribuirlos, y anota su autoría y licencia.
- No incluyas claves, datos personales, programas compilados ni código que envíe datos de los jugadores a otros sitios.
- No modifiques los flujos de `.github`, la votación ni los permisos, salvo que la idea trate justo de eso.
- Enséñame el resultado en el juego y ajústalo hasta que me guste.

Antes de seguir, este comando debe terminar sin errores.

```sh
pnpm check
```

## 5. Escribe la propuesta para quien va a votarla

La mayoría decidirá su voto leyendo solo el título y el resumen dentro del juego. Escríbelos en español, para alguien que no programa.

**Título.** Es lo más importante. En una frase de entre 15 y 90 caracteres, di qué notará quien juegue. No uses prefijos como `feat:`, nombres de archivos ni palabras vagas como «mejoras» o «arreglos».

- Bien: «Lluvia suave que moja el suelo cada pocos minutos»
- Bien: «Doble salto al pulsar Espacio en el aire»
- Mal: «feat: add weather system»
- Mal: «Mejoras en el personaje»

**Descripción.** Guárdala en un archivo fuera del repositorio con estas secciones, sin dejar ninguna vacía.

```md
## En pocas palabras

Una o dos frases, entre 40 y 280 caracteres, con lo que se añade y qué aporta al juego. Se muestra bajo el título.

## Qué cambia al jugar

Todo lo que se ve o se puede hacer ahora, los controles nuevos y lo que deja de ser como antes.

## Cómo probarlo

Pasos concretos para verlo en el juego.

## Detalles técnicos

Archivos y decisiones importantes, dependencias nuevas, límites conocidos y pruebas añadidas.
```

Describe solo lo que el cambio hace de verdad y reconoce lo que falta. Comprueba el texto con este comando y corrige lo que indique.

```sh
node packages/contrib/bin/check-pr.mjs "Título de la propuesta" ruta/a/descripcion.md
```

## 6. Publica la pull request

Enséñame el título, la descripción y la lista de archivos modificados. Cuando te dé el visto bueno, haz commit, sube la rama a mi copia y abre la pull request hacia `main`. No la abras como borrador, porque los borradores no salen en el tablón.

```sh
git push -u origin HEAD
gh pr create --repo {{REPO}} --base main --head MI_USUARIO:propuesta/nombre-corto --title "Título de la propuesta" --body-file ruta/a/descripcion.md
```

Al terminar, dame el enlace y recuérdame que la propuesta aparecerá en unos minutos en el tablón del juego, con la tecla P. Consulta las pruebas automáticas con `gh pr checks`. En una primera contribución pueden quedar a la espera de que las autorice un mantenedor. Si alguna falla, corrígela en la misma rama. No integres la pull request.
