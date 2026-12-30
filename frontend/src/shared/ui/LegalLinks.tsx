import { Link } from 'react-router';
import {
  PRIVACY_POLICY_LABEL,
  PRIVACY_POLICY_PATH,
  TERMS_LABEL,
  TERMS_PATH,
} from '@/shared/constants/legalDocuments.const';

const LINK =
  'text-sm text-fg-subtle hover:text-fg underline focus-visible:outline-2 focus-visible:outline-accent';

/** The footer's way to the two documents, for guests too. */
export default function LegalLinks() {
  return (
    <>
      <Link to={TERMS_PATH} className={LINK}>
        {TERMS_LABEL}
      </Link>
      <Link to={PRIVACY_POLICY_PATH} className={LINK}>
        {PRIVACY_POLICY_LABEL}
      </Link>
    </>
  );
}
