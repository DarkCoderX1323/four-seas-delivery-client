import pool from "../config/database";

export interface ProductFilters {
  categoryId?: number;
  includeUnavailable?: boolean;
}

export interface Product {
  idProducto: string;
  idCategoria: string;
  categoria: string;
  nombre: string;
  precio: string;
  disponible: boolean;
  descripcion?: string;
  imagen?: string;
}

export interface CreateProductDbData {
  nombre: string;
  precio: number;
  idCategoria?: number;
  nuevaCategoria?: string;
  descripcion?: string;
  imagen?: string;
  disponible?: boolean;
}

export interface UpdateProductDbData {
  nombre?: string;
  precio?: number;
  idCategoria?: number;
  descripcion?: string;
  imagen?: string;
  disponible?: boolean;
}

export const findAllProducts = async (
  filters: ProductFilters
): Promise<Product[]> => {
  const query = `
    SELECT
      p.id_producto AS "idProducto",
      p.id_categoria AS "idCategoria",
      c.nombre AS categoria,
      p.nombre,
      p.precio::text AS precio,
      p.disponible,
      p.descripcion,
      p.imagen
    FROM producto p
    INNER JOIN categoria c
      ON c.id_categoria = p.id_categoria
    WHERE ($2::BOOLEAN = TRUE OR p.disponible = TRUE)
      AND ($1::BIGINT IS NULL OR p.id_categoria = $1)
    ORDER BY c.nombre, p.nombre;
  `;

  const result = await pool.query<Product>(query, [
    filters.categoryId ?? null,
    filters.includeUnavailable ?? false
  ]);

  return result.rows;
};

export const createProductInDb = async (
  data: CreateProductDbData
): Promise<Product> => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    let categoryId = data.idCategoria;
    if (!categoryId && data.nuevaCategoria) {
      const catRes = await client.query<{ id_categoria: string }>(
        `
        INSERT INTO public.categoria (nombre)
        VALUES ($1)
        ON CONFLICT (nombre) DO UPDATE SET nombre = EXCLUDED.nombre
        RETURNING id_categoria;
        `,
        [data.nuevaCategoria.trim()]
      );
      categoryId = Number(catRes.rows[0].id_categoria);
    }

    if (!categoryId) {
      throw new Error("Debes indicar una categoría válida");
    }

    const insertRes = await client.query<{ id_producto: string }>(
      `
      INSERT INTO public.producto (
        id_categoria,
        nombre,
        precio,
        disponible,
        descripcion,
        imagen
      )
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING id_producto;
      `,
      [
        categoryId,
        data.nombre,
        data.precio,
        data.disponible !== false,
        data.descripcion || null,
        data.imagen || null
      ]
    );

    const newId = Number(insertRes.rows[0].id_producto);
    const createdRes = await client.query<Product>(
      `
      SELECT
        p.id_producto AS "idProducto",
        p.id_categoria AS "idCategoria",
        c.nombre AS categoria,
        p.nombre,
        p.precio::text AS precio,
        p.disponible,
        p.descripcion,
        p.imagen
      FROM public.producto p
      INNER JOIN public.categoria c ON c.id_categoria = p.id_categoria
      WHERE p.id_producto = $1;
      `,
      [newId]
    );

    await client.query("COMMIT");
    return createdRes.rows[0];
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

export const updateProductInDb = async (
  idProducto: number,
  data: UpdateProductDbData
): Promise<Product | null> => {
  const result = await pool.query<Product>(
    `
    UPDATE public.producto p
    SET
      nombre = COALESCE($2, p.nombre),
      precio = COALESCE($3, p.precio),
      id_categoria = COALESCE($4, p.id_categoria),
      descripcion = COALESCE($5, p.descripcion),
      imagen = COALESCE($6, p.imagen),
      disponible = COALESCE($7, p.disponible)
    FROM public.categoria c
    WHERE p.id_producto = $1
      AND c.id_categoria = COALESCE($4, p.id_categoria)
    RETURNING
      p.id_producto AS "idProducto",
      p.id_categoria AS "idCategoria",
      c.nombre AS categoria,
      p.nombre,
      p.precio::text AS precio,
      p.disponible,
      p.descripcion,
      p.imagen;
    `,
    [
      idProducto,
      data.nombre ?? null,
      data.precio ?? null,
      data.idCategoria ?? null,
      data.descripcion ?? null,
      data.imagen ?? null,
      data.disponible ?? null
    ]
  );

  return result.rows[0] ?? null;
};
