import React, { useState } from "react";
import { useAuth } from "../context/AuthContext";
import type { AuthUser } from "../context/AuthContext";
import { useStore } from "../context/StoreContext";

interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface ProfileModalFormProps {
  user: AuthUser;
  onClose: () => void;
}

const ProfileModalForm: React.FC<ProfileModalFormProps> = ({ user, onClose }) => {
  const { updateProfile, currentAddress } = useAuth();
  const { deliveryZones } = useStore();
  const activeZones = deliveryZones.filter((z) => z.activa);

  const [nombreCompleto, setNombreCompleto] = useState(user.nombreCompleto || "");
  const [email, setEmail] = useState(user.email || "");
  const [telefono, setTelefono] = useState(user.telefono || "");
  const [distrito, setDistrito] = useState(user.distrito || activeZones[0]?.nombre || "San Isidro");
  const [direccion, setDireccion] = useState(user.direccion || currentAddress || "");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedSuccess, setSavedSuccess] = useState(false);

  const selectedDistrito = activeZones.some((z) => z.nombre === distrito)
    ? distrito
    : activeZones[0]?.nombre || distrito;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const res = await updateProfile({
      nombreCompleto,
      email,
      telefono,
      distrito: selectedDistrito,
      direccion
    });

    if (!res.success) {
      setErrorMsg(res.message || "No se pudieron guardar los cambios.");
      return;
    }

    setSavedSuccess(true);
    setTimeout(() => {
      onClose();
    }, 900);
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="auth-modal-dialog"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Editar mis datos"
      >
        <div className="auth-modal-header">
          <div className="auth-brand-logo">
            <span className="auth-logo-icon">👤</span>
            <div>
              <h3>Mi Perfil y Dirección</h3>
              <span className="auth-brand-sub">@{user.nombreUsuario} · Datos para tus pedidos</span>
            </div>
          </div>
          <button className="auth-close-btn" onClick={onClose} aria-label="Cerrar">
            ✕
          </button>
        </div>

        <div className="auth-modal-body">
          {errorMsg && <div className="alert alert-error">{errorMsg}</div>}
          {savedSuccess && (
            <div className="alert alert-success">
              ✅ Tus datos han sido actualizados correctamente.
            </div>
          )}

          <form onSubmit={handleSubmit} className="auth-form">
            <div className="input-group">
              <label htmlFor="prof_nombre">Nombre completo *</label>
              <input
                id="prof_nombre"
                type="text"
                required
                placeholder="Ej. Camila Navarro"
                value={nombreCompleto}
                onChange={(e) => setNombreCompleto(e.target.value)}
              />
            </div>

            <div className="input-group">
              <label htmlFor="prof_email">Correo electrónico / Gmail (para boletas)</label>
              <input
                id="prof_email"
                type="email"
                placeholder="tu_correo@gmail.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="input-group">
              <label htmlFor="prof_telefono">Celular de contacto *</label>
              <input
                id="prof_telefono"
                type="tel"
                required
                placeholder="Ej. 987 654 321"
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
              />
            </div>

            <div className="input-group">
              <label htmlFor="prof_distrito">Distrito habitual *</label>
              <select
                id="prof_distrito"
                value={selectedDistrito}
                onChange={(e) => setDistrito(e.target.value)}
              >
                {activeZones.map((zone) => (
                  <option key={zone.id} value={zone.nombre}>
                    {zone.nombre}
                  </option>
                ))}
              </select>
            </div>

            <div className="input-group">
              <label htmlFor="prof_direccion">Dirección habitual de entrega *</label>
              <input
                id="prof_direccion"
                type="text"
                required
                placeholder="Av. / Calle / Jr. y número / Dpto"
                value={direccion}
                onChange={(e) => setDireccion(e.target.value)}
              />
            </div>

            <button type="submit" className="auth-primary-btn">
              💾 Guardar mis datos
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

export const ProfileModal: React.FC<ProfileModalProps> = ({ isOpen, onClose }) => {
  const { user } = useAuth();
  if (!isOpen || !user) return null;
  return <ProfileModalForm key={user.id} user={user} onClose={onClose} />;
};
