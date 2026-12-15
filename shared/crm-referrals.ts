import { normalizarTelefone } from "./campanhas-whatsapp";

export const REFERRAL_NAME_MAX_LENGTH = 256;

/** Uma indicação guarda um único telefone brasileiro. */
export function normalizeReferralPhone(phone: string): string | null {
  if (!/^[+\d()\s.-]+$/.test(phone)) return null;
  return normalizarTelefone(phone);
}
