import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.middleware";
import {
  clientsAnalyticsController,
  getProfileController,
  loginController,
  pingSessionController,
  registerController,
  updateProfileController
} from "../controllers/auth.controller";

const router = Router();

router.post("/register", registerController);
router.post("/login", loginController);
router.get("/me", requireAuth, getProfileController);
router.patch("/profile", requireAuth, updateProfileController);
router.post("/ping", requireAuth, pingSessionController);
router.get(
  "/clients-analytics",
  requireAuth,
  requireRole("ADMINISTRADOR"),
  clientsAnalyticsController
);

export default router;
