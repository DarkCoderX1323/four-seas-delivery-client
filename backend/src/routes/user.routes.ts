
import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.middleware";
import {
  listUsers,
  getUserById,
  createUserController
} from "../controllers/user.controller";

const router = Router();

router.get("/", requireAuth, requireRole("ADMINISTRADOR"), listUsers);
router.get("/:id", requireAuth, requireRole("ADMINISTRADOR"), getUserById);
router.post("/", requireAuth, requireRole("ADMINISTRADOR"), createUserController);

export default router;
