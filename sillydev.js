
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

  const texto = await response.text();
  let data = {};

  try {
    data = texto ? JSON.parse(texto) : {};
  } catch {
    data = { message: texto };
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

// Consultar status, CPU e memória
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
    res.status(502).json({
      success: false,
      error: error.message
    });
  }
});

// Iniciar, parar ou reiniciar
router.post("/api/host/power", verificarDono, async (req, res) => {
  try {
    const { action } = req.body;

    if (!["start", "stop", "restart"].includes(action)) {
      return res.status(400).json({
        error: "Ação inválida."
      });
    }

    await apiSillyDev(
      `/servers/${servidor()}/power`,
      {
        method: "POST",
        body: JSON.stringify({ signal: action })
      }
    );

    res.json({
      success: true,
      message: "Comando enviado: " + action
    });
  } catch (error) {
    res.status(502).json({
      success: false,
      error: error.message
    });
  }
});

module.exports = router;
      
