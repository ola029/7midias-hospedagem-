
const express = require("express");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

const router = express.Router();

const uploadDir = "/tmp/7midias-private-uploads";

if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    cb(null, crypto.randomUUID() + ".zip");
  }
});

const upload = multer({
  storage,
  limits: {
    fileSize: 50 * 1024 * 1024,
    files: 1
  },
  fileFilter: (req, file, cb) => {
    if (path.extname(file.originalname).toLowerCase() !== ".zip") {
      return cb(new Error("Envie somente arquivos ZIP."));
    }
    cb(null, true);
  }
});

router.post("/api/upload", (req, res, next) => {
  if (!req.session || !req.session.user) {
    return res.status(401).json({
      error: "Faça login com Discord primeiro."
    });
  }

  next();
}, upload.single("arquivo"), (req, res) => {
  if (!req.file) {
    return res.status(400).json({
      error: "Nenhum arquivo enviado."
    });
  }

  res.json({
    success: true,
    message: "Arquivo recebido com sucesso!",
    filename: req.file.filename
  });
});

module.exports = router;

