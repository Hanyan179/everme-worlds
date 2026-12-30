import { useEffect, useMemo, useState } from 'react';
import { useRouterState } from '@tanstack/react-router';
import { useHardwareGpu } from '@/hooks/useHardwareGpu';
import { stripLocalePrefix } from '@/i18n/start-i18n';
import { isBotUserAgent } from '@/lib/bot';
import { worldScene, localSeason, publicSurface, studyLens } from '@/lib/worlds';
import { useWorldScene } from '@/contexts/worldScene';
import { setRouteScene } from '@/store/evermeStage';
import { readingScenery } from '@/store/readingPlace';
import { moveBoat } from '@/store/arrivalLens';
import { scrubTo } from '@/store/landscapeWalk';
import { harborStop } from '@/lib/voyage';
import BackdropErrorBoundary from './BackdropErrorBoundary';
import { dropSpaceWorker, loadHorizon } from './prewarm';

/** One persistent public scene, selected by route and Earth location.
 * Bound resources share the persistent scene; ordinary reading pauses it.
 */
export default function SpaceBackdropShell() {
  const location = useRouterState({ select: (s) => s.location });
  const bare = stripLocalePrefix(location.pathname);
  const { world, reader, closeUp, readingInPlace, homeJourney, fleet, pointAtShuttle } = useWorldScene();
  const scene = reader?.scene ?? worldScene(bare, world, location.search);
  const season = localSeason(scene);
  const reading = !reader && publicSurface(bare, world) === 'reading';

  const isBot = useMemo(() => typeof navigator !== 'undefined' && isBotUserAgent(navigator.userAgent), []);
  const hardwareGpu = useHardwareGpu();
  const [renderer, setRenderer] = useState<Awaited<ReturnType<typeof loadHorizon>> | null>(null);
  const [failed, setFailed] = useState(false);
  // Preview agents also skip the renderer. Give them the same still as a software-only device.
  const staticOnly = isBot || hardwareGpu === false || failed;
  useEffect(() => {
    if (isBot || reading || renderer || hardwareGpu !== true) return;
    let active = true;
    void loadHorizon()
      .then((module) => {
        if (active) setRenderer(module);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [hardwareGpu, isBot, reading, renderer]);

  // 同步当前路由所属自然场景（TransitionLayer 与首页点击也会提前前瞻触发，此处兜底浏览器前进/后退与直达）
  useEffect(() => {
    // Leave the last planet in place under the paper, including its rotation and zoom.
    if (!reading) setRouteScene(scene);
    // The opening releases its gesture on unmount. Take over that same
    // crossing so the tide stays alive without rowing on the reader's behalf.
    if (reader?.pier) {
      const { ride } = reader.pier;
      if (ride && !ride.still) moveBoat(ride.distance);
      else scrubTo('orbital-cosmos', 'hearth-ridge', false, harborStop);
    }
  }, [bare, scene, reading, reader?.pier]);

  useEffect(() => {
    if (!staticOnly) return;
    dropSpaceWorker();
    document.documentElement.classList.add('no-gpu');
    return () => document.documentElement.classList.remove('no-gpu');
  }, [staticOnly]);

  useEffect(() => {
    const onFs = () => {
      document.documentElement.classList.toggle('fs-active', document.fullscreenElement !== null);
    };
    document.addEventListener('fullscreenchange', onFs);
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
      document.documentElement.classList.remove('fs-active');
    };
  }, []);

  if (staticOnly || !renderer || hardwareGpu !== true) return null;
  const EvermeHorizonWorld = renderer.default;

  return (
    <BackdropErrorBoundary fallback={null} onError={() => setFailed(true)}>
      <EvermeHorizonWorld
        season={season}
        onUnavailable={() => setFailed(true)}
        initialScene={scene}
        closeUp={closeUp}
        fleet={fleet}
        pointAtShuttle={pointAtShuttle}
        studyMode={reader?.pier !== undefined ? 'about' : studyLens(bare, scene)}
        scenicReading={!!readingScenery(reader)}
        pierView={reader?.pier?.bearing}
        homeJourney={homeJourney}
        paused={readingInPlace || reading || reader?.pier?.ride?.still === true}
      />
    </BackdropErrorBoundary>
  );
}
