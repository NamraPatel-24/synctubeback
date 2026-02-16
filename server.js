require("dotenv").config();
const express = require("express");
const http = require("http");
const mongoose = require("mongoose");
const cors = require("cors");
const { Server } = require("socket.io");

const app = express();

app.use(
  cors({
    origin: [
      "http://localhost:3000",
      "https://synctub.netlify.app"
    ],
    methods: ["GET", "POST", "PUT", "DELETE"],
    credentials: true
  })
);

app.use(express.json());

/* ========================
   MONGODB
======================== */
mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log("✅ MongoDB Connected"))
  .catch(err => console.log("Mongo Error:", err));

/* ========================
   AUTH ROUTES
======================== */
const authRoutes = require("./routes/auth");
app.use("/api/auth", authRoutes);

/* ========================
   ROOM MEMORY STORE
======================== */
const rooms = {}; // { roomId: { videoId } }

/* ========================
   SERVER
======================== */
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: [
      "http://localhost:3000",
      "https://synctub.netlify.app"
    ],
    methods: ["GET", "POST"],
    credentials: true
  }
});


io.on("connection", (socket) => {
  console.log("🟢 Connected:", socket.id);

  /* ========================
     JOIN ROOM
  ======================== */
  socket.on("join_room", ({ roomId, videoId }) => {
    socket.join(roomId);
    socket.roomId = roomId;

    // If room doesn't exist and host sends videoId → create room
    if (!rooms[roomId] && videoId) {
      rooms[roomId] = { videoId };
    }

    const clients = io.sockets.adapter.rooms.get(roomId);
    const count = clients ? clients.size : 1;

    io.to(roomId).emit("user_count", count);

    // Send videoId to everyone
    if (rooms[roomId]) {
      io.to(roomId).emit("room_data", rooms[roomId]);
    }

    if (count > 1) {
      io.to(roomId).emit("partner_joined");
    }
  });

  /* ========================
     VIDEO SYNC
  ======================== */
  socket.on("play_video", ({ roomId, currentTime }) => {
    socket.to(roomId).emit("play_video", { currentTime });
  });

  socket.on("pause_video", ({ roomId }) => {
    socket.to(roomId).emit("pause_video");
  });

  socket.on("seek_video", ({ roomId, currentTime }) => {
    socket.to(roomId).emit("seek_video", { currentTime });
  });

  socket.on("sync_time", ({ roomId, currentTime }) => {
    socket.to(roomId).emit("sync_time", { currentTime });
  });

  /* ========================
     CHAT
  ======================== */
  socket.on("send_message", ({ roomId, text }) => {
    io.to(roomId).emit("receive_message", {
      text,
      sender: socket.id,
      time: new Date()
    });
  });

  /* ========================
     EMOJI
  ======================== */
  socket.on("send_emoji", ({ roomId, emoji }) => {
    io.to(roomId).emit("receive_emoji", {
      emoji
    });
  });

  /* ========================
     DISCONNECT
  ======================== */
  socket.on("disconnect", () => {
    console.log("🔴 Disconnected:", socket.id);

    if (socket.roomId) {
      const clients = io.sockets.adapter.rooms.get(socket.roomId);
      const count = clients ? clients.size : 0;

      io.to(socket.roomId).emit("user_count", count);
      io.to(socket.roomId).emit("partner_left");

      // Delete room if empty
      if (count === 0) {
        delete rooms[socket.roomId];
      }
    }
  });
});

const PORT = process.env.PORT || 5000;

server.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
});
