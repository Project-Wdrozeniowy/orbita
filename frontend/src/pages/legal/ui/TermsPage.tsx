import TERMS from '@/pages/legal/content/terms-of-service.md?raw';
import { LEGAL_STATUS, LEGAL_TERMS_LEAD } from '@/pages/legal/config/legal.const';
import LegalDocumentPage from '@/pages/legal/ui/LegalDocumentPage';
import {
  PRIVACY_POLICY_LABEL,
  PRIVACY_POLICY_PATH,
  TERMS_LABEL,
} from '@/shared/constants/legalDocuments.const';

export default function TermsPage() {
  return (
    <LegalDocumentPage
      title={TERMS_LABEL}
      lead={LEGAL_TERMS_LEAD}
      source={TERMS}
      status={LEGAL_STATUS}
      other={{ to: PRIVACY_POLICY_PATH, label: PRIVACY_POLICY_LABEL }}
    />
  );
}
