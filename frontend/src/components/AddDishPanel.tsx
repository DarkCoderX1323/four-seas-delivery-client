import React, { useState } from "react";
import type { Category } from "../services/category.service";
import type { CreateProductInput, Product } from "../services/product.service";
import { compressEvidenceImage } from "../utils/imageCompression";

interface AddDishPanelProps {
  categories: Category[];
  onAddProduct: (input: CreateProductInput) => Promise<Product>;
  onCancel: () => void;
  onCreated: (product: Product) => void;
}

export const AddDishPanel: React.FC<AddDishPanelProps> = ({
  categories,
  onAddProduct,
  onCancel,
  onCreated
}) => {
  const [nombre, setNombre] = useState("");
  const [precio, setPrecio] = useState("");
  const [selectedCat, setSelectedCat] = useState(categories[0]?.idCategoria || "__NEW__");
  const [nuevaCategoria, setNuevaCategoria] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [imagen, setImagen] = useState("");
  const [disponible, setDisponible] = useState(true);

  const [processingImage, setProcessingImage] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setProcessingImage(true);
    try {
      const compressed = await compressEvidenceImage(file, 720, 0.78);
      setImagen(compressed);
    } catch {
      setErrorMsg("No se pudo procesar la imagen seleccionada.");
    } finally {
      setProcessingImage(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanName = nombre.trim();
    const numericPrice = parseFloat(precio.replace(",", "."));
    const isNewCat = selectedCat === "__NEW__";
    const cleanNewCat = nuevaCategoria.trim();

    if (!cleanName) {
      setErrorMsg("Ingresa el nombre del plato.");
      return;
    }
    if (isNaN(numericPrice) || numericPrice <= 0) {
      setErrorMsg("Ingresa un precio válido mayor a S/ 0.00.");
      return;
    }
    if (isNewCat && !cleanNewCat) {
      setErrorMsg("Ingresa el nombre de la nueva categoría.");
      return;
    }

    setSubmitting(true);
    try {
      const created = await onAddProduct({
        nombre: cleanName,
        precio: numericPrice.toFixed(2),
        idCategoria: isNewCat ? undefined : selectedCat,
        nuevaCategoria: isNewCat ? cleanNewCat : undefined,
        descripcion: descripcion.trim() || undefined,
        imagen: imagen.trim() || undefined,
        disponible
      });
      onCreated(created);
    } catch {
      setErrorMsg("Ocurrió un error al guardar el plato.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form className="add-dish-panel" onSubmit={handleSubmit}>
      <div className="add-dish-panel-header">
        <div>
          <h4>🍽️ Agregar Nuevo Plato a la Carta</h4>
          <p>Se publicará inmediatamente en el menú para los clientes.</p>
        </div>
        <button type="button" className="btn-inline-cancel" onClick={onCancel}>
          ✕ Cerrar
        </button>
      </div>

      {errorMsg && <div className="alert alert-error">{errorMsg}</div>}

      <div className="add-dish-grid">
        <div className="input-group">
          <label htmlFor="new_dish_name">Nombre del plato *</label>
          <input
            id="new_dish_name"
            type="text"
            required
            placeholder="Ej. Arroz Chaufa Especial de Mariscos"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
          />
        </div>

        <div className="input-group">
          <label htmlFor="new_dish_price">Precio de venta (S/) *</label>
          <input
            id="new_dish_price"
            type="number"
            min="0.50"
            step="0.50"
            required
            placeholder="Ej. 26.00"
            value={precio}
            onChange={(e) => setPrecio(e.target.value)}
          />
        </div>

        <div className="input-group">
          <label htmlFor="new_dish_cat">Categoría *</label>
          <select
            id="new_dish_cat"
            value={selectedCat}
            onChange={(e) => setSelectedCat(e.target.value)}
          >
            {categories.map((cat) => (
              <option key={cat.idCategoria} value={cat.idCategoria}>
                {cat.nombre}
              </option>
            ))}
            <option value="__NEW__">➕ Crear nueva categoría...</option>
          </select>
        </div>

        {selectedCat === "__NEW__" && (
          <div className="input-group">
            <label htmlFor="new_dish_cat_name">Nombre de nueva categoría *</label>
            <input
              id="new_dish_cat_name"
              type="text"
              required
              placeholder="Ej. Entradas y Sopas"
              value={nuevaCategoria}
              onChange={(e) => setNuevaCategoria(e.target.value)}
            />
          </div>
        )}

        <div className="input-group add-dish-full">
          <label htmlFor="new_dish_desc">Descripción / Ingredientes</label>
          <input
            id="new_dish_desc"
            type="text"
            placeholder="Ej. Salteado al wok con langostinos, calamar, huevo y cebollita china."
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
          />
        </div>

        <div className="input-group">
          <label htmlFor="new_dish_file">Subir fotografía del plato (opcional)</label>
          <input
            id="new_dish_file"
            type="file"
            accept="image/*"
            onChange={handleImageFile}
          />
        </div>

        <div className="input-group">
          <label htmlFor="new_dish_url">O pegar URL de imagen</label>
          <input
            id="new_dish_url"
            type="text"
            placeholder="https://... o /images/dishes/..."
            value={imagen.startsWith("data:") ? "" : imagen}
            onChange={(e) => setImagen(e.target.value)}
          />
        </div>
      </div>

      {imagen && (
        <div className="add-dish-preview-row">
          <img src={imagen} alt={nombre || "Vista previa"} className="add-dish-preview-img" />
          <div className="add-dish-preview-meta">
            <strong>Vista previa de imagen</strong>
            <span>{imagen.startsWith("data:") ? "Fotografía subida desde equipo" : imagen}</span>
            <button
              type="button"
              className="remove-evidence-btn"
              onClick={() => setImagen("")}
            >
              ✕ Quitar imagen
            </button>
          </div>
        </div>
      )}

      <div className="add-dish-footer">
        <label className="add-dish-avail-check">
          <input
            type="checkbox"
            checked={disponible}
            onChange={(e) => setDisponible(e.target.checked)}
          />
          <span>Publicar como disponible inmediatamente</span>
        </label>

        <div className="add-dish-submit-actions">
          <button type="button" className="btn-inline-cancel" onClick={onCancel}>
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting || processingImage}
            className="btn-save-dish"
          >
            {processingImage
              ? "Procesando imagen..."
              : submitting
              ? "Guardando..."
              : "✅ Guardar y Publicar Plato"}
          </button>
        </div>
      </div>
    </form>
  );
};
