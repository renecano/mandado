import { recognizeText, scanDocument } from '../../../modules/ticket-scan';
import type { ScanDeps } from './scan';

export async function captureWithScanner(): Promise<string[]> {
  return (await scanDocument()).pages;
}

export const pickFromGallery = captureWithScanner;

export const deviceScanDeps: ScanDeps = { recognize: recognizeText, discard: () => undefined };
