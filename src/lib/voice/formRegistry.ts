import type { FormFieldSchema } from "./types";

export interface RegisteredFormHandler {
  formId: string;
  getFields: () => FormFieldSchema[];
  setFieldValue: (fieldName: string, value: string) => void;
  submitForm?: () => Promise<void> | void;
  onVoiceSubmitted?: () => void;
}

/**
 * SSR-safe client registry connecting active React forms to the Voice Agent.
 * Tracks `manual_locked` fields so voice never silently overwrites manual user edits.
 */
class VoiceFormRegistry {
  private activeHandler: RegisteredFormHandler | null = null;
  private manualLockedFields = new Set<string>();
  private voiceRetryCounts = new Map<string, number>();

  register(handler: RegisteredFormHandler): () => void {
    this.activeHandler = handler;
    this.manualLockedFields.clear();
    this.voiceRetryCounts.clear();
    return () => {
      if (this.activeHandler?.formId === handler.formId) {
        this.activeHandler = null;
      }
    };
  }

  markManualEdit(fieldName: string): void {
    this.manualLockedFields.add(fieldName);
  }

  unlockField(fieldName: string): void {
    this.manualLockedFields.delete(fieldName);
  }

  isManualLocked(fieldName: string): boolean {
    return this.manualLockedFields.has(fieldName);
  }

  incrementVoiceRetry(fieldName: string): number {
    const next = (this.voiceRetryCounts.get(fieldName) || 0) + 1;
    this.voiceRetryCounts.set(fieldName, next);
    return next;
  }

  resetVoiceRetry(fieldName: string): void {
    this.voiceRetryCounts.delete(fieldName);
  }

  getActiveFormId(): string | undefined {
    return this.activeHandler?.formId;
  }

  getFieldsSnapshot(): FormFieldSchema[] | undefined {
    if (!this.activeHandler) return undefined;
    return this.activeHandler.getFields().map((f) => ({
      ...f,
      manualLocked: this.manualLockedFields.has(f.name),
    }));
  }

  applyFieldValue(fieldName: string, value: string): boolean {
    if (!this.activeHandler) return false;
    this.activeHandler.setFieldValue(fieldName, value);
    this.voiceRetryCounts.delete(fieldName);
    return true;
  }

  async triggerSubmit(): Promise<boolean> {
    if (!this.activeHandler?.submitForm) return false;
    await this.activeHandler.submitForm();
    return true;
  }

  markSubmittedByVoice(): void {
    this.activeHandler?.onVoiceSubmitted?.();
  }
}

export const voiceFormRegistry = new VoiceFormRegistry();
