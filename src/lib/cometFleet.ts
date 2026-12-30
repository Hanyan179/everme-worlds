import type { PublicProduct } from '@everme/api-types';

export type FlightProject = Pick<PublicProduct, 'id' | 'name'>;
export const FLIGHT_GROUP_SIZE = 4;

export interface CometFleet {
  lead: string;
  current: FlightProject;
  members: readonly FlightProject[];
  formation: readonly FlightProject[];
  offset: number;
}

/** Membership comes exclusively from the public portfolio. Its saved order also orders the flights. */
export function cometFleet(
  published: readonly FlightProject[],
  lead: string,
  currentId: string,
  multiple: boolean,
): CometFleet | undefined {
  const first = published.find((item) => item.id === lead);
  if (!first) return undefined;
  const members = multiple ? [first, ...published.filter((item) => item.id !== lead)] : [first];
  const index = members.findIndex((item) => item.id === currentId);
  if (index < 0) return undefined;
  const offset = index - (index % FLIGHT_GROUP_SIZE);
  return {
    lead,
    members,
    current: members[index],
    formation: members.slice(offset, offset + FLIGHT_GROUP_SIZE),
    offset,
  };
}

export type PointAtShuttle = (id: string, x: number, y: number, visible: boolean) => void;
