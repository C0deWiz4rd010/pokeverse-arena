/** The shipped team data for specs, without `fetch`. */
import dexFile from '../../../../public/data/dex-index.json';
import teamFile from '../../../../public/data/team-data.json';
import type { TeamData } from '../../game/team/team-set';
import { parseDexIndex } from './dex-index';
import { parseTeamData } from './team-data';

export const shippedTeamFile = teamFile;
export const shippedTeamData = (): TeamData => parseTeamData(teamFile, parseDexIndex(dexFile));
