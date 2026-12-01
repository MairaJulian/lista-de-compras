# Changuito · Guía para Claude Code

App Android de lista de compras compartida para una familia (3 adultos). Nombre visible: **Changuito**. Repo: `lista-de-compras`. Proyecto personal de Maira.

## Antes de hacer cualquier cosa, leé

1. `diseno/DISENO.md`: decisiones de producto, estilo, pantallas y flujos. Las imágenes de `diseno/pantallas/` son el diseño de referencia.
2. `diseno/ESQUEMA-DATOS.md`: qué se guarda en Firestore, reglas de seguridad y sincronización.
3. `diseno/PLAN-CONSTRUCCION.md`: etapas de construcción.
4. El archivo de la etapa en curso. **Etapa actual: 11 → diseno/ETAPA-11.md (la Etapa 7 está pospuesta)**. (La Etapa 11 se hace antes que la 10, que son decisiones posteriores al uso real. La Etapa 7 tiene un borrador en `diseno/ETAPA-7.md`. Las Etapas 0 a 5 están cerradas; de la 3 queda pendiente solo el PR 7, la página puente, que es opcional y se hace al final.)

`diseno/referencia-html/*.dc.html` sirve solo para copiar valores exactos (colores, tamaños, textos). No es código de la app.

## Stack (ya decidido)

- React Native + TypeScript estricto, **solo Android** por ahora.
- **Expo con development build local** (`expo prebuild`; la carpeta `android/` se genera y no se versiona). Si en el PR 1 se comprueba que Expo no es compatible con `@react-native-firebase`, cambiar a React Native sin Expo y dejarlo explicado en el PR.
- Firebase en **plan Spark (gratuito, sin tarjeta)**: Authentication (Google) y Firestore. Notificaciones al final, ver `PLAN-CONSTRUCCION.md`.
- Identificador de paquete: `com.mairajulian.changuito`. Nombre visible de la app: `Changuito`.
- Estructura del repo: `diseno/` (documentación y diseño), `app/` (la app), `firebase/` (reglas de Firestore y configuración del emulador).

## Convenciones

- Textos de la interfaz en **español rioplatense (voseo)**, tal como en las pantallas de diseño.
- Nombres de campos y colecciones de Firestore **tal cual** `ESQUEMA-DATOS.md` (en español). El resto del código (variables, funciones, componentes) en inglés.
- Colores, tipografías (Nunito y DM Sans) y medidas salen de `DISENO.md`. Centralizalos en un tema; no repitas valores sueltos.
- Los cambios en ítems se hacen siempre con actualizaciones de campos sueltos, nunca reescribiendo el documento entero (de eso depende "gana el último, por campo").

## Cómo trabajar (importante)

- **Identidad de git:** antes del primer commit de cada sesión, verificá que `git config user.email` sea el correo personal de Maira y que `git remote -v` apunte a `git@github.com:MairaJulian/lista-de-compras.git`. Si no coincide, **frená y avisá**. No modifiques la configuración global de git. Trabajá solo dentro de esta carpeta.
- **Nunca pushees a `main`.** Una rama y una PR por paso: `etapa-N/NN-descripcion` (por ejemplo `etapa-0/01-esqueleto`). Maira revisa y mergea.
  - Única excepción: si el repo no tiene ningún commit en `main`, hacé un commit inicial con lo que ya existe y pusheá `main` una sola vez, aclarándolo en el primer mensaje.
- PRs chicas y revisables. Una PR por paso del plan; si un paso crece demasiado, dividilo.
- Cada PR lleva la descripción de `.github/pull_request_template.md`: **qué cambió, cómo probarlo en el celular, qué no pudiste verificar**.
- Antes de abrir una PR corré lint, chequeo de tipos y tests. Si algo no pasa, no abras la PR: arreglalo o explicá por qué.
- Si `gh` no está instalado, hacé el push y dejá el enlace para abrir la PR a mano.
- Al terminar un paso, actualizá el estado de la etapa en su archivo (qué quedó hecho y qué queda).

- **Expo Router: en `app/src/app` solo van pantallas (rutas) y layouts.** Todo archivo de esa carpeta se empaqueta como ruta; un test ahí (`*.test.tsx`) rompe el bundle con "Unable to resolve module path". Los tests de rutas van en otra carpeta (por ejemplo `src/navigation`).
- **Bordes redondeados en Android (Fabric):** una `View` que **recibe** `backgroundColor` después de montarse (por ejemplo `selected && styles.selected` con el fondo dentro del estilo condicional) pierde el `borderRadius` y queda cuadrada, aunque el radio esté bien y sea `radii.pill`. Lo vimos con el indicador pill de la barra inferior (PR 2b): el valor del radio no era el problema. Cómo evitarlo: que el fondo condicional sea una capa propia que se monta solo cuando corresponde (`{selected && <View style={styles.fill} />}` con `StyleSheet.absoluteFill` y su propio `borderRadius`), o que el `backgroundColor` esté siempre presente. Un recargado rápido o un montaje nuevo lo esconden: **probá siempre el cambio de estado tocando**, no solo la primera captura.

- **Texto tachado en Android (Fabric):** `textDecorationLine: 'line-through'` puesto como estilo del `Text` **raíz** no se dibuja en el primer montaje (el color condicional sí se aplica, y al volver a montar aparece): se vio en la tarjeta de ejemplo de la Bienvenida (Etapa 8). No dependió de la rotación del padre ni de tener el estilo siempre presente. Cómo evitarlo: el texto tachado va en un `Text` anidado propio (`<Text>{done ? <Text style={styles.struck}>{name}</Text> : name}</Text>`), como en `ItemRow`.
- **Router de Expo Router: en componentes usá `useRouter()`, nunca `import { router }`.** El router imperativo se desengancha mientras se vuelve a montar el árbol de navegación (cambiar el tamaño de letra del sistema con la app abierta recrea la Activity, porque `fontScale` no está en `configChanges`) y lanza "The imperative router is unavailable before the first render has finished": en un Samsung la app se cerraba al tocar una lista (Crashlytics). Fuera de componentes (`navigation/session.ts`, el login) usá `whenRouterReady` de `navigation/safeRouter.ts`, que reintenta. Prueba: `navigation.test.tsx`, "tocar una lista anda aunque el router imperativo esté desenganchado". Para reproducirlo a mano: abrir la app, `adb shell settings put system font_scale 1.5`, volver a la app y tocar una lista.
- **Paneles con teclado, botones y avatares con letra grande:** `BottomSheet` mide cuánto tapa el teclado (no uses `KeyboardAvoidingView` ahí). Dos botones en fila van en `ButtonRow` (con `grow`), que los apila si los textos no entran. El correo del Perfil usa `maxFontSizeMultiplier={1.3}` y una sola línea recortada en el medio (excepción a "no `numberOfLines`", pedida por Maira); las dos letras del `Avatar` no crecen con la letra del sistema (con 1,15× "MW" se partía en dos líneas).
- **Letra grande del sistema:** no uses `height` fijo en nada que tenga texto (usá `minHeight`), no pongas `numberOfLines={1}` en lo que la persona necesita leer completo, y probá con `adb shell settings put system font_scale 1.3 | 1.5 | 2.0` (volver a `1.0` al terminar). Detalle en `diseno/DISENO.md`, "Letra grande del sistema".

## Límites (no los cruces sin preguntar)

- **Todo gratuito.** No actives el plan Blaze ni ningún servicio de pago. Si Firebase o cualquier otra herramienta pide tarjeta o facturación, frená y avisá.
- **No subas secretos.** `google-services.json`, claves, keystores, `.env` y similares van en `.gitignore`. Si algo parecido a un secreto aparece en el repo, avisá.
- No instales software global ni toques nada fuera de la carpeta del repo sin avisar.
- No inventes datos ni pantallas que no estén en el diseño: si algo falta (ver "No diseñado todavía" en `DISENO.md`), preguntá o proponelo en la PR.
- Sé honesto en las PRs sobre lo que no verificaste. Claude Code no puede ver la app en el celular ni probar el login con una cuenta real: eso lo prueba Maira.

## Para probar en el celular

Hay un celular real conectado por USB (depuración activada) y un emulador Pixel 8 con Google Play. Usá `npx expo run:android` para instalar en el dispositivo conectado; en PowerShell `& "$env:ANDROID_HOME\platform-tools\adb.exe" devices` lista los dispositivos.

## Requisito de build en Windows

El build nativo necesita **CMake 3.31.6** del SDK de Android (el 3.22.1 por defecto falla con rutas de más de 260 caracteres). El config plugin `app/plugins/with-cmake-local-properties.js` escribe `android/local.properties` en cada prebuild; no lo borres ni lo reemplaces por `subst` o por mover el repo. Detalle en el README ("Rutas largas en Windows").

## Proceso por etapa

- Cuando Maira diga "seguí con la etapa actual" (o algo equivalente), leé el archivo de la etapa en curso, hacé todos los pasos pendientes y no esperes indicaciones intermedias. Una etapa = una PR, salvo que supere lo revisable (en ese caso frená y proponé cómo dividirla) o que cambie las reglas de Firestore.
- Si una etapa cambia las reglas de Firestore, hacé de eso una PR aparte, con sus pruebas, y no publiques las reglas hasta que Maira lo pida. Cuando diga "publicá las reglas", ejecutá `npx firebase deploy --only firestore:rules --project changuito-31ec1` desde la carpeta `firebase/` con su sesión ya iniciada y confirmá que quedó publicado.
- Antes de abrir la PR, verificá todo lo que se pueda con el emulador y `adb` (instalar, abrir, tocar, cortar la conexión, capturas y logs). En la PR contá qué resultó de verdad y qué no pudiste verificar. Lo que quede para Maira tiene que ser corto: solo lo que necesita ojos humanos, dos cuentas o el celular real.
- Al terminar una etapa, dejá en la misma PR un borrador del archivo de la etapa siguiente, con `[DECIDIR]` en lo que dependa de una decisión de Maira. Si la etapa siguiente necesita pantallas que todavía no están diseñadas, decilo en la PR.
- Nunca mergees ni pushees a `main`: eso lo hace Maira.
