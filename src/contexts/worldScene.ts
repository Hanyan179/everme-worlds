import { createContext, use, type RefObject } from 'react';
import type { ReadingPlace } from '@/store/readingPlace';
import type { BoundWorld } from '@/lib/worlds';
import type { HomeJourney } from '@/lib/homeJourney';
import type { CometFleet, PointAtShuttle } from '@/lib/cometFleet';

export const WorldSceneContext = createContext<{
  world?: BoundWorld;
  reader?: ReadingPlace;
  closeUp: boolean;
  setCloseUp: (value: boolean) => void;
  readingInPlace: boolean;
  setReadingInPlace: (value: boolean) => void;
  homeJourney?: RefObject<HomeJourney | null>;
  fleet?: CometFleet;
  pointAtShuttle?: RefObject<PointAtShuttle | null>;
}>({ closeUp: false, setCloseUp: () => undefined, readingInPlace: false, setReadingInPlace: () => undefined });

export const useWorldScene = () => use(WorldSceneContext);
