# ADR 0014 — Entorno visual por cliente

Estado aceptado para la fase 11.

## Contexto

La retícula original no recibe sombras. Genesis, Circuito y los mundos guardados deben poder utilizar la nueva iluminación con los componentes y ajustes existentes. El servidor dedicado comparte el runtime con el cliente y funciona sin pantalla.

## Decisión

El motor construye la panorámica y las texturas de superficies una vez por escena con Canvas 2D y las carga en Babylon como texturas dinámicas. Los materiales de las cajas con retícula usan coordenadas de textura por cara, iluminación estándar y trazos emisivos. Las texturas se comparten por dibujo, aunque cambie el color. Los modelos glTF conservan sus propios materiales.

El sol utiliza un único mapa de sombras ortográfico de 48 metros que sigue el objetivo de la cámara. Su centro se alinea con los píxeles del mapa para reducir el parpadeo. Solo se registran mallas visibles y opacas, y se retiran al destruirlas. El cielo permanece centrado en la cámara y queda fuera de la selección y la física.

Cada cliente elige la calidad de las sombras y si activa el cielo y la niebla. Estos ajustes se leen al entrar en un mundo. No se envían por red ni se añaden al documento. Se mantienen el color de cielo y las intensidades del mundo como entradas del renderizado. El servidor y las pruebas con `NullEngine` omiten la panorámica, la niebla, las texturas dibujadas y el mapa de sombras.

## Consecuencias

La escena funciona sin descargar recursos externos. El cielo representa un amanecer fijo. Las montañas forman parte del fondo. La proyección de sombras se desvanece en los extremos del mapa y puede omitir superficies abiertas de una sola cara. Las primitivas curvas con material de retícula mantienen el material de Babylon sin recepción de sombras. Las pruebas gráficas de escritorio complementan los tests sin GPU.
