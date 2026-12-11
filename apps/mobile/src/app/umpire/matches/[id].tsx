import { useLocalSearchParams } from 'expo-router';
import { UmpireMatchScreen } from '../../../features/umpire/match-screen';
import { StaffGate } from '../../../features/umpire/staff-gate';

export default function UmpireMatchRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <StaffGate><UmpireMatchScreen key={id} id={id} /></StaffGate>;
}
