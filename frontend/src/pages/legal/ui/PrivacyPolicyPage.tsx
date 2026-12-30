import PRIVACY_POLICY from '@/pages/legal/content/privacy-policy.md?raw';
import { LEGAL_PRIVACY_LEAD, LEGAL_STATUS } from '@/pages/legal/config/legal.const';
import LegalDocumentPage from '@/pages/legal/ui/LegalDocumentPage';
import {
  PRIVACY_POLICY_LABEL,
  TERMS_LABEL,
  TERMS_PATH,
} from '@/shared/constants/legalDocuments.const';

export default function PrivacyPolicyPage() {
  return (
    <LegalDocumentPage
      title={PRIVACY_POLICY_LABEL}
      lead={LEGAL_PRIVACY_LEAD}
      source={PRIVACY_POLICY}
      status={LEGAL_STATUS}
      other={{ to: TERMS_PATH, label: TERMS_LABEL }}
    />
  );
}
