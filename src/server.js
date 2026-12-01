import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { getConfig } from './config.js';
import { Storage } from './storage.js';
import { WhatsAppClient } from './whatsapp.js';
import { ChatbotEngine } from './chatbot.js';
import { parseSaleWebhook } from './salesParsers.js';
import { FulfillmentService } from './fulfillment.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function timingSafeEquals(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function createApp({ config = getConfig(), fetchImpl } = {}) {
  const app = express();
  const storage = new Storage(config.dataDir);
  const whatsapp = new WhatsAppClient(config, fetchImpl, storage);
  const chatbot = new ChatbotEngine({ config, storage, whatsapp });
  const fulfillment = new FulfillmentService({ config, storage, whatsapp });

  // Preserva o rawBody para validar assinatura X-Hub-Signature-256 da Meta
  app.use(
    express.json({
      limit: '2mb',
      verify: (req, _res, buf) => {
        req.rawBody = buf;
      },
    })
  );

  // Healthcheck
  app.get('/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'whatsapp-sales-bot',
      dryRun: config.dryRun,
      sendMode: config.sendMode,
      metaConfigured: Boolean(config.meta.phoneNumberId && config.meta.accessToken),
      timestamp: new Date().toISOString(),
    });
  });

  // ======================================================
  // 1. WEBHOOK DA META (WHATSAPP CLOUD API + CHATBOT)
  // ======================================================
  app.get('/webhook/whatsapp', (req, res) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    if (mode === 'subscribe' && timingSafeEquals(token, config.meta.verifyToken)) {
      return res.status(200).send(challenge);
    }
    return res.sendStatus(403);
  });

  app.post('/webhook/whatsapp', async (req, res) => {
    const signature = req.get('x-hub-signature-256');
    if (!whatsapp.verifySignature(req.rawBody, signature)) {
      return res.status(401).json({ error: 'Invalid Meta signature' });
    }

    try {
      const actions = await chatbot.handleWebhookPayload(req.body);
      return res.status(200).json({ ok: true, actions });
    } catch (err) {
      console.error('Erro ao processar webhook do WhatsApp:', err);
      // Retorna 200 para evitar loop de retries infinitos da Meta em erros de lógica
      return res.status(200).json({ ok: false, error: err.message });
    }
  });

  // ======================================================
  // 2. WEBHOOK DA PLATAFORMA DE VENDAS
  // ======================================================
  function verifySalesSecret(req) {
    if (!config.salesWebhookSecret) return true;
    const provided =
      req.get('x-webhook-secret') ||
      req.get('x-hotmart-hottok') ||
      req.get('x-kiwify-signature') ||
      req.query.token ||
      req.body?.hottok ||
      req.body?.token ||
      '';
    return timingSafeEquals(provided, config.salesWebhookSecret);
  }

  async function handleSaleWebhook(req, res) {
    if (!verifySalesSecret(req)) {
      return res.status(401).json({ error: 'Token/segredo de webhook inválido' });
    }

    const provider = req.params.provider || 'generic';
    const parsed = parseSaleWebhook(provider, req.body);
    const result = await fulfillment.deliverOrder(parsed);

    const statusCode = result.status === 'failed' ? 502 : 200;
    return res.status(statusCode).json(result);
  }

  app.post('/webhook/sales', handleSaleWebhook);
  app.post('/webhook/sales/:provider', handleSaleWebhook);

  // ======================================================
  // 3. PAINEL ADMINISTRATIVO E API DE GERENCIAMENTO
  // ======================================================
  function requireAdmin(req, res, next) {
    const token =
      req.get('x-admin-token') ||
      (req.get('authorization') || '').replace(/^Bearer\s+/i, '') ||
      req.query.token ||
      '';
    if (!timingSafeEquals(token, config.adminToken)) {
      return res.status(401).json({ error: 'Não autorizado. Informe X-Admin-Token válido.' });
    }
    return next();
  }

  app.get('/admin', (_req, res) => {
    res.sendFile(path.join(__dirname, '../public/admin.html'));
  });

  app.get('/manifest.json', (_req, res) => {
    res.sendFile(path.join(__dirname, '../public/manifest.json'));
  });

  app.get('/sw.js', (_req, res) => {
    res.sendFile(path.join(__dirname, '../public/sw.js'));
  });

  app.get('/manual', (_req, res) => {
    res.sendFile(path.join(__dirname, '../public/manual-cliente.html'));
  });

  app.post('/api/admin/login', (req, res) => {
    const { username, password, token } = req.body || {};
    if (token && timingSafeEquals(token, config.adminToken)) {
      return res.json({ ok: true, token: config.adminToken });
    }
    if (
      username &&
      password &&
      timingSafeEquals(username, config.adminUser) &&
      timingSafeEquals(password, config.adminPass)
    ) {
      return res.json({ ok: true, token: config.adminToken });
    }
    return res.status(401).json({ error: 'Usuário ou senha inválidos.' });
  });

  app.post('/api/admin/settings', requireAdmin, (req, res) => {
    const {
      storeName,
      ownerWhatsappNumber,
      adminUser,
      adminPass,
      salesWebhookSecret,
      metaPhoneNumberId,
      metaAccessToken,
      metaTemplateName,
    } = req.body || {};
    if (storeName) config.storeName = String(storeName).trim();
    if (ownerWhatsappNumber !== undefined) {
      config.ownerWhatsappNumber = String(ownerWhatsappNumber).trim();
    }
    if (adminUser) config.adminUser = String(adminUser).trim();
    if (adminPass) config.adminPass = String(adminPass).trim();
    if (salesWebhookSecret) config.salesWebhookSecret = String(salesWebhookSecret).trim();
    if (metaPhoneNumberId) config.meta.phoneNumberId = String(metaPhoneNumberId).trim();
    if (metaAccessToken) config.meta.accessToken = String(metaAccessToken).trim();
    if (metaTemplateName) config.meta.templateName = String(metaTemplateName).trim();
    res.json({
      ok: true,
      storeName: config.storeName,
      ownerWhatsappNumber: config.ownerWhatsappNumber,
      adminUser: config.adminUser,
    });
  });

  app.get('/api/admin/overview', requireAdmin, (_req, res) => {
    res.json({
      storeName: config.storeName,
      ownerWhatsappNumber: config.ownerWhatsappNumber,
      adminUser: config.adminUser,
      salesWebhookSecret: config.salesWebhookSecret,
      metaPhoneNumberId: config.meta.phoneNumberId,
      metaTemplateName: config.meta.templateName,
      dryRun: config.dryRun,
      sendMode: config.sendMode,
      metaConfigured: Boolean(config.meta.phoneNumberId && config.meta.accessToken),
      products: storage.listProducts(),
      orders: storage.listOrders(100),
      tickets: storage.listTickets(50),
    });
  });

  app.post('/api/admin/products', requireAdmin, (req, res) => {
    try {
      const saved = storage.upsertProduct(req.body || {});
      res.json({ ok: true, product: saved });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete('/api/admin/products/:id', requireAdmin, (req, res) => {
    const deleted = storage.deleteProduct(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Produto não encontrado' });
    return res.json({ ok: true });
  });

  app.post('/api/admin/orders/:orderId/resend', requireAdmin, async (req, res) => {
    const order = storage.findOrderById(req.params.orderId);
    if (!order) return res.status(404).json({ error: 'Pedido não encontrado' });
    const result = await fulfillment.deliverOrder({ ...order, approved: true }, { forceResend: true });
    res.status(result.status === 'failed' ? 502 : 200).json(result);
  });

  app.post('/api/admin/test-sale', requireAdmin, async (req, res) => {
    const parsed = parseSaleWebhook('generic', {
      status: 'approved',
      order_id: `TEST-${Date.now()}`,
      ...req.body,
    });
    const result = await fulfillment.deliverOrder(parsed, { forceResend: true });
    res.status(result.status === 'failed' ? 502 : 200).json(result);
  });

  app.get('/api/admin/customers', requireAdmin, (_req, res) => {
    res.json({ customers: storage.listCustomers() });
  });

  app.get('/api/admin/chats', requireAdmin, (_req, res) => {
    res.json({ conversations: storage.listConversations() });
  });

  app.get('/api/admin/chats/:phone', requireAdmin, (req, res) => {
    res.json({
      phone: req.params.phone,
      messages: storage.getConversationMessages(req.params.phone),
    });
  });

  app.post('/api/admin/chats/:phone/send', requireAdmin, async (req, res) => {
    const text = String(req.body?.text || '').trim();
    if (!text) return res.status(400).json({ error: 'Mensagem não pode ser vazia' });
    try {
      const apiResponse = await whatsapp.sendText(req.params.phone, text, true);
      res.json({ ok: true, apiResponse });
    } catch (err) {
      res.status(502).json({ error: err.message });
    }
  });

  return { app, storage, whatsapp, chatbot, fulfillment };
}

// Inicia o servidor quando executado diretamente
const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  const config = getConfig();
  const { app } = createApp({ config });
  app.listen(config.port, () => {
    console.log(
      `[whatsapp-sales-bot] Rodando na porta ${config.port} (sendMode=${config.sendMode}, dryRun=${config.dryRun})`
    );
    console.log(`Painel Admin: http://localhost:${config.port}/admin`);
  });
}
