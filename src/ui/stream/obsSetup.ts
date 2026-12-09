import {
  FIT_TRANSFORM,
  GAME_INPUT,
  OVERLAY_INPUT,
  PROFILE_NAME,
  SCENE_NAME,
  captureSettings,
  h264Encoder,
  overlaySettings,
  pickCaptureKind,
  pickGameWindow,
  profileParams,
  videoSettings,
  windowProperty,
} from '../../core/stream/obs';
import { isIngestUrl, isStreamKey, type StreamPreset } from '../../core/stream/kickIngest';
import { ObsError, type ObsClient } from './ObsClient';

export interface SetupInput {
  ingest: { url: string; key: string };
  preset: StreamPreset;
  overlayUrl: string | null;
  /** Window titles that identify the game's browser window. */
  gameTitles: string[];
}

export interface SetupReport {
  encoder: string;
  captureKind: string | null;
  windowFound: boolean;
  overlay: boolean;
  profileCreated: boolean;
}

/**
 * One-click OBS setup for Kick, in a profile and scene of its own so the streamer's other OBS
 * settings stay untouched:
 * 1. profile "YAWA ZONE GENESIS": Simple output, H.264 (keeps a hardware encoder), CBR, the
 *    preset's bitrate (never above 8,000 kbps), 2 s keyframes, AAC 160 kbps, 48 kHz stereo;
 * 2. video: 1920 × 1080 canvas, output and fps from the preset;
 * 3. stream: Kick's RTMPS URL and key, fetched for the streamer (never typed, never stored);
 * 4. scene "YAWA ZONE GENESIS": the game window capture fitted to the canvas, the overlay on top.
 */
export async function setUpObsForKick(obs: ObsClient, input: SetupInput, step: (text: string) => void = () => undefined): Promise<SetupReport> {
  if (!isIngestUrl(input.ingest.url) || !isStreamKey(input.ingest.key)) throw new ObsError('Kick returned an unexpected stream address. Reconnect streaming and try again.');

  step('Checking OBS…');
  const status = await obs.call('GetStreamStatus');
  if (status.outputActive === true) throw new ObsError('OBS is already streaming. End that stream first.');

  step('Creating the YAWA ZONE GENESIS profile…');
  const profiles = await obs.call<{ currentProfileName?: string; profiles?: string[] }>('GetProfileList');
  // read the encoder while the streamer's own profile is current, to keep their hardware encoder
  const cur = await obs.call<{ parameterValue?: string | null }>('GetProfileParameter', { parameterCategory: 'SimpleOutput', parameterName: 'StreamEncoder' }).catch(() => ({ parameterValue: null }));
  const encoder = h264Encoder(cur.parameterValue);
  const profileCreated = !(profiles.profiles ?? []).includes(PROFILE_NAME);
  if (profileCreated) await obs.call('CreateProfile', { profileName: PROFILE_NAME });
  if (profiles.currentProfileName !== PROFILE_NAME) await obs.call('SetCurrentProfile', { profileName: PROFILE_NAME });

  step('Applying Kick quality settings…');
  for (const [parameterCategory, parameterName, parameterValue] of profileParams(input.preset, encoder)) {
    await obs.call('SetProfileParameter', { parameterCategory, parameterName, parameterValue });
  }
  await obs.call('SetVideoSettings', videoSettings(input.preset));

  step('Adding your Kick stream address…');
  await obs.call('SetStreamServiceSettings', {
    streamServiceType: 'rtmp_custom',
    streamServiceSettings: { server: input.ingest.url, key: input.ingest.key, use_auth: false, bwtest: false },
  });

  step('Building the YAWA ZONE GENESIS scene…');
  const scenes = await obs.call<{ scenes?: { sceneName?: string }[] }>('GetSceneList');
  if (!(scenes.scenes ?? []).some((s) => s.sceneName === SCENE_NAME)) await obs.call('CreateScene', { sceneName: SCENE_NAME });
  const kinds = (await obs.call<{ inputKinds?: string[] }>('GetInputKindList', { unversioned: false })).inputKinds ?? [];
  const inputs = new Set(((await obs.call<{ inputs?: { inputName?: string }[] }>('GetInputList')).inputs ?? []).map((i) => i.inputName));

  const ensureInScene = async (sourceName: string): Promise<number> => {
    try {
      return Number((await obs.call<{ sceneItemId?: number }>('GetSceneItemId', { sceneName: SCENE_NAME, sourceName })).sceneItemId);
    } catch (err) {
      if (err instanceof ObsError && err.code === 600) return Number((await obs.call<{ sceneItemId?: number }>('CreateSceneItem', { sceneName: SCENE_NAME, sourceName })).sceneItemId);
      throw err;
    }
  };
  const ensureInput = async (inputName: string, inputKind: string, inputSettings: Record<string, unknown>): Promise<number> => {
    if (inputs.has(inputName)) {
      await obs.call('SetInputSettings', { inputName, inputSettings, overlay: true });
      return ensureInScene(inputName);
    }
    return Number((await obs.call<{ sceneItemId?: number }>('CreateInput', { sceneName: SCENE_NAME, inputName, inputKind, inputSettings, sceneItemEnabled: true })).sceneItemId);
  };

  // the game: a window capture where the platform has one, else the whole display
  const captureKind = pickCaptureKind(kinds);
  let windowFound = false;
  let gameItem: number | null = null;
  if (captureKind) {
    gameItem = await ensureInput(GAME_INPUT, captureKind, captureSettings(captureKind));
    const prop = windowProperty(captureKind);
    if (prop) {
      const items = (await obs.call<{ propertyItems?: { itemName?: unknown; itemValue?: unknown; itemEnabled?: unknown }[] }>('GetInputPropertiesListPropertyItems', { inputName: GAME_INPUT, propertyName: prop }).catch(() => ({ propertyItems: [] }))).propertyItems ?? [];
      const win = pickGameWindow(items, input.gameTitles);
      if (win !== null) {
        await obs.call('SetInputSettings', { inputName: GAME_INPUT, inputSettings: { [prop]: win }, overlay: true });
        windowFound = true;
      }
    }
    await obs.call('SetSceneItemTransform', { sceneName: SCENE_NAME, sceneItemId: gameItem, sceneItemTransform: FIT_TRANSFORM });
  }

  // the overlay, always drawn above the game
  let overlay = false;
  if (input.overlayUrl && kinds.includes('browser_source')) {
    const item = await ensureInput(OVERLAY_INPUT, 'browser_source', overlaySettings(input.overlayUrl));
    const list = (await obs.call<{ sceneItems?: unknown[] }>('GetSceneItemList', { sceneName: SCENE_NAME })).sceneItems ?? [];
    await obs.call('SetSceneItemIndex', { sceneName: SCENE_NAME, sceneItemId: item, sceneItemIndex: Math.max(0, list.length - 1) });
    overlay = true;
  }

  await obs.call('SetCurrentProgramScene', { sceneName: SCENE_NAME });
  step('OBS is ready for Kick.');
  return { encoder, captureKind, windowFound, overlay, profileCreated };
}
