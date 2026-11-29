import { PrayerModule } from '@/components/modules/prayer-module';
import { ProfileButton } from '@/components/profile-button';
import { Screen } from '@/components/screen';

export default function PrayerScreen() {
  return (
    <Screen title="Prayer" right={<ProfileButton />}>
      <PrayerModule />
    </Screen>
  );
}
