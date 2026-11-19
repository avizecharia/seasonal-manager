import * as Joi from 'joi';
/** Normalize explicitly because shared validation disables implicit conversion. */
export const profileName = Joi.string().min(1).max(100).pattern(/^[^\p{Cc}\p{Cf}]*$/u).required();
export const updateProfileSchema = Joi.object({ name: profileName }).unknown(false).prefs({ stripUnknown: false });
export const normalizeProfileInput = (raw: unknown): unknown => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const input = raw as Record<string, unknown>;
  return { ...input, ...(typeof input['name'] === 'string' && !/[\p{Cc}\p{Cf}]/u.test(input['name']) ? { name: input['name'].trim() } : {}) };
};
