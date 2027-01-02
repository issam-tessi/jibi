import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { UpdateBanner } from '@/components/update-banner';
import { CigaretteProvider } from '@/providers/cigarette-provider';
import { ClaudeProvider } from '@/providers/claude-provider';
import { FinanceProvider } from '@/providers/finance-provider';
import { FoodProvider } from '@/providers/food-provider';
import { GymProvider } from '@/providers/gym-provider';
import { PanicProvider, usePanicActive } from '@/providers/panic-provider';
import { PeopleProvider } from '@/providers/people-provider';
import { PlanProvider } from '@/providers/plan-provider';
import { PrayerProvider } from '@/providers/prayer-provider';
import { WorkoutProvider } from '@/providers/workout-provider';
import { PrivacyProvider } from '@/providers/privacy-provider';
import { SessionProvider } from '@/providers/session-provider';

export default function AppLayout() {
  return (
    <FinanceProvider>
      <PlanProvider>
      <CigaretteProvider>
      <PeopleProvider>
      <GymProvider>
      <PrayerProvider>
      <WorkoutProvider>
      <SessionProvider>
      <FoodProvider>
      <ClaudeProvider>
      <PrivacyProvider>
      <PanicProvider>
      <PanicStatusBar />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="entry" options={{ presentation: 'modal' }} />
        <Stack.Screen name="edit/[id]" options={{ presentation: 'modal' }} />
        <Stack.Screen name="category/[id]" options={{ presentation: 'modal' }} />
        <Stack.Screen name="history" options={{ presentation: 'modal' }} />
        <Stack.Screen name="smoke" options={{ presentation: 'modal' }} />
        <Stack.Screen name="smokes-day" options={{ presentation: 'modal' }} />
        <Stack.Screen name="workout" options={{ presentation: 'modal' }} />
        <Stack.Screen name="session" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
        <Stack.Screen name="routine/[id]" options={{ presentation: 'modal' }} />
        <Stack.Screen name="visit/[id]" options={{ presentation: 'modal' }} />
        <Stack.Screen name="panic" options={{ presentation: 'modal' }} />
        <Stack.Screen name="quick" options={{ presentation: 'transparentModal', animation: 'none' }} />
        <Stack.Screen name="bill/[id]" options={{ presentation: 'modal' }} />
        <Stack.Screen name="meal/[id]" options={{ presentation: 'modal' }} />
        <Stack.Screen name="food-goal" options={{ presentation: 'modal' }} />
        <Stack.Screen name="people" options={{ presentation: 'modal' }} />
        <Stack.Screen name="person/[id]" options={{ presentation: 'modal' }} />
      </Stack>
      <UpdateBanner />
      </PanicProvider>
      </PrivacyProvider>
      </ClaudeProvider>
      </FoodProvider>
      </SessionProvider>
      </WorkoutProvider>
      </PrayerProvider>
      </GymProvider>
      </PeopleProvider>
      </CigaretteProvider>
      </PlanProvider>
    </FinanceProvider>
  );
}

/** Panic mode is always dark, so the status bar needs light content whatever the system theme. */
function PanicStatusBar() {
  return usePanicActive() ? <StatusBar style="light" /> : null;
}
