/**
 * LifeLink Phase 8 — Communication Links & Privacy Sanitizer
 * 
 * Generates verified one-tap dialer actions, WhatsApp sharing links,
 * and sanitized notification previews that never leak private clinical diagnosis.
 */

import { normalizeIndianDirectoryPhone } from '../services/directoryPipelineService';

export interface PhoneDialerAction {
  action: 'DIAL';
  label: string;
  phone: string;
  telUrl: string;
}

export interface WhatsAppShareLink {
  action: 'WHATSAPP_SHARE';
  label: string;
  url: string;
  encodedMessage: string;
}

/**
 * Generates verified phone dialer action object
 */
export function generatePhoneDialerAction(
  rawPhone: string | null | undefined,
  label = 'Call'
): PhoneDialerAction | null {
  if (!rawPhone) return null;
  const cleaned = rawPhone.replace(/\s+/g, '').trim();
  if (!cleaned) return null;

  const result = normalizeIndianDirectoryPhone(cleaned);
  const target = result?.normalized || cleaned;

  return {
    action: 'DIAL',
    label,
    phone: target,
    telUrl: `tel:${target}`,
  };
}

/**
 * Generates WhatsApp sharing URL with sanitized text
 */
export function generateWhatsAppShareLink(
  message: string,
  targetPhone?: string | null,
  label = 'Share via WhatsApp'
): WhatsAppShareLink {
  const sanitized = sanitizeNotificationPreview(message);
  const encodedMessage = encodeURIComponent(sanitized);

  let url = `https://api.whatsapp.com/send?text=${encodedMessage}`;
  if (targetPhone) {
    const cleanPhone = targetPhone.replace(/[^0-9]/g, '');
    if (cleanPhone) {
      url = `https://api.whatsapp.com/send?phone=${cleanPhone}&text=${encodedMessage}`;
    }
  }

  return {
    action: 'WHATSAPP_SHARE',
    label,
    url,
    encodedMessage,
  };
}

// Sensitive clinical terms that must never be exposed in plaintext notification banners
const SENSITIVE_CLINICAL_PATTERNS = [
  /\b(hiv|aids|std|sti|syphilis|gonorrhea|herpes)\b/gi,
  /\b(cancer|oncology|tumor|malignancy|chemo|radiation)\b/gi,
  /\b(psychiatric|schizophrenia|bipolar|suicide|depression|psychosis)\b/gi,
  /\b(pregnancy|abortion|miscarriage|gynecology)\b/gi,
];

/**
 * Sanitizes notification previews and messages to ensure clinical and PII confidentiality.
 * Retains vital logistical details (ETA, ambulance number, hospital name, token) while
 * masking sensitive medical diagnoses or identifiers.
 */
export function sanitizeNotificationPreview(text: string): string {
  if (!text) return '';
  let cleaned = text;

  // Mask 12-digit Indian Aadhaar sequences
  cleaned = cleaned.replace(/\b\d{4}\s?\d{4}\s?\d{4}\b/g, '[PROTECTED_ID]');

  // Mask phone numbers in body if they look like raw unformatted numbers
  cleaned = cleaned.replace(/(?<=\b(?:phone|mobile|call)\s*[:=-]?\s*)\d{10}\b/gi, '[CONTACT_HIDDEN]');

  // Mask sensitive credentials if included in plaintext (e.g. password: xyz)
  cleaned = cleaned.replace(/(?<=\b(?:password|secret|key)\s*[:=]\s*)[^\s,]+/gi, '[REDACTED_CREDENTIAL]');

  // Scrub sensitive clinical conditions into generic healthcare references
  for (const pattern of SENSITIVE_CLINICAL_PATTERNS) {
    cleaned = cleaned.replace(pattern, '[CONFIDENTIAL_HEALTH_DATA]');
  }

  return cleaned.trim();
}
