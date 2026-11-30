/**
 * Normaliza números de telefone brasileiros e internacionais para o formato aceito pela Meta Cloud API
 * (somente dígitos, com código do país, sem "+"). Ex: "(11) 99999-8888" -> "5511999998888".
 */
export function normalizePhone(rawPhone, defaultCountryCode = '55') {
  if (!rawPhone) return '';
  let digits = String(rawPhone).replace(/\D/g, '');
  if (!digits) return '';

  // Remove prefixo 00 internacional se houver
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }

  // Remove zero à esquerda do DDD no Brasil (ex: 011999998888 -> 11999998888)
  if (digits.startsWith('0') && (digits.length === 11 || digits.length === 12)) {
    digits = digits.slice(1);
  }

  // Se tiver 10 ou 11 dígitos (DDD + telefone no Brasil), adiciona código do país 55
  if (digits.length === 10 || digits.length === 11) {
    digits = `${defaultCountryCode}${digits}`;
  }

  return digits;
}

/**
 * Gera variações de busca para números brasileiros (com e sem o 9º dígito após o DDD),
 * pois a Meta às vezes envia o número no webhook sem o 9 extra para alguns DDDs.
 */
export function phoneLookupVariants(rawPhone) {
  const normalized = normalizePhone(rawPhone);
  if (!normalized) return [];
  const variants = new Set([normalized]);

  if (normalized.startsWith('55')) {
    const ddd = normalized.slice(2, 4);
    const rest = normalized.slice(4);
    if (rest.length === 9 && rest.startsWith('9')) {
      variants.add(`55${ddd}${rest.slice(1)}`);
    } else if (rest.length === 8) {
      variants.add(`55${ddd}9${rest}`);
    }
  }

  return Array.from(variants);
}
