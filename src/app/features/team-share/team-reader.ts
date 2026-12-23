import { Injectable, inject } from '@angular/core';
import { TEAM_DATA_LOADER } from '../../core/api/team-data';
import {
  importErrorKey,
  readTeamCode,
  readTeamText,
  type ImportNote,
  type ImportResult,
} from '../../game/team/team-import';
import type { TeamData, TeamSet } from '../../game/team/team-set';

/** A team from outside that nobody has said yes to yet. */
export interface ReadTeam {
  readonly ok: true;
  readonly data: TeamData;
  readonly team: readonly TeamSet[];
  readonly notes: readonly ImportNote[];
}

export interface ReadFailure {
  readonly ok: false;
  /** English source text. */
  readonly error: string;
  /** The name lists could not be loaded: trying again can help. */
  readonly retry: boolean;
}

/** Turns untrusted text or a link into a team for the preview. Changes nothing. */
@Injectable({ providedIn: 'root' })
export class TeamReader {
  private readonly load = inject(TEAM_DATA_LOADER);

  /** A link, a code, Showdown text or the app's JSON. */
  text(text: string): Promise<ReadTeam | ReadFailure> {
    return this.read((data) => readTeamText(text, data));
  }

  /** The `:code` of a shared link. */
  code(code: string): Promise<ReadTeam | ReadFailure> {
    return this.read((data) => readTeamCode(code, data));
  }

  private async read(how: (data: TeamData) => ImportResult): Promise<ReadTeam | ReadFailure> {
    let data: TeamData;
    try {
      data = await this.load();
    } catch {
      return { ok: false, error: 'Could not load it. Check your connection.', retry: true };
    }
    const result = how(data);
    return result.ok
      ? { ...result, data }
      : { ok: false, error: importErrorKey(result.error), retry: false };
  }
}
