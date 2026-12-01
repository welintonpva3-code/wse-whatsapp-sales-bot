import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/server.js';
import { normalizePhone, phoneLookupVariants } from '../src/phone.js';

function startTestServer(extraConfig = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-bot-test-'));
  const sentPayloads = [];

  const mockFetch = async (url, options) => {
    sentPayloads.push({
      url,
      headers: options.headers,
      body: JSON.parse(options.body),
    });
    return {
      ok: true,
      status: 200,
      json: async () => ({ messages: [{ id: `wamid.test.${sentPayloads.length}` }] }),
    };
  };

  const config = {
    port: 0,
    nodeEnv: 'test',
    adminToken: 'secret-admin',
    meta: {
      phoneNumberId: '123456789',
      accessToken: 'EAAG-test-token',
      graphVersion: 'v21.0',
      verifyToken: 'meta-verify-xyz',
      appSecret: 'meta-app-secret',
      templateName: 'entrega_acesso_produto',
      templateLang: 'pt_BR',
    },
    sendMode: 'template',
    dryRun: false,
    salesWebhookSecret: 'sales-secret-999',
    storeName: 'Loja Teste',
    supportHours: '09h-18h',
    ownerWhatsappNumber: '5511988887777',
    dataDir,
    ...extraConfig,
  };

  const { app, storage } = createApp({ config, fetchImpl: mockFetch });
  const server = app.listen(0);
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    baseUrl,
    config,
    storage,
    sentPayloads,
    close: () =>
      new Promise((resolve) => {
        server.close(() => {
          fs.rmSync(dataDir, { recursive: true, force: true });
          resolve();
        });
      }),
  };
}

test('normalizePhone e phoneLookupVariants tratam números brasileiros corretamente', () => {
  assert.equal(normalizePhone('(11) 99999-8888'), '5511999998888');
  assert.equal(normalizePhone('+55 21 98765-4321'), '5521987654321');
  assert.equal(normalizePhone('011999998888'), '5511999998888');

  const variants = phoneLookupVariants('5511999998888');
  assert.ok(variants.includes('5511999998888'));
  assert.ok(variants.includes('551199998888'));
});

test('Webhook da Meta: verificação GET e assinatura POST', async () => {
  const ctx = startTestServer();
  try {
    // Verificação válida
    const okRes = await fetch(
      `${ctx.baseUrl}/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=meta-verify-xyz&hub.challenge=98765`
    );
    assert.equal(okRes.status, 200);
    assert.equal(await okRes.text(), '98765');

    // Verificação inválida
    const badRes = await fetch(
      `${ctx.baseUrl}/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=errado&hub.challenge=98765`
    );
    assert.equal(badRes.status, 403);

    // POST sem assinatura válida -> 401
    const unauth = await fetch(`${ctx.baseUrl}/webhook/whatsapp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entry: [] }),
    });
    assert.equal(unauth.status, 401);
  } finally {
    await ctx.close();
  }
});

test('Fluxo completo: venda Hotmart -> envio Template Meta -> idempotência -> chatbot reenvia acesso e abre suporte', async () => {
  const ctx = startTestServer();
  try {
    // 1. Cadastra produto via Admin API
    const prodRes = await fetch(`${ctx.baseUrl}/api/admin/products`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Token': 'secret-admin',
      },
      body: JSON.stringify({
        id: 'PROD-77',
        name: 'Método Vendas Pro',
        accessUrl: 'https://area.membros.test/entrar',
        loginTemplate: '{email}',
        passwordInstructions: 'Senha inicial: Vendas2026',
      }),
    });
    assert.equal(prodRes.status, 200);

    // 2. Recebe venda da Hotmart
    const hotmartPayload = {
      event: 'PURCHASE_APPROVED',
      data: {
        product: { id: 'PROD-77', name: 'Método Vendas Pro' },
        buyer: {
          name: 'Maria Silva',
          email: 'maria@exemplo.com',
          checkout_phone: '(11) 91234-5678',
        },
        purchase: { transaction: 'HP-001' },
      },
    };

    const saleRes = await fetch(`${ctx.baseUrl}/webhook/sales/hotmart`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-hotmart-hottok': 'sales-secret-999',
      },
      body: JSON.stringify(hotmartPayload),
    });
    assert.equal(saleRes.status, 200);
    const saleJson = await saleRes.json();
    assert.equal(saleJson.status, 'sent');
    assert.equal(ctx.sentPayloads.length, 1);

    const templateMsg = ctx.sentPayloads[0].body;
    assert.equal(templateMsg.to, '5511912345678');
    assert.equal(templateMsg.type, 'template');
    assert.equal(templateMsg.template.name, 'entrega_acesso_produto');
    assert.equal(templateMsg.template.components[0].parameters[0].text, 'Maria Silva');
    assert.equal(templateMsg.template.components[0].parameters[2].text, 'https://area.membros.test/entrar');
    assert.equal(templateMsg.template.components[0].parameters[3].text, 'maria@exemplo.com');

    // 3. Reenvio duplicado do mesmo pedido deve ser bloqueado (idempotência)
    const dupRes = await fetch(`${ctx.baseUrl}/webhook/sales/hotmart`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-hotmart-hottok': 'sales-secret-999',
      },
      body: JSON.stringify(hotmartPayload),
    });
    const dupJson = await dupRes.json();
    assert.equal(dupJson.status, 'duplicate');
    assert.equal(ctx.sentPayloads.length, 1); // Não enviou de novo!

    // Helper para enviar webhook assinado da Meta
    const sendMetaWebhook = async (bodyObj) => {
      const raw = JSON.stringify(bodyObj);
      const sig =
        'sha256=' +
        crypto.createHmac('sha256', ctx.config.meta.appSecret).update(raw).digest('hex');
      const r = await fetch(`${ctx.baseUrl}/webhook/whatsapp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-hub-signature-256': sig,
        },
        body: raw,
      });
      assert.equal(r.status, 200);
      return r.json();
    };

    // 4. Cliente envia "Oi" -> chatbot responde com menu interativo
    const menuResp = await sendMetaWebhook({
      entry: [
        {
          changes: [
            {
              value: {
                contacts: [{ wa_id: '551112345678', profile: { name: 'Maria' } }],
                messages: [{ id: 'wamid.1', from: '551112345678', type: 'text', text: { body: 'Oi' } }],
              },
            },
          ],
        },
      ],
    });
    assert.equal(menuResp.actions[0].action, 'send_menu');
    const lastSent = ctx.sentPayloads.at(-1).body;
    assert.equal(lastSent.type, 'interactive');
    assert.equal(lastSent.interactive.action.buttons.length, 3);

    // 5. Cliente clica em "Meus acessos" (mesmo vindo sem o 9º dígito, deve encontrar o pedido!)
    const accessResp = await sendMetaWebhook({
      entry: [
        {
          changes: [
            {
              value: {
                contacts: [{ wa_id: '551112345678', profile: { name: 'Maria' } }],
                messages: [
                  {
                    id: 'wamid.2',
                    from: '551112345678',
                    type: 'interactive',
                    interactive: { button_reply: { id: 'btn_meus_acessos', title: 'Meus acessos' } },
                  },
                ],
              },
            },
          ],
        },
      ],
    });
    assert.equal(accessResp.actions[0].action, 'send_access');
    const accessTextPayload = ctx.sentPayloads.find(
      (p) => p.body.type === 'text' && p.body.text.body.includes('https://area.membros.test/entrar')
    );
    assert.ok(accessTextPayload, 'Chatbot deveria reenviar o link de acesso da compra');

    // 6. Cliente pede suporte -> cria ticket e avisa o dono
    const supportResp = await sendMetaWebhook({
      entry: [
        {
          changes: [
            {
              value: {
                contacts: [{ wa_id: '551112345678', profile: { name: 'Maria' } }],
                messages: [
                  {
                    id: 'wamid.3',
                    from: '551112345678',
                    type: 'interactive',
                    interactive: { button_reply: { id: 'btn_suporte', title: 'Falar com suporte' } },
                  },
                ],
              },
            },
          ],
        },
      ],
    });
    assert.equal(supportResp.actions[0].action, 'open_support_ticket');
    assert.equal(ctx.storage.listTickets().length, 1);
    const ownerAlert = ctx.sentPayloads.find((p) => p.body.to === '5511988887777');
    assert.ok(ownerAlert, 'Deveria alertar o OWNER_WHATSAPP_NUMBER');
  } finally {
    await ctx.close();
  }
});

test('Webhook da Kavoo: extrai cliente, telefone, produto 2273, transaction.code e links.member', async () => {
  const ctx = startTestServer();
  try {
    const kavooPayload = {
      customer: {
        name: 'Ayla Bizerra',
        email: 'aylabizerra@gmail.com',
        phone: '84998000303',
      },
      items: [
        {
          product_id: 2273,
          product_name: 'As 4 Semanas do Advento Explicadas para Crianças!',
        },
      ],
      transaction: { code: '#KVEE48EDE8' },
      links: { member: 'https://members.kavoo.com.br/auth/auto-login?token=abc123' },
      status: { code: 'SALE_APPROVED' },
      product_id: 2273,
      product: {
        product_id: 2273,
        product_name: 'As 4 Semanas do Advento Explicadas para Crianças!',
      },
    };

    const res = await fetch(`${ctx.baseUrl}/webhook/sales/kavoo`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Webhook-Secret': 'sales-secret-999',
      },
      body: JSON.stringify(kavooPayload),
    });
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.status, 'sent');
    assert.equal(json.order.orderId, '#KVEE48EDE8');
    assert.equal(json.order.customerPhone, '5584998000303');
    assert.equal(json.order.accessUrl, 'https://members.kavoo.com.br/auth/auto-login?token=abc123');
  } finally {
    await ctx.close();
  }
});

test('Admin: lista de clientes agrega pedidos, conversas e chamados por telefone', async () => {
  const ctx = startTestServer({ dryRun: true });
  try {
    ctx.storage.saveOrder({
      orderId: 'ORD-1',
      customerName: 'Maria Souza',
      customerEmail: 'maria@example.com',
      customerPhone: '5511999998888',
      productName: 'Curso A',
      deliveryStatus: 'sent',
    });
    // Mesmo cliente, número sem o 9º dígito (como a Meta às vezes envia)
    ctx.storage.appendMessage({ phone: '551199998888', contactName: 'Maria', direction: 'in', text: 'oi' });
    ctx.storage.createTicket({ customerPhone: '5521987654321', customerName: 'João', message: 'ajuda' });

    const unauth = await fetch(`${ctx.baseUrl}/api/admin/customers`);
    assert.equal(unauth.status, 401);

    const res = await fetch(`${ctx.baseUrl}/api/admin/customers`, {
      headers: { 'X-Admin-Token': 'secret-admin' },
    });
    assert.equal(res.status, 200);
    const { customers } = await res.json();
    assert.equal(customers.length, 2);
    const maria = customers.find((c) => c.email === 'maria@example.com');
    assert.equal(maria.name, 'Maria Souza');
    assert.equal(maria.orders, 1);
    assert.equal(maria.messages, 1);
    assert.deepEqual(maria.products, ['Curso A']);
    const joao = customers.find((c) => c.name === 'João');
    assert.equal(joao.tickets, 1);
  } finally {
    await ctx.close();
  }
});
