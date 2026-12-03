import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";

const JWT_SECRET = process.env.JWT_SECRET || "four_seas_dev_jwt_secret";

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
  return jwt.sign(user, JWT_SECRET, { expiresIn: "7d" });
};

export const requireAuth = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void => {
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
    const decoded = jwt.verify(token, JWT_SECRET) as AuthenticatedUser;
    req.authUser = {
      idUsuario: String(decoded.idUsuario),
      nombreUsuario: decoded.nombreUsuario,
      nombreCompleto: decoded.nombreCompleto,
      rol: decoded.rol
    };
    next();
  } catch {
    res.status(401).json({
      status: "error",
      message: "Token inválido o expirado"
    });
  }
};

export const requireRole = (...allowedRoles: string[]) => {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({
        status: "error",
        message: "No autenticado"
      });
      return;
    }

    if (!allowedRoles.includes(req.authUser.rol.toUpperCase())) {
      res.status(403).json({
        status: "error",
        message: "No tienes permisos para realizar esta acción"
      });
      return;
    }

    next();
  };
};
