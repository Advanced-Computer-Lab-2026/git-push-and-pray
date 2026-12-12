import mongoose from 'mongoose';
import { AppError } from '../../utils/AppError.js';

// Small input validators shared by the peer-tutor controller and services.

export const userIdOf = (user) => String(user?._id || user?.id || '');

export function requireObjectId(value, field) {
  const id = String(value ?? '').trim();
  if (!mongoose.isValidObjectId(id)) throw new AppError(`${field} must be a valid id.`, 400);
  return id;
}

export function requireObjectIds(values, field, max = 100) {
  if (!Array.isArray(values) || values.length === 0 || values.length > max) {
    throw new AppError(`${field} must be a list of 1 to ${max} ids.`, 400);
  }
  return [...new Set(values.map((value) => requireObjectId(value, field)))];
}

export function requireNumber(value, field, { min = -Infinity, max = Infinity } = {}) {
  const number = Number(value);
  if (value === '' || value === null || value === undefined || !Number.isFinite(number) || number < min || number > max) {
    throw new AppError(`${field} must be a number between ${min} and ${max}.`, 400);
  }
  return number;
}

export function requireEnum(value, allowed, field) {
  if (!allowed.includes(value)) throw new AppError(`${field} must be one of: ${allowed.join(', ')}.`, 400);
  return value;
}

export function requireText(value, field, { min = 1, max = 2000 } = {}) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (text.length < min || text.length > max) {
    throw new AppError(`${field} must be between ${min} and ${max} characters.`, 400);
  }
  return text;
}

export function requireDate(value, field) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) throw new AppError(`${field} must be a valid date.`, 400);
  return date;
}

/** Reads ?page=&limit= with safe bounds. */
export function pageParams(query = {}, defaultLimit = 10) {
  const page = Math.max(1, Math.floor(Number(query.page)) || 1);
  const limit = Math.min(50, Math.max(1, Math.floor(Number(query.limit)) || defaultLimit));
  return { page, limit, skip: (page - 1) * limit };
}

export const pageResult = (items, total, { page, limit }) => ({
  items,
  pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
});
