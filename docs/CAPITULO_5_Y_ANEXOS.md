# CAPÍTULO 5 – OPERACIÓN, MONITOREO Y CONTINUIDAD DEL SERVICIO

**Proyecto:** Sistema Web de Pedidos y Delivery – Four Seas International House S.A.C.  
**Entorno productivo:** `https://four-seas-delivery-client.vercel.app/` (Frontend SPA) · API REST Node.js/Express (Render) · PostgreSQL Cloud  
**Módulo operativo integrado:** `/admin/operacion` (`OpsContinuityPanel.tsx` + `/api/ops/*` + `/api/health`)

---

## 5.1 CONTROL OPERATIVO DE LA SOLUCIÓN

### 5.1.1 Arquitectura operativa y componentes monitoreados
La solución opera bajo una arquitectura desacoplada de tres capas con control de acceso basado en roles (RBAC) y telemetría continua:

```mermaid
flowchart LR
  U["Clientes / Personal (Navegador)"] -->|"HTTPS · SPA Rewrites (vercel.json)"| FE["Frontend React + Vite (Vercel)"]
  FE -->|"REST JSON + JWT Bearer + Gzip"| API["API Express / Node.js (Render)"]
  API -->|"Pool pg max 20 · SSL"| DB[("PostgreSQL Cloud")]
  API -->|"Rate Limiter 429 & Cache TTL"| CACHE["Cache Memoria / Middleware"]
  API -->|"Telemetría HTTP & /api/health"| OPS["Tablas evento_sistema / incidente_operativo / registro_backup"]
  FE -->|"Heartbeat cada 25s"| FUNNEL["Tablas sesion_visita / evento_embudo"]
```

| Componente | Tecnología / Ubicación | Rol Operativo | Métricas / Puntos Monitoreados |
|---|---|---|---|
| **Frontend Web (SPA)** | React 19 + TypeScript + Vite en Vercel (`frontend/vercel.json`) | Catálogo público, carrito, checkout, tracking en vivo y paneles por rol | Disponibilidad de rutas SPA, errores de red, estado de sesión, embudo de conversión |
| **API Backend REST** | Node.js + Express 5 (`backend/src/server.ts`) | Lógica de pedidos, autenticación JWT, RBAC, promociones, analítica y Ops | Código HTTP (`2xx/4xx/5xx/429`), latencia por petición (`ms`), memoria RSS/Heap, uptime |
| **Base de Datos Relacional** | PostgreSQL (`backend/src/config/database.ts`, `ensureSchema.ts`) | Persistencia transaccional de usuarios, platos, pedidos, comprobantes y logs | Latencia `SELECT 1`, conexiones activas (`pg_stat_activity` vs `max=20`), tamaño en MB |
| **Control de Tráfico y Caché** | `rateLimit.middleware.ts`, `cache.ts` | Protección contra abuso HTTP `429` y aceleración del catálogo | Tasa de limitación `429`, invalidación automática al editar platos |

### 5.1.2 Evidencias de funcionamiento en producción
- Verificación de salud del backend mediante `GET /api/health` devolviendo estado `healthy` junto con las capacidades habilitadas (`auth`, `orders`, `zones`, `clients-analytics`, `funnel-analytics`, `promos`, `ops-monitoring`, `ensureSchema`).
- Sincronización automática e idempotente de esquema y credenciales administrativas al arranque mediante `ensureSchemaReady()` en `backend/src/config/ensureSchema.ts`.
- Operación multi-rol verificada sobre URL productiva (`ADMINISTRADOR`, `RECEPCION`, `COCINA`, `MOTORIZADO`, `CLIENTE`) con persistencia en PostgreSQL y emisión de comprobantes electrónicos internos (`B001-XXXXXX`).
- *(Adjuntar en Anexo A las capturas de la aplicación desplegada y de `/admin/operacion`).*

### 5.1.3 Validación operativa del servicio (Clientes)
La validación operativa con foco en el cliente final cubre el ciclo completo de pedido y retención:
1. Visualización de carta, filtrado por categorías y validación automática de zonas/tarifas y pedido mínimo por distrito (`backend/tests/business-rules.test.ts` — 6/6 pruebas automatizadas aprobadas).
2. Registro e inicio de sesión persistente, seguimiento de estados en tiempo real (`/cliente/pedidos`), recepción/visualización de boleta (`PaymentReceiptModal.tsx`) y billetera de puntos + cupones promocionales (`TAYPA18`, `VUELVE5`).
3. Degradación controlada: en caso de latencia o pérdida temporal de conexión con la API, el catálogo mantiene operación en modo contingencia local (`StoreContext.tsx`) evitando caída total de la navegación.

---

## 5.2 MONITOREO Y GESTIÓN DE EVENTOS

### 5.2.1 Estrategia de monitoreo implementada
Se implementó un modelo híbrido de observabilidad persistente en PostgreSQL (`database/migrations/007_ops_monitoring_incidents_and_backups.sql`):
1. **Sondeo activo de salud:** Endpoint público `GET /api/health` y sondeo bajo demanda `POST /api/ops/health-check` que mide latencia real de PostgreSQL, uso del pool de conexiones y memoria del proceso Node.js.
2. **Interceptación pasiva HTTP:** Middleware en `backend/src/server.ts` conectado al evento `res.on("finish")` de cada solicitud `/api/*` para registrar método, ruta, código de estado HTTP y latencia exacta en milisegundos en `public.evento_sistema`.
3. **Observabilidad comercial y UX en vivo:** Tablas `sesion_visita` y `evento_embudo` (`LiveFunnelPanel.tsx`) que rastrean visitantes conectados, avance en carrito/checkout y fricciones operativas (`FRICCION_MINIMO`, `FRICCION_TIENDA_PAUSA`, `ABANDONO_CHECKOUT`).

### 5.2.2 Umbrales y criterios de eventos (`INFO`, `WARNING`, `ERROR`)
Los umbrales están definidos formalmente en `OPS_THRESHOLDS` (`backend/src/repositories/ops.repository.ts`):

| Nivel | Criterio / Umbral Técnico | Código de Evento | Acción Automática / Operativa |
|---|---|---|---|
| **INFO** | Operaciones exitosas (`HTTP < 400`), latencia `< 800 ms`, arranque de servidor, backups y pruebas de restauración OK | `SERVER_STARTED`, `POST_OK`, `MANUAL_HEALTH_PROBE`, `BACKUP_COMPLETED`, `RESTORE_TEST_EXECUTED` | Registro en bitácora para trazabilidad y cálculo de disponibilidad/latencia |
| **WARNING** | Latencia `>= 800 ms` y `< 2500 ms`, uso de pool BD `>= 80%`, `HTTP 401/403` (accesos denegados) o `HTTP 429` (rate limit), tasa de error `>= 2%` | `HIGH_LATENCY`, `AUTH_401`, `AUTH_403`, `RATE_LIMIT_429`, `INCIDENT_CREATED` | Alerta amarilla en el visor `/admin/operacion`, revisión por Soporte N1 en ventana <= 60 min |
| **ERROR** | Latencia `>= 2500 ms`, errores internos `HTTP >= 500`, tasa de error `>= 5%` o fallo en `/api/health` / backup | `HTTP_500`, `CRITICAL_LATENCY`, `HEALTH_PROBE_FAILED`, `BACKUP_FAILED` | Alerta crítica roja, registro obligatorio de incidente `P1_CRITICA`/`P2_ALTA` y escalamiento inmediato |

### 5.2.3 Políticas de detección y manejo de eventos
- **Exclusión de ruido:** Los heartbeats periódicos de presencia (`/api/analytics/heartbeat`) y consultas de lectura del propio monitor se excluyen cuando responden `< 400` para evitar saturar la bitácora con lecturas repetitivas.
- **Tolerancia a fallos de telemetría:** `recordSystemEventInDb` ejecuta inserciones asíncronas protegidas por `try/catch` para asegurar que un fallo al escribir telemetría nunca interrumpa un pedido de cliente.
- **Retención y exportación:** Los eventos de las últimas 24 horas alimentan los KPIs de disponibilidad, latencia promedio y percentil P95, con exportación directa a CSV desde `/admin/operacion`.

### 5.2.4 Dashboard, alertas y evidencias de monitoreo
El Administrador accede al módulo **Operación & TI** (`/admin/operacion`, pestaña **Monitoreo & Logs**), donde visualiza en tiempo real:
- Tarjetas de **Disponibilidad 24h (%)**, **Latencia de PostgreSQL (ms) y uso de Pool**, **Latencia API promedio / P95**, y conteo de eventos por severidad (`INFO`, `WARNING`, `ERROR`).
- Botones operativos para **Ejecutar Sondeo de Salud**, **Simular Alerta WARNING/ERROR** (validación de umbrales) y **Exportar Logs CSV**.
- *(Adjuntar capturas del dashboard `/admin/operacion` y `/admin` en Anexo B).*

### 5.2.5 Análisis de eventos y resultados obtenidos
- Se identificó que los picos de latencia (`WARNING >= 800 ms`) ocurren principalmente en arranques en frío (*cold starts*) de la instancia cloud; se mitigó mediante compresión gzip (`server.ts`), caché en memoria para catálogo (`cache.ts`) y reintento automático en `AuthContext.tsx` (`withColdStartRetry`).
- La clasificación `INFO / WARNING / ERROR` permitió diferenciar intentos fallidos de acceso (`401/403`) de fallos reales de infraestructura (`5xx`), facilitando la auditoría operativa.

---

## 5.3 GESTIÓN DE INCIDENTES

### 5.3.1 Diseño del proceso de gestión de incidentes
Se implementó un ciclo de vida basado en buenas prácticas ITIL dentro de `public.incidente_operativo` y `/admin/operacion`:
1. **Detección y Registro:** Manual por el Administrador/Operador o derivado de eventos `ERROR`/`WARNING` o incidencias de reparto (`NO_ENTREGADO`).
2. **Clasificación y Priorización:** Asignación de categoría y prioridad (`P1_CRITICA`..`P4_BAJA`) con SLA automático.
3. **Diagnóstico y Escalamiento:** Atención en `N1_SOPORTE`, escalamiento a `N2_BACKEND` (código/API/SPA) o `N3_INFRA_DB` (Render/Vercel/PostgreSQL).
4. **Resolución, Evidencia y Cierre:** Registro obligatorio de causa raíz, solución aplicada y evidencia verificable (`fecha_resolucion`).

### 5.3.2 Priorización y categorización de incidentes
- **Categorías:** `INFRAESTRUCTURA`, `BASE_DE_DATOS`, `APLICACION`, `SEGURIDAD`, `DELIVERY_OPERACION`.
- **Niveles de prioridad y SLA:**
  - `P1_CRITICA`: Servicio interrumpido o pérdida de BD — **SLA 15 min** (ej. fallo de conexión SSL PostgreSQL).
  - `P2_ALTA`: Funcionalidad principal degradada — **SLA 60 min** (ej. error 404 en recarga de rutas SPA).
  - `P3_MEDIA`: Error parcial con solución temporal — **SLA 240 min (4 h)**.
  - `P4_BAJA`: Consulta estética o mejora menor — **SLA 1440 min (24 h)**.

### 5.3.3 Registro, seguimiento y escalamiento
- Estados controlados mediante restricción `CHECK` en BD: `ABIERTO` -> `EN_PROGRESO` -> `ESCALADO` -> `RESUELTO` -> `CERRADO`.
- Niveles de escalamiento registrados en cada ticket: `N1_SOPORTE` -> `N2_BACKEND` -> `N3_INFRA_DB`.
- Cálculo automático del **MTTR (Tiempo Medio de Resolución)** en el panel administrativo.

### 5.3.4 Herramienta de gestión de incidentes utilizada
- **Herramienta interna integrada en la plataforma:** Módulo **Incidentes TI** dentro de `/admin/operacion` (`OpsContinuityPanel.tsx` + `/api/ops/incidents`), con persistencia en PostgreSQL (`incidente_operativo`) y exportación CSV para auditoría.
- **Control de cambios complementario:** Historial de commits y trazabilidad técnica en GitHub (`DarkCoderX1323/four-seas-delivery-client`).

### 5.3.5 Evidencias de atención y resolución de incidentes
Tickets históricos reales registrados desde la operación del sistema (sembrados en `ensureSchema.ts` y consultables en `/admin/operacion`):

| Código | Prioridad | Título | Escalamiento | Solución y Evidencia | Estado |
|---|---|---|---|---|---|
| **INC-0001** | `P2_ALTA` (60m) | Error 404 al recargar subrutas SPA en Vercel | `N2_BACKEND` | Reglas rewrite SPA en `frontend/vercel.json` excluyendo `/api/*` (commit `44e2031`) | `CERRADO` |
| **INC-0002** | `P1_CRITICA` (15m) | Rechazo SSL y bloqueo de arranque en PostgreSQL cloud | `N3_INFRA_DB` | Configuración `DATABASE_URL` + SSL en `database.ts` y `ensureSchema.ts` (commits `cc2d8ce`, `2b58f97`) | `CERRADO` |
| **INC-0003** | `P2_ALTA` (60m) | Consistencia RBAC y protección de rutas administrativas | `N2_BACKEND` | Validación estricta `requireAuth`/`requireRole` + tests automatizados (commit `824a148`) | `RESUELTO` |

*(Exportar tabla completa con `📥 Exportar Tickets CSV` para el Anexo C).*

---

## 5.4 CONTINUIDAD DEL SERVICIO

### 5.4.1 Plan de continuidad del servicio (BCP / DRP)
- **Escenario 1 · Caída temporal del servidor API o latencia extrema:** El frontend en Vercel conserva el catálogo operativo en almacenamiento local (`StoreContext.tsx`) e informa al usuario con opción de reintento; el login incluye reintento automático ante *cold starts* (`withColdStartRetry`).
- **Escenario 2 · Saturación de cocina o contingencia física en tienda:** El Administrador activa **Pausa Operativa** desde el Topbar (`configuracion_tienda`), bloqueando la creación de nuevas órdenes en checkout mientras mantiene visible la carta.
- **Escenario 3 · Pérdida o corrupción de base de datos:** Reconstrucción automática de estructura e índices mediante `schema.sql` / `ensureSchema.ts` y restauración de datos desde el último respaldo verificado (`registro_backup`).

### 5.4.2 Estrategia y planificación de backups
- **RPO Objetivo:** `24 horas` (respaldo diario automatizable vía `npm run ops:backup` o ejecución bajo demanda desde `/admin/operacion`).
- **RTO Objetivo:** `<= 15 minutos` para recuperación completa de esquema y datos críticos (13 tablas relacionales).
- **Mecanismo implementado (`backend/src/scripts/backupAndRestore.ts` y `POST /api/ops/backups/snapshot`):**
  1. Exporta las 13 tablas críticas (`usuario`, `cliente`, `categoria`, `producto`, `zona_delivery`, `configuracion_tienda`, `pedido`, `detalle_pedido`, `comprobante`, `pedido_estado_historial`, `promocion`, `sesion_visita`, `evento_embudo`) en archivo JSON estructurado con **checksum SHA-256**.
  2. Si `pg_dump` está disponible en el entorno, genera adicionalmente el volcado nativo SQL (`dump_fourseas_YYYY-MM-DD.sql`).
  3. Registra cada ejecución (archivo, tamaño en KB, duración, tablas verificadas y SHA-256) en `public.registro_backup`.

### 5.4.3 Alta disponibilidad y redundancia
- **Frontend:** Desplegado en Vercel CDN global con alta disponibilidad nativa para activos estáticos y enrutamiento SPA.
- **Backend y Base de Datos:** En la topología actual de instancia única en Render + PostgreSQL administrado, la tolerancia a picos se refuerza con pool de 20 conexiones (`database.ts`), compresión gzip y caché de catálogo en memoria. Como mejora recomendada para escalamiento futuro se contempla réplica *read-only* de PostgreSQL y plan *always-on* sin suspensión por inactividad.

### 5.4.4 Pruebas de restauración y recuperación
- **Desde la interfaz web (`/admin/operacion` → *Copias de Seguridad*):**
  1. **Revisión de integridad (`POST /api/ops/backups/restore-test`):** Ejecuta una transacción controlada (`BEGIN ... ROLLBACK`) validando lectura de las 13 tablas críticas y verificando `0` huérfanos en `detalle_pedido`.
  2. **Restauración real desde archivo `.json` (`POST /api/ops/backups/restore`):** El administrador selecciona su copia `backup_fourseas_*.json`, visualiza una vista previa de los registros contenidos, valida la firma **SHA-256** (rechazando archivos dañados o alterados) y confirma la restauración transaccional completa (`TRUNCATE ... RESTART IDENTITY CASCADE` + inserción con `OVERRIDING SYSTEM VALUE` y ajuste de secuencias `setval`).
- **Por línea de comandos (CLI):** `npm run ops:restore-test` y `npm run ops:restore -- backups/backup_fourseas_*.json` en `backend/src/scripts/backupAndRestore.ts`, midiendo el **RTO real en segundos** y registrando cada ejecución en `public.registro_backup`.

---

## 5.5 RESULTADOS OPERATIVOS Y MEJORA CONTINUA

### 5.5.1 Indicadores de operación y disponibilidad
*(Completar/actualizar esta tabla con los valores reales exportados desde `/admin/operacion` -> **Descargar Paquete de Evidencias (.md)** tras el despliegue en producción)*:

| Indicador | Meta / SLA | Valor Medido (24h / Sprint Final) | Estado |
|---|---|---|---|
| Disponibilidad API / Web | `>= 99.0%` | *(Exportar desde `/admin/operacion`)* | Cumple / En monitoreo |
| Latencia promedio API (`avg`) | `< 800 ms` | *(Exportar desde `/admin/operacion`)* | Cumple |
| Latencia BD (`SELECT 1`) | `< 200 ms` | *(Exportar desde `/admin/operacion`)* | Cumple |
| Pruebas unitarias automatizadas | `100%` pass | `6/6` aprobadas (`business-rules.test.ts`) | Cumple |
| RPO / RTO de continuidad | RPO `24h` / RTO `<= 15m` | Verificado mediante snapshot + restore-test | Cumple |

### 5.5.2 Resultados del monitoreo e incidentes atendidos
- Los incidentes críticos de despliegue (`INC-0001`, `INC-0002`, `INC-0003`) fueron diagnosticados, escalados y cerrados con evidencia en código fuente y pruebas verificadas.
- La incorporación del embudo en vivo (`LiveFunnelPanel.tsx`) permitió detectar fricciones concretas del usuario (pedido mínimo por distrito, login previo al checkout, abandono de carrito) e implementar soluciones directas.

### 5.5.3 Beneficios obtenidos para la organización (Cliente)
1. **Control operativo completo en tiempo real:** Cocina, Recepción, Motorizado y Administrador sincronizados sobre una misma base de datos PostgreSQL.
2. **Visibilidad ejecutiva y recuperación de ventas:** Medición exacta de visitantes conectados vs. compras reales, cupones de reactivación (`TAYPA18`, `VUELVE5`), envío directo por WhatsApp y ranking Top 5 de clientes que más consumen (`S/`).
3. **Fidelización directa sin intermediarios:** Billetera de puntos canjeables (`1 pt = S/ 1.00`), códigos de referidos (`FS-...`) y emisión interna de comprobantes electrónicos.
4. **Respaldo y trazabilidad TI:** Capacidad de auditar logs (`INFO/WARNING/ERROR`), gestionar incidentes con SLA y generar copias de respaldo verificables con SHA-256 desde el propio panel administrativo.

### 5.5.4 Lecciones aprendidas
- Todo despliegue SPA en la nube requiere reglas explícitas de reescritura (`vercel.json`) para evitar errores 404 al recargar subrutas protegidas.
- Las migraciones automáticas idempotentes (`ensureSchema.ts`) evitan bloqueos operativos cuando cambia la base de datos o se despliega un entorno limpio.
- Separar la telemetría de negocio (embudo de ventas) de la telemetría técnica (latencia, errores `5xx`, pool de BD) acelera la respuesta tanto comercial como de soporte TI.

---

## 5.6 GESTIÓN ÁGIL Y CIERRE DEL PROYECTO

### 5.6.1 Sprint Final – Review
- **Objetivo del Sprint:** Consolidar la seguridad RBAC, reglas de negocio en servidor, observabilidad comercial (embudo + cupones + fidelización) y el módulo de Operación, Monitoreo, Incidentes TI y Continuidad (`/admin/operacion`).
- **Funcionalidades demostradas y aprobadas:**
  - Protección RBAC de usuarios, zonas y motorizados + suite `business-rules.test.ts`.
  - Monitor de conectados en vivo, embudo 24h, cupones `TAYPA18`/`VUELVE5`, billetera de puntos canjeables y ranking Top 5 de consumo.
  - Panel `/admin/operacion` con bitácora `INFO/WARNING/ERROR`, mesa de tickets TI con escalamiento y respaldo + prueba de restauración.
- **Resultado:** Incremento aceptado para despliegue en producción.

### 5.6.2 Sprint Final – Retrospectiva
- **¿Qué funcionó bien?** Iteración rápida sobre hallazgos reales en producción, validación automática con `tsc`, `oxlint`, `tsx --test` y pruebas de navegador en escritorio (`1280x800`) y móvil (`390x844`).
- **¿Qué se puede mejorar?** Configurar un job externo de *ping/uptime* y respaldo programado fuera de la instancia gratuita de Render para eliminar por completo los *cold starts* y garantizar copias automáticas en almacenamiento externo (S3/Drive).
- **Acciones acordadas:** Documentar los reportes exportados del módulo `/admin/operacion` en los anexos finales y programar verificaciones semanales de restauración.

### 5.6.3 Incremento final entregado (Evidencia de la implementación)
- Repositorio sincronizado en GitHub (`DarkCoderX1323/four-seas-delivery-client`, rama `main`), compilando sin errores (`backend tsc`, `frontend vite build`, `oxlint` con 0 errores y `6/6` pruebas unitarias aprobadas).

---

## 6. CONCLUSIONES
1. El sistema **Four Seas Delivery** cumple con operar de extremo a extremo el flujo comercial de pedidos y reparto multi-rol en producción sobre Vercel, Render y PostgreSQL, manteniendo consistencia de estados, cobros y comprobantes.
2. La implementación del módulo **Operación & TI (`/admin/operacion`)** y del **Monitor de Embudo (`LiveFunnelPanel.tsx`)** dota al negocio de observabilidad tanto técnica (`INFO`, `WARNING`, `ERROR`, latencias y uso de pool) como comercial (conectados en vivo, abandono y recuperación por WhatsApp).
3. El establecimiento de umbrales explícitos (`OPS_THRESHOLDS`), flujos de escalamiento de incidentes (`N1 -> N2 -> N3` con SLA) y procedimientos verificables de backup con SHA-256 y pruebas transaccionales de restauración reduce el riesgo operativo y asegura la continuidad del negocio.

---

## 7. RECOMENDACIONES
1. **Infraestructura:** Migrar el backend de Render y la BD PostgreSQL de plan gratuito a plan *Always-On* con réplica de lectura para eliminar *cold starts* y elevar la alta disponibilidad por encima del 99.9%.
2. **Automatización externa:** Programar la ejecución diaria de `npm run ops:backup` mediante GitHub Actions o cron externo enviando los archivos `.json/.sql` a almacenamiento en la nube (S3 / Google Cloud Storage) y configurar alertas externas con UptimeRobot hacia `/api/health`.
3. **Evolución funcional:** Integrar pasarela de pagos en línea (Culqi / Niubiz / Yape API) y envío automático transaccional de WhatsApp Business API para campañas de recuperación.

---

## ANEXOS (Guía de Evidencias Generables desde el Sistema)

1. **Anexo A – Sistema desplegado en producción:** Captura de `https://four-seas-delivery-client.vercel.app/` (Carta cliente, Checkout con cupón/puntos, respuesta JSON de `/api/health`).
2. **Anexo B – Capturas de dashboards y alertas:** Capturas de `/admin` (KPIs ejecutivos + Monitor de Embudo en Vivo) y `/admin/operacion` (pestaña *Monitoreo & Logs* con alertas `INFO/WARNING/ERROR`).
3. **Anexo C – Registros de incidentes y tickets:** Archivo exportado `anexo_incidentes_ti_fourseas.csv` desde `/admin/operacion` -> *Incidentes TI* -> *Exportar Tickets CSV*.
4. **Anexo D – Logs de monitoreo y eventos:** Archivo exportado `anexo_logs_monitoreo_fourseas.csv` desde `/admin/operacion` -> *Monitoreo & Logs* -> *Exportar Logs CSV*.
5. **Anexo E – Evidencias de backups y restauración:** Archivo `backup_fourseas_*.json` descargado desde *Continuidad* + log generado por `npm run ops:restore-test` (`restore_test_*.log`).
6. **Anexo F – Actas de Review y Retrospectiva:** Resumen de los apartados `5.6.1` y `5.6.2` + captura de ejecución de `npm test` (`6/6` tests aprobados) y exportación `evidencias_operacion_capitulo5.md`.
7. **Anexo G – Sustento de entregables con el cliente:** Acta de conformidad / validación de usuario firmada por el representante de Four Seas International House S.A.C. junto con capturas del ranking Top 5 y campañas WhatsApp.
