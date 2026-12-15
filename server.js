const express = require("express");
const session = require("express-session");
require("dotenv").config();

const app = express();

app.use(express.json());
app.use(express.static(__dirname));

app.use(session({
  secret: process.env.SESSION_SECRET || "trocar-esta-chave",
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax"
  }
}));

app.get("/api/status", (req, res) => {
  res.json({
    online: true,
    name: "7MIDIAS HOST",
    message: "Servidor funcionando!"
  });
});

app.get("/", (req, res) => {
  res.sendFile(__dirname + "/index.html");
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`7MIDIAS HOST rodando na porta ${PORT}`);
});
