import { Router } from "express";
import { requireAuthentication } from "../middleware/rbac.middleware.js";
import {
  getConversations,
  getMessages,
  sendMessage,
  getConversationId,
} from "../controllers/chat.controller.js";

const router = Router();

router.use(requireAuthentication);

router.get("/conversations", getConversations);
router.get("/conversation-id/:userId", getConversationId);
router.get("/:conversationId", getMessages);
router.post("/send", sendMessage);

export default router;
