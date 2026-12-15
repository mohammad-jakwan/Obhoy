import type { PGlite } from '@electric-sql/pglite';
export declare const SUPABASE_DIR: string;
export declare function migrationFiles(): string[];
export declare function openLocalDb(o?: { folder?: string | null; log?: (m: string) => void }): Promise<{ db: PGlite; fresh: boolean }>;
export declare function callApi<T = Record<string, unknown>>(db: PGlite, fn: string, payload?: unknown): Promise<T>;
export declare function runChecks(db: PGlite): Promise<{ name: string; ok: boolean; error?: string }[]>;
