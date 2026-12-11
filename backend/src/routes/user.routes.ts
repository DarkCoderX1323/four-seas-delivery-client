
import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.middleware";
import {
  listUsers,
  listRidersController,
  getUserById,
  createUserController,
  updateUserController
} from "../controllers/user.controller";

const router = Router();

router.get(
  "/riders",
  requireAuth,
  requireRole("ADMINISTRADOR", "RECEPCION"),
  listRidersController
);
router.get("/", requireAuth, requireRole("ADMINISTRADOR"), listUsers);
router.get("/:id", requireAuth, requireRole("ADMINISTRADOR"), getUserById);
router.post("/", requireAuth, requireRole("ADMINISTRADOR"), createUserController);
router.patch("/:id", requireAuth, requireRole("ADMINISTRADOR"), updateUserController);

export default router;
