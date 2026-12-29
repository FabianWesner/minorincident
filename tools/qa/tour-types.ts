/** Shared A/B tour schema; each level supplies its setup and finding identifiers and ordered stops. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface TourSetups {}
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface TourFindings {}
export type Finding = keyof TourFindings;
export interface TourStop {
  id: string;
  level: string;
  title: string;
  setup?: keyof TourSetups;
  checkpoint?: string;
  anchor?: string;
  target?: [number, number, number];
  findings?: Finding[];
  wait?: number;
}
