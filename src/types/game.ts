export type CrestStyle =
  | 'flamengo'
  | 'fluminense'
  | 'botafogo'
  | 'vasco'
  | 'generic';

export interface Team {
  id: string;
  name: string;
  shortName: string;
  stadium?: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  crestStyle: CrestStyle;
}

export interface CareerSave {
  id: string;
  teamId: string;
  leagueName: string;
  seasonYear: number;
  lastPlayed: string;
}
