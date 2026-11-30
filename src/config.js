import 'dotenv/config';

export function getConfig() {
  return {
    port: Number(process.env.PORT || 3000),
    nodeEnv: process.env.NODE_ENV || 'development',
    adminToken: process.env.ADMIN_TOKEN || 'admin-dev-token',
    adminUser: process.env.ADMIN_USER || 'admin',
    adminPass: process.env.ADMIN_PASS || 'admin123',

    meta: {
      phoneNumberId: process.env.META_PHONE_NUMBER_ID || '',
      accessToken: process.env.META_ACCESS_TOKEN || '',
      graphVersion: process.env.META_GRAPH_VERSION || 'v21.0',
      verifyToken: process.env.META_VERIFY_TOKEN || 'verify-token',
      appSecret: process.env.META_APP_SECRET || '',
      templateName: process.env.META_TEMPLATE_NAME || 'entrega_acesso_produto',
      templateLang: process.env.META_TEMPLATE_LANG || 'pt_BR',
    },

    sendMode: (process.env.SEND_MODE || 'template').toLowerCase(),
    dryRun: String(process.env.DRY_RUN || 'false').toLowerCase() === 'true',

    salesWebhookSecret: process.env.SALES_WEBHOOK_SECRET || '',
    storeName: process.env.STORE_NAME || 'Minha Loja',
    supportHours: process.env.SUPPORT_HOURS || 'Seg a Sex, 09h às 18h',
    ownerWhatsappNumber: process.env.OWNER_WHATSAPP_NUMBER || '',
    dataDir: process.env.DATA_DIR || new URL('../data', import.meta.url).pathname,
  };
}
