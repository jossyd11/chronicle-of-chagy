import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { KICK_LIMITS, PRESETS, clampToKick, isIngestUrl, isStreamKey, presetById, presetForUpload, publishUri, streamHealth } from '../src/core/stream/kickIngest';
import { GAME_INPUT, OVERLAY_INPUT, PROFILE_NAME, SCENE_NAME, h264Encoder, obsAuth, pickCaptureKind, pickGameWindow, profileParams, sampleFromStatus, videoSettings } from '../src/core/stream/obs';

beforeEach(() => {
  (globalThis as unknown as { window: unknown }).window = { setTimeout, clearTimeout };
});
afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

describe('Kick ingest limits', () => {
  it('every preset stays inside Kick\'s limits, best first', () => {
    for (const p of PRESETS) {
      expect(p.videoKbps).toBeLessThanOrEqual(KICK_LIMITS.maxVideoKbps);
      expect(p.width).toBeLessThanOrEqual(1920);
      expect(p.height).toBeLessThanOrEqual(1080);
      expect(p.fps).toBeLessThanOrEqual(60);
    }
    expect(PRESETS[0]).toMatchObject({ width: 1920, height: 1080, fps: 60, videoKbps: 8000 });
    expect(PRESETS.map((p) => p.needsMbps)).toEqual([...PRESETS.map((p) => p.needsMbps)].sort((a, b) => b - a));
  });

  it('anything requested is clamped to 8,000 kbps, 1080p and 60 fps, with even sizes', () => {
    fc.assert(fc.property(fc.integer({ min: -100, max: 10_000 }), fc.integer({ min: -100, max: 10_000 }), fc.integer({ min: -10, max: 500 }), fc.integer({ min: -10, max: 100_000 }), (w, h, fps, kbps) => {
      const c = clampToKick({ width: w, height: h, fps, videoKbps: kbps });
      return c.width <= 1920 && c.height <= 1080 && c.width % 2 === 0 && c.height % 2 === 0 && c.fps >= 1 && c.fps <= 60 && c.videoKbps >= 500 && c.videoKbps <= 8000;
    }));
    expect(clampToKick({ width: 3840, height: 2160, fps: 120, videoKbps: 20_000 })).toEqual({ width: 1920, height: 1080, fps: 60, videoKbps: 8000 });
  });

  it('picks a preset the upload speed can carry', () => {
    expect(presetForUpload(50).id).toBe('max');
    expect(presetForUpload(10).id).toBe('high');
    expect(presetForUpload(7.5).id).toBe('balanced');
    expect(presetForUpload(1).id).toBe('saver');
    expect(presetForUpload(null).id).toBe('high');
    expect(presetById('nope').id).toBe('high');
  });

  it('only RTMP(S) ingest addresses and plain keys are accepted', () => {
    expect(isIngestUrl('rtmps://fa723fc1b171.global-contribute.live-video.net:443/app/')).toBe(true);
    expect(isIngestUrl('https://evil.example/app')).toBe(false);
    expect(isIngestUrl('rtmps://user:pw@host/app')).toBe(false);
    expect(isIngestUrl(42)).toBe(false);
    expect(isStreamKey('sk_us-west-2_AbC123xyz')).toBe(true);
    expect(isStreamKey('has space in it')).toBe(false);
    expect(publishUri('rtmps://h:443/app/', 'KEY123456')).toBe('rtmps://h:443/app/KEY123456');
  });

  it('stream health: bitrate, drops and plain advice', () => {
    const p = presetById('high');
    const a = { at: 0, bytes: 0, totalFrames: 0, skippedFrames: 0, congestion: 0, reconnecting: false };
    expect(streamHealth(a, { ...a, at: 2000, bytes: 1_500_000, totalFrames: 120 }, p)).toMatchObject({ kbps: 6000, dropPct: 0, verdict: 'excellent' });
    expect(streamHealth(a, { ...a, at: 2000, bytes: 1_000_000, totalFrames: 120, skippedFrames: 12 }, p)).toMatchObject({ verdict: 'struggling', advice: expect.stringContaining('BALANCED') });
    expect(streamHealth(a, { ...a, at: 1000, reconnecting: true }, p).verdict).toBe('reconnecting');
  });
});

describe('OBS setup plan', () => {
  it('authentication matches the obs-websocket v5 reference', async () => {
    // reference values from the obs-websocket protocol docs: password "supersecretpassword"
    expect(await obsAuth('supersecretpassword', 'lM1GncleQOaCu9lT1yeUZhFYnqhsLLP1G5lAGo3ixaI=', '+IxH4CnCiqpX1rM9scsNynZzbOe4KhDeYcTNS3PDaeY=')).toBe('1Ct943GAT+6YQUUX47Ia/ncufilbe6+oD6lY+5kaCu4=');
  });

  it('profile parameters: Simple output, H.264, capped CBR bitrate, 160 kbps AAC, 48 kHz stereo', () => {
    const params = Object.fromEntries(profileParams(presetById('max'), 'jim_nvenc').map(([c, n, v]) => [`${c}.${n}`, v]));
    expect(params).toMatchObject({ 'Output.Mode': 'Simple', 'SimpleOutput.StreamEncoder': 'jim_nvenc', 'SimpleOutput.VBitrate': '8000', 'SimpleOutput.ABitrate': '160', 'Audio.SampleRate': '48000', 'Audio.ChannelSetup': 'Stereo' });
    expect(h264Encoder('obs_nvenc_hevc_tex')).toBe('x264');
    expect(h264Encoder(undefined)).toBe('x264');
    expect(videoSettings(presetById('balanced'))).toEqual({ baseWidth: 1920, baseHeight: 1080, outputWidth: 1280, outputHeight: 720, fpsNumerator: 60, fpsDenominator: 1 });
  });

  it('picks the right capture and finds the game window by title', () => {
    expect(pickCaptureKind(['browser_source', 'monitor_capture', 'window_capture'])).toBe('window_capture');
    expect(pickCaptureKind(['xshm_input', 'xcomposite_input'])).toBe('xcomposite_input');
    expect(pickCaptureKind(['browser_source'])).toBeNull();
    const items = [{ itemName: '[explorer.exe]: Desktop', itemValue: 'a' }, { itemName: '[chrome.exe]: Chronicle of CHAGY - Google Chrome', itemValue: 'b' }];
    expect(pickGameWindow(items, ['Chronicle of CHAGY'])).toBe('b');
    expect(pickGameWindow(items, ['Nope'])).toBeNull();
  });

  it('reads OBS stream status into a health sample', () => {
    expect(sampleFromStatus({ outputActive: true, outputBytes: 10, outputTotalFrames: 5, outputSkippedFrames: 1, outputCongestion: 0.2, outputDuration: 3000 }, 9)).toEqual({ at: 9, active: true, reconnecting: false, bytes: 10, totalFrames: 5, skippedFrames: 1, congestion: 0.2, durationMs: 3000 });
  });
});

// ---------- a stand-in OBS (obs-websocket v5 over a fake socket) ----------

interface FakeObs {
  password: string | null;
  profiles: string[];
  currentProfile: string;
  params: Map<string, string>;
  video: Record<string, unknown> | null;
  service: Record<string, unknown> | null;
  scenes: Map<string, { id: number; source: string; index: number; transform?: unknown }[]>;
  inputs: Map<string, { kind: string; settings: Record<string, unknown> }>;
  programScene: string;
  streaming: boolean;
  log: string[];
}

function fakeObs(opts: { password?: string | null; kinds?: string[]; streaming?: boolean } = {}) {
  const obs: FakeObs = {
    password: opts.password === undefined ? 'hunter22' : opts.password,
    profiles: ['Untitled'],
    currentProfile: 'Untitled',
    params: new Map([['Untitled/SimpleOutput.StreamEncoder', 'nvenc']]),
    video: null,
    service: null,
    scenes: new Map([['Scene', []]]),
    inputs: new Map(),
    programScene: 'Scene',
    streaming: !!opts.streaming,
    log: [],
  };
  const kinds = opts.kinds ?? ['browser_source', 'window_capture', 'monitor_capture', 'wasapi_input_capture'];
  const salt = 'c2FsdHNhbHQ=';
  const challenge = 'Y2hhbGxlbmdl';
  let nextItem = 1;
  const factory = (url: string) => {
    obs.log.push(`open ${url}`);
    const ws = {
      readyState: 0,
      onopen: null as ((e: Event) => unknown) | null,
      onmessage: null as ((e: MessageEvent) => unknown) | null,
      onclose: null as ((e: CloseEvent) => unknown) | null,
      onerror: null as ((e: Event) => unknown) | null,
      send: (raw: string) => void handle(JSON.parse(raw)),
      close: () => { ws.readyState = 3; },
    };
    const reply = (m: unknown) => setTimeout(() => ws.onmessage?.({ data: JSON.stringify(m) } as MessageEvent), 0);
    const closeWith = (code: number) => setTimeout(() => { ws.readyState = 3; ws.onclose?.({ code } as CloseEvent); }, 0);
    setTimeout(() => {
      ws.readyState = 1;
      reply({ op: 0, d: { obsWebSocketVersion: '5.5.0', rpcVersion: 1, ...(obs.password ? { authentication: { salt, challenge } } : {}) } });
    }, 0);
    const ok = (d: Record<string, unknown>, data: Record<string, unknown> = {}) => reply({ op: 7, d: { requestType: d.requestType, requestId: d.requestId, requestStatus: { result: true, code: 100 }, responseData: data } });
    const fail = (d: Record<string, unknown>, code: number, comment = '') => reply({ op: 7, d: { requestType: d.requestType, requestId: d.requestId, requestStatus: { result: false, code, comment } } });
    async function handle(m: { op: number; d: Record<string, unknown> }) {
      if (m.op === 1) {
        if (obs.password) {
          const expected = await obsAuth(obs.password, salt, challenge);
          if (m.d.authentication !== expected) return closeWith(4009);
        }
        return reply({ op: 2, d: { negotiatedRpcVersion: 1 } });
      }
      if (m.op !== 6) return;
      const d = m.d;
      const r = (d.requestData ?? {}) as Record<string, unknown>;
      obs.log.push(String(d.requestType));
      const scene = (name: unknown) => obs.scenes.get(String(name));
      switch (d.requestType) {
        case 'GetStreamStatus': return ok(d, { outputActive: obs.streaming, outputReconnecting: false, outputBytes: obs.streaming ? 750_000 : 0, outputTotalFrames: obs.streaming ? 60 : 0, outputSkippedFrames: 0, outputCongestion: 0, outputDuration: 1000 });
        case 'GetProfileList': return ok(d, { currentProfileName: obs.currentProfile, profiles: obs.profiles });
        case 'GetProfileParameter': return ok(d, { parameterValue: obs.params.get(`${obs.currentProfile}/${r.parameterCategory}.${r.parameterName}`) ?? null, defaultParameterValue: null });
        case 'CreateProfile': obs.profiles.push(String(r.profileName)); return ok(d);
        case 'SetCurrentProfile': obs.currentProfile = String(r.profileName); return ok(d);
        case 'SetProfileParameter': obs.params.set(`${obs.currentProfile}/${r.parameterCategory}.${r.parameterName}`, String(r.parameterValue)); return ok(d);
        case 'SetVideoSettings': if (obs.streaming) return fail(d, 500); obs.video = r; return ok(d);
        case 'SetStreamServiceSettings': obs.service = r; return ok(d);
        case 'GetSceneList': return ok(d, { scenes: [...obs.scenes.keys()].map((sceneName) => ({ sceneName })) });
        case 'CreateScene': obs.scenes.set(String(r.sceneName), []); return ok(d);
        case 'GetInputKindList': return ok(d, { inputKinds: kinds });
        case 'GetInputList': return ok(d, { inputs: [...obs.inputs.keys()].map((inputName) => ({ inputName })) });
        case 'CreateInput': {
          if (obs.inputs.has(String(r.inputName))) return fail(d, 601);
          obs.inputs.set(String(r.inputName), { kind: String(r.inputKind), settings: { ...(r.inputSettings as object) } });
          const items = scene(r.sceneName)!;
          const id = nextItem++;
          items.push({ id, source: String(r.inputName), index: items.length });
          return ok(d, { sceneItemId: id, inputUuid: 'u' });
        }
        case 'SetInputSettings': { const i = obs.inputs.get(String(r.inputName)); if (!i) return fail(d, 600); Object.assign(i.settings, r.inputSettings); return ok(d); }
        case 'GetInputPropertiesListPropertyItems': return ok(d, { propertyItems: [{ itemName: '[explorer.exe]: Program Manager', itemValue: 'w0', itemEnabled: true }, { itemName: '[msedge.exe]: Chronicle of CHAGY and 1 more page - Microsoft Edge', itemValue: 'w1', itemEnabled: true }] });
        case 'GetSceneItemId': { const it = scene(r.sceneName)?.find((x) => x.source === r.sourceName); return it ? ok(d, { sceneItemId: it.id }) : fail(d, 600); }
        case 'CreateSceneItem': { const items = scene(r.sceneName)!; const id = nextItem++; items.push({ id, source: String(r.sourceName), index: items.length }); return ok(d, { sceneItemId: id }); }
        case 'SetSceneItemTransform': { const it = scene(r.sceneName)?.find((x) => x.id === r.sceneItemId); if (!it) return fail(d, 600); it.transform = r.sceneItemTransform; return ok(d); }
        case 'GetSceneItemList': return ok(d, { sceneItems: scene(r.sceneName)!.map((x) => ({ sceneItemId: x.id, sceneItemIndex: x.index, sourceName: x.source })) });
        case 'SetSceneItemIndex': { const items = scene(r.sceneName)!; const it = items.find((x) => x.id === r.sceneItemId)!; items.splice(items.indexOf(it), 1); items.splice(Number(r.sceneItemIndex), 0, it); items.forEach((x, i) => (x.index = i)); return ok(d); }
        case 'SetCurrentProgramScene': obs.programScene = String(r.sceneName); return ok(d);
        case 'StartStream': obs.streaming = true; return ok(d);
        case 'StopStream': obs.streaming = false; return ok(d);
        default: return fail(d, 204, 'unknown request');
      }
    }
    return ws;
  };
  return { obs, factory };
}

describe('OBS client and one-click setup (against a stand-in OBS)', () => {
  const ingest = { url: 'rtmps://fa723fc1b171.global-contribute.live-video.net:443/app/', key: 'sk_us-west-2_TestKey123' };

  it('connects with the WebSocket password, and explains a wrong or missing one', async () => {
    const { ObsClient } = await import('../src/ui/stream/ObsClient');
    const f = fakeObs();
    const ok = new ObsClient(f.factory as never);
    await ok.connect({ password: 'hunter22' });
    expect(ok.connected).toBe(true);
    expect(ok.obsVersion).toBe('5.5.0');
    await expect(new ObsClient(f.factory as never).connect({ password: 'wrong' })).rejects.toThrow('Wrong OBS WebSocket password');
    await expect(new ObsClient(f.factory as never).connect({})).rejects.toThrow('asks for its WebSocket password');
    await expect(new ObsClient(f.factory as never).connect({ host: '192.168.1.5' })).rejects.toThrow('this computer');
    const open = new ObsClient(fakeObs({ password: null }).factory as never);
    await open.connect({});
    expect(open.connected).toBe(true);
  });

  it('sets OBS up for Kick in its own profile and scene, game below the overlay', async () => {
    const { ObsClient } = await import('../src/ui/stream/ObsClient');
    const { setUpObsForKick } = await import('../src/ui/stream/obsSetup');
    const f = fakeObs();
    const c = new ObsClient(f.factory as never);
    await c.connect({ password: 'hunter22' });
    const steps: string[] = [];
    const rep = await setUpObsForKick(c, { ingest, preset: presetById('max'), overlayUrl: 'https://yzg.test/overlay.html?key=abcdefghijklmnopqrstuvwx', gameTitles: ['Chronicle of CHAGY'] }, (s) => steps.push(s));
    expect(rep).toEqual({ encoder: 'nvenc', captureKind: 'window_capture', windowFound: true, overlay: true, profileCreated: true });
    expect(f.obs.currentProfile).toBe(PROFILE_NAME);
    // the streamer's own profile is untouched
    expect(f.obs.params.get('Untitled/SimpleOutput.VBitrate')).toBeUndefined();
    expect(f.obs.params.get(`${PROFILE_NAME}/SimpleOutput.VBitrate`)).toBe('8000');
    expect(f.obs.params.get(`${PROFILE_NAME}/SimpleOutput.StreamEncoder`)).toBe('nvenc');
    expect(f.obs.video).toMatchObject({ baseWidth: 1920, baseHeight: 1080, outputWidth: 1920, outputHeight: 1080, fpsNumerator: 60 });
    expect(f.obs.service).toEqual({ streamServiceType: 'rtmp_custom', streamServiceSettings: { server: ingest.url, key: ingest.key, use_auth: false, bwtest: false } });
    const items = f.obs.scenes.get(SCENE_NAME)!;
    expect(items.map((i) => i.source)).toEqual([GAME_INPUT, OVERLAY_INPUT]);
    expect(f.obs.inputs.get(GAME_INPUT)!.settings).toMatchObject({ method: 2, window: 'w1' });
    expect(f.obs.inputs.get(OVERLAY_INPUT)!.settings).toMatchObject({ width: 1920, height: 1080, url: expect.stringContaining('overlay.html') });
    expect(f.obs.programScene).toBe(SCENE_NAME);
    expect(steps.at(-1)).toBe('OBS is ready for Kick.');

    // running it again (new bitrate) reuses everything and creates nothing twice
    const again = await setUpObsForKick(c, { ingest, preset: presetById('light'), overlayUrl: 'https://yzg.test/overlay.html?key=abcdefghijklmnopqrstuvwx', gameTitles: ['Chronicle of CHAGY'] });
    expect(again.profileCreated).toBe(false);
    expect(f.obs.profiles.filter((p) => p === PROFILE_NAME)).toHaveLength(1);
    expect(f.obs.scenes.get(SCENE_NAME)!.map((i) => i.source)).toEqual([GAME_INPUT, OVERLAY_INPUT]);
    expect(f.obs.params.get(`${PROFILE_NAME}/SimpleOutput.VBitrate`)).toBe('3000');

    // go live, read health, end
    await c.call('StartStream');
    const st = sampleFromStatus(await c.call('GetStreamStatus'), 1);
    expect(st.active).toBe(true);
    await c.call('StopStream');
    expect(f.obs.streaming).toBe(false);
  });

  it('refuses to reconfigure while OBS is live, and never sends a key to a non-RTMP address', async () => {
    const { ObsClient } = await import('../src/ui/stream/ObsClient');
    const { setUpObsForKick } = await import('../src/ui/stream/obsSetup');
    const live = fakeObs({ streaming: true });
    const c = new ObsClient(live.factory as never);
    await c.connect({ password: 'hunter22' });
    await expect(setUpObsForKick(c, { ingest, preset: presetById('high'), overlayUrl: null, gameTitles: [] })).rejects.toThrow('already streaming');
    const f = fakeObs();
    const c2 = new ObsClient(f.factory as never);
    await c2.connect({ password: 'hunter22' });
    await expect(setUpObsForKick(c2, { ingest: { url: 'https://evil.example/x', key: ingest.key }, preset: presetById('high'), overlayUrl: null, gameTitles: [] })).rejects.toThrow('unexpected stream address');
    expect(f.obs.service).toBeNull();
  });

  it('without a window capture or browser source it still sets up what it can', async () => {
    const { ObsClient } = await import('../src/ui/stream/ObsClient');
    const { setUpObsForKick } = await import('../src/ui/stream/obsSetup');
    const f = fakeObs({ kinds: ['monitor_capture'] });
    const c = new ObsClient(f.factory as never);
    await c.connect({ password: 'hunter22' });
    const rep = await setUpObsForKick(c, { ingest, preset: presetById('high'), overlayUrl: 'https://yzg.test/overlay.html?key=abcdefghijklmnopqrstuvwx', gameTitles: ['Chronicle of CHAGY'] });
    expect(rep).toMatchObject({ captureKind: 'monitor_capture', windowFound: false, overlay: false });
    expect(f.obs.service).not.toBeNull();
  });
});
