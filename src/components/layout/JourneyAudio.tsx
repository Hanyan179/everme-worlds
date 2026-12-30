// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { openSoundStage } from '@/lib/voyageSound';

// The first click creates the graph. No cookie, stored consent or
// autoplay. In-tab scene changes leave the audio context intact.
export function JourneyAudio({ reading }: { reading: boolean }) {
  const { t } = useTranslation();
  const playerRef = useRef<ReturnType<typeof openSoundStage> | null>(null);
  const [on, setOn] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(
    () => () => {
      playerRef.current?.dispose();
      playerRef.current = null;
    },
    [],
  );
  useEffect(() => {
    playerRef.current?.setReading(reading);
  }, [reading]);
  function silence() {
    playerRef.current?.dispose();
    playerRef.current = null;
    setOn(false);
  }
  function toggle() {
    if (playerRef.current) {
      silence();
      return;
    }
    try {
      const stage = openSoundStage(reading);
      playerRef.current = stage;
      setOn(true);
      setUnavailable(false);
      void stage.started.catch(() => {
        if (playerRef.current === stage) {
          silence();
          setUnavailable(true);
        }
      });
    } catch {
      silence();
      setUnavailable(true);
    }
  }
  const label = t(unavailable ? 'worlds.voyage.soundError' : on ? 'worlds.voyage.soundOff' : 'worlds.voyage.soundOn');
  return (
    <button className="snav-audio" type="button" aria-pressed={on} aria-label={label} title={label} onClick={toggle}>
      {on ? <Volume2 aria-hidden size={17} /> : <VolumeX aria-hidden size={17} />}
      {unavailable && <output>{label}</output>}
    </button>
  );
}
