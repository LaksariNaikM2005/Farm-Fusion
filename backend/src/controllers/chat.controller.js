import mongoose from "mongoose";
import Conversation from "../models/conversation.model.js";
import Message from "../models/message.model.js";
import User from "../models/user.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";

async function findOrCreateConversation(userId1, userId2) {
  let conv = await Conversation.findOne({
    participants: { $all: [userId1, userId2], $size: 2 },
  });
  if (!conv) {
    conv = await Conversation.create({
      participants: [userId1, userId2],
    });
  }
  return conv;
}

// GET /api/v1/chat/conversations
export const getConversations = asyncHandler(async (req, res) => {
  const userId = (req.user._id || req.user.id).toString();

  const convDocs = await Conversation.find({ participants: req.user._id || req.user.id })
    .populate("participants", "fullName name profileImage role isAvailable")
    .populate("lastMessage")
    .sort({ lastMessageAt: -1, updatedAt: -1 })
    .lean();

  const conversations = await Promise.all(
    convDocs.map(async (c) => {
      const other = (c.participants || []).find((p) => p._id.toString() !== userId) || c.participants?.[0];
      const unreadCount = await Message.countDocuments({
        conversationId: c._id,
        senderId: { $ne: req.user._id || req.user.id },
        readBy: { $ne: req.user._id || req.user.id },
      });
      return {
        conversationId: c._id.toString(),
        lastMessage: c.lastMessage || { content: "Start a conversation", createdAt: c.createdAt },
        participant: other
          ? { ...other, name: other.name || other.fullName || "Participant" }
          : { name: "Participant", role: "EXPERT" },
        unreadCount,
      };
    })
  );

  res.json({ success: true, conversations });
});

// GET /api/v1/chat/:conversationId
export const getMessages = asyncHandler(async (req, res) => {
  const { conversationId } = req.params;
  const { page = 1, limit = 50 } = req.query;
  const userId = req.user._id || req.user.id;

  if (!mongoose.Types.ObjectId.isValid(conversationId)) {
    return res.json({ success: true, messages: [] });
  }

  const rawMessages = await Message.find({ conversationId })
    .sort({ createdAt: 1 })
    .skip((page - 1) * limit)
    .limit(Number(limit))
    .populate("senderId", "fullName name profileImage role")
    .lean();

  await Message.updateMany(
    { conversationId, readBy: { $ne: userId } },
    { $addToSet: { readBy: userId } }
  );

  const messages = rawMessages.map((m) => ({
    ...m,
    sender: m.senderId
      ? { ...m.senderId, name: m.senderId.name || m.senderId.fullName || "User" }
      : { _id: m.senderId, name: "User" },
  }));

  res.json({ success: true, messages });
});

// POST /api/v1/chat/send
export const sendMessage = asyncHandler(async (req, res) => {
  const { receiverId, content, conversationId: rawConvId } = req.body;
  const senderId = req.user._id || req.user.id;

  if (!content || !content.trim()) {
    const err = new Error("Message content is required");
    err.statusCode = 400;
    throw err;
  }

  let conv = null;
  if (rawConvId && mongoose.Types.ObjectId.isValid(rawConvId)) {
    conv = await Conversation.findById(rawConvId);
  }
  if (!conv && receiverId) {
    conv = await findOrCreateConversation(senderId, receiverId);
  }
  if (!conv) {
    const err = new Error("Valid conversationId or receiverId is required");
    err.statusCode = 400;
    throw err;
  }

  const message = await Message.create({
    conversationId: conv._id,
    senderId,
    content: content.trim(),
    readBy: [senderId],
  });

  conv.lastMessage = message._id;
  conv.lastMessageAt = new Date();
  await conv.save();

  const populated = await Message.findById(message._id)
    .populate("senderId", "fullName name profileImage role")
    .lean();

  const formatted = {
    ...populated,
    sender: populated.senderId
      ? { ...populated.senderId, name: populated.senderId.name || populated.senderId.fullName || "User" }
      : { _id: senderId, name: "User" },
  };

  res.status(201).json({ success: true, message: formatted });
});

// GET /api/v1/chat/conversation-id/:userId
export const getConversationId = asyncHandler(async (req, res) => {
  const senderId = req.user._id || req.user.id;
  const conv = await findOrCreateConversation(senderId, req.params.userId);
  res.json({ success: true, conversationId: conv._id.toString() });
});
