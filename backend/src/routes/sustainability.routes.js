import { Router } from "express";
import { requireAuthentication } from "../middleware/rbac.middleware.js";
import { getSustainabilityScore } from "../controllers/sustainability.controller.js";

const router = Router();

router.get("/score", requireAuthentication, getSustainabilityScore);

export default router;
