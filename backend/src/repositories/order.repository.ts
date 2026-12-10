import pool from "../config/database";

export interface DbOrderItemInput {
  idProducto?: string | number;
  nombre: string;
  precio: number;
  cantidad: number;
  observaciones?: string;
}

export interface CreateOrderDbInput {
  idUsuarioCliente: number;
  cliente: {
    nombre: string;
    telefono: string;
    email?: string;
    direccion: string;
    referencia?: string;
    distrito: string;
  };
  items: DbOrderItemInput[];
  subtotal: number;
  costoEnvio: number;
  total: number;
  metodoPago: string;
  comentarios?: string;
}

export interface OrderRecord {
  idPedido: number;
  idUsuarioCliente: string | null;
  idMotorizado?: string | null;
  motorizadoAsignado?: string;
  clienteUsuario: string | null;
  cliente: {
    nombre: string;
    telefono: string;
    email?: string;
    direccion: string;
    referencia?: string;
    distrito: string;
  };
  items: Array<{
    idProducto: string;
    nombre: string;
    precio: number;
    cantidad: number;
    observaciones?: string;
  }>;
  subtotal: number;
  costoEnvio: number;
  total: number;
  metodoPago: string;
  comentarios?: string;
  estado: string;
  fechaHora: string;
  pagoConfirmado: boolean;
  pagoConfirmadoPor?: string;
  fechaPagoConfirmado?: string;
  incidenciaEntrega?: {
    motivo: string;
    detalle: string;
    evidenciaFoto?: string;
    evidenciaNombre?: string;
  };
  comprobante?: {
    idComprobante: string;
    fecha: string;
    montoTotal: number;
  };
  boletaEmailEnvio?: {
    enviada: boolean;
    correoDestino: string;
    fechaHora: string;
    asunto: string;
    reenvios: number;
  };
  historialEstados: Array<{
    estado: string;
    fechaHora: string;
    usuario: string;
    nota?: string;
    evidenciaFoto?: string;
    evidenciaNombre?: string;
  }>;
}

const mapOrderRows = async (
  whereClause: string,
  params: unknown[],
  limit = 100
): Promise<OrderRecord[]> => {
  const limitParam = params.length + 1;
  const orderQuery = `
    SELECT
      p.id_pedido AS "idPedido",
      p.id_usuario_cliente AS "idUsuarioCliente",
      p.id_motorizado AS "idMotorizado",
      u_moto.nombre_completo AS "motorizadoAsignado",
      u_cli.nombre_usuario AS "clienteUsuario",
      c.nombre AS "clienteNombre",
      c.telefono AS "clienteTelefono",
      COALESCE(p.email_cliente, c.email, u_cli.email) AS "clienteEmail",
      p.direccion_entrega AS "direccionEntrega",
      p.referencia_entrega AS "referenciaEntrega",
      p.distrito_entrega AS "distritoEntrega",
      p.subtotal::float8 AS subtotal,
      p.costo_envio::float8 AS "costoEnvio",
      p.total::float8 AS total,
      p.metodo_pago AS "metodoPago",
      p.comentarios,
      p.estado,
      p.fecha_hora AS "fechaHora",
      p.pago_confirmado AS "pagoConfirmado",
      p.pago_confirmado_por AS "pagoConfirmadoPor",
      p.fecha_pago_confirmado AS "fechaPagoConfirmado",
      p.motivo_no_entrega AS "motivoNoEntrega",
      p.detalle_no_entrega AS "detalleNoEntrega",
      p.evidencia_foto AS "evidenciaFoto",
      p.evidencia_nombre AS "evidenciaNombre",
      comp.serie_numero AS "serieComprobante",
      comp.fecha_emision AS "fechaComprobante",
      comp.monto_total::float8 AS "montoComprobante",
      comp.enviado_correo AS "boletaEnviadaCorreo",
      comp.correo_destino AS "boletaCorreoDestino",
      comp.fecha_envio_correo AS "boletaFechaEnvio",
      comp.reenvios_correo AS "boletaReenvios"
    FROM public.pedido p
    JOIN public.cliente c ON c.id_cliente = p.id_cliente
    LEFT JOIN public.usuario u_cli ON u_cli.id_usuario = p.id_usuario_cliente
    LEFT JOIN public.usuario u_moto ON u_moto.id_usuario = p.id_motorizado
    LEFT JOIN public.comprobante comp ON comp.id_pedido = p.id_pedido
    ${whereClause}
    ORDER BY p.fecha_hora DESC, p.id_pedido DESC
    LIMIT $${limitParam};
  `;

  const ordersRes = await pool.query(orderQuery, [...params, limit]);
  if (ordersRes.rows.length === 0) return [];

  const orderIds = ordersRes.rows.map((r) => r.idPedido);

  const itemsRes = await pool.query(
    `
    SELECT
      d.id_pedido AS "idPedido",
      d.id_producto AS "idProducto",
      pr.nombre,
      d.precio_unitario::float8 AS precio,
      d.cantidad,
      d.observaciones
    FROM public.detalle_pedido d
    JOIN public.producto pr ON pr.id_producto = d.id_producto
    WHERE d.id_pedido = ANY($1::bigint[])
    ORDER BY d.id_detalle;
    `,
    [orderIds]
  );

  const historyRes = await pool.query(
    `
    SELECT
      h.id_pedido AS "idPedido",
      h.estado_nuevo AS estado,
      h.fecha_hora AS "fechaHora",
      u.nombre_completo AS usuario,
      h.nota,
      h.evidencia_foto AS "evidenciaFoto",
      h.evidencia_nombre AS "evidenciaNombre"
    FROM public.pedido_estado_historial h
    JOIN public.usuario u ON u.id_usuario = h.id_usuario
    WHERE h.id_pedido = ANY($1::bigint[])
    ORDER BY h.fecha_hora ASC, h.id_historial ASC;
    `,
    [orderIds]
  );

  const itemsByOrder = new Map<number, OrderRecord["items"]>();
  for (const row of itemsRes.rows) {
    const list = itemsByOrder.get(row.idPedido) || [];
    list.push({
      idProducto: String(row.idProducto),
      nombre: row.nombre,
      precio: Number(row.precio),
      cantidad: Number(row.cantidad),
      observaciones: row.observaciones || undefined
    });
    itemsByOrder.set(row.idPedido, list);
  }

  const historyByOrder = new Map<number, OrderRecord["historialEstados"]>();
  for (const row of historyRes.rows) {
    const list = historyByOrder.get(row.idPedido) || [];
    list.push({
      estado: row.estado,
      fechaHora: new Date(row.fechaHora).toISOString(),
      usuario: row.usuario,
      nota: row.nota || undefined,
      evidenciaFoto: row.evidenciaFoto || undefined,
      evidenciaNombre: row.evidenciaNombre || undefined
    });
    historyByOrder.set(row.idPedido, list);
  }

  return ordersRes.rows.map((r) => ({
    idPedido: Number(r.idPedido),
    idUsuarioCliente: r.idUsuarioCliente ? String(r.idUsuarioCliente) : null,
    idMotorizado: r.idMotorizado ? String(r.idMotorizado) : null,
    motorizadoAsignado: r.motorizadoAsignado || undefined,
    clienteUsuario: r.clienteUsuario || null,
    cliente: {
      nombre: r.clienteNombre,
      telefono: r.clienteTelefono,
      email: r.clienteEmail || undefined,
      direccion: r.direccionEntrega,
      referencia: r.referenciaEntrega || undefined,
      distrito: r.distritoEntrega
    },
    items: itemsByOrder.get(r.idPedido) || [],
    subtotal: Number(r.subtotal),
    costoEnvio: Number(r.costoEnvio),
    total: Number(r.total),
    metodoPago: r.metodoPago,
    comentarios: r.comentarios || undefined,
    estado: r.estado,
    fechaHora: new Date(r.fechaHora).toISOString(),
    pagoConfirmado: Boolean(r.pagoConfirmado),
    pagoConfirmadoPor: r.pagoConfirmadoPor || undefined,
    fechaPagoConfirmado: r.fechaPagoConfirmado
      ? new Date(r.fechaPagoConfirmado).toISOString()
      : undefined,
    incidenciaEntrega: r.motivoNoEntrega
      ? {
          motivo: r.motivoNoEntrega,
          detalle: r.detalleNoEntrega || "",
          evidenciaFoto: r.evidenciaFoto || undefined,
          evidenciaNombre: r.evidenciaNombre || undefined
        }
      : undefined,
    comprobante:
      r.estado === "ENTREGADO" && r.pagoConfirmado && r.serieComprobante
        ? {
            idComprobante: r.serieComprobante,
            fecha: new Date(r.fechaComprobante).toLocaleDateString("es-PE"),
            montoTotal: Number(r.montoComprobante)
          }
        : undefined,
    boletaEmailEnvio:
      r.estado === "ENTREGADO" && r.pagoConfirmado && r.boletaEnviadaCorreo
        ? {
            enviada: Boolean(r.boletaEnviadaCorreo),
            correoDestino: r.boletaCorreoDestino || r.clienteEmail || "",
            fechaHora: r.boletaFechaEnvio
              ? new Date(r.boletaFechaEnvio).toISOString()
              : "",
            asunto: `Boleta Electrónica ${r.serieComprobante} - Four Seas`,
            reenvios: Number(r.boletaReenvios || 1)
          }
        : undefined,
    historialEstados: historyByOrder.get(r.idPedido) || []
  }));
};

export const findOrdersByClientUser = async (
  idUsuarioCliente: number
): Promise<OrderRecord[]> => {
  return mapOrderRows("WHERE p.id_usuario_cliente = $1", [idUsuarioCliente]);
};

export const findAllOrders = async (): Promise<OrderRecord[]> => {
  return mapOrderRows("", []);
};

export const findOrderById = async (
  idPedido: number
): Promise<OrderRecord | null> => {
  const rows = await mapOrderRows("WHERE p.id_pedido = $1", [idPedido]);
  return rows[0] ?? null;
};

export const createOrderInDb = async (
  data: CreateOrderDbInput
): Promise<OrderRecord> => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // 1. Obtener o registrar ficha de cliente vinculada a la cuenta
    let idCliente: number;
    const existingClient = await client.query<{ id_cliente: number }>(
      `SELECT id_cliente FROM public.cliente WHERE id_usuario = $1 LIMIT 1;`,
      [data.idUsuarioCliente]
    );

    if (existingClient.rows[0]) {
      idCliente = existingClient.rows[0].id_cliente;
      await client.query(
        `UPDATE public.cliente SET nombre = $2, email = COALESCE($3, email), telefono = $4, direccion = $5, distrito = $6 WHERE id_cliente = $1;`,
        [
          idCliente,
          data.cliente.nombre,
          data.cliente.email || null,
          data.cliente.telefono,
          data.cliente.direccion,
          data.cliente.distrito
        ]
      );
    } else {
      const insertedClient = await client.query<{ id_cliente: number }>(
        `
        INSERT INTO public.cliente (id_usuario, nombre, email, telefono, direccion, distrito)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING id_cliente;
        `,
        [
          data.idUsuarioCliente,
          data.cliente.nombre,
          data.cliente.email || null,
          data.cliente.telefono,
          data.cliente.direccion,
          data.cliente.distrito
        ]
      );
      idCliente = insertedClient.rows[0].id_cliente;
    }

    // 2. Resolver una zona existente y activa. Nunca crear tarifas desde datos del navegador.
    const zoneMatch = await client.query<{
      id_zona: number;
      tarifa: string;
      pedido_minimo: string;
      umbral_envio_gratis: string;
    }>(
      `SELECT
         z.id_zona,
         z.tarifa,
         z.pedido_minimo,
         cfg.umbral_envio_gratis
       FROM public.zona_delivery z
       CROSS JOIN public.configuracion_delivery cfg
       WHERE cfg.id = 1
         AND LOWER(TRIM(z.nombre)) = LOWER(TRIM($1))
         AND z.activa = TRUE
       LIMIT 1;`,
      [data.cliente.distrito]
    );

    if (!zoneMatch.rows[0]) {
      throw new Error("La zona de delivery no está registrada o se encuentra inactiva");
    }

    const idZona = zoneMatch.rows[0].id_zona;
    const tarifaZona = Number(zoneMatch.rows[0].tarifa);
    const pedidoMinimo = Number(zoneMatch.rows[0].pedido_minimo);
    const umbralEnvioGratis = Number(zoneMatch.rows[0].umbral_envio_gratis);

    // 3. Validar productos y calcular importes usando precios oficiales de PostgreSQL.
    let subtotal = 0;
    const validatedItems: Array<{
      idProducto: number;
      precio: number;
      cantidad: number;
      observaciones?: string;
    }> = [];

    for (const item of data.items) {
      const idProducto = Number(item.idProducto);
      const cantidad = Number(item.cantidad);

      if (!Number.isInteger(idProducto) || idProducto <= 0) {
        throw new Error("Cada artículo debe incluir un producto válido del catálogo");
      }
      if (!Number.isInteger(cantidad) || cantidad <= 0) {
        throw new Error("La cantidad de cada producto debe ser un entero positivo");
      }

      const productRes = await client.query<{ id_producto: number; precio: string }>(
        `SELECT id_producto, precio
         FROM public.producto
         WHERE id_producto = $1 AND disponible = TRUE
         LIMIT 1;`,
        [idProducto]
      );

      if (!productRes.rows[0]) {
        throw new Error("Producto no encontrado o no disponible");
      }

      const precio = Number(productRes.rows[0].precio);
      subtotal += precio * cantidad;
      validatedItems.push({
        idProducto: productRes.rows[0].id_producto,
        precio,
        cantidad,
        observaciones: item.observaciones
      });
    }

    subtotal = Number(subtotal.toFixed(2));
    if (subtotal < pedidoMinimo) {
      throw new Error(`El pedido mínimo para ${data.cliente.distrito} es de S/ ${pedidoMinimo.toFixed(2)}`);
    }

    const costoEnvio =
      umbralEnvioGratis > 0 && subtotal >= umbralEnvioGratis ? 0 : tarifaZona;
    const total = Number((subtotal + costoEnvio).toFixed(2));

    // 3. Crear pedido con pago_confirmado = FALSE y SIN comprobante emitido aún
    const orderInsert = await client.query<{ id_pedido: number }>(
      `
      INSERT INTO public.pedido (
        id_cliente,
        id_usuario,
        id_usuario_cliente,
        id_zona,
        estado,
        direccion_entrega,
        referencia_entrega,
        distrito_entrega,
        email_cliente,
        subtotal,
        costo_envio,
        total,
        metodo_pago,
        comentarios,
        pago_confirmado
      )
      VALUES ($1, $2, $2, $3, 'PENDIENTE', $4, $5, $6, $7, $8, $9, $10, $11, $12, FALSE)
      RETURNING id_pedido;
      `,
      [
        idCliente,
        data.idUsuarioCliente,
        idZona,
        data.cliente.direccion,
        data.cliente.referencia || null,
        data.cliente.distrito,
        data.cliente.email || null,
        subtotal,
        costoEnvio,
        total,
        data.metodoPago,
        data.comentarios || null
      ]
    );

    const idPedido = orderInsert.rows[0].id_pedido;

    // 4. Insertar únicamente los productos validados desde el catálogo.
    for (const item of validatedItems) {
      const itemSubtotal = Number((item.cantidad * item.precio).toFixed(2));
      await client.query(
        `
        INSERT INTO public.detalle_pedido (
          id_pedido,
          id_producto,
          cantidad,
          precio_unitario,
          subtotal,
          observaciones
        )
        VALUES ($1, $2, $3, $4, $5, $6);
        `,
        [
          idPedido,
          item.idProducto,
          item.cantidad,
          item.precio,
          itemSubtotal,
          item.observaciones || null
        ]
      );
    }

    // 5. Registrar historial inicial
    await client.query(
      `
      INSERT INTO public.pedido_estado_historial (
        id_pedido,
        id_usuario,
        estado_anterior,
        estado_nuevo,
        nota
      )
      VALUES ($1, $2, NULL, 'PENDIENTE', 'Pedido registrado por el cliente. Pendiente de confirmación y cobro.');
      `,
      [idPedido, data.idUsuarioCliente]
    );

    await client.query("COMMIT");

    const created = await findOrderById(idPedido);
    if (!created) {
      throw new Error("No se pudo recuperar el pedido creado");
    }
    return created;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

export const updateOrderStatusInDb = async (
  idPedido: number,
  nuevoEstado: string,
  idUsuarioActor: number,
  nota?: string
): Promise<OrderRecord | null> => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const currentRes = await client.query<{ estado: string }>(
      `SELECT estado FROM public.pedido WHERE id_pedido = $1 FOR UPDATE;`,
      [idPedido]
    );

    if (!currentRes.rows[0]) {
      await client.query("ROLLBACK");
      return null;
    }

    const estadoAnterior = currentRes.rows[0].estado;
    const allowedNextStates: Record<string, string[]> = {
      PENDIENTE: ["EN_PREPARACION", "CANCELADO"],
      EN_PREPARACION: ["LISTO_PARA_ENTREGA", "CANCELADO"],
      LISTO_PARA_ENTREGA: ["EN_CAMINO", "CANCELADO"]
    };
    if (!(allowedNextStates[estadoAnterior] || []).includes(nuevoEstado)) {
      throw new Error(`Transición de estado no permitida: ${estadoAnterior} -> ${nuevoEstado}`);
    }

    if (nuevoEstado === "CANCELADO") {
      await client.query(
        `UPDATE public.pedido SET estado = 'CANCELADO', pago_confirmado = FALSE WHERE id_pedido = $1;`,
        [idPedido]
      );
      await client.query(
        `DELETE FROM public.comprobante WHERE id_pedido = $1;`,
        [idPedido]
      );
    } else {
      await client.query(
        `UPDATE public.pedido SET estado = $2 WHERE id_pedido = $1;`,
        [idPedido, nuevoEstado]
      );
    }

    if (estadoAnterior !== nuevoEstado) {
      await client.query(
        `
        INSERT INTO public.pedido_estado_historial (
          id_pedido,
          id_usuario,
          estado_anterior,
          estado_nuevo,
          nota
        )
        VALUES ($1, $2, $3, $4, $5);
        `,
        [
          idPedido,
          idUsuarioActor,
          estadoAnterior,
          nuevoEstado,
          nota || `Estado actualizado a ${nuevoEstado}`
        ]
      );
    }

    await client.query("COMMIT");
    return await findOrderById(idPedido);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

export const confirmOrderPaymentInDb = async (
  idPedido: number,
  idUsuarioActor: number,
  actorName: string,
  actorRole: string,
  options?: {
    nota?: string;
    evidenciaFoto?: string;
    evidenciaNombre?: string;
    emailDestino?: string;
  }
): Promise<OrderRecord | null> => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const currentRes = await client.query<{
      estado: string;
      total: string;
      id_motorizado: number | null;
    }>(
      `SELECT estado, total, id_motorizado FROM public.pedido WHERE id_pedido = $1 FOR UPDATE;`,
      [idPedido]
    );

    if (!currentRes.rows[0]) {
      await client.query("ROLLBACK");
      return null;
    }

    const estadoAnterior = currentRes.rows[0].estado;
    const total = Number(currentRes.rows[0].total);
    if (estadoAnterior !== "EN_CAMINO") {
      throw new Error("Solo se puede confirmar la entrega de un pedido en camino");
    }
    if (
      actorRole.toUpperCase() === "MOTORIZADO" &&
      Number(currentRes.rows[0].id_motorizado) !== idUsuarioActor
    ) {
      throw new Error("El pedido no está asignado a este motorizado");
    }

    await client.query(
      `
      UPDATE public.pedido
      SET
        estado = 'ENTREGADO',
        pago_confirmado = TRUE,
        pago_confirmado_por = $2,
        fecha_pago_confirmado = CURRENT_TIMESTAMP,
        evidencia_foto = COALESCE($3, evidencia_foto),
        evidencia_nombre = COALESCE($4, evidencia_nombre)
      WHERE id_pedido = $1;
      `,
      [
        idPedido,
        actorName,
        options?.evidenciaFoto || null,
        options?.evidenciaNombre || null
      ]
    );

    const serieNumero = `B001-${String(idPedido).padStart(6, "0")}`;
    await client.query(
      `
      INSERT INTO public.comprobante (
        id_pedido,
        serie_numero,
        monto_total,
        enviado_correo,
        correo_destino,
        fecha_envio_correo,
        reenvios_correo
      )
      VALUES (
        $1,
        $2,
        $3,
        $4,
        $5,
        NULL,
        0
      )
      ON CONFLICT (id_pedido) DO UPDATE SET
        monto_total = EXCLUDED.monto_total;
      `,
      [idPedido, serieNumero, total, false, null]
    );

    // El estado fue validado como EN_CAMINO antes de actualizarlo; registrar siempre la transición.
    {
      const defaultNote = `Entrega y pago confirmados (${serieNumero}). Comprobante interno registrado; correo no enviado.`;
      await client.query(
        `
        INSERT INTO public.pedido_estado_historial (
          id_pedido,
          id_usuario,
          estado_anterior,
          estado_nuevo,
          nota,
          evidencia_foto,
          evidencia_nombre
        )
        VALUES ($1, $2, $3, 'ENTREGADO', $4, $5, $6);
        `,
        [
          idPedido,
          idUsuarioActor,
          estadoAnterior,
          options?.nota || defaultNote,
          options?.evidenciaFoto || null,
          options?.evidenciaNombre || null
        ]
      );
    }

    await client.query("COMMIT");
    return await findOrderById(idPedido);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

export const dispatchReceiptEmailInDb = async (
  _idPedido: number,
  _idUsuarioActor: number,
  _actorName: string,
  _emailDestino: string
): Promise<OrderRecord | null> => {
  throw new Error("El envío de correos no está configurado en este sistema.");
};

export const reportFailedDeliveryInDb = async (
  idPedido: number,
  idUsuarioActor: number,
  actorRole: string,
  data: {
    motivo: string;
    detalle: string;
    evidenciaFoto?: string;
    evidenciaNombre?: string;
  }
): Promise<OrderRecord | null> => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const currentRes = await client.query<{ estado: string }>(
      `SELECT estado FROM public.pedido WHERE id_pedido = $1 FOR UPDATE;`,
      [idPedido]
    );

    if (!currentRes.rows[0]) {
      await client.query("ROLLBACK");
      return null;
    }

    const estadoAnterior = currentRes.rows[0].estado;
    if (estadoAnterior !== "EN_CAMINO") {
      throw new Error("Solo se puede reportar una incidencia de un pedido en camino");
    }
    if (actorRole.toUpperCase() === "MOTORIZADO") {
      const assignment = await client.query<{ id_motorizado: number | null }>(
        `SELECT id_motorizado FROM public.pedido WHERE id_pedido = $1;`,
        [idPedido]
      );
      if (Number(assignment.rows[0]?.id_motorizado) !== idUsuarioActor) {
        throw new Error("El pedido no está asignado a este motorizado");
      }
    }

    await client.query(
      `
      UPDATE public.pedido
      SET
        estado = 'NO_ENTREGADO',
        pago_confirmado = FALSE,
        motivo_no_entrega = $2,
        detalle_no_entrega = $3,
        evidencia_foto = $4,
        evidencia_nombre = $5
      WHERE id_pedido = $1;
      `,
      [
        idPedido,
        data.motivo,
        data.detalle,
        data.evidenciaFoto || null,
        data.evidenciaNombre || null
      ]
    );

    // Un pedido no entregado/rechazado no debe tener comprobante emitido
    await client.query(
      `DELETE FROM public.comprobante WHERE id_pedido = $1;`,
      [idPedido]
    );

    // El estado fue validado como EN_CAMINO antes de actualizarlo; registrar siempre la transición.
    {
      await client.query(
        `
        INSERT INTO public.pedido_estado_historial (
          id_pedido,
          id_usuario,
          estado_anterior,
          estado_nuevo,
          nota,
          evidencia_foto,
          evidencia_nombre
        )
        VALUES ($1, $2, $3, 'NO_ENTREGADO', $4, $5, $6);
        `,
        [
          idPedido,
          idUsuarioActor,
          estadoAnterior,
          `No entregado (${data.motivo}): ${data.detalle}`,
          data.evidenciaFoto || null,
          data.evidenciaNombre || null
        ]
      );
    }

    await client.query("COMMIT");
    return await findOrderById(idPedido);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

export interface MotorizadoRecord {
  idUsuario: string;
  nombreCompleto: string;
}

export const findActiveMotorizados = async (): Promise<MotorizadoRecord[]> => {
  const result = await pool.query(
    `SELECT id_usuario AS "idUsuario", nombre_completo AS "nombreCompleto"
     FROM public.usuario
     WHERE UPPER(BTRIM(rol)) = 'MOTORIZADO' AND activo = TRUE
     ORDER BY nombre_completo ASC;`
  );
  return result.rows.map((row) => ({
    idUsuario: String(row.idUsuario),
    nombreCompleto: row.nombreCompleto
  }));
};

export const dispatchOrderInDb = async (
  idPedido: number,
  idMotorizado: number,
  idUsuarioActor: number,
  nota?: string
): Promise<OrderRecord | null> => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const orderRes = await client.query<{ estado: string }>(
      `SELECT estado FROM public.pedido WHERE id_pedido = $1 FOR UPDATE;`,
      [idPedido]
    );
    if (!orderRes.rows[0]) {
      await client.query("ROLLBACK");
      return null;
    }
    const estadoAnterior = orderRes.rows[0].estado;
    if (estadoAnterior !== "LISTO_PARA_ENTREGA") {
      throw new Error("Solo se puede despachar un pedido listo para entrega");
    }

    const riderRes = await client.query<{ nombre_completo: string }>(
      `SELECT nombre_completo
       FROM public.usuario
       WHERE id_usuario = $1 AND UPPER(BTRIM(rol)) = 'MOTORIZADO' AND activo = TRUE
       FOR UPDATE;`,
      [idMotorizado]
    );
    if (!riderRes.rows[0]) {
      throw new Error("El motorizado no existe, está inactivo o no tiene el rol requerido");
    }

    const riderName = riderRes.rows[0].nombre_completo;
    await client.query(
      `UPDATE public.pedido
       SET id_motorizado = $2, estado = 'EN_CAMINO'
       WHERE id_pedido = $1;`,
      [idPedido, idMotorizado]
    );
    await client.query(
      `INSERT INTO public.pedido_estado_historial
       (id_pedido, id_usuario, estado_anterior, estado_nuevo, nota)
       VALUES ($1, $2, $3, 'EN_CAMINO', $4);`,
      [
        idPedido,
        idUsuarioActor,
        estadoAnterior,
        nota?.trim() || `Pedido despachado con ${riderName}`
      ]
    );

    await client.query("COMMIT");
    return await findOrderById(idPedido);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

export const assignMotorizadoInDb = async (
  idPedido: number,
  idMotorizado: number,
  idUsuarioActor: number
): Promise<OrderRecord | null> => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const order = await client.query<{ estado: string }>(
      `SELECT estado FROM public.pedido WHERE id_pedido = $1 FOR UPDATE;`,
      [idPedido]
    );
    if (!order.rows[0]) {
      await client.query("ROLLBACK");
      return null;
    }
    if (order.rows[0].estado !== "LISTO_PARA_ENTREGA") {
      throw new Error("Solo se puede asignar un motorizado a un pedido listo para entrega");
    }
    const rider = await client.query(
      `SELECT id_usuario FROM public.usuario
       WHERE id_usuario = $1 AND UPPER(BTRIM(rol)) = 'MOTORIZADO' AND activo = TRUE;`,
      [idMotorizado]
    );
    if (!rider.rows[0]) throw new Error("El motorizado no existe, está inactivo o no tiene el rol requerido");

    await client.query(
      `UPDATE public.pedido SET id_motorizado = $2 WHERE id_pedido = $1;`,
      [idPedido, idMotorizado]
    );
    await client.query(
      `INSERT INTO public.pedido_estado_historial
       (id_pedido, id_usuario, estado_anterior, estado_nuevo, nota)
       VALUES ($1, $2, $3, $3, $4);`,
      [idPedido, idUsuarioActor, order.rows[0].estado, `Motorizado asignado: usuario #${idMotorizado}`]
    );
    await client.query("COMMIT");
    return await findOrderById(idPedido);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};
