/** The shared pick evidence (components/picks), with college logos and names. */

import { EvidenceFold, KeyNumbers, TileNumbers } from '../picks/PickEvidence';
import { ncaamEvidence } from '../../features/picks/evidence';
import { NcaamLogo, TeamText } from './NcaamTeamTag';
import { teamsOf } from './ncaamFormat';

function Logo({ team, size }) { return <NcaamLogo src={team?.logo} size={size} />; }
const nameOf = (team) => team?.name;

export function NcaamKeyNumbers({ pick, detail }) { return <KeyNumbers stats={ncaamEvidence(pick, detail)?.stats} />; }
export function NcaamTileNumbers({ pick }) { return <TileNumbers stats={ncaamEvidence(pick)?.stats} />; }
export function NcaamEvidenceFold({ pick, detail, ...rest }) {
  const teams = teamsOf(pick);
  return (
    <EvidenceFold
      evidence={ncaamEvidence(pick, detail)}
      Logo={Logo}
      nameOf={nameOf}
      renderText={(text) => <TeamText text={text} teams={teams} size={15} />}
      {...rest}
    />
  );
}
