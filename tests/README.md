# Pruebas de integración

Cada archivo crea una **empresa temporal** en la base de datos configurada en `.env`, prueba el flujo real
del servidor (stock, reservas, aprobaciones, liquidaciones…) y la **borra al terminar**. No tocan los datos
de otras empresas, pero sí escriben en la base: úsalas contra una base de desarrollo o de pruebas.

```
bun run test:integracion
```

| Archivo | Qué prueba |
|---|---|
| `fase1` | Empresas, obras, almacenes, nombres sin duplicados, stock por almacén |
| `ubic` | Ubicaciones (STOCK, AVERIADOS…), stock por ubicación y series |
| `docs` | Documentos: numeración, borrador, validación, concurrencia |
| `ops` | Recepciones, salidas, ajustes, socios, transporte |
| `flujo` | Revisión → aprobación → validación, zonas, stock reservado |
| `ot` | Liquidaciones por SOT: carga masiva, envío, reserva, corrección, retiros, reabrir |
| `reglas` | Reglas del dueño: recepción solo a almacenes, salida solo desde almacenes, sin ajustes, estado del equipo por ubicación, DNI del técnico |
| `roles-empresa` | Roles a medida e invitaciones: rol base, pantallas permitidas, rutas y documentos bloqueados, correo único, mensaje de invitación |
| `auditoria` | Historial de cambios: registro, cada empresa ve solo el suyo, filtros por tipo y fecha, permisos |
| `eventos` | Registro del sistema: cada empresa ve lo suyo, el dueño ve lo sin cuenta, errores con código, campana, permisos |
| `seguridad` | Panel de seguridad: sesiones y cuentas solo de su empresa, cerrar sesiones, desbloquear, historial, permisos |
| `personal` | Bloc de notas y horario personales: cada usuario solo ve y cambia lo suyo, validaciones, borrado con el usuario, precio en el stock |
| `alta-empresa` | Alta de empresas: dueño de la plataforma, alta completa con su administrador, validaciones sin dejar nada a medias, suspender/reactivar, Primeros pasos, zonas y técnicos/usuarios en lote |

`tests/correr.ts` corre todos los archivos (funciona también en Windows), resume PASS / FAIL y termina con error si algo falla.

## Pruebas contra el servidor en marcha

- `bun run tests/roles.test-http.ts`: permisos de cada rol con los usuarios de la DEMO (necesita `DEMO_PASSWORD`); solo lee o hace peticiones que deben ser rechazadas.
- `bun run tests/alta-empresa.test-http.ts`: recorrido completo de una empresa nueva (alta, primer ingreso con cambio de contraseña, Primeros pasos con las APIs de las pantallas, técnico creado en lote, suspender). Crea y borra su propia empresa temporal; no imprime contraseñas ni cookies.
