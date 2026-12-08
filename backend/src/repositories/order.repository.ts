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
  codigoPromocion?: string;
  descuento?: number;
  puntosCanjeados?: number;
}

export interface OrderRecord {
  idPedido: number;
  idUsuarioCliente: string | null;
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
  codigoPromocion?: string;
  descuento?: number;
  puntosCanjeados?: number;
  descuentoPuntos?: number;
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
      u_cli.nombre_usuario AS "clienteUsuario",
      c.nombre AS "clienteNombre",
      c.telefono AS "clienteTelefono",
      COALESCE(p.email_cliente, c.email, u_cli.email) AS "clienteEmail",
      p.direccion_entrega AS "direccionEntrega",
      p.referencia_entrega AS "referenciaEntrega",
      p.distrito_entrega AS "distritoEntrega",
      p.subtotal::float8 AS subtotal,
      p.costo_envio::float8 AS "costoEnvio",
      p.codigo_promocion AS "codigoPromocion",
      COALESCE(p.descuento, 0)::float8 AS descuento,
      COALESCE(p.puntos_canjeados, 0)::int AS "puntosCanjeados",
      COALESCE(p.descuento_puntos, 0)::float8 AS "descuentoPuntos",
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
    codigoPromocion: r.codigoPromocion || undefined,
    descuento: Number(r.descuento || 0),
    puntosCanjeados: Number(r.puntosCanjeados || 0),
    descuentoPuntos: Number(r.descuentoPuntos || 0),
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

    // 2. Resolver zona de delivery
    let idZona: number;
    const zoneMatch = await client.query<{ id_zona: number }>(
      `SELECT id_zona FROM public.zona_delivery WHERE LOWER(nombre) = LOWER($1) LIMIT 1;`,
      [data.cliente.distrito]
    );

    if (zoneMatch.rows[0]) {
      idZona = zoneMatch.rows[0].id_zona;
    } else {
      const zoneInsert = await client.query<{ id_zona: number }>(
        `
        INSERT INTO public.zona_delivery (nombre, tarifa, activa)
        VALUES ($1, $2, TRUE)
        ON CONFLICT (nombre) DO UPDATE SET nombre = EXCLUDED.nombre
        RETURNING id_zona;
        `,
        [data.cliente.distrito, data.costoEnvio]
      );
      idZona = zoneInsert.rows[0].id_zona;
    }

    const promoCodeClean = data.codigoPromocion?.trim().toUpperCase() || null;
    const discountAmount =
      data.descuento !== undefined && Number.isFinite(Number(data.descuento))
        ? Math.max(0, Number(Number(data.descuento).toFixed(2)))
        : 0;

    // Canje real de puntos de fidelización (1 punto = S/ 1.00 hasta el subtotal neto)
    const requestedPts = Math.max(0, Math.floor(Number(data.puntosCanjeados || 0)));
    let redeemedPts = 0;
    let pointsDiscount = 0;

    if (requestedPts > 0 && data.idUsuarioCliente) {
      const userPtsRes = await client.query<{ puntos_acumulados: number }>(
        `SELECT COALESCE(puntos_acumulados, 0)::int AS puntos_acumulados FROM public.usuario WHERE id_usuario = $1 FOR UPDATE;`,
        [data.idUsuarioCliente]
      );
      const availablePts = userPtsRes.rows[0]?.puntos_acumulados ?? 0;
      const maxSubtotalRedeemable = Math.max(0, Math.floor(data.subtotal - discountAmount));
      redeemedPts = Math.min(requestedPts, availablePts, maxSubtotalRedeemable);
      if (redeemedPts > 0) {
        pointsDiscount = Number(redeemedPts.toFixed(2));
        await client.query(
          `UPDATE public.usuario SET puntos_acumulados = GREATEST(0, COALESCE(puntos_acumulados, 0) - $2) WHERE id_usuario = $1;`,
          [data.idUsuarioCliente, redeemedPts]
        );
      }
    }

    const finalTotal = Math.max(
      0,
      Number((data.subtotal - discountAmount - pointsDiscount + data.costoEnvio).toFixed(2))
    );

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
        codigo_promocion,
        descuento,
        puntos_canjeados,
        descuento_puntos,
        pago_confirmado
      )
      VALUES ($1, $2, $2, $3, 'PENDIENTE', $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, FALSE)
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
        data.subtotal,
        data.costoEnvio,
        finalTotal,
        data.metodoPago,
        data.comentarios || null,
        promoCodeClean,
        discountAmount,
        redeemedPts,
        pointsDiscount
      ]
    );

    const idPedido = orderInsert.rows[0].id_pedido;

    if (promoCodeClean) {
      await client.query(
        `
        UPDATE public.promocion
        SET
          usos = usos + 1,
          ingresos_recuperados = ingresos_recuperados + $2
        WHERE UPPER(codigo) = UPPER($1);
        `,
        [promoCodeClean, finalTotal]
      );
    }

    // 4. Insertar detalles
    for (const item of data.items) {
      let idProducto: number | null = null;
      if (item.idProducto && /^\d+$/.test(String(item.idProducto))) {
        const prodCheck = await client.query<{ id_producto: number }>(
          `SELECT id_producto FROM public.producto WHERE id_producto = $1 LIMIT 1;`,
          [Number(item.idProducto)]
        );
        if (prodCheck.rows[0]) idProducto = prodCheck.rows[0].id_producto;
      }
      if (!idProducto) {
        const prodByName = await client.query<{ id_producto: number }>(
          `SELECT id_producto FROM public.producto WHERE LOWER(nombre) = LOWER($1) LIMIT 1;`,
          [item.nombre]
        );
        if (prodByName.rows[0]) idProducto = prodByName.rows[0].id_producto;
      }

      if (!idProducto) {
        // Si el plato proviene del catálogo local/demo, registrarlo automáticamente en catálogo DB
        const catRes = await client.query<{ id_categoria: number }>(
          `
          INSERT INTO public.categoria (nombre)
          VALUES ('Platos a la Carta')
          ON CONFLICT (nombre) DO UPDATE SET nombre = EXCLUDED.nombre
          RETURNING id_categoria;
          `
        );
        const prodInsert = await client.query<{ id_producto: number }>(
          `
          INSERT INTO public.producto (id_categoria, nombre, precio, disponible)
          VALUES ($1, $2, $3, TRUE)
          RETURNING id_producto;
          `,
          [catRes.rows[0].id_categoria, item.nombre, item.precio]
        );
        idProducto = prodInsert.rows[0].id_producto;
      }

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
          idProducto,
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

    const currentRes = await client.query<{
      estado: string;
      id_usuario_cliente: number | null;
      puntos_canjeados: number;
    }>(
      `SELECT estado, id_usuario_cliente, COALESCE(puntos_canjeados, 0)::int AS puntos_canjeados FROM public.pedido WHERE id_pedido = $1 FOR UPDATE;`,
      [idPedido]
    );

    if (!currentRes.rows[0]) {
      await client.query("ROLLBACK");
      return null;
    }

    const estadoAnterior = currentRes.rows[0].estado;

    if (nuevoEstado === "CANCELADO") {
      await client.query(
        `UPDATE public.pedido SET estado = 'CANCELADO', pago_confirmado = FALSE WHERE id_pedido = $1;`,
        [idPedido]
      );
      await client.query(
        `DELETE FROM public.comprobante WHERE id_pedido = $1;`,
        [idPedido]
      );
      if (
        estadoAnterior !== "CANCELADO" &&
        currentRes.rows[0].id_usuario_cliente &&
        currentRes.rows[0].puntos_canjeados > 0
      ) {
        await client.query(
          `UPDATE public.usuario SET puntos_acumulados = COALESCE(puntos_acumulados, 0) + $2 WHERE id_usuario = $1;`,
          [currentRes.rows[0].id_usuario_cliente, currentRes.rows[0].puntos_canjeados]
        );
      }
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
      email_cliente: string | null;
      id_usuario_cliente: number | null;
    }>(
      `SELECT estado, total, email_cliente, id_usuario_cliente FROM public.pedido WHERE id_pedido = $1 FOR UPDATE;`,
      [idPedido]
    );

    if (!currentRes.rows[0]) {
      await client.query("ROLLBACK");
      return null;
    }

    const estadoAnterior = currentRes.rows[0].estado;
    const total = Number(currentRes.rows[0].total);
    let targetEmail = options?.emailDestino?.trim() || currentRes.rows[0].email_cliente || null;

    if (!targetEmail && currentRes.rows[0].id_usuario_cliente) {
      const userEmailRes = await client.query<{ email: string | null }>(
        `SELECT email FROM public.usuario WHERE id_usuario = $1 LIMIT 1;`,
        [currentRes.rows[0].id_usuario_cliente]
      );
      targetEmail = userEmailRes.rows[0]?.email || null;
    }

    await client.query(
      `
      UPDATE public.pedido
      SET
        estado = 'ENTREGADO',
        pago_confirmado = TRUE,
        pago_confirmado_por = $2,
        fecha_pago_confirmado = CURRENT_TIMESTAMP,
        email_cliente = COALESCE($5, email_cliente),
        evidencia_foto = COALESCE($3, evidencia_foto),
        evidencia_nombre = COALESCE($4, evidencia_nombre)
      WHERE id_pedido = $1;
      `,
      [
        idPedido,
        actorName,
        options?.evidenciaFoto || null,
        options?.evidenciaNombre || null,
        targetEmail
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
        CASE WHEN $4 THEN CURRENT_TIMESTAMP ELSE NULL END,
        CASE WHEN $4 THEN 1 ELSE 0 END
      )
      ON CONFLICT (id_pedido) DO UPDATE SET
        enviado_correo = CASE WHEN $4 THEN TRUE ELSE public.comprobante.enviado_correo END,
        correo_destino = COALESCE($5, public.comprobante.correo_destino),
        fecha_envio_correo = CASE WHEN $4 THEN CURRENT_TIMESTAMP ELSE public.comprobante.fecha_envio_correo END,
        reenvios_correo = CASE WHEN $4 THEN public.comprobante.reenvios_correo + 1 ELSE public.comprobante.reenvios_correo END;
      `,
      [idPedido, serieNumero, total, Boolean(targetEmail), targetEmail]
    );

    if (estadoAnterior !== "ENTREGADO") {
      const defaultNote = targetEmail
        ? `Entrega y pago confirmados (${serieNumero}) y boleta enviada a ${targetEmail}`
        : `Entrega y pago confirmados (${serieNumero})`;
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

      // Otorgar puntos de fidelización al cliente y bono al padrino si es su primer pedido entregado
      const idClienteUsuario = currentRes.rows[0].id_usuario_cliente;
      if (idClienteUsuario) {
        const earnedPoints = Math.max(1, Math.floor(total / 10));
        await client.query(
          `UPDATE public.usuario SET puntos_acumulados = COALESCE(puntos_acumulados, 0) + $2 WHERE id_usuario = $1;`,
          [idClienteUsuario, earnedPoints]
        );

        const deliveredCountRes = await client.query<{ cnt: number }>(
          `SELECT COUNT(*)::int AS cnt FROM public.pedido WHERE id_usuario_cliente = $1 AND estado = 'ENTREGADO';`,
          [idClienteUsuario]
        );
        if ((deliveredCountRes.rows[0]?.cnt ?? 0) === 1) {
          const refRes = await client.query<{ referido_por_id: number | null }>(
            `SELECT referido_por_id FROM public.usuario WHERE id_usuario = $1 LIMIT 1;`,
            [idClienteUsuario]
          );
          const referrerId = refRes.rows[0]?.referido_por_id;
          if (referrerId) {
            await client.query(
              `UPDATE public.usuario SET puntos_acumulados = COALESCE(puntos_acumulados, 0) + 10 WHERE id_usuario = $1;`,
              [referrerId]
            );
          }
        }
      }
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
  idPedido: number,
  idUsuarioActor: number,
  actorName: string,
  emailDestino: string
): Promise<OrderRecord | null> => {
  return await confirmOrderPaymentInDb(idPedido, idUsuarioActor, actorName, {
    nota: `Boleta enviada al correo ${emailDestino}`,
    emailDestino
  });
};

export const reportFailedDeliveryInDb = async (
  idPedido: number,
  idUsuarioActor: number,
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

    if (estadoAnterior !== "NO_ENTREGADO") {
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
