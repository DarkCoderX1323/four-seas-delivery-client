import bcrypt from "bcryptjs";
import { signAuthToken } from "../middleware/auth.middleware";
import {
  createClientAccount,
  findAuthProfileById,
  findAuthUserByUsernameOrEmail,
  findClientsTraceability,
  touchUserActivity,
  updateUserProfile
} from "../repositories/auth.repository";

export const registerClientAccount = async (input: {
  nombreUsuario?: string;
  nombreCompleto: string;
  email: string;
  authProvider?: "LOCAL" | "GMAIL";
  password: string;
  telefono?: string;
  direccion?: string;
  distrito?: string;
}) => {
  const email = input.email.trim().toLowerCase();
  const authProvider: "LOCAL" | "GMAIL" =
    input.authProvider || (email.endsWith("@gmail.com") ? "GMAIL" : "LOCAL");
  const nombreUsuario = (
    input.nombreUsuario?.trim() ||
    email.split("@")[0]?.replace(/[^a-z0-9_-]/gi, "_") ||
    ""
  ).toLowerCase();
  const nombreCompleto = input.nombreCompleto.trim();
  const password = input.password;
  const telefono = (input.telefono || "").trim() || "999888777";
  const direccion = (input.direccion || "").trim() || "Lima";
  const distrito = (input.distrito || "").trim() || "San Isidro";

  if (!nombreUsuario || !nombreCompleto || !email || !password) {
    throw new Error("Los campos usuario, correo, nombre y contraseña son obligatorios");
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("El correo electrónico no es válido");
  }

  if (authProvider === "GMAIL" && !email.endsWith("@gmail.com")) {
    throw new Error("Para registrarte con Gmail debes usar un correo @gmail.com");
  }

  if (password.length < 6) {
    throw new Error("La contraseña debe tener al menos 6 caracteres");
  }

  const existingUser = await findAuthUserByUsernameOrEmail(nombreUsuario);
  const existingEmail = await findAuthUserByUsernameOrEmail(email);
  if (existingUser || existingEmail) {
    throw new Error("El nombre de usuario o correo ya está registrado");
  }

  const passwordHash = await bcrypt.hash(password, 10);
  let profile: Awaited<ReturnType<typeof createClientAccount>>;
  try {
    profile = await createClientAccount({
      nombreUsuario,
      nombreCompleto,
      email,
      authProvider,
      passwordHash,
      telefono,
      direccion,
      distrito
    });
  } catch (error) {
    // Evita que dos registros simultáneos creen cuentas con el mismo
    // usuario/correo; los índices únicos de PostgreSQL son la autoridad final.
    const databaseError = error as { code?: string; constraint?: string };
    if (
      databaseError.code === "23505" &&
      ["idx_usuario_nombre_usuario_unique", "idx_usuario_email_unique"].includes(
        databaseError.constraint || ""
      )
    ) {
      throw new Error("El nombre de usuario o correo ya está registrado");
    }
    throw error;
  }

  const token = signAuthToken({
    idUsuario: profile.idUsuario,
    nombreUsuario: profile.nombreUsuario,
    nombreCompleto: profile.nombreCompleto,
    rol: profile.rol
  });

  return {
    token,
    user: profile,
    message: `Registro realizado con éxito. ¡Bienvenido(a), ${profile.nombreCompleto}!`
  };
};

export const loginAccount = async (input: {
  nombreUsuario: string;
  password: string;
}) => {
  const identifier = input.nombreUsuario.trim().toLowerCase();
  if (!identifier || !input.password) {
    throw new Error("Ingresa tu usuario o correo y tu contraseña");
  }

  const user = await findAuthUserByUsernameOrEmail(identifier);
  if (!user || !user.activo) {
    throw new Error("Credenciales incorrectas");
  }

  const isMatch = await bcrypt.compare(input.password, user.passwordHash);
  if (!isMatch) {
    throw new Error("Credenciales incorrectas");
  }

  const { passwordHash: _removed, ...profile } = user;
  await touchUserActivity(Number(profile.idUsuario), true);
  const token = signAuthToken({
    idUsuario: profile.idUsuario,
    nombreUsuario: profile.nombreUsuario,
    nombreCompleto: profile.nombreCompleto,
    rol: profile.rol
  });

  return {
    token,
    user: profile,
    message: `Inicio de sesión exitoso. ¡Bienvenido(a), ${profile.nombreCompleto}!`
  };
};

export const getAccountProfile = async (idUsuario: number) => {
  const profile = await findAuthProfileById(idUsuario);
  if (!profile) {
    throw new Error("Usuario no encontrado");
  }
  return profile;
};

export const editAccountProfile = async (
  idUsuario: number,
  input: {
    nombreCompleto: string;
    email?: string;
    telefono?: string;
    direccion?: string;
    distrito?: string;
  }
) => {
  const nombreCompleto = input.nombreCompleto.trim();
  if (!nombreCompleto) {
    throw new Error("El nombre completo es obligatorio");
  }

  const cleanEmail = input.email?.trim().toLowerCase();
  if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error("El correo electrónico no es válido");
  }

  const current = await findAuthProfileById(idUsuario);
  if (!current) {
    throw new Error("Usuario no encontrado");
  }

  let updated;
  try {
    updated = await updateUserProfile(idUsuario, {
      nombreCompleto,
      email: cleanEmail ?? current.email,
      telefono: (input.telefono ?? current.telefono ?? "").trim() || "999888777",
      direccion: (input.direccion ?? current.direccion ?? "").trim() || "Lima",
      distrito: (input.distrito ?? current.distrito ?? "").trim() || "San Isidro"
    });
  } catch (error) {
    const databaseError = error as { code?: string; constraint?: string };
    if (
      databaseError.code === "23505" &&
      databaseError.constraint === "idx_usuario_email_unique"
    ) {
      throw new Error("El correo electrónico ya está registrado");
    }
    throw error;
  }

  if (!updated) {
    throw new Error("No se pudo actualizar el perfil");
  }

  return updated;
};

export const pingUserSession = async (idUsuario: number) => {
  await touchUserActivity(idUsuario, false);
};

export const getClientsAnalytics = async () => {
  return await findClientsTraceability();
};
