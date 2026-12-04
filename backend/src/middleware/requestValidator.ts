import { Request, Response, NextFunction } from 'express';

export type ValidatorRule<T = any> = (val: T, key: string) => string | null;

export interface FieldValidationSchema {
  [field: string]: {
    required?: boolean;
    type?: 'string' | 'number' | 'boolean' | 'object' | 'array';
    custom?: (val: any) => boolean | string;
    enum?: readonly any[];
    min?: number;
    max?: number;
    pattern?: RegExp;
    sanitize?: (val: any) => any;
  };
}

/**
 * Standard Coordinates Validator: Latitude must be between -90 and 90, Longitude between -180 and 180
 */
export function isValidLatitude(lat: any): boolean {
  const n = typeof lat === 'number' ? lat : parseFloat(lat);
  return !isNaN(n) && isFinite(n) && n >= -90 && n <= 90;
}

export function isValidLongitude(lng: any): boolean {
  const n = typeof lng === 'number' ? lng : parseFloat(lng);
  return !isNaN(n) && isFinite(n) && n >= -180 && n <= 180;
}

/**
 * Standard Indian Phone Validator (10 digits starting with 6-9, optional +91/0 prefix)
 */
export function isValidIndianPhone(phone: any): boolean {
  if (typeof phone !== 'string') return false;
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10 && /^[6-9]/.test(digits)) return true;
  if (digits.length === 12 && digits.startsWith('91') && /^[6-9]/.test(digits.slice(2))) return true;
  if (digits.length === 11 && digits.startsWith('0') && /^[6-9]/.test(digits.slice(1))) return true;
  return false;
}

/**
 * Validates request body, query, or params against a declarative schema.
 * Rejects invalid requests with HTTP 400 and structured error details.
 */
export function validateRequest(
  schema: FieldValidationSchema,
  target: 'body' | 'query' | 'params' = 'body'
) {
  return (req: Request, res: Response, next: NextFunction) => {
    const data = req[target] || {};
    const errors: Array<{ field: string; message: string }> = [];

    for (const [field, rules] of Object.entries(schema)) {
      const val = data[field];

      // Check required
      if (rules.required && (val === undefined || val === null || val === '')) {
        errors.push({ field, message: `${field} is required.` });
        continue;
      }

      // If optional and not provided, skip further checks
      if (val === undefined || val === null || val === '') {
        continue;
      }

      // Check type
      if (rules.type) {
        if (rules.type === 'array') {
          if (!Array.isArray(val)) {
            errors.push({ field, message: `${field} must be an array.` });
            continue;
          }
        } else if (rules.type === 'number') {
          const num = typeof val === 'number' ? val : Number(val);
          if (isNaN(num)) {
            errors.push({ field, message: `${field} must be a valid number.` });
            continue;
          }
        } else if (typeof val !== rules.type) {
          errors.push({ field, message: `${field} must be of type ${rules.type}.` });
          continue;
        }
      }

      // Check enum
      if (rules.enum && !rules.enum.includes(val)) {
        errors.push({
          field,
          message: `${field} must be one of: ${rules.enum.join(', ')}. Received: ${val}.`,
        });
        continue;
      }

      // Check min / max for numbers or string lengths
      if (rules.min !== undefined) {
        if (typeof val === 'number' && val < rules.min) {
          errors.push({ field, message: `${field} must be at least ${rules.min}.` });
          continue;
        }
        if (typeof val === 'string' && val.length < rules.min) {
          errors.push({ field, message: `${field} must be at least ${rules.min} characters.` });
          continue;
        }
      }

      if (rules.max !== undefined) {
        if (typeof val === 'number' && val > rules.max) {
          errors.push({ field, message: `${field} must not exceed ${rules.max}.` });
          continue;
        }
        if (typeof val === 'string' && val.length > rules.max) {
          errors.push({ field, message: `${field} must not exceed ${rules.max} characters.` });
          continue;
        }
      }

      // Check pattern
      if (rules.pattern && typeof val === 'string' && !rules.pattern.test(val)) {
        errors.push({ field, message: `${field} format is invalid.` });
        continue;
      }

      // Check custom
      if (rules.custom) {
        const customRes = rules.custom(val);
        if (customRes === false) {
          errors.push({ field, message: `${field} validation failed.` });
          continue;
        } else if (typeof customRes === 'string') {
          errors.push({ field, message: customRes });
          continue;
        }
      }
    }

    if (errors.length > 0) {
      return res.status(400).json({
        status: 'fail',
        code: 'VALIDATION_ERROR',
        message: 'Request payload validation failed.',
        errors,
      });
    }

    next();
  };
}

