function fillPlaceholders(template, context) {
  return String(template || '')
    .replaceAll('{name}', context.customerName || 'Cliente')
    .replaceAll('{email}', context.customerEmail || '')
    .replaceAll('{orderId}', context.orderId || '')
    .replaceAll('{phone}', context.customerPhone || '');
}

/**
 * Monta os dados de acesso finais combinando o pedido com o catálogo de produtos.
 */
export function resolveProductAccess(order, storage) {
  const product = storage.getProduct(order.productId);

  const productName = product?.name || order.productName || 'Seu Produto';
  const accessUrl =
    product?.accessUrl || order.accessUrl || 'Verifique o link enviado para o seu e-mail';
  const login =
    order.accessLogin ||
    fillPlaceholders(product?.loginTemplate || '{email}', order) ||
    order.customerEmail ||
    'Seu e-mail de compra';
  const password =
    order.accessPassword ||
    fillPlaceholders(
      product?.passwordInstructions ||
        'Use a senha enviada no seu e-mail ou clique em "Esqueci minha senha".',
      order
    );
  const extraInstructions = product?.extraInstructions || '';
  const supportUrl = product?.supportUrl || '';

  return {
    productName,
    accessUrl,
    login,
    password,
    extraInstructions,
    supportUrl,
  };
}

export function formatAccessTextMessage(order, access, storeName) {
  const lines = [
    `Olá *${order.customerName || 'Cliente'}*! 🎉`,
    `Sua compra de *${access.productName}* foi confirmada.`,
    '',
    '🔐 *Seus dados de acesso:*',
    `🔗 *Link:* ${access.accessUrl}`,
    `👤 *Login:* ${access.login}`,
    `🔑 *Senha / Acesso:* ${access.password}`,
  ];

  if (access.extraInstructions) {
    lines.push('', `ℹ️ ${access.extraInstructions}`);
  }
  if (access.supportUrl) {
    lines.push(`🛟 *Suporte:* ${access.supportUrl}`);
  }

  lines.push('', `Precisa de ajuda? Responda *menu* aqui no WhatsApp da *${storeName}*.`);
  return lines.join('\n');
}
