import DeleteAccountPanel from '@/features/delete-account/DeleteAccountPanel';
import { DANGER_ZONE_TEXT, DANGER_ZONE_TITLE } from '@/pages/settings/config/settingsView.const';

/** Deleting the own account: a confirmation with the date and the consequences, then the request. */
export default function DangerZone() {
  return (
    <section
      aria-labelledby="danger-zone-title"
      className="bg-surface rounded-xl p-6 flex flex-col gap-3 border border-red-300"
    >
      <h2 id="danger-zone-title" className="text-red-600 font-semibold text-lg">
        {DANGER_ZONE_TITLE}
      </h2>
      <DeleteAccountPanel description={DANGER_ZONE_TEXT} />
    </section>
  );
}
