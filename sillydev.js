
const express = require("express");
const router = express.Router();

const API = "https://sillydev.co.uk/panel/api/client";

function verificarDono(req, res, next) {
  if (!req.session?.user) {
    return res.status(401).json({ error: "Faça login primeiro." });
  }

  if (req.session.user.id !== process.env.HOST_OWNER_ID) {
    return res.status(403).json({ error: "Acesso não autorizado." });
  }

  next();
}

async function apiSillyDev(endpoint, options = {}) {
  if (!process.env.SILLYDEV_API_KEY) {
    throw new Error("Chave da API não configurada.");
  }

  const response = await fetch(`${API}${endpoint}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${process.env.SILLYDEV_API_KEY}`,
      Accept: "application/json",
      "Content-Type": "application/json",
      ...options.headers
    },
    signal: AbortSignal.timeout(15000)
  });

  const text = await response.text();
  let data = {};

  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { message: text };
  }

  if (!response.ok) {
    throw new Error(
      data.errors?.[0]?.detail ||
      data.message ||
      `Erro da API: ${response.status}`
    );
  }

  return data;
}

function servidor() {
  const id = process.env.SILLYDEV_SERVER_ID;

  if (!id || !/^[a-zA-Z0-9]{8}$/.test(id)) {
    throw new Error("ID do servidor inválido.");
  }

  return id;
}

// STATUS
router.get("/api/host/status", verificarDono, async (req, res) => {
  try {
    const data = await apiSillyDev(
      `/servers/${servidor()}/resources`
    );

    res.json({
      success: true,
      server: data.attributes
    });
  } catch (error) {
    res.status(502).json({ error: error.message });
  }
});

// LIGAR / DESLIGAR / REINICIAR
router.post("/api/host/power", verificarDono, async (req, res) => {
  try {
    const { action } = req.body;

    if (!["start", "stop", "restart"].includes(action)) {
      return res.status(400).json({ error: "Ação inválida." });
    }

    await apiSillyDev(`/servers/${servidor()}/power`, {
      method: "POST",
      body: JSON.stringify({ signal: action })
    });

    res.json({
      success: true,
      message: "Comando enviado: " + action
    });
  } catch (error) {
    res.status(502).json({ error: error.message });
  }
});

// LISTAR ARQUIVOS NA SILLY
router.get("/api/host/files", verificarDono, async (req, res) => {
  try {
    const directory = encodeURIComponent(req.query.directory || "/");

    const data = await apiSillyDev(
      `/servers/${servidor()}/files/list?directory=${directory}`
    );

    res.json({ success: true, files: data.data || [] });
  } catch (error) {
    res.status(502).json({ error: error.message });
  }
});

// CONSOLE: mantém a rota protegida e informa a limitação
router.get("/api/host/console", verificarDono, async (req, res) => {
  res.status(501).json({
    error: "O console precisa da conexão WebSocket da hospedagem."
  });
});

module.exports = router;
