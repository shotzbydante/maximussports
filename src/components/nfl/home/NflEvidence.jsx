/** The shared pick evidence (components/picks), with NFL logos and names. */

import { EvidenceFold, KeyNumbers, TileNumbers } from '../../picks/PickEvidence';
import { nflEvidence } from '../../../features/picks/evidence';
import NflLogo from '../NflLogo';
import { TeamText } from './NflTeamTag';

function Logo({ team, size }) { return <NflLogo slug={team?.slug} src={team?.logo} size={size} />; }
const nameOf = (team) => team?.shortName || team?.name;
const renderText = (text) => <TeamText text={text} abbrev size={15} />;

export function NflKeyNumbers({ pick }) { return <KeyNumbers stats={nflEvidence(pick)?.stats} />; }
export function NflTileNumbers({ pick }) { return <TileNumbers stats={nflEvidence(pick)?.stats} />; }
export function NflEvidenceFold({ pick, ...rest }) {
  return <EvidenceFold evidence={nflEvidence(pick)} Logo={Logo} nameOf={nameOf} renderText={renderText} {...rest} />;
}
