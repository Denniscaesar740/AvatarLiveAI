import type { ViduCallMode } from './vidu';

export interface AvatarConfiguration {
  persona: string;
  voice: string;
  callMode: ViduCallMode;
  enableRecording: boolean;
}

export interface Avatar {
  id: string;
  name: string;
  description: string;
  referenceImageUrl: string;
  referenceImageName?: string;
  referenceImageSize?: number;
  referenceImageWidth?: number;
  referenceImageHeight?: number;
  consentConfirmed: boolean;
  configuration: AvatarConfiguration;
  createdAt: string;
  updatedAt: string;
}

export interface CreateAvatarInput {
  name: string;
  description: string;
  referenceImageUrl: string;
  referenceImageName?: string;
  referenceImageSize?: number;
  referenceImageWidth?: number;
  referenceImageHeight?: number;
  consentConfirmed: boolean;
  configuration: AvatarConfiguration;
}
