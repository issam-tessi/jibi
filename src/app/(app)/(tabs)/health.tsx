import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { FoodModule } from '@/components/modules/food-module';
import { GymModule } from '@/components/modules/gym-module';
import { PacksModule } from '@/components/modules/packs-module';
import { WorkoutsModule } from '@/components/modules/workouts-module';
import { Screen } from '@/components/screen';
import { Segmented } from '@/components/ui';

type Section = 'gym' | 'workouts' | 'food' | 'packs';
const SECTIONS: Section[] = ['gym', 'workouts', 'food', 'packs'];

/** Body habits in one tab: gym check-ins, logged workouts, food and cigarette packs. `?section=` opens one directly. */
export default function HealthScreen() {
  const params = useLocalSearchParams<{ section?: string; at?: string }>();
  const requested = SECTIONS.find((s) => s === params.section);
  const [picked, setPicked] = useState<{ section: Section; from?: string }>({ section: requested ?? 'gym', from: params.at });
  // A new link (?section=…&at=<time>, e.g. from the quick menu) wins over the last segment the person picked.
  const section = requested && picked.from !== params.at ? requested : picked.section;
  const setSection = (s: Section) => setPicked({ section: s, from: params.at });

  return (
    <Screen title="Health">
      <Segmented
        options={[
          { value: 'gym', label: 'Gym' },
          { value: 'workouts', label: 'Progress' },
          { value: 'food', label: 'Food' },
          { value: 'packs', label: 'Packs' },
        ]}
        value={section}
        onChange={setSection}
      />
      {section === 'gym' && <GymModule />}
      {section === 'workouts' && <WorkoutsModule />}
      {section === 'food' && <FoodModule />}
      {section === 'packs' && <PacksModule />}
    </Screen>
  );
}
