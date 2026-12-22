import type { Plugin } from 'vite';
export interface SaveFile { ts: number; neuf?: boolean; [k: string]: unknown }
export function readSave(dir: string): SaveFile | null;
export function writeSave(dir: string, text: string): boolean;
export function pushSave(repo: string, dir: string): Promise<string>;
export function pullSave(repo: string): Promise<SaveFile | null>;
export function savesPlugin(): Plugin;
