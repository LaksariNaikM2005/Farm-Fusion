import { Server } from "socket.io";
import jwt from "jsonwebtoken";
import User from "./models/user.model.js";
import Conversation from "./models/conversation.model.js";
import Message from "./models/message.model.js";
import Appointment from "./models/appointment.model.js";
import { env } from "./config/env.js";

let ioInstance = null;

/**
 * Initialize Socket.IO Server with strict JWT handshake and room isolation
 */
export function initSocketServer(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => callback(null, true),
      methods: ["GET", "POST"],
      credentials: true,
    },
    pingTimeout: 60000,
  });

  ioInstance = io;

  // 1. Strict JWT Authentication Middleware for Handshake
  io.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        socket.handshake.headers?.authorization?.replace(/^Bearer\s+/i, "");

      if (!token) {
        return next(new Error("Authentication token required for Socket connection"));
      }

      const decoded = jwt.verify(token, env.jwtSecret);
      const userId = decoded.sub || decoded.id || decoded.userId;
      const user = await User.findById(userId).select("_id fullName email role isActive").lean();

      if (!user || !user.isActive) {
        return next(new Error("User account not found or suspended"));
      }

      // Attach authenticated user to socket
      socket.user = user;
      next();
    } catch (err) {
      console.warn(`[SOCKET_AUTH_FAILED] ${err.message}`);
      return next(new Error("Unauthorized: " + err.message));
    }
  });

  // 2. Connection Lifecycle & Event Routing
  io.on("connection", (socket) => {
    const userId = socket.user._id.toString();
    console.info(`[SOCKET_CONNECTED] User ${socket.user.fullName} (${userId}) connected [${socket.id}]`);

    // Registration event for notifications
    socket.on("register", (regId) => {
      const target = (regId || userId).toString();
      socket.join(target);
      console.info(`[SOCKET_REGISTERED] User registered to room ${target}`);
    });

    // Room join for calls / video
    socket.on("join_room", (roomName) => {
      if (roomName) {
        socket.join(roomName);
        console.info(`[SOCKET_ROOM_JOIN] User ${userId} joined room ${roomName}`);
      }
    });

    // A. Join Consultation Chat Conversation Room
    socket.on("join_conversation", async ({ conversationId }, callback) => {
      try {
        if (!conversationId) {
          if (callback) callback({ success: false, error: "conversationId is required" });
          return;
        }

        const conversation = await Conversation.findById(conversationId).lean();
        if (!conversation) {
          if (callback) callback({ success: false, error: "Conversation not found" });
          return;
        }

        const isParticipant = conversation.participants.some((p) => p.toString() === userId);
        const isAdmin = ["BUILDER_ADMIN", "CLIENT_ADMIN"].includes(socket.user.role);

        if (!isParticipant && !isAdmin) {
          if (callback) callback({ success: false, error: "Access denied to conversation room" });
          return;
        }

        socket.join(conversationId);
        console.info(`[SOCKET_ROOM_JOIN] User ${userId} joined conversation room ${conversationId}`);

        if (callback) callback({ success: true, conversationId });
      } catch (err) {
        if (callback) callback({ success: false, error: err.message });
      }
    });

    // B. Real-Time Chat Message Dispatch & MongoDB Persistence
    socket.on("send_message", async ({ conversationId, content, attachments }, callback) => {
      try {
        if (!conversationId || !content || !content.trim()) {
          if (callback) callback({ success: false, error: "conversationId and content are required" });
          return;
        }

        const conversation = await Conversation.findById(conversationId);
        if (!conversation) {
          if (callback) callback({ success: false, error: "Conversation not found" });
          return;
        }

        const isParticipant = conversation.participants.some((p) => p.toString() === userId);
        if (!isParticipant) {
          if (callback) callback({ success: false, error: "You are not a participant in this conversation" });
          return;
        }

        // Persist message to database
        const message = await Message.create({
          conversationId,
          senderId: socket.user._id,
          content: content.trim(),
          attachments: Array.isArray(attachments) ? attachments : [],
          readBy: [socket.user._id],
        });

        // Update conversation metadata
        conversation.lastMessage = message._id;
        conversation.lastMessageAt = new Date();
        await conversation.save();

        const populated = await Message.findById(message._id)
          .populate("senderId", "fullName name email role profileImage")
          .lean();

        const formattedMsg = {
          ...populated,
          sender: populated.senderId
            ? { ...populated.senderId, name: populated.senderId.name || populated.senderId.fullName || "User" }
            : { _id: socket.user._id, name: socket.user.fullName || "User" },
        };

        // Broadcast to all participants in the conversation room
        io.to(conversationId).emit("new_message", formattedMsg);
        io.to(conversationId).emit("receive_message", formattedMsg);

        if (callback) callback({ success: true, message: formattedMsg });
      } catch (err) {
        if (callback) callback({ success: false, error: err.message });
      }
    });

    // C. Join Appointment Meeting Room (WebRTC Signaling)
    socket.on("join_appointment_room", async ({ appointmentId }, callback) => {
      try {
        if (!appointmentId) {
          if (callback) callback({ success: false, error: "appointmentId is required" });
          return;
        }

        const appointment = await Appointment.findById(appointmentId).lean();
        if (!appointment) {
          if (callback) callback({ success: false, error: "Appointment not found" });
          return;
        }

        const isFarmer = appointment.farmerId.toString() === userId;
        const isExpert = appointment.expertId.toString() === userId;
        const isAdmin = ["BUILDER_ADMIN", "CLIENT_ADMIN"].includes(socket.user.role);

        if (!isFarmer && !isExpert && !isAdmin) {
          if (callback) callback({ success: false, error: "Unauthorized: You are not scheduled for this appointment" });
          return;
        }

        const roomId = appointment.meetingRoomId;
        socket.join(roomId);
        console.info(`[WEBRTC_ROOM_JOIN] User ${userId} joined WebRTC room ${roomId}`);

        // Notify other peer in the room
        socket.to(roomId).emit("peer_joined", {
          userId,
          fullName: socket.user.fullName,
          role: socket.user.role,
        });

        if (callback) callback({ success: true, roomId, meetingRoomId: roomId });
      } catch (err) {
        if (callback) callback({ success: false, error: err.message });
      }
    });

    // D. WebRTC Signaling Relays (Offer, Answer, ICE Candidates)
    socket.on("webrtc_offer", (payload) => {
      const { roomId, sdp, to, offer } = payload || {};
      if (to) {
        io.to(to.toString()).emit("webrtc_offer", { from: userId, offer });
      } else if (roomId) {
        socket.to(roomId).emit("webrtc_offer", {
          senderId: userId,
          fullName: socket.user.fullName,
          sdp,
          offer,
        });
      }
    });

    socket.on("webrtc_answer", (payload) => {
      const { roomId, sdp, to, answer } = payload || {};
      if (to) {
        io.to(to.toString()).emit("webrtc_answer", { from: userId, answer });
      } else if (roomId) {
        socket.to(roomId).emit("webrtc_answer", {
          senderId: userId,
          fullName: socket.user.fullName,
          sdp,
          answer,
        });
      }
    });

    socket.on("webrtc_ice", (payload) => {
      const { roomId, candidate, to } = payload || {};
      if (to) {
        io.to(to.toString()).emit("webrtc_ice", { from: userId, candidate });
      } else if (roomId) {
        socket.to(roomId).emit("webrtc_ice", {
          senderId: userId,
          candidate,
        });
      }
    });

    // E. Disconnect Handler
    socket.on("disconnect", () => {
      console.info(`[SOCKET_DISCONNECTED] User ${socket.user?.fullName} disconnected [${socket.id}]`);
    });
  });

  return io;
}

/**
 * Access the active Socket.IO server instance
 */
export function getSocketIO() {
  return ioInstance;
}
