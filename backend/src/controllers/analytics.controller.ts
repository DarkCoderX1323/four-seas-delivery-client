import { Response } from "express";
import jwt from "jsonwebtoken";
import { AuthenticatedRequest } from "../middleware/auth.middleware";
import {
  getFunnelAnalytics,
  insertFunnelEvent,
  upsertVisitSession,
  VisitStage
} from "../repositories/analytics.repository";

const JWT_SECRET = process.env.JWT_SECRET || "four_seas_dev_jwt_secret";
const VALID_STAGES: VisitStage[] = ["CARTA", "CARRITO", "CHECKOUT", "COMPRADO"];

function resolveOptionalUser(req: AuthenticatedRequest): {
  idUsuario: number | null;
  nombreCompleto: string | null;
  rol: string | null;
} {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return { idUsuario: null, nombreCompleto: null, rol: null };
  }
  try {
    const decoded = jwt.verify(authHeader.slice(7).trim(), JWT_SECRET) as {
      idUsuario?: string;
      nombreCompleto?: string;
      rol?: string;
    };
    const numericId = Number(decoded.idUsuario);
    return {
      idUsuario: Number.isInteger(numericId) && numericId > 0 ? numericId : null,
      nombreCompleto: decoded.nombreCompleto || null,
      rol: decoded.rol || null
    };
  } catch {
    return { idUsuario: null, nombreCompleto: null, rol: null };
  }
}

export const visitHeartbeatController = async (
  req: AuthenticatedRequest,
  res: Response
) => {
  try {
    const {
      sessionId,
      nombreVisitante,
      rol,
      etapaActual,
      itemsCarrito,
      montoCarrito,
      distrito
    } = req.body || {};

    if (typeof sessionId !== "string" || !sessionId.trim()) {
      return res.status(400).json({ status: "error", message: "sessionId requerido" });
    }

    const tokenUser = resolveOptionalUser(req);
    const stageStr = String(etapaActual || "CARTA").toUpperCase() as VisitStage;
    const safeStage: VisitStage = VALID_STAGES.includes(stageStr) ? stageStr : "CARTA";

    await upsertVisitSession({
      sessionId: sessionId.trim(),
      idUsuario: tokenUser.idUsuario,
      nombreVisitante:
        tokenUser.nombreCompleto ||
        (typeof nombreVisitante === "string" && nombreVisitante.trim()
          ? nombreVisitante.trim()
          : "Visitante Anónimo"),
      rol:
        tokenUser.rol ||
        (typeof rol === "string" && rol.trim() ? rol.trim().toUpperCase() : "VISITANTE"),
      etapaActual: safeStage,
      itemsCarrito: Number(itemsCarrito) || 0,
      montoCarrito: Number(montoCarrito) || 0,
      distrito: typeof distrito === "string" ? distrito : undefined
    });

    return res.status(200).json({ status: "success" });
  } catch (error) {
    console.error("Error recording heartbeat:", error);
    return res.status(500).json({ status: "error", message: "Error al registrar actividad" });
  }
};

export const recordFunnelEventController = async (
  req: AuthenticatedRequest,
  res: Response
) => {
  try {
    const { sessionId, tipoEvento, detalle, distrito, monto } = req.body || {};
    if (
      typeof sessionId !== "string" ||
      !sessionId.trim() ||
      typeof tipoEvento !== "string" ||
      !tipoEvento.trim()
    ) {
      return res
        .status(400)
        .json({ status: "error", message: "sessionId y tipoEvento requeridos" });
    }

    const tokenUser = resolveOptionalUser(req);
    await insertFunnelEvent({
      sessionId: sessionId.trim(),
      idUsuario: tokenUser.idUsuario,
      tipoEvento: tipoEvento.trim().toUpperCase(),
      detalle: typeof detalle === "string" ? detalle : undefined,
      distrito: typeof distrito === "string" ? distrito : undefined,
      monto: monto !== undefined && Number.isFinite(Number(monto)) ? Number(monto) : undefined
    });

    return res.status(201).json({ status: "success" });
  } catch (error) {
    console.error("Error recording funnel event:", error);
    return res.status(500).json({ status: "error", message: "Error al registrar evento" });
  }
};

export const getFunnelAnalyticsController = async (
  _req: AuthenticatedRequest,
  res: Response
) => {
  try {
    const data = await getFunnelAnalytics();
    return res.status(200).json({ status: "success", data });
  } catch (error) {
    console.error("Error fetching funnel analytics:", error);
    return res
      .status(500)
      .json({ status: "error", message: "No se pudo consultar el embudo en vivo" });
  }
};
