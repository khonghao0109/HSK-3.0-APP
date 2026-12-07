import { LEGAL } from '../profile/profile-model';
import { LegalPage } from './privacy';

export default function TermsScreen() {
  return <LegalPage bar={LEGAL.terms.bar} title={LEGAL.terms.title} />;
}
