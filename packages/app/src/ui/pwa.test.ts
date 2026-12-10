// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installState } from './pwa.ts';

describe('installState', () => {
  it('reports an installed app first', () => {
    expect(installState(true, true, true)).toBe('installed');
  });
  it("offers the browser's prompt when there is one", () => {
    expect(installState(false, true, false)).toBe('prompt');
  });
  it('points iPhone and iPad to the share sheet', () => {
    expect(installState(false, false, true)).toBe('ios');
  });
  it('has nothing to offer elsewhere', () => {
    expect(installState(false, false, false)).toBe('none');
  });
});

/** A service worker whose state the test moves. */
class FakeWorker extends EventTarget {
  state = 'installing';
  messages: unknown[] = [];
  postMessage(message: unknown): void {
    this.messages.push(message);
  }
  become(state: string): void {
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
}

class FakeRegistration extends EventTarget {
  installing: FakeWorker | null = null;
  waiting: FakeWorker | null = null;
  update = vi.fn(async () => {});
  /** A new version starts installing. */
  found(): FakeWorker {
    this.installing = new FakeWorker();
    this.dispatchEvent(new Event('updatefound'));
    return this.installing;
  }
}

class FakeContainer extends EventTarget {
  controller: object | null = null;
  registration = new FakeRegistration();
  register = vi.fn(async () => this.registration);
}

let container: FakeContainer;
let reload: ReturnType<typeof vi.fn<() => void>>;

async function freshModule() {
  vi.resetModules();
  return import('./pwa.ts');
}

const hooks = () => ({ offlineReady: vi.fn(), updateReady: vi.fn(), updatedElsewhere: vi.fn() });

beforeEach(() => {
  container = new FakeContainer();
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: container });
  reload = vi.fn<() => void>();
  vi.spyOn(location, 'reload').mockImplementation(reload);
});

afterEach(() => {
  delete (navigator as { serviceWorker?: unknown }).serviceWorker;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('registerServiceWorker', () => {
  it('does nothing where the browser has no service workers', async () => {
    delete (navigator as { serviceWorker?: unknown }).serviceWorker;
    const { registerServiceWorker } = await freshModule();
    await expect(registerServiceWorker('/sw.js', hooks())).resolves.toBeUndefined();
  });

  it('says when the site is cached for the first time', async () => {
    const { registerServiceWorker } = await freshModule();
    container.registration.installing = new FakeWorker();
    const h = hooks();
    await registerServiceWorker('/sw.js', h);
    expect(container.register).toHaveBeenCalledWith('/sw.js');
    container.registration.installing.become('activating');
    expect(h.offlineReady).not.toHaveBeenCalled();
    container.registration.installing.become('installed');
    expect(h.offlineReady).toHaveBeenCalledOnce();
    expect(h.updateReady).not.toHaveBeenCalled();
  });

  it('offers a new version found later, and one already waiting', async () => {
    const { registerServiceWorker } = await freshModule();
    container.controller = {};
    container.registration.waiting = new FakeWorker();
    const h = hooks();
    await registerServiceWorker('/sw.js', h);
    expect(h.updateReady).toHaveBeenCalledOnce();
    container.registration.found().become('installed');
    expect(h.updateReady).toHaveBeenCalledTimes(2);
    expect(h.offlineReady).not.toHaveBeenCalled();
  });

  it('says when another tab switched versions, but reloads when this one asked', async () => {
    const { registerServiceWorker, applyUpdate } = await freshModule();
    container.controller = {};
    const h = hooks();
    await registerServiceWorker('/sw.js', h);
    container.dispatchEvent(new Event('controllerchange'));
    expect(h.updatedElsewhere).toHaveBeenCalledOnce();
    expect(reload).not.toHaveBeenCalled();

    const waiting = new FakeWorker();
    container.registration.waiting = waiting;
    applyUpdate();
    expect(waiting.messages).toEqual(['skip-waiting']);
    expect(reload).not.toHaveBeenCalled();
    container.dispatchEvent(new Event('controllerchange'));
    expect(reload).toHaveBeenCalledOnce();
    expect(h.updatedElsewhere).toHaveBeenCalledOnce();
  });

  it('stays quiet on the first controller of a page that had none', async () => {
    const { registerServiceWorker } = await freshModule();
    const h = hooks();
    await registerServiceWorker('/sw.js', h);
    container.dispatchEvent(new Event('controllerchange'));
    expect(h.updatedElsewhere).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('checks for a new version on return to the tab, at most once an hour', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { registerServiceWorker } = await freshModule();
    await registerServiceWorker('/sw.js', hooks());
    const visibility = vi.spyOn(document, 'visibilityState', 'get');
    const show = (state: DocumentVisibilityState) => {
      visibility.mockReturnValue(state);
      document.dispatchEvent(new Event('visibilitychange'));
    };
    show('visible');
    expect(container.registration.update).not.toHaveBeenCalled();
    vi.advanceTimersByTime(61 * 60 * 1000);
    show('hidden');
    expect(container.registration.update).not.toHaveBeenCalled();
    show('visible');
    expect(container.registration.update).toHaveBeenCalledOnce();
    show('visible');
    expect(container.registration.update).toHaveBeenCalledOnce();
    // A failed check (offline) is not an error.
    container.registration.update.mockRejectedValueOnce(new Error('offline'));
    vi.advanceTimersByTime(61 * 60 * 1000);
    show('visible');
    expect(container.registration.update).toHaveBeenCalledTimes(2);
  });
});

describe('applyUpdate', () => {
  it('just reloads when no version is waiting', async () => {
    const { applyUpdate } = await freshModule();
    applyUpdate();
    expect(reload).toHaveBeenCalledOnce();
  });
});

describe('isStandalone', () => {
  it('follows the display mode, and iOS home screen apps', async () => {
    const { isStandalone } = await freshModule();
    const matchMedia = vi.spyOn(window, 'matchMedia');
    matchMedia.mockReturnValue({ matches: true } as MediaQueryList);
    expect(isStandalone()).toBe(true);
    matchMedia.mockReturnValue({ matches: false } as MediaQueryList);
    expect(isStandalone()).toBe(false);
    Object.defineProperty(navigator, 'standalone', { configurable: true, value: true });
    expect(isStandalone()).toBe(true);
    delete (navigator as { standalone?: boolean }).standalone;
  });
});

describe('onLaunchFiles', () => {
  afterEach(() => {
    delete (window as { launchQueue?: unknown }).launchQueue;
  });

  it('opens the files the installed app was launched with, in order', async () => {
    const { onLaunchFiles } = await freshModule();
    let consumer: ((params: { files: { getFile(): Promise<File> }[] }) => void) | undefined;
    (window as { launchQueue?: unknown }).launchQueue = { setConsumer: (c: typeof consumer) => (consumer = c) };
    const opened: string[] = [];
    onLaunchFiles(async (file) => {
      opened.push(file.name);
    });
    consumer!({ files: ['a.xm', 'b.mod'].map((name) => ({ getFile: async () => new File([], name) })) });
    await vi.waitFor(() => expect(opened).toEqual(['a.xm', 'b.mod']));
  });

  it('does nothing where the browser has no launch queue', async () => {
    const { onLaunchFiles } = await freshModule();
    expect(() => onLaunchFiles(async () => {})).not.toThrow();
  });
});
