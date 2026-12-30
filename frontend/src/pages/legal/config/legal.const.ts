/**
 * What the two documents say about themselves (PWDRZ-248). The text is in `content/*.md`, which the
 * project owner reads and approves. Until then `approved` is false and every page says the text is a
 * draft. When the owner has approved the texts and settled the points marked `[Owner to confirm: …]`,
 * set `approved` to true and update the version and the date (see docs/guides/legal-documents.md).
 */
export interface LegalStatus {
  approved: boolean;
  version: string;
  /** The date of this version, as people read it. */
  date: string;
}

export const LEGAL_STATUS: LegalStatus = {
  approved: false,
  version: 'Draft 1',
  date: '30 December 2026',
};

export const LEGAL_STATUS_LABEL = 'Status of this document';
export const LEGAL_DRAFT_TEXT =
  'This document has not been approved by the project owner yet. It describes how Orbita works today and may change before it is approved. Points the owner still has to settle are marked “Owner to confirm”.';
export const LEGAL_TOC_LABEL = 'On this page';
export const LEGAL_OTHER_LABEL = 'Related documents';

export const LEGAL_TERMS_LEAD = 'The rules for using Orbita.';
export const LEGAL_PRIVACY_LEAD =
  'Which personal data Orbita processes, why, for how long, who receives it, and your rights.';
