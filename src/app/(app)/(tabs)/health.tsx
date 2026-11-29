import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { GymModule } from '@/components/modules/gym-module';
import { PacksModule } from '@/components/modules/packs-module';
import { WorkoutsModule } from '@/components/modules/workouts-module';
import { ProfileButton } from '@/components/profile-button';
import { Screen } from '@/components/screen';
import { Segmented } from '@/components/ui';

type Section = 'gym' | 'workouts' | 'smoking';

/** Health: gym check-ins, logged workouts and smoking, one segment each. */
export default function HealthScreen() {
  const params = useLocalSearchParams<{ section?: Section }>();
  // Summary links straight to a segment (/health?section=smoking); a new link wins over the last pick.
  const [picked, setPicked] = useState<{ param?: Section; value: Section } | null>(null);
  const section = picked && picked.param === params.section ? picked.value : (params.section ?? 'gym');
  const setSection = (value: Section) => setPicked({ param: params.section, value });
  return (
    <Screen title="Health" right={<ProfileButton />}>
      <Segmented
        options={[
          { value: 'gym', label: 'Gym' },
          { value: 'workouts', label: 'Workouts' },
          { value: 'smoking', label: 'Smoking' },
        ]}
        value={section}
        onChange={setSection}
      />
      {section === 'gym' && <GymModule />}
      {section === 'workouts' && <WorkoutsModule />}
      {section === 'smoking' && <PacksModule />}
    </Screen>
  );
}
