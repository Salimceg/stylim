import { baseAvatarSvg, garmentSvg, thumbnailSvg } from '@stylim/shared';
import type { Item } from './models';
import type { GarmentLayer, GarmentMetadataSuggestion } from '@stylim/shared';
export interface PreparedAsset {
  data: Buffer;
  mimeType: 'image/svg+xml' | 'image/png' | 'image/webp';
}
export interface PreparedAvatar {
  asset: PreparedAsset;
  thumbnail?: PreparedAsset;
}
export interface PreparedGarment {
  metadataSuggestion?: GarmentMetadataSuggestion;
  metadataAnalysis?: 'ready' | 'unavailable';
  asset: PreparedAsset;
  thumbnail: PreparedAsset;
  layer?: GarmentLayer;
}
export interface PreparationContext {
  metadataAnalysisAllowed?: boolean;
  requestId: string;
  avatarAsset?: PreparedAsset;
  onStage?: (stage: string) => Promise<void>;
}
export interface ProviderCapabilities {
  aiProvider: 'mock' | 'openai';
  requiresPhoto: boolean;
  externalProcessing: boolean;
  providerLabel: string;
  canonicalSize: { width: 1024; height: 1536 };
  experimental: boolean;
  imagePreparation?: { model: string; quality: 'low' | 'medium' | 'high' };
  garmentMetadata?: { model: string };
}
export interface VirtualTryOnProvider {
  readonly capabilities: ProviderCapabilities;
  createAvatar(originalImage?: Buffer, context?: PreparationContext): Promise<PreparedAvatar>;
  processGarment(item: Item, originalImage?: Buffer, context?: PreparationContext): Promise<PreparedGarment>;
}
/** Deterministic illustration provider; never claims to reconstruct the uploaded photo. */
export class MockAIProvider implements VirtualTryOnProvider {
  readonly capabilities: ProviderCapabilities = {
    aiProvider: 'mock',
    requiresPhoto: false,
    externalProcessing: false,
    providerLabel: 'Örnek hazırlama',
    canonicalSize: { width: 1024, height: 1536 },
    experimental: false,
  };
  async createAvatar(_image?: Buffer): Promise<PreparedAvatar> {
    return { asset: { data: Buffer.from(baseAvatarSvg()), mimeType: 'image/svg+xml' } };
  }
  async processGarment(item: Item, _image?: Buffer): Promise<PreparedGarment> {
    return {
      asset: { data: Buffer.from(garmentSvg(item)), mimeType: 'image/svg+xml' },
      thumbnail: { data: Buffer.from(thumbnailSvg(item)), mimeType: 'image/svg+xml' },
    };
  }
}
