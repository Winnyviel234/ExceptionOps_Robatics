export function normalizeEmail(value: unknown): string;
export function prepareRegistration(input: { name: unknown; email: unknown; password: unknown }): { email: string; fullName: string; password: string };
export function assertIdentifier(value: unknown, label?: string): string;
export function assertQueryLimit(value: unknown): number;
export function prepareRecord(table: string, payload: Record<string, unknown>, operation?: 'insert' | 'update'): Record<string, unknown>;
export function toBackendError(error: unknown): Error & { code?: string };
