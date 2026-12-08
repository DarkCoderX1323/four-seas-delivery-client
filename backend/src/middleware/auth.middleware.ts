import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import pool from "../config/database";

const getJwtSecret = (): string => {
  const configuredSecret = process.env.JWT_SECRET?.trim();
  if (configuredSecret) return configuredSecret;

  if (process.env.NODE_ENV === "production") {
    throw new Error("JWT_SECRET debe estar configurado en producción");
  }

  return "four_seas_dev_jwt_secret";
};

export interface AuthenticatedUser {
  idUsuario: string;
  nombreUsuario: string;
  nombreCompleto: string;
  rol: string;
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthenticatedUser;
}

export const signAuthToken = (user: AuthenticatedUser): string => {
  return jwt.sign(
    { idUsuario: user.idUsuario },
    getJwtSecret(),
    { expiresIn: "7d" }
  );
};

export const requireAuth = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({
      status: "error",
      message: "Token de autenticación requerido"
    });
    return;
  }

  const token = authHeader.slice(7).trim();

  try {
    const decoded = jwt.verify(token, getJwtSecret()) as { idUsuario?: string | number };
    const idUsuario = Number(decoded.idUsuario);

    if (!Number.isInteger(idUsuario) || idUsuario <= 0) {
      res.status(401).json({
        status: "error",
        message: "Token inválido o expirado"
      });
      return;
    }

    // El rol y el estado de la cuenta siempre se consultan en PostgreSQL.
    // Así, los cambios de rol o la desactivación surten efecto sin esperar
    // a que expire un JWT emitido anteriormente.
    const result = await pool.query<{
      idUsuario: string;
      nombreUsuario: string;
      nombreCompleto: string;
      rol: string;
      activo: boolean;
    }>(
      `
      SELECT
        id_usuario AS "idUsuario",
        nombre_usuario AS "nombreUsuario",
        nombre_completo AS "nombreCompleto",
        rol,
        activo
      FROM public.usuario
      WHERE id_usuario = $1
      LIMIT 1;
      `,
      [idUsuario]
    );

    const user = result.rows[0];
    if (!user || !user.activo) {
      res.status(401).json({
        status: "error",
        message: "La cuenta no existe o está desactivada"
      });
      return;
    }

    req.authUser = {
      idUsuario: String(user.idUsuario),
      nombreUsuario: user.nombreUsuario,
      nombreCompleto: user.nombreCompleto,
      rol: String(user.rol).toUpperCase()
    };

    next();
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError || error instanceof jwt.TokenExpiredError) {
      res.status(401).json({
        status: "error",
        message: "Token inválido o expirado"
      });
      return;
    }

    console.error("Error validating authenticated user:", error);
    res.status(500).json({
      status: "error",
      message: "No se pudo validar la sesión"
    });
  }
};

export const requireRole = (...allowedRoles: string[]) => {
  const normalizedRoles = allowedRoles.map((role) => role.toUpperCase());

  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({
        status: "error",
        message: "No autenticado"
      });
      return;
    }

    if (!normalizedRoles.includes(req.authUser.rol.toUpperCase())) {
      res.status(403).json({
        status: "error",
        message: "No tienes permisos para realizar esta acción"
      });
      return;
    }

    next();
  };
};
