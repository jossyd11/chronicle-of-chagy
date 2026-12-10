export interface Rule { id: string; re: RegExp }
export const RULES: Rule[];
export function mask(s: string): string;
export function scanText(text: string, rules?: Rule[]): { rule: string; sample: string }[];
export function scanDir(dir: string): { files: number; findings: { file: string; rule: string; sample: string }[] };
