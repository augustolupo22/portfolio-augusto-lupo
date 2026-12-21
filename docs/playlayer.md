# Playlayer

> Playlayer es un producto propio que se publica dentro del mismo sitio, pero **no forma parte de la entrega del examen**. Lo que pide la consigna (componentes, fuente dinámica, estados, responsive y accesibilidad) está documentado en el [README](../README.md). Este documento existe para que el código de Playlayer que vive en el repositorio no quede sin explicar.

## Qué es

Software para Windows de juegos en vivo para streams y producciones de TV: diez juegos (Letra a Letra, Paletas, Pulsadores, Ruleta, Ahorcado, Completá, Tutti Frutti, Imagen tapada, Pistas y Ranking) con gráfica lista para el aire en vMix, OBS o Resolume. Se vende con licencia anual a través de [Polar](https://polar.sh).

El código de la app de escritorio no está en este repositorio. Acá solo están la página de venta, la demo web y dos funciones de servidor.

## Qué hay en el sitio

| Parte | Archivo | Qué hace |
|---|---|---|
| Página de producto | `src/pages/playlayer.astro` | `/playlayer`: juegos, compatibilidad, cómo se recibe, precio, preguntas frecuentes y botón de compra. Incluye una versión jugable de Letra a Letra en el navegador. |
| Datos de venta | `src/data/playlayer.ts` | Precio, link de checkout de Polar, cantidad de PCs, días sin internet y la lista de juegos. `enDesarrollo: true` oculta la venta y el popup. |
| Demo en vivo | `src/pages/demo.astro` + `public/demo/app/` | `/demo` abre una sala de prueba de 20 minutos con Pulsadores, Paletas y Ruleta. Las páginas de la sala (`public/demo/app/`) se generan desde el proyecto de la app; no se editan a mano. |
| Rutas de la sala | `vercel.json` | Reescribe `/demo/s/<sala>/…` a las páginas de `public/demo/app/` y les agrega `noindex`. |
| Aviso en la portada | `src/components/PlaylayerPromo.astro` | Popup centrado que aparece después de la intro cada vez que se carga la portada. Se cierra con la X, "Ahora no", el fondo o Escape, y devuelve el foco. |
| Pastilla en el inicio | `src/components/Hero.astro` | Enlace "Playlayer ya está a la venta" arriba del título. |
| Aviso de actualización | `public/playlayer/version.json` | Última versión y sus notas. La app lo consulta para avisar que hay una versión nueva. |

## Funciones de servidor (`api/`)

Vercel publica cada archivo de `api/` como una función. Astro no las procesa: el sitio sigue siendo estático.

### `api/demo.js`: salas de la demo

- Guarda cada sala en **Upstash Redis** (REST) como una lista de acciones con su hora y una semilla. El estado se reconstruye repitiendo esa lista con la lógica real de cada juego (`api/_demo/*.cjs`), así no depende de que la función siga viva entre pedidos.
- Límites: 20 minutos por sala, 5 celulares por juego, 8 salas por IP por día y 400 por día en total.
- Errores: 429 cuando se llega a un cupo, 410 cuando la sala venció, 503 si falta Redis en producción y 500 con "La demo no respondió". La página `/demo` muestra el mensaje en una zona `role="status"`.
- Sin Redis configurado (en local) usa memoria, para poder probarla.

### `api/licencia.js`: estado de una licencia

- La app la llama para mostrar la próxima renovación y las PCs activadas. Primero valida la clave con la API pública de Polar y después lee los datos con un token de la organización.
- Errores: 404 si la clave venció o se dio de baja, 403 si es de otra tienda, 400 si faltan datos, 502 si Polar no responde y 503 si falta el token. Cada pedido a Polar corta a los 10 s.

### Variables de entorno (en Vercel, no en `.env.example`)

| Variable | Para qué |
|---|---|
| `KV_REST_API_URL` / `KV_REST_API_TOKEN` (o `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`) | Redis de la demo |
| `POLAR_TOKEN` | Token de Polar con permisos `license_keys:read` y `subscriptions:read` |
| `POLAR_ORG` | Opcional: solo acepta claves de esta organización |
| `POLAR_API` | Opcional: otra URL de la API de Polar (por ejemplo, el entorno de pruebas) |

Nada de esto hace falta para correr el portfolio en local: sin estas variables, `/playlayer` se ve completa y `/demo` funciona en memoria.

## Créditos

- Tipografías Sora e Inter (SIL Open Font License); las licencias están en `public/demo/app/fonts/LICENCIAS.txt`.
- Pagos y licencias: Polar. Almacenamiento de la demo: Upstash Redis.
