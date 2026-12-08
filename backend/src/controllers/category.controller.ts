
import { Request, Response } from "express";
import { getCachedValue, setCachedValue } from "../config/cache";
import { getCategories } from "../services/category.service";

const CATEGORIES_CACHE_KEY = "catalog:categories";
const CATALOG_CACHE_TTL_MS = 45_000;

export const listCategories = async (
  _req: Request,
  res: Response
): Promise<void> => {
  try {
    const cached = getCachedValue<Awaited<ReturnType<typeof getCategories>>>(CATEGORIES_CACHE_KEY);
    const categories = cached ?? (await getCategories());
    if (!cached) {
      setCachedValue(CATEGORIES_CACHE_KEY, categories, CATALOG_CACHE_TTL_MS);
    }

    res.setHeader("Cache-Control", "public, max-age=30");
    res.status(200).json({
      status: "success",
      total: categories.length,
      data: categories
    });
  } catch (error) {
    console.error("Error listing categories:", error);

    res.status(500).json({
      status: "error",
      message: "Unable to retrieve categories"
    });
  }
};
