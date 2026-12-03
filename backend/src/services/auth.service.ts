import bcrypt from "bcryptjs";
import { signAuthToken } from "../middleware/auth.middleware";
import {
  createClientAccount,
  findAuthProfileById,
  findAuthUserByUsername,
  updateUserProfile
} from "../repositories/auth.repository";

export const registerClientAccount = async (input: {
  nombreUsuario: string;
  nombreCompleto: string;
  password: string;
  telefono?: string;
  direccion?: string;
  distrito?: string;
}) => {
  const nombreUsuario = input.nombreUsuario.trim().toLowerCase();
  const nombreCompleto = input.nombreCompleto.trim();
  const password = input.password;
  const telefono = (input.telefono || "").trim() || "999888777";
  const direccion = (input.direccion || "").trim() || "Lima";
  const distrito = (input.distrito || "").trim() || "San Isidro";

  if (!nombreUsuario || !nombreCompleto || !password) {
    throw new Error("Los campos usuario, nombre y contraseña son obligatorios");
  }

  if (password.length < 6) {
    throw new Error("La contraseña debe tener al menos 6 caracteres");
  }

  const existing = await findAuthUserByUsername(nombreUsuario);
  if (existing) {
    throw new Error("El nombre de usuario ya está registrado");
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const profile = await createClientAccount({
    nombreUsuario,
    nombreCompleto,
    passwordHash,
    telefono,
    direccion,
    distrito
  });

  const token = signAuthToken({
    idUsuario: profile.idUsuario,
    nombreUsuario: profile.nombreUsuario,
    nombreCompleto: profile.nombreCompleto,
    rol: profile.rol
  });

  return { token, user: profile };
};

export const loginAccount = async (input: {
  nombreUsuario: string;
  password: string;
}) => {
  const nombreUsuario = input.nombreUsuario.trim().toLowerCase();
  if (!nombreUsuario || !input.password) {
    throw new Error("Ingresa tu usuario y contraseña");
  }

  const user = await findAuthUserByUsername(nombreUsuario);
  if (!user || !user.activo) {
    throw new Error("Credenciales incorrectas");
  }

  const isMatch = await bcrypt.compare(input.password, user.passwordHash);
  if (!isMatch) {
    throw new Error("Credenciales incorrectas");
  }

  const { passwordHash: _removed, ...profile } = user;
  const token = signAuthToken({
    idUsuario: profile.idUsuario,
    nombreUsuario: profile.nombreUsuario,
    nombreCompleto: profile.nombreCompleto,
    rol: profile.rol
  });

  return { token, user: profile };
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
    telefono?: string;
    direccion?: string;
    distrito?: string;
  }
) => {
  const nombreCompleto = input.nombreCompleto.trim();
  if (!nombreCompleto) {
    throw new Error("El nombre completo es obligatorio");
  }

  const current = await findAuthProfileById(idUsuario);
  if (!current) {
    throw new Error("Usuario no encontrado");
  }

  const updated = await updateUserProfile(idUsuario, {
    nombreCompleto,
    telefono: (input.telefono ?? current.telefono ?? "").trim() || "999888777",
    direccion: (input.direccion ?? current.direccion ?? "").trim() || "Lima",
    distrito: (input.distrito ?? current.distrito ?? "").trim() || "San Isidro"
  });

  if (!updated) {
    throw new Error("No se pudo actualizar el perfil");
  }

  return updated;
};
