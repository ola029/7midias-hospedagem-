
const express = require("express");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const unzipper = require("unzipper");

const router = express.Router();

const BASE_DIR = "/tmp/7midias-projects";
const MAX_UPLOAD = 250 * 1024 * 1024;
const MAX_EXTRACTED = 500 * 1024 * 1024;
const MAX_FILES = 3000;

fs.mkdirSync(BASE_DIR, { recursive: true });

const tempDir = "/tmp/7midias-uploads";
fs.mkdirSync(tempDir, { recursive: true });

const storage = multer.diskStorage({
  destination: tempDir,
  filename: (req, file, cb) => {
    cb(null, crypto.randomUUID() + ".zip");
  }
});

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_UPLOAD,
    files: 1
  },
  fileFilter: (req, file, cb) => {
    if (path.extname(file.originalname).toLowerCase() !== ".zip") {
      return cb(new Error("Envie somente arquivos ZIP."));
    }
    cb(null, true);
  }
});

function autenticar(req, res, next) {
  if (!req.session || !req.session.user) {
    return res.status(401).json({
      error: "Faça login com Discord primeiro."
    });
  }

  next();
}

function pastaUsuario(req) {
  const id = String(req.session.user.id);

  if (!/^\d+$/.test(id)) {
    throw new Error("ID de usuário inválido.");
  }

  const dir = path.join(BASE_DIR, id);
  fs.mkdirSync(dir, { recursive: true });

  return dir;
}

function caminhoSeguro(base, relativo) {
  if (typeof relativo !== "string" || relativo.includes("\0")) {
    throw new Error("Caminho inválido.");
  }

  const destino = path.resolve(base, relativo);
  const raiz = path.resolve(base);

  if (destino !== raiz && !destino.startsWith(raiz + path.sep)) {
    throw new Error("Caminho não permitido.");
  }

  return destino;
}

// Enviar e extrair ZIP
router.post("/api/upload", autenticar, upload.single("arquivo"), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "Nenhum ZIP enviado." });
  }

  const zipPath = req.file.path;
  const projectId = crypto.randomUUID();

  try {
    const usuarioDir = pastaUsuario(req);
    const projetoDir = caminhoSeguro(usuarioDir, projectId);

    fs.mkdirSync(projetoDir, { recursive: true });

    let total = 0;
    let quantidade = 0;

    const directory = await unzipper.Open.file(zipPath);

    for (const entry of directory.files) {
      if (entry.type !== "File" && entry.type !== "Directory") {
        throw new Error("O ZIP contém um tipo de arquivo não permitido.");
      }

      const nome = entry.path.replace(/\\/g, "/");

      if (
        nome.startsWith("/") ||
        /^[a-zA-Z]:/.test(nome) ||
        nome.split("/").some(parte => parte === "..")
      ) {
        throw new Error("O ZIP contém um caminho inválido.");
      }

      const destino = caminhoSeguro(projetoDir, nome);

      if (entry.type === "Directory") {
        fs.mkdirSync(destino, { recursive: true });
        continue;
      }

      quantidade++;
      total += entry.uncompressedSize || 0;

      if (quantidade > MAX_FILES || total > MAX_EXTRACTED) {
        throw new Error("O ZIP ultrapassa os limites de extração.");
      }

      fs.mkdirSync(path.dirname(destino), { recursive: true });

      await new Promise((resolve, reject) => {
        entry.stream()
          .pipe(fs.createWriteStream(destino, { flags: "wx" }))
          .on("finish", resolve)
          .on("error", reject);
      });
    }

    fs.unlinkSync(zipPath);

    res.json({
      success: true,
      message: "Projeto enviado e extraído!",
      projectId
    });

  } catch (error) {
    fs.rmSync(path.join(pastaUsuario(req), projectId), {
      recursive: true,
      force: true
    });

    if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);

    res.status(400).json({
      error: error.message || "Erro ao extrair ZIP."
    });
  }
});

// Listar arquivos e pastas
router.get("/api/files", autenticar, (req, res) => {
  try {
    const projeto = req.query.project;
    const pasta = req.query.path || "";

    if (typeof projeto !== "string" || !/^[a-f0-9-]{36}$/i.test(projeto)) {
      return res.status(400).json({ error: "Projeto inválido." });
    }

    const raiz = caminhoSeguro(pastaUsuario(req), projeto);
    const dir = caminhoSeguro(raiz, pasta);

    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
      return res.status(404).json({ error: "Pasta não encontrada." });
    }

    const files = fs.readdirSync(dir, { withFileTypes: true })
      .map(item => ({
        name: item.name,
        type: item.isDirectory() ? "folder" : "file"
      }));

    res.json({ success: true, files });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// Ler arquivo
router.get("/api/files/read", autenticar, (req, res) => {
  try {
    const raiz = caminhoSeguro(pastaUsuario(req), req.query.project);
    const arquivo = caminhoSeguro(raiz, req.query.path);

    if (!fs.existsSync(arquivo) || !fs.lstatSync(arquivo).isFile()) {
      return res.status(404).json({ error: "Arquivo não encontrado." });
    }

    if (fs.statSync(arquivo).size > 1024 * 1024) {
      return res.status(413).json({ error: "Arquivo muito grande para edição." });
    }

    res.json({
      success: true,
      content: fs.readFileSync(arquivo, "utf8")
    });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// Salvar arquivo
router.post("/api/files/save", autenticar, express.json({ limit: "1mb" }), (req, res) => {
  try {
    const raiz = caminhoSeguro(pastaUsuario(req), req.body.project);
    const arquivo = caminhoSeguro(raiz, req.body.path);

    if (fs.existsSync(arquivo) && !fs.lstatSync(arquivo).isFile()) {
      return res.status(400).json({ error: "Destino inválido." });
    }

    fs.mkdirSync(path.dirname(arquivo), { recursive: true });
    fs.writeFileSync(arquivo, String(req.body.content ?? ""), "utf8");

    res.json({ success: true, message: "Arquivo salvo!" });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// Criar pasta
router.post("/api/files/mkdir", autenticar, express.json(), (req, res) => {
  try {
    const raiz = caminhoSeguro(pastaUsuario(req), req.body.project);
    const dir = caminhoSeguro(raiz, req.body.path);

    fs.mkdirSync(dir);
    res.json({ success: true });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// Excluir arquivo ou pasta
router.delete("/api/files/delete", autenticar, express.json(), (req, res) => {
  try {
    const raiz = caminhoSeguro(pastaUsuario(req), req.body.project);
    const destino = caminhoSeguro(raiz, req.body.path);

    if (destino === raiz) {
      return res.status(400).json({ error: "Operação não permitida." });
    }

    fs.rmSync(destino, { recursive: true, force: false });
    res.json({ success: true });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

module.exports = router;
