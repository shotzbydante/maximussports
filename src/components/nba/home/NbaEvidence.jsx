/** The shared pick evidence (components/picks), with NBA logos and names. */

import { EvidenceFold, KeyNumbers, TileNumbers } from '../../picks/PickEvidence';
import { nbaEvidence } from '../../../features/picks/evidence';
import { NbaLogo, TeamText } from './NbaTeamTag';
import { nbaNickname } from './nbaFormat';

function Logo({ team, size }) { return <NbaLogo slug={team?.slug} src={team?.logo} size={size} />; }
const nameOf = (team) => nbaNickname(team?.slug) || team?.shortName || team?.name;
const renderText = (text) => <TeamText text={text} size={15} />;

export function NbaKeyNumbers({ pick }) { return <KeyNumbers stats={nbaEvidence(pick)?.stats} />; }
export function NbaTileNumbers({ pick }) { return <TileNumbers stats={nbaEvidence(pick)?.stats} />; }
export function NbaEvidenceFold({ pick, ...rest }) {
  return <EvidenceFold evidence={nbaEvidence(pick)} Logo={Logo} nameOf={nameOf} renderText={renderText} {...rest} />;
}
