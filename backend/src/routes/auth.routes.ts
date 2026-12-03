import { Router } from "express";
import { requireAuth } from "../middleware/auth.middleware";
import {
  getProfileController,
  loginController,
  registerController,
  updateProfileController
} from "../controllers/auth.controller";

const router = Router();

router.post("/register", registerController);
router.post("/login", loginController);
router.get("/me", requireAuth, getProfileController);
router.patch("/profile", requireAuth, updateProfileController);

export default router;
