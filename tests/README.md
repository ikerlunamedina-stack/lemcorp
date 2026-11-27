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
