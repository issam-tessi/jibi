import { useState } from 'react';

import { GymModule } from '@/components/modules/gym-module';
import { PacksModule } from '@/components/modules/packs-module';
import { WorkoutsModule } from '@/components/modules/workouts-module';
import { Screen } from '@/components/screen';
import { Segmented } from '@/components/ui';

type Section = 'gym' | 'workouts' | 'packs';

/** Body habits in one tab: gym check-ins, logged workouts and cigarette packs. */
export default function HealthScreen() {
  const [section, setSection] = useState<Section>('gym');
  return (
    <Screen title="Health">
      <Segmented
        options={[
          { value: 'gym', label: 'Gym' },
          { value: 'workouts', label: 'Workouts' },
          { value: 'packs', label: 'Packs' },
        ]}
        value={section}
        onChange={setSection}
      />
      {section === 'gym' && <GymModule />}
      {section === 'workouts' && <WorkoutsModule />}
      {section === 'packs' && <PacksModule />}
    </Screen>
  );
}
