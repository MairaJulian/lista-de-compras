# Etapa 11 · Quién compra cada cosa

> Objetivo: poder **asignar a una persona del grupo** que compre cada ítem, reconocer a cada persona con **dos letras** y dejar que cada una **elija su color**. Se hace antes que la Etapa 10 (no se renumera nada). Contexto: `CLAUDE.md`, `ESQUEMA-DATOS.md` y `DISENO.md` ("Quién compra cada cosa").
>
> Diseño de referencia: el boceto aprobado por Maira (2026-11-30), copiado en `referencia-html/boceto-etapa-11/` (`Main` = lista, `PanelAsignar`, `ElegirColor`, `Paleta`). No hay imágenes en `pantallas/`. Los nombres de personas del boceto son inventados.

## Decisiones

- **Una sola persona por ítem**, opcional. Sin asignar, lo compra cualquiera y no falta nada.
- La asignación es **orientativa**: cualquiera puede tildar el ítem.
- **Cualquier miembro activo asigna a cualquiera** (también a sí mismo), cambia o quita.
- Vale para **todos los tipos de grupo**. En un grupo con una sola persona no se muestra el círculo para asignar.
- El avatar de la fila **deja de mostrar quién agregó** el ítem:

| Fila | El círculo muestra |
|---|---|
| Pendiente con encargado | Quién se encarga |
| Pendiente sin encargado | Círculo punteado con ícono de persona y "+" |
| Comprado | Quién lo tildó |

  "Agregado por" sigue en el detalle del ítem. Destildar vuelve a mostrar a quien se encarga.
- Tocar el círculo de un pendiente abre el panel **"¿Quién lo compra?"** ("Nadie" y los miembros activos con nombre completo). Elegir guarda y cierra. El detalle del ítem tiene además una fila "Se encarga" que ofrece las mismas opciones (esta fila **no está en el boceto**).
- Si quien se encarga sale o lo sacan, el ítem **se muestra sin asignar**. No se reescribe: si vuelve, la asignación reaparece.
- **Dos letras en todos los avatares:** con dos o más palabras, la inicial de la primera y de la última; con una sola, sus dos primeras letras. Letra de 12 en el avatar de 28: en el emulador "MM" y "MW" entran, así que el círculo no se agrandó. Las letras no crecen con la letra del sistema (con 1,15× "MW" se partía en dos líneas). Si en el celular queda apretado, se agranda el círculo a 32 antes de achicar la letra. Probar con "MM" y letra grande del sistema. Puede haber repetidos; no se resuelven.
- **Paleta de 9 colores** (no hay selector libre). Cada persona elige el suyo, **por grupo**, tocando su avatar en la pestaña Grupo. Los que usa otra persona se señalan ("Lo usa X") pero se pueden elegir. Al unirse se sigue asignando uno automático.

### Paleta

| Valor guardado | Nombre visible | Fondo | Letra |
|---|---|---|---|
| `green` | Verde | `#CFE8D9` | `#1F5C3E` |
| `amber` | Ámbar | `#F8DDAE` | `#7A4300` |
| `blue` | Azul | `#CFE0F2` | `#1D4E75` |
| `violet` | Violeta | `#E2DAF5` | `#49358A` |
| `pink` | Rosa | `#F6D6E4` | `#8A2352` |
| `teal` | Turquesa | `#C4EAEA` | `#0F585C` |
| `peach` | Durazno | `#FAD5C2` | `#8A3314` |
| `lime` | Lima | `#E2EDB8` | `#4A5600` |
| `sand` | Arena | `#E8DDD0` | `#5E4026` |

## No entra

Filtro "Solo lo mío", asignar varios ítems o una lista entera, avisos "te asignaron algo" (Etapa 7), asignar desde el campo de agregar rápido y selector libre de color.

## Pasos

### PR 1 · Esquema y reglas (aparte; las reglas no se publican hasta que Maira lo pida)
- `items.asignadoA` (opcional; vacío o ausente = nadie). Cuando se crea o **cambia** con un valor, tiene que ser un miembro activo del grupo. Si no cambia no se comprueba, para poder seguir editando ítems asignados a alguien que se fue.
- `miembros.colorAvatar`: cada persona puede cambiar el suyo a uno de la paleta. En un grupo archivado, no. Al crear o reingresar la regla no cambia.

### PR 2 · Asignar quién compra
- Leer y escribir `asignadoA` con actualizaciones de campo suelto.
- Fila, panel "¿Quién lo compra?" y fila en el detalle. Textos de accesibilidad ("Se encarga X", "Lo compró X").
- Avatares de dos letras. La app ya muestra los 9 colores.
- Texto de "Sin guardar" para un cambio de encargado.
- Comprobar que un celular con la versión anterior no borra `asignadoA` al editar o tildar.

### PR 3 · Elegir tu color
- Panel "Tu color en [grupo]" desde el propio avatar en la pestaña Grupo.
- No disponible en un grupo archivado (se ve en la pantalla de solo lectura, sin la pestaña Grupo).
- Con letra grande los colores van de a dos por fila.

**Orden de salida:** las reglas se publican **antes** de usar la versión nueva de la app; si no, el servidor rechaza los cambios y aparece "Sin guardar". Los celulares sin actualizar no ven la asignación y muestran en verde los colores que no conocen.

## Estado

- [x] PR 1 · Esquema y reglas (rama `etapa-11/01-reglas-asignacion`)
- [x] Reglas publicadas (2026-11-30, a pedido de Maira)
- [x] PR 2 · Asignar quién compra (rama `etapa-11/02-asignar-quien-compra`). Probada en el emulador con los datos de ejemplo, también con letra 2,0×. Falta probarla contra Firestore con dos personas
- [x] PR 3 · Elegir tu color (rama `etapa-11/03-elegir-color`). Probada en el emulador contra Firestore con un grupo de una persona: guardar, reabrir, rechazo sin conexión y letra 2,0×. Falta ver "Lo usa X" y el cambio de color en un segundo celular
- [ ] Prueba de Maira con dos cuentas (incluye ver en el celular "ML" / "MM", el círculo punteado y los colores parecidos)
