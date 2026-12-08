import { Response } from "express";
import { AuthenticatedRequest } from "../middleware/auth.middleware";
import {
  editAccountProfile,
  getAccountProfile,
  getClientsAnalytics,
  loginAccount,
  pingUserSession,
  registerClientAccount
} from "../services/auth.service";

export const registerController = async (
  req: AuthenticatedRequest,
  res: Response
) => {
  try {
    const {
      nombreUsuario,
      nombreCompleto,
      email,
      authProvider,
      password,
      telefono,
      direccion,
      distrito
    } = req.body;

    if (
      typeof nombreCompleto !== "string" ||
      typeof email !== "string" ||
      typeof password !== "string"
    ) {
      return res.status(400).json({
        status: "error",
        message: "Los datos de registro no son válidos"
      });
    }

    const result = await registerClientAccount({
      nombreUsuario: typeof nombreUsuario === "string" ? nombreUsuario : undefined,
      nombreCompleto,
      email,
      authProvider: authProvider === "GMAIL" ? "GMAIL" : "LOCAL",
      password,
      telefono: typeof telefono === "string" ? telefono : undefined,
      direccion: typeof direccion === "string" ? direccion : undefined,
      distrito: typeof distrito === "string" ? distrito : undefined
    });

    return res.status(201).json({
      status: "success",
      message: result.message,
      data: result
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "No se pudo registrar la cuenta";
    if (message.includes("ya está registrado")) {
      return res.status(409).json({ status: "error", message });
    }
    if (
      message.includes("obligatorios") ||
      message.includes("6 caracteres") ||
      message.includes("válido") ||
      message.includes("@gmail.com")
    ) {
      return res.status(400).json({ status: "error", message });
    }
    console.error("Error registering client:", error);
    const detail = error instanceof Error ? error.message : "";
    return res.status(500).json({
      status: "error",
      message: detail
        ? `No se pudo registrar la cuenta (${detail})`
        : "No se pudo registrar la cuenta"
    });
  }
};

export const loginController = async (
  req: AuthenticatedRequest,
  res: Response
) => {
  try {
    const { nombreUsuario, password } = req.body;
    if (typeof nombreUsuario !== "string" || typeof password !== "string") {
      return res.status(400).json({
        status: "error",
        message: "Ingresa usuario y contraseña válidos"
      });
    }

    const result = await loginAccount({ nombreUsuario, password });
    return res.status(200).json({
      status: "success",
      message: result.message,
      data: result
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Error al iniciar sesión";
    if (message.includes("Credenciales")) {
      return res.status(401).json({ status: "error", message });
    }
    if (message.includes("Ingresa")) {
      return res.status(400).json({ status: "error", message });
    }
    console.error("Error logging in:", error);
    const detail = error instanceof Error ? error.message : "";
    return res.status(500).json({
      status: "error",
      message: detail
        ? `Error al iniciar sesión (${detail})`
        : "Error al iniciar sesión"
    });
  }
};

export const getProfileController = async (
  req: AuthenticatedRequest,
  res: Response
) => {
  try {
    if (!req.authUser) {
      return res.status(401).json({ status: "error", message: "No autenticado" });
    }
    const profile = await getAccountProfile(Number(req.authUser.idUsuario));
    return res.status(200).json({ status: "success", data: profile });
  } catch (error) {
    console.error("Error fetching profile:", error);
    return res.status(500).json({
      status: "error",
      message: "No se pudo obtener el perfil"
    });
  }
};

export const updateProfileController = async (
  req: AuthenticatedRequest,
  res: Response
) => {
  try {
    if (!req.authUser) {
      return res.status(401).json({ status: "error", message: "No autenticado" });
    }
    const { nombreCompleto, email, telefono, direccion, distrito } = req.body;
    if (typeof nombreCompleto !== "string" || !nombreCompleto.trim()) {
      return res.status(400).json({
        status: "error",
        message: "El nombre completo es obligatorio"
      });
    }

    const updated = await editAccountProfile(Number(req.authUser.idUsuario), {
      nombreCompleto,
      email: typeof email === "string" ? email : undefined,
      telefono: typeof telefono === "string" ? telefono : undefined,
      direccion: typeof direccion === "string" ? direccion : undefined,
      distrito: typeof distrito === "string" ? distrito : undefined
    });

    return res.status(200).json({ status: "success", data: updated });
  } catch (error) {
    const databaseError = error as { code?: string; constraint?: string };
    if (
      databaseError.code === "23505" &&
      databaseError.constraint === "idx_usuario_email_unique"
    ) {
      return res.status(409).json({
        status: "error",
        message: "El correo electrónico ya está registrado"
      });
    }
    console.error("Error updating profile:", error);
    return res.status(500).json({
      status: "error",
      message: "No se pudo actualizar el perfil"
    });
  }
};

export const pingSessionController = async (
  req: AuthenticatedRequest,
  res: Response
) => {
  try {
    if (!req.authUser) {
      return res.status(401).json({ status: "error", message: "No autenticado" });
    }
    await pingUserSession(Number(req.authUser.idUsuario));
    return res.status(200).json({ status: "success" });
  } catch (error) {
    console.error("Error updating session ping:", error);
    return res.status(500).json({ status: "error", message: "No se pudo actualizar actividad" });
  }
};

export const clientsAnalyticsController = async (
  _req: AuthenticatedRequest,
  res: Response
) => {
  try {
    const data = await getClientsAnalytics();
    return res.status(200).json({
      status: "success",
      total: data.length,
      data
    });
  } catch (error) {
    console.error("Error fetching clients analytics:", error);
    return res.status(500).json({
      status: "error",
      message: "No se pudo consultar la trazabilidad de clientes"
    });
  }
};
