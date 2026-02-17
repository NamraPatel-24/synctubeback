require("dotenv").config();
const express = require("express");
const http = require("http");
const cors = require("cors");
const { Server } = require("socket.io");

const app = express();

/* ========================
   CORS
======================== */
app.use(
  cors({
    origin: [
      "http://localhost:3000",
      "https://synctub.netlify.app"
    ],
    methods: ["GET", "POST"],
  })
);

app.use(express.json());

app.get("/", (req, res) => {
  res.send("🚀 SyncTub Backend Running");
});

/* ========================
   ROOM MEMORY STORE
======================== */
const rooms = {};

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
  }
});

/* ========================
   SOCKET LOGIC
======================== */
io.on("connection", (socket) => {
  console.log("🟢 Connected:", socket.id);

  /* ================= JOIN ROOM ================= */
  socket.on("join_room", (data = {}) => {
    const { roomId, videoId } = data;
    if (!roomId) return;

    socket.join(roomId);
    socket.roomId = roomId;

    if (!rooms[roomId]) {
      rooms[roomId] = {
        videoId: videoId || null,
        queue: videoId ? [videoId] : [],
        currentTime: 0,
        isPlaying: false
      };
    }

    const room = rooms[roomId];

    const clients = io.sockets.adapter.rooms.get(roomId);
    const count = clients ? clients.size : 1;

    io.to(roomId).emit("user_count", count);

    socket.emit("room_data", {
      videoId: room.videoId,
      queue: room.queue,
      currentTime: room.currentTime,
      isPlaying: room.isPlaying
    });
  });

  /* ================= REQUEST SYNC ================= */
  socket.on("request_sync", (data = {}) => {
    const { roomId } = data;
    const room = rooms[roomId];
    if (!room) return;

    socket.emit("sync_time", {
      currentTime: room.currentTime
    });

    socket.emit(room.isPlaying ? "play_video" : "pause_video", {
      currentTime: room.currentTime
    });
  });

  /* ================= PLAY ================= */
  socket.on("play_video", (data = {}) => {
    const { roomId, currentTime } = data;
    const room = rooms[roomId];
    if (!room) return;

    room.currentTime = currentTime ?? 0;
    room.isPlaying = true;

    socket.to(roomId).emit("play_video", {
      currentTime: room.currentTime
    });
  });

  /* ================= PAUSE ================= */
  socket.on("pause_video", (data = {}) => {
    const { roomId, currentTime } = data;
    const room = rooms[roomId];
    if (!room) return;

    room.currentTime = currentTime ?? 0;
    room.isPlaying = false;

    socket.to(roomId).emit("pause_video", {
      currentTime: room.currentTime
    });
  });

  /* ================= SEEK ================= */
  socket.on("seek_video", (data = {}) => {
    const { roomId, currentTime } = data;
    const room = rooms[roomId];
    if (!room) return;

    room.currentTime = currentTime ?? 0;

    socket.to(roomId).emit("seek_video", {
      currentTime: room.currentTime
    });
  });

  /* ================= SYNC TIME ================= */
  socket.on("sync_time", (data = {}) => {
    const { roomId, currentTime } = data;
    const room = rooms[roomId];
    if (!room) return;

    room.currentTime = currentTime ?? 0;

    socket.to(roomId).emit("sync_time", {
      currentTime: room.currentTime
    });
  });

  /* ================= VIDEO ENDED ================= */
  socket.on("video_ended", (data = {}) => {
    const { roomId } = data;
    const room = rooms[roomId];
    if (!room) return;

    if (room.queue.length > 1) {
      room.queue.shift();
      room.videoId = room.queue[0];
      room.currentTime = 0;
      room.isPlaying = false;

      io.to(roomId).emit("change_video", {
        videoId: room.videoId
      });

      io.to(roomId).emit("queue_updated", room.queue);
    }
  });

  /* ================= ADD TO QUEUE ================= */
  socket.on("add_to_queue", (data = {}) => {
    const { roomId, videoId } = data;
    const room = rooms[roomId];
    if (!room || !videoId) return;

    room.queue.push(videoId);

    io.to(roomId).emit("queue_updated", room.queue);
  });

  /* ================= CHAT ================= */
  socket.on("send_message", (data = {}) => {
    const { roomId, text } = data;
    if (!roomId || !text) return;

    io.to(roomId).emit("receive_message", {
      text,
      sender: socket.id,
      time: new Date()
    });
  });

  /* ================= EMOJI ================= */
  socket.on("send_emoji", (data = {}) => {
    const { roomId, emoji } = data;
    if (!roomId || !emoji) return;

    io.to(roomId).emit("receive_emoji", { emoji });
  });

  /* ================= DISCONNECT ================= */
  socket.on("disconnect", () => {
    console.log("🔴 Disconnected:", socket.id);

    const roomId = socket.roomId;
    if (!roomId) return;

    const clients = io.sockets.adapter.rooms.get(roomId);
    const count = clients ? clients.size : 0;

    io.to(roomId).emit("user_count", count);

    if (count === 0) {
      delete rooms[roomId];
      console.log("🗑 Room deleted:", roomId);
    }
  });
});

/* ========================
   START SERVER
======================== */
const PORT = process.env.PORT || 5000;

server.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
});
