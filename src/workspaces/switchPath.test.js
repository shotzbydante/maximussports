import { describe, it, expect } from 'vitest';
import { buildSwitchPath, SPORT_SECTIONS } from './switchPath';
import { WORKSPACE_LIST, WORKSPACES, WorkspaceId } from './config';

const NCAAM = WORKSPACES[WorkspaceId.CBB];
const NFL = WORKSPACES[WorkspaceId.NFL];
const MLB = WORKSPACES[WorkspaceId.MLB];
const NBA = WORKSPACES[WorkspaceId.NBA];

describe('buildSwitchPath', () => {
  it('sends an NFL team page to the NCAAM teams list, not a missing team', () => {
    expect(buildSwitchPath('/teams/chicago-bears', NCAAM)).toBe('/ncaam/teams');
  });

  it('never carries a team or matchup slug into any sport', () => {
    for (const ws of WORKSPACE_LIST) {
      expect(buildSwitchPath('/teams/some-team', ws)).toBe(`${ws.routeBase}/teams`);
      expect(buildSwitchPath('/games/a-vs-b', ws)).toBe(`${ws.routeBase}/games`);
    }
  });

  it('lands on home when the target sport lacks the section', () => {
    expect(buildSwitchPath('/ask', NCAAM)).toBe('/ncaam');
    expect(buildSwitchPath('/season-model', NBA)).toBe('/nba');
    expect(buildSwitchPath('/compare', NFL)).toBe('/nfl');
    expect(buildSwitchPath('/trends', MLB)).toBe('/mlb');
  });

  it('keeps shared sections', () => {
    expect(buildSwitchPath('/insights', MLB)).toBe('/mlb/insights');
    expect(buildSwitchPath('/news', NFL)).toBe('/nfl/news');
    expect(buildSwitchPath('/season-model', NFL)).toBe('/nfl/season-model');
  });

  it('goes home from a sport home', () => {
    expect(buildSwitchPath('/', NFL)).toBe('/nfl');
    expect(buildSwitchPath('', NCAAM)).toBe('/ncaam');
  });

  it('respects the bracketology capability', () => {
    const expected = NBA.capabilities.bracketology ? '/nba/bracketology' : '/nba';
    expect(buildSwitchPath('/bracketology', NBA)).toBe(expected);
    expect(buildSwitchPath('/bracketology', NFL)).toBe('/nfl');
  });

  it('has a section list for every sport', () => {
    for (const ws of WORKSPACE_LIST) expect(SPORT_SECTIONS[ws.id]).toBeDefined();
  });
});
