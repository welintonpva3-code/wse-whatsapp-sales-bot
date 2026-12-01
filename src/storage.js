import fs from 'node:fs';
import path from 'node:path';
import { phoneLookupVariants } from './phone.js';

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(filePath, data) {
  ensureDir(path.dirname(filePath));
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

const DEFAULT_PRODUCTS = {
  'produto-exemplo': {
    id: 'produto-exemplo',
    name: 'Curso Completo Exemplo',
    accessUrl: 'https://membros.seudominio.com.br/acesso',
    loginTemplate: '{email}',
    passwordInstructions: 'Use a senha enviada no seu e-mail ou clique em "Primeiro acesso / Esqueci minha senha".',
    extraInstructions: 'Se tiver qualquer dúvida, clique no botão de ajuda abaixo!',
    supportUrl: 'https://seudominio.com.br/suporte',
  },
};

export class Storage {
  constructor(dataDir) {
    this.dataDir = dataDir;
    ensureDir(dataDir);

    this.productsFile = path.join(dataDir, 'products.json');
    this.ordersFile = path.join(dataDir, 'orders.json');
    this.ticketsFile = path.join(dataDir, 'support_tickets.json');
    this.messagesFile = path.join(dataDir, 'messages.json');

    this.products = readJsonSafe(this.productsFile, null);
    if (!this.products) {
      this.products = structuredClone(DEFAULT_PRODUCTS);
      writeJsonAtomic(this.productsFile, this.products);
    }

    this.orders = readJsonSafe(this.ordersFile, []);
    this.tickets = readJsonSafe(this.ticketsFile, []);
    this.messages = readJsonSafe(this.messagesFile, []);
  }

  // --- PRODUTOS ---
  listProducts() {
    return Object.values(this.products);
  }

  getProduct(productId) {
    if (!productId) return null;
    const key = String(productId).trim();
    return this.products[key] || this.products[key.toLowerCase()] || null;
  }

  upsertProduct(product) {
    const id = String(product.id || '').trim();
    if (!id) throw new Error('Product id is required');
    const record = {
      id,
      name: String(product.name || id).trim(),
      accessUrl: String(product.accessUrl || '').trim(),
      loginTemplate: String(product.loginTemplate || '{email}').trim(),
      passwordInstructions: String(
        product.passwordInstructions || 'Use o e-mail da compra e clique em "Primeiro acesso".'
      ).trim(),
      extraInstructions: String(product.extraInstructions || '').trim(),
      supportUrl: String(product.supportUrl || '').trim(),
      updatedAt: new Date().toISOString(),
    };
    this.products[id] = record;
    writeJsonAtomic(this.productsFile, this.products);
    return record;
  }

  deleteProduct(productId) {
    const key = String(productId || '').trim();
    if (!this.products[key]) return false;
    delete this.products[key];
    writeJsonAtomic(this.productsFile, this.products);
    return true;
  }

  // --- PEDIDOS (IDEMPOTÊNCIA + HISTÓRICO) ---
  listOrders(limit = 100) {
    return this.orders.slice(-limit).reverse();
  }

  findOrderById(orderId) {
    if (!orderId) return null;
    return this.orders.find((o) => String(o.orderId) === String(orderId)) || null;
  }

  findOrdersByPhone(phone) {
    const variants = new Set(phoneLookupVariants(phone));
    if (variants.size === 0) return [];
    return this.orders
      .filter((o) => {
        const orderVariants = phoneLookupVariants(o.customerPhone);
        return orderVariants.some((v) => variants.has(v));
      })
      .reverse();
  }

  saveOrder(order) {
    const idx = this.orders.findIndex((o) => String(o.orderId) === String(order.orderId));
    if (idx >= 0) {
      this.orders[idx] = { ...this.orders[idx], ...order, updatedAt: new Date().toISOString() };
    } else {
      this.orders.push({
        ...order,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    }
    writeJsonAtomic(this.ordersFile, this.orders);
    return this.findOrderById(order.orderId);
  }

  // --- CHAMADOS DE SUPORTE ---
  listTickets(limit = 50) {
    return this.tickets.slice(-limit).reverse();
  }

  createTicket({ customerPhone, customerName, message }) {
    const ticket = {
      id: `TKT-${Date.now()}`,
      customerPhone,
      customerName: customerName || 'Cliente',
      message: message || 'Solicitou atendimento humano',
      status: 'open',
      createdAt: new Date().toISOString(),
    };
    this.tickets.push(ticket);
    writeJsonAtomic(this.ticketsFile, this.tickets);
    return ticket;
  }

  // --- MENSAGENS / CHAT ---
  appendMessage({ phone, contactName = '', direction = 'out', type = 'text', text = '', metaMessageId = '' }) {
    const cleanPhone = String(phone || '').replace(/\D/g, '');
    if (!cleanPhone) return null;
    const msg = {
      id: `MSG-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      phone: cleanPhone,
      contactName: contactName || '',
      direction,
      type,
      text: String(text || ''),
      metaMessageId: metaMessageId || '',
      createdAt: new Date().toISOString(),
    };
    this.messages.push(msg);
    if (this.messages.length > 5000) {
      this.messages = this.messages.slice(-5000);
    }
    writeJsonAtomic(this.messagesFile, this.messages);
    return msg;
  }

  listConversations() {
    const map = new Map();
    for (const m of this.messages) {
      const prev = map.get(m.phone);
      const name = m.contactName || prev?.contactName || `+${m.phone}`;
      map.set(m.phone, {
        phone: m.phone,
        contactName: name,
        lastMessage: m.text,
        lastDirection: m.direction,
        lastAt: m.createdAt,
        count: (prev?.count || 0) + 1,
      });
    }
    return Array.from(map.values()).sort((a, b) => (a.lastAt < b.lastAt ? 1 : -1));
  }

  // --- CLIENTES (agregados de pedidos, conversas e chamados) ---
  listCustomers() {
    const map = new Map();
    const keyFor = (phone) => {
      const variants = phoneLookupVariants(phone);
      if (!variants.length) return null;
      for (const v of variants) if (map.has(v)) return v;
      return variants[0];
    };
    const touch = (phone, fields, at) => {
      const key = keyFor(phone);
      if (!key) return null;
      const c = map.get(key) || {
        phone: key,
        name: '',
        email: '',
        orders: 0,
        products: [],
        messages: 0,
        tickets: 0,
        firstSeenAt: at || null,
        lastSeenAt: at || null,
      };
      if (fields.name && fields.name !== 'Cliente') c.name = fields.name;
      if (fields.email) c.email = fields.email;
      if (at && (!c.firstSeenAt || at < c.firstSeenAt)) c.firstSeenAt = at;
      if (at && (!c.lastSeenAt || at > c.lastSeenAt)) c.lastSeenAt = at;
      map.set(key, c);
      return c;
    };

    for (const m of this.messages) {
      const c = touch(m.phone, { name: m.contactName }, m.createdAt);
      if (c) c.messages += 1;
    }
    for (const t of this.tickets) {
      const c = touch(t.customerPhone, { name: t.customerName }, t.createdAt);
      if (c) c.tickets += 1;
    }
    // Pedidos por último: nome/e-mail da compra têm prioridade sobre o perfil do WhatsApp
    for (const o of this.orders) {
      const c = touch(o.customerPhone, { name: o.customerName, email: o.customerEmail }, o.createdAt);
      if (!c) continue;
      c.orders += 1;
      const product = o.productName || o.productId;
      if (product && !c.products.includes(product)) c.products.push(product);
    }

    return Array.from(map.values())
      .map((c) => ({ ...c, name: c.name || 'Cliente' }))
      .sort((a, b) => String(b.lastSeenAt || '').localeCompare(String(a.lastSeenAt || '')));
  }

  getConversationMessages(phone, limit = 100) {
    const variants = new Set(phoneLookupVariants(phone));
    return this.messages
      .filter((m) => variants.has(m.phone))
      .slice(-limit);
  }
}
