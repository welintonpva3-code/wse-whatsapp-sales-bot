import { formatAccessTextMessage, resolveProductAccess } from './access.js';

export class FulfillmentService {
  constructor({ config, storage, whatsapp }) {
    this.config = config;
    this.storage = storage;
    this.whatsapp = whatsapp;
  }

  async deliverOrder(orderInput, { forceResend = false } = {}) {
    if (!orderInput.approved) {
      return {
        status: 'ignored',
        reason: `Evento "${orderInput.rawEvent}" não representa pagamento aprovado`,
      };
    }

    if (!orderInput.customerPhone) {
      const saved = this.storage.saveOrder({
        ...orderInput,
        deliveryStatus: 'missing_phone',
        lastError: 'Telefone do cliente não informado no webhook',
      });
      return { status: 'missing_phone', order: saved };
    }

    const existing = this.storage.findOrderById(orderInput.orderId);
    if (existing && existing.deliveryStatus === 'sent' && !forceResend) {
      return { status: 'duplicate', order: existing };
    }

    const access = resolveProductAccess(orderInput, this.storage);

    try {
      let apiResponse;
      if (this.config.sendMode === 'text') {
        const text = formatAccessTextMessage(orderInput, access, this.config.storeName);
        apiResponse = await this.whatsapp.sendText(orderInput.customerPhone, text, true);
      } else {
        apiResponse = await this.whatsapp.sendAccessTemplate(orderInput.customerPhone, {
          customerName: orderInput.customerName,
          productName: access.productName,
          accessUrl: access.accessUrl,
          login: access.login,
          password: access.password,
        });
      }

      const saved = this.storage.saveOrder({
        ...orderInput,
        productName: access.productName,
        accessUrl: access.accessUrl,
        accessLogin: access.login,
        accessPassword: access.password,
        deliveryStatus: 'sent',
        metaMessageId: apiResponse?.messages?.[0]?.id || '',
        deliveredAt: new Date().toISOString(),
        lastError: '',
      });

      return { status: 'sent', order: saved, apiResponse };
    } catch (err) {
      const saved = this.storage.saveOrder({
        ...orderInput,
        productName: access.productName,
        accessUrl: access.accessUrl,
        accessLogin: access.login,
        accessPassword: access.password,
        deliveryStatus: 'failed',
        lastError: err.message,
      });
      return { status: 'failed', error: err.message, order: saved };
    }
  }
}
