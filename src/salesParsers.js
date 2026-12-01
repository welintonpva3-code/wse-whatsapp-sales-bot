import { normalizePhone } from './phone.js';

const APPROVED_EVENTS = new Set([
  'purchase_approved',
  'purchase_complete',
  'approved',
  'paid',
  'completed',
  'order_approved',
  'order_paid',
  'sale_approved',
  'compra_aprovada',
  'aprovada',
]);

function isApprovedStatus(status) {
  if (!status) return true; // Generic payloads without status default to approved
  const normalized = String(status).trim().toLowerCase();
  return APPROVED_EVENTS.has(normalized);
}

/**
 * Converte webhooks de diversas plataformas (Hotmart, Kiwify, Kirvano, Cakto, Eduzz,
 * WooCommerce, Shopify ou Generic) em um objeto padronizado de pedido.
 */
export function parseSaleWebhook(provider, body) {
  const p = String(provider || 'generic').toLowerCase();
  const payload = body || {};

  // 1. Hotmart Webhook 2.0
  if (p === 'hotmart' || (payload.event && payload.data?.buyer && payload.data?.product)) {
    const event = String(payload.event || '').toLowerCase();
    const buyer = payload.data?.buyer || {};
    const product = payload.data?.product || {};
    const purchase = payload.data?.purchase || {};
    const phone =
      buyer.checkout_phone ||
      `${buyer.checkout_phone_code || ''}${buyer.phone || ''}` ||
      buyer.phone ||
      '';

    return {
      provider: 'hotmart',
      approved: event === 'purchase_approved' || event === 'purchase_complete',
      rawEvent: payload.event || 'unknown',
      orderId: String(purchase.transaction || payload.id || `hm-${Date.now()}`),
      productId: String(product.id || product.ucode || 'default'),
      productName: product.name || 'Produto',
      customerName: buyer.name || 'Cliente',
      customerEmail: buyer.email || '',
      customerPhone: normalizePhone(phone),
      accessUrl: payload.data?.access_url || '',
      accessLogin: '',
      accessPassword: '',
    };
  }

  // 2. Kiwify
  if (p === 'kiwify' || (payload.order_id && payload.Customer && payload.Product)) {
    const status = String(payload.order_status || payload.webhook_event_type || '').toLowerCase();
    const customer = payload.Customer || {};
    const product = payload.Product || {};

    return {
      provider: 'kiwify',
      approved: status === 'paid' || status === 'order_approved',
      rawEvent: status || 'unknown',
      orderId: String(payload.order_id || `kw-${Date.now()}`),
      productId: String(product.product_id || 'default'),
      productName: product.product_name || 'Produto',
      customerName: customer.full_name || customer.first_name || 'Cliente',
      customerEmail: customer.email || '',
      customerPhone: normalizePhone(customer.mobile || customer.phone || ''),
      accessUrl: payload.access_url || '',
      accessLogin: '',
      accessPassword: '',
    };
  }

  // 2.5. Kavoo (customer, items, transaction.code, status.code, links.member, product.product_id)
  if (
    p === 'kavoo' ||
    (payload.transaction?.code && payload.status && typeof payload.status === 'object')
  ) {
    const statusCode = String(payload.status?.code || '').toLowerCase();
    const customer = payload.customer || {};
    const firstItem = Array.isArray(payload.items) ? payload.items[0] : {};
    const product = payload.product || {};

    return {
      provider: 'kavoo',
      approved: isApprovedStatus(statusCode),
      rawEvent: payload.status?.code || 'unknown',
      orderId: String(payload.transaction?.code || `kv-${Date.now()}`),
      productId: String(
        product.product_id || payload.product_id || firstItem?.product_id || 'default'
      ),
      productName:
        product.product_name || firstItem?.product_name || firstItem?.name || 'Produto',
      customerName: customer.name || customer.first_name || 'Cliente',
      customerEmail: customer.email || '',
      customerPhone: normalizePhone(customer.phone || ''),
      accessUrl: payload.links?.member || '',
      accessLogin: customer.email || '',
      accessPassword: 'Entre com o e-mail da compra. No primeiro acesso, use "Esqueci minha senha".',
    };
  }

  // 3. Kirvano / Cakto / Eduzz / Plataformas BR com customer + products/product
  if (p === 'kirvano' || p === 'cakto' || p === 'eduzz') {
    const status = String(payload.event || payload.status || payload.data?.status || '').toLowerCase();
    const customer = payload.customer || payload.data?.customer || payload.buyer || {};
    const firstProduct = Array.isArray(payload.products)
      ? payload.products[0]
      : payload.product || payload.data?.product || {};

    return {
      provider: p,
      approved: isApprovedStatus(status),
      rawEvent: status || 'approved',
      orderId: String(payload.sale_id || payload.id || payload.data?.id || `${p}-${Date.now()}`),
      productId: String(firstProduct?.id || payload.product_id || 'default'),
      productName: firstProduct?.name || payload.product_name || 'Produto',
      customerName: customer.name || customer.full_name || 'Cliente',
      customerEmail: customer.email || '',
      customerPhone: normalizePhone(
        customer.phone_number || customer.phone || customer.cellphone || customer.whatsapp || ''
      ),
      accessUrl: payload.access_url || '',
      accessLogin: payload.access_login || '',
      accessPassword: payload.access_password || '',
    };
  }

  // 4. WooCommerce
  if (p === 'woocommerce' || (payload.billing && payload.line_items)) {
    const status = String(payload.status || '').toLowerCase();
    const billing = payload.billing || {};
    const firstItem = (payload.line_items || [])[0] || {};
    return {
      provider: 'woocommerce',
      approved: status === 'completed' || status === 'processing',
      rawEvent: status || 'unknown',
      orderId: String(payload.id || payload.number || `woo-${Date.now()}`),
      productId: String(firstItem.product_id || firstItem.sku || 'default'),
      productName: firstItem.name || 'Produto',
      customerName: `${billing.first_name || ''} ${billing.last_name || ''}`.trim() || 'Cliente',
      customerEmail: billing.email || '',
      customerPhone: normalizePhone(billing.phone || ''),
      accessUrl: '',
      accessLogin: '',
      accessPassword: '',
    };
  }

  // 5. Shopify
  if (p === 'shopify' || (payload.financial_status && payload.line_items)) {
    const status = String(payload.financial_status || '').toLowerCase();
    const customer = payload.customer || {};
    const firstItem = (payload.line_items || [])[0] || {};
    return {
      provider: 'shopify',
      approved: status === 'paid',
      rawEvent: status || 'unknown',
      orderId: String(payload.id || payload.order_number || `sh-${Date.now()}`),
      productId: String(firstItem.product_id || firstItem.sku || 'default'),
      productName: firstItem.title || firstItem.name || 'Produto',
      customerName:
        `${customer.first_name || ''} ${customer.last_name || ''}`.trim() ||
        payload.billing_address?.name ||
        'Cliente',
      customerEmail: payload.email || customer.email || '',
      customerPhone: normalizePhone(
        payload.phone || customer.phone || payload.billing_address?.phone || ''
      ),
      accessUrl: '',
      accessLogin: '',
      accessPassword: '',
    };
  }

  // 6. Genérico / Plataforma Própria
  const status = payload.status || payload.event || 'approved';
  const customer = payload.customer || {};
  const product = payload.product || {};

  return {
    provider: p,
    approved: isApprovedStatus(status),
    rawEvent: String(status),
    orderId: String(payload.order_id || payload.orderId || payload.id || `ord-${Date.now()}`),
    productId: String(
      payload.product_id || payload.productId || product.id || 'produto-exemplo'
    ),
    productName: payload.product_name || payload.productName || product.name || 'Produto',
    customerName: payload.customer_name || payload.customerName || customer.name || 'Cliente',
    customerEmail: payload.customer_email || payload.customerEmail || customer.email || '',
    customerPhone: normalizePhone(
      payload.customer_phone ||
        payload.customerPhone ||
        payload.phone ||
        payload.whatsapp ||
        customer.phone ||
        customer.whatsapp ||
        ''
    ),
    accessUrl: payload.access_url || payload.accessUrl || '',
    accessLogin: payload.access_login || payload.accessLogin || '',
    accessPassword: payload.access_password || payload.accessPassword || '',
  };
}
