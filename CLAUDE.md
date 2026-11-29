# LEMCORP WMS — notas para Claude

Sistema de almacén (WMS) multiempresa para **contratas de telecomunicaciones**: la contrata recibe material
del operador, lo reparte a sus almacenes de zona y a cada técnico/cuadrilla, y el técnico lo liquida por SOT
al instalar en casa del cliente. Interfaz y textos en **español (Perú)**. El dueño del proyecto no es
programador: explicar en español sencillo y confirmar antes de cualquier cosa delicada.

## Stack y comandos
- Next.js 16 (App Router, `src/proxy.ts` en lugar de middleware) · React 19 · Tailwind v4 · Prisma 6 · Postgres en Neon · **bun**.
- `bun install` → `bunx prisma generate` → `bun run dev` (puerto 3001 en la configuración de vista previa).
- Tipos: `node node_modules/typescript/bin/tsc --noEmit -p .` (hay ~96 errores antiguos en pantallas heredadas; el build los ignora). Lint: `bunx eslint <rutas>`.
- Pruebas de integración: `bun run test:integracion` (ver `tests/README.md`). Permisos por HTTP: `bun run tests/roles.test-http.ts` con el servidor en marcha.
- Variables en `.env` (NO está en git; se copia a mano entre equipos): `DATABASE_URL`, `DIRECT_URL`, `DEMO_PASSWORD`, opcionales `OPENROUTER_API_KEY` / `OPENROUTER_MODEL` (IA Alana), `LOGIN_DESACTIVADO`, `ADMIN_IMPLICITO`.

## Reglas que no se rompen
- **La base de Neon es la de producción y se comparte.** Nada destructivo: nunca `prisma db push --accept-data-loss`, nunca borrar datos reales.
  Cambios de esquema: revisar el SQL con `prisma migrate diff`, aplicarlo con `prisma db execute` dentro de BEGIN/COMMIT; los valores nuevos de enum con `ALTER TYPE … ADD VALUE`.
- **Para probar, usar la empresa DEMO TELECOM** (datos inventados): `bun run scripts/seed-demo.ts` (con `--recrear` la rehace) y `bun run scripts/usuarios-demo.ts` (usuarios demo.admin, demo.logistica, demo.almacen, demo.yola; contraseña en `DEMO_PASSWORD`). No escribir en datos reales.
- No desplegar con `LOGIN_DESACTIVADO=1`. No manejar contraseñas reales del dueño (para eso está `scripts/restablecer-password.ts`).
- El repositorio es **público**: nada de claves, datos de clientes ni de técnicos reales en el código. `docs/` (notas privadas) está en `.gitignore`.
- Marca propia: no copiar nombre, logo ni colores de otros sistemas. El software se llama **Pirwa** ("troje" en quechua; frase: "tu almacén virtual"). Logo = la palabra con el punto de la i como caja naranja `#E0572A` que salta: `src/components/lem/pirwa-logo.tsx` (PirwaMark, PirwaIcono, PirwaCargando) + clases `.pirwa-*` en globals.css; favicon `src/app/icon.svg`. LEMCORP queda solo en pantallas heredadas y claves internas (no cambiar `lemcorp-v3` ni la cookie).
- En Windows, los heredocs de bash se rompen con comillas invertidas: para parches grandes, escribir un script Python en el scratchpad y ejecutarlo.

## Modelo y flujos (lo esencial)
- Empresa → Proyecto (obra) → almacenes de **zona** (principales) → almacén de cada **técnico** (`Almacen.padreId` = su zona) → ubicaciones (`CODIGO/STOCK`, `CODIGO/RETIRO`…).
- Documentos (recepciones, transferencias, salidas, ajustes): **Borrador → En revisión → Aprobado (LISTO) → Hecho**, o Cancelado. El stock solo se mueve al Validar (transacción con bloqueo optimista). La guía de remisión es obligatoria para validar entradas y transferencias. Consignación entregada / devolución / entre contratas: solo dentro de la misma zona.
- **Reservas** calculadas al vuelo (sin columna): docs En revisión/Aprobado y SOT En aprobación. Disponible = Físico − Reservado; En tránsito = lo que entra por docs pendientes. Código en `src/lib/server/reservas.ts`.
- **Liquidaciones por SOT** (`OrdenTrabajo`): logística las carga en masa (Excel) → el técnico las llena en el celular (servicio, acta, instalado con series, retirado) → **Por llenar → En aprobación (reserva) → Liquidada**. Al validar: salida de lo instalado y entrada de lo retirado a RETIRO del técnico. Sin rechazo: logística corrige y valida; se puede reabrir (movimientos inversos). Código en `src/lib/server/ordenes.ts`.
- **Reabastecimiento pedido por el técnico** (control contra cargarle material sin su permiso): en Mi stock / `/tecnico` pulsa "Pedir reabastecimiento" (también ADMIN/SUPERVISOR en el stock de cualquier técnico y el almacenero en los de su zona: misma ventana, `?almacenId=`), elige productos → se crea una Consignación entregada zona → técnico ya En revisión, marcada con `numeroPedido = "SOLICITUD DE REABASTECIMIENTO"` (`src/lib/reabastecimiento-meta.ts`, acepta también la marca antigua "PEDIDO DEL TÉCNICO"; sin columnas nuevas). El almacenero de la zona la **despacha** (= aprobar; se le permite solo en estos pedidos; con series: regresar a borrador y escanearlas). **Toda consignación entregada a un técnico con usuario activo la valida solo ese técnico** ("Recibí todo, confirmar"; sin guía) o la devuelve a borrador con "Reportar problema". Ventana en Mi stock (`/stock/<su almacén>`): almacén de origen (su zona) → material disponible con "ya tienes N" → Revisar → "Revisa tu solicitud" → Confirmar y enviar; menú ⋮ con Exportar y **Mis solicitudes** (`/solicitudes`). Código: `src/lib/server/reabastecimiento.ts`, `/api/v1/reabastecimiento`, `reabastecimiento-tecnico.tsx`; la regla de validar está en `/api/v1/documentos/[id]`. (En la referencia valida el almacén; aquí, a pedido del dueño, confirma el técnico.)
- **Roles**: ADMIN · SUPERVISOR (Logística) · ALMACENERO (su almacén) · TECNICO (solo sus SOT y su stock; rutas permitidas en `rutaPermitidaTecnico`, `src/lib/auth-shared.ts`) · CONSULTA. El proxy filtra páginas y las APIs vuelven a comprobar.

## Dónde está cada cosa
- APIs nuevas: `src/app/api/v1/*` · lógica de servidor: `src/lib/server/*` · sesión: `src/app/api/auth/*`, `src/proxy.ts`.
- Pantallas nuevas: `transferencias`, `recepciones`, `salidas`, `ajustes` (componente común `documento-operacion.tsx`), `stock` (Centros de Distribución y stock por almacén), `liquidaciones`, `tecnico`, `estructura`, `usuarios`, `socios`, `productos` (catálogo + importación Excel por SKU, `src/lib/server/productos.ts`), `kardex` (`/api/v1/kardex`: saldo calculado hacia atrás desde el stock actual).
- **Equipos y series** (`/equipos`; la pantalla antigua quedó en `/equipos-anterior`): lista de equipos con serie (routers, ONT, decos, antenas) con búsqueda por serie/MAC, filtros por estado, almacén y producto, y panel con el **historial de la serie** armado de `MovimientoItem.series` (recibido, entregado al técnico, instalado/retirado en SOT, devuelto, ajustes) + SOT sin liquidar donde aparece. Solo lectura. Código: `src/lib/server/equipos.ts`, `/api/v1/equipos/lista`, `/api/v1/equipos/[id]` (la ruta `/api/v1/equipos` sigue siendo la que usan los documentos para elegir series).
- **Cuadre por técnico** (`/cuadre`, menú Reportes): por periodo, cada técnico con recibido, retirado a clientes, instalado en SOT, devuelto y "debería tener" (+ valor y equipos con serie / días del más antiguo); al abrir uno, producto por producto (inicio + recibido + retirado − instalado − devuelto ± ajustes = debería tener) y sus equipos con días en su poder (alerta a los 15 y 30 días; los de RETIRO, "devolver"). Solo documentos validados; el saldo final sale del stock actual y el inicial se calcula hacia atrás. ALMACENERO ve solo los técnicos de su zona; TÉCNICO no. Código: `src/lib/server/cuadre.ts`, `/api/v1/cuadre`.
- Páginas legales públicas: `/terminos` y `/privacidad` (plantilla `landing/pagina-legal.tsx`; textos genéricos, que los revise un abogado).
- Componentes del sistema: `src/components/lem/corp.tsx` (DataTable, StatusPill, Field…), `navbar.tsx`, `combo.tsx`.
- Fluidez (29/11): el marco (barra, Alana, menú del clic derecho) es `MarcoApp` en el layout raíz y no se vuelve a montar; las páginas siguen usando `<AppShell>`, que dentro del marco solo pinta su contenido (rutas sin marco: `sinMarco()` en `app-shell.tsx`). Sin pantalla de logo al entrar. `src/app/loading.tsx` = esqueleto bajo el menú.
  Esqueletos en `esqueleto.tsx` (no usar "Cargando…"). `useDatos(url)` (`src/lib/hooks/use-datos.ts`): memoria de la pestaña, al volver a una pantalla se pinta al instante y se refresca por detrás. El menú precarga al pasar el mouse. `documento-operacion.tsx` recuerda las listas y el documento recién guardado para abrirlo sin espera.
- Portada pública `/inicio` y login: `src/app/inicio`, `src/components/lem/landing/*` (réplicas en código de las pantallas reales + vídeo tutorial animado, `tutoriales.tsx`), `src/components/lem/auth-shell.tsx`. La clase `.tema-local` (globals.css) permite zonas en oscuro dentro de una página clara.
- IA "Alana": `src/app/api/ia/route.ts` + `src/lib/server/contexto-ia.ts` (contexto real de la base; sin clave de OpenRouter responde con reglas).
- Pantallas heredadas (sistema anterior en un blob JSON) siguen existiendo; migración en `scripts/migrar-fase1.ts`.
  Están marcadas con `heredado: true` en `src/lib/navegacion.ts` y no salen en el menú (tampoco la campana, el pie con datos antiguos ni los atajos del clic derecho). Se entra por su dirección; para volver a mostrarlas: `NEXT_PUBLIC_MOSTRAR_HEREDADAS=1`. El dashboard anterior está en `/dashboard`.
- Inicio (`/`): tablero en `src/components/lem/panel-inicio.tsx` + `/api/v1/panel` (indicadores, valor del stock, gráficos en `graficos-inicio.tsx`: documentos validados por mes, stock por almacén, operaciones por usuario, stock crítico, lo que más sale, valor por categoría, ABC, equipos con serie; franja de avisos rotativa; pendientes y últimos documentos). Las notas del Bloc antiguo NO van en avisos: viven en el blob compartido y no están separadas por empresa (falta modelo `Nota` por empresa).
- Horario (`/horario`, en el menú Sistema → Herramientas por decisión del dueño aunque es pantalla del sistema anterior; datos en el blob compartido, NO separados por empresa). Su alarma: `NotificationStack` (montado en `MarcoApp`) revisa cada 5 s. El aviso `alarma-horario.tsx` (mínimo, a pedido del dueño: campana, nombre de la actividad y Detener; nada más) sale siempre y luego intenta sonar (`sonarAlarmaUnaVez`: el tono se repite hasta 1 min); si el navegador bloquea el sonido muestra "Activar". Si la persona está fuera de Pirwa (otra pestaña/programa, minimizado) sale además un aviso del sistema (`src/lib/avisos-sistema.ts` + `public/sw.js`, ícono `public/pirwa-aviso.png`; permiso pedido desde la pantalla Horario). "Probar alarma" en Horario dispara el evento `pirwa-probar-alarma` (no toca el horario guardado). "Ya sonó hoy" se guarda por equipo en localStorage (`src/lib/horario-disparos.ts`), no en el horario sincronizado. Si Pirwa se abre más de 10 min después del inicio, no suena (solo historial). Necesita el navegador abierto con una pestaña de Pirwa (con el navegador cerrado haría falta push desde un servidor) y el horario aún no está separado por empresa.
- Colores: sobrios y empresariales (el dueño no quiere nada infantil ni muy colorido). Primario = cobre apagado, pero el foco de las cajas de texto (`--ring`) es gris neutro con halo casi invisible (el cobre al escribir no le gustó); gráficos con `--chart-*` (cobre, piedra, arena). Oscuro = grafito cálido suave, no negro. Sin morado.

## Estado y pendientes (29/11/2026)
Hecho y probado: transferencias con aprobación y reservas, stock tipo "Centros de Distribución", liquidaciones por SOT desde el celular, login con roles (incluido Técnico), portada con vídeo tutorial y login en dos paneles.

Pendiente para salir al mercado:
- Pantallas heredadas: ya ocultas del menú (28/11). Catálogo, kardex y equipos/series ya rehechos (29/11). Falta: reportes con datos nuevos.
- Telecom (siguiente, en este orden): equipos retirados y devolución al operador, carga de series con MAC desde el Excel del operador, propios/consignados, herramientas y EPP por técnico.
- Productos propios / consignados: necesita un campo nuevo en `Producto` (cambio de esquema en Neon: hacerlo desde la laptop con `prisma migrate diff` + `db execute`).
- Alta de empresas nuevas (onboarding).
- Base de datos de producción separada y con copias de seguridad.
- Foto del acta en la liquidación.
- Más reportes (consumo por técnico, por SOT, valorizado).
- Botón de contacto o demo en la portada (falta el canal de contacto).
- `OPENROUTER_API_KEY` en Vercel para que Alana use un modelo de verdad.
- Antes de producción: borrar o desactivar los usuarios demo o cambiarles la contraseña.
