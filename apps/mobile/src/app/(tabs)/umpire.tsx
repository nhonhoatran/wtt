import { AssignedMatches } from '../../features/umpire/assigned-matches';
import { StaffGate } from '../../features/umpire/staff-gate';

export default function UmpireTab() {
  return <StaffGate><AssignedMatches /></StaffGate>;
}
