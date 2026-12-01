function fillPlaceholders(template, context) {
  return String(template || '')
    .replaceAll('{name}', context.customerName || 'Cliente')
    .replaceAll('{email}', context.customerEmail || '')
    .replaceAll('{orderId}', context.orderId || '')
    .replaceAll('{phone}', context.customerPhone || '');
}

/**
 * Links de login automático (ex.: Kavoo /auth/auto-login?token=...) são de uso único
 * e expiram. Quando o produto não tem link fixo cadastrado, usamos apenas a área de
 * membros (origem do link), que não expira.
 */
export function toPermanentAccessUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  try {
    const u = new URL(raw);
    const looksTemporary =
      /auto-?login|magic|one-?time|\/token\//i.test(u.pathname) ||
      ['token', 'auth', 'auth_token', 'access_token', 'key'].some((k) => u.searchParams.has(k));
    return looksTemporary ? u.origin : raw;
  } catch {
    return raw;
  }
}

/**
 * Monta os dados de acesso finais combinando o pedido com o catálogo de produtos.
 */
export function resolveProductAccess(order, storage) {
  const product = storage.getProduct(order.productId);

  const productName = product?.name || order.productName || 'Seu Produto';
  const accessUrl =
    product?.accessUrl || toPermanentAccessUrl(order.accessUrl) || 'Verifique o link enviado para o seu e-mail';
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
