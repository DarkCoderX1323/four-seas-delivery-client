
import bcrypt from "bcryptjs";

import {
  createUser,
  findActiveRiders,
  findAllUsers,
  findUserById,
  findUserByUsername,
  updateUserInDb
} from "../repositories/user.repository";

const VALID_ROLES = [
  "ADMINISTRADOR",
  "RECEPCION",
  "COCINA",
  "MOTORIZADO"
];

export interface RegisterUserData {
  nombreUsuario: string;
  nombreCompleto: string;
  rol: string;
  password: string;
}

// Obtener todos los usuarios
export const getUsers = async () => {
  return await findAllUsers();
};

// Obtener motorizados activos para despacho
export const getActiveRiders = async () => {
  return await findActiveRiders();
};

// Obtener un usuario por su identificador
export const getUser = async (id: number) => {
  return await findUserById(id);
};

// Registrar un nuevo usuario
export const registerUser = async (data: RegisterUserData) => {
  const nombreUsuario = data.nombreUsuario.trim();
  const nombreCompleto = data.nombreCompleto.trim();
  const rol = data.rol.toUpperCase();

  // Validar campos obligatorios
  if (!nombreUsuario || !nombreCompleto || !data.password) {
    throw new Error("Todos los campos son obligatorios");
  }

  // Validar rol
  if (!VALID_ROLES.includes(rol)) {
    throw new Error("El rol especificado no es válido");
  }

  // Validar longitud de contraseña
  if (data.password.length < 8) {
    throw new Error(
      "La contraseña debe tener al menos 8 caracteres"
    );
  }

  // Comprobar si el nombre de usuario ya existe
  const existingUser = await findUserByUsername(nombreUsuario);

  if (existingUser) {
    throw new Error("El nombre de usuario ya está registrado");
  }

  // Generar hash de contraseña (10 rounds: rápido en concurrencia y seguro)
  const passwordHash = await bcrypt.hash(data.password, 10);

  // Guardar usuario en PostgreSQL
  const newUser = await createUser({
    nombreUsuario,
    nombreCompleto,
    rol,
    passwordHash
  });

  return newUser;
};

export interface UpdateUserInput {
  nombreCompleto?: string;
  rol?: string;
  activo?: boolean;
  password?: string;
}

export const updateUserAccount = async (id: number, data: UpdateUserInput) => {
  const nombreCompleto = data.nombreCompleto?.trim();
  if (data.nombreCompleto !== undefined && !nombreCompleto) {
    throw new Error("El nombre completo no puede estar vacío");
  }

  let rol: string | undefined;
  if (data.rol !== undefined) {
    rol = data.rol.toUpperCase();
    if (!VALID_ROLES.includes(rol)) {
      throw new Error("El rol especificado no es válido");
    }
  }

  let passwordHash: string | undefined;
  if (data.password !== undefined && data.password.length > 0) {
    if (data.password.length < 8) {
      throw new Error("La contraseña debe tener al menos 8 caracteres");
    }
    passwordHash = await bcrypt.hash(data.password, 12);
  }

  return await updateUserInDb(id, {
    nombreCompleto,
    rol,
    activo: data.activo,
    passwordHash
  });
};
