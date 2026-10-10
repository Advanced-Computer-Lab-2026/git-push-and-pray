export const GUC_EMAIL = /^[a-z0-9._+-]+@(?:[a-z0-9-]+\.)*guc\.edu\.eg$/i;

export const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
