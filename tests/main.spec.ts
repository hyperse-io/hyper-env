import { EventEmitter } from 'node:events';
import { constants as osConstants } from 'node:os';

const { spawnMock, searchEnvFilesMock, setupDotenvMock } = vi.hoisted(() => ({
  spawnMock: vi.fn(),
  searchEnvFilesMock: vi.fn(() => []),
  setupDotenvMock: vi.fn(),
}));

vi.mock('child_process', () => ({
  spawn: spawnMock,
}));

vi.mock('../src/helpers/search-env-files.js', () => ({
  searchEnvFiles: searchEnvFilesMock,
}));

vi.mock('../src/helpers/setup-dotenv.js', () => ({
  setupDotenv: setupDotenvMock,
}));

import { main } from '../src/main.js';

type MockChild = EventEmitter & {
  kill: ReturnType<typeof vi.fn>;
};

describe('main', () => {
  let exitSpy: ReturnType<typeof vi.spyOn>;
  let errorSpy: ReturnType<typeof vi.spyOn>;
  let registeredSignals: Map<string, (...args: unknown[]) => void>;

  const createChild = () => {
    const child = new EventEmitter() as MockChild;
    child.kill = vi.fn(() => true);
    spawnMock.mockReturnValueOnce(child);
    return child;
  };

  beforeEach(() => {
    spawnMock.mockReset();
    searchEnvFilesMock.mockReset().mockReturnValue([]);
    setupDotenvMock.mockReset();
    exitSpy = vi
      .spyOn(process, 'exit')
      .mockImplementation((() => undefined) as never);
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    process.exitCode = undefined;
    registeredSignals = new Map();

    const originalOn = process.on.bind(process);
    const originalOff = process.off.bind(process);
    const callOriginalOn = originalOn as unknown as (
      event: string | symbol,
      listener: (...args: unknown[]) => void
    ) => NodeJS.Process;
    const callOriginalOff = originalOff as unknown as (
      event: string | symbol,
      listener: (...args: unknown[]) => void
    ) => NodeJS.Process;

    vi.spyOn(process, 'on').mockImplementation(((
      event: string | symbol,
      listener: (...args: unknown[]) => void
    ) => {
      if (event === 'SIGINT' || event === 'SIGTERM' || event === 'SIGHUP') {
        registeredSignals.set(event, listener);
        return process;
      }
      return callOriginalOn(event, listener);
    }) as unknown as typeof process.on);

    vi.spyOn(process, 'off').mockImplementation(((
      event: string | symbol,
      listener: (...args: unknown[]) => void
    ) => {
      if (event === 'SIGINT' || event === 'SIGTERM' || event === 'SIGHUP') {
        if (registeredSignals.get(event) === listener) {
          registeredSignals.delete(event);
        }
        return process;
      }
      return callOriginalOff(event, listener);
    }) as unknown as typeof process.off);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.exitCode = undefined;
  });

  it('loads env files and spawns the command after --', () => {
    const child = createChild();

    main(['-e', 'CUSTOM_ENV', '-p', 'config/.env', '--', 'node', 'server.js']);

    expect(searchEnvFilesMock).toHaveBeenCalledWith({
      envKey: 'CUSTOM_ENV',
      envFilePath: 'config/.env',
    });
    expect(setupDotenvMock).toHaveBeenCalledWith([]);
    expect(spawnMock).toHaveBeenCalledWith('node', ['server.js'], {
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });

    child.emit('exit', 0, null);
    expect(exitSpy).toHaveBeenCalledWith(0);
  });

  it('uses default env key APP_ENV', () => {
    const child = createChild();

    main(['--', 'node', 'server.js']);

    expect(searchEnvFilesMock).toHaveBeenCalledWith({
      envKey: 'APP_ENV',
      envFilePath: '',
    });

    child.emit('exit', 0, null);
  });

  it('propagates non-zero exit codes', () => {
    const child = createChild();

    main(['--', 'node', 'server.js']);
    child.emit('exit', 7, null);

    expect(exitSpy).toHaveBeenCalledWith(7);
  });

  it('maps signal termination to a non-zero exit code', () => {
    const child = createChild();

    main(['--', 'node', 'server.js']);
    child.emit('exit', null, 'SIGKILL');

    const signalNumber = osConstants.signals.SIGKILL ?? 1;
    expect(exitSpy).toHaveBeenCalledWith(128 + signalNumber);
  });

  it('exits with code 127 when spawning the command fails', () => {
    const child = createChild();

    main(['--', 'missing-command']);
    child.emit('error', new Error('spawn missing-command ENOENT'));

    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('failed to run "missing-command"')
    );
    expect(exitSpy).toHaveBeenCalledWith(127);
    expect(registeredSignals.size).toBe(0);
  });

  it('exits with code 127 when spawn throws synchronously', () => {
    spawnMock.mockImplementationOnce(() => {
      throw new Error('invalid spawn options');
    });

    main(['--', 'node', 'server.js']);

    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('failed to run "node"')
    );
    expect(exitSpy).toHaveBeenCalledWith(127);
  });

  it('forwards termination signals to the child process', () => {
    const child = createChild();

    main(['--', 'node', 'server.js']);

    expect(Array.from(registeredSignals.keys()).sort()).toEqual([
      'SIGHUP',
      'SIGINT',
      'SIGTERM',
    ]);
    registeredSignals.get('SIGTERM')?.();
    expect(child.kill).toHaveBeenCalledWith('SIGTERM');

    child.emit('exit', 0, null);
    expect(registeredSignals.size).toBe(0);
  });

  it('rejects positional arguments placed before --', () => {
    main(['next', 'start']);

    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('Put the command after "--"')
    );
    expect(process.exitCode).toBe(1);
    expect(spawnMock).not.toHaveBeenCalled();
  });

  it('reports an error when --env is provided without a value', () => {
    main(['--env', '--', 'node', 'server.js']);

    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('"--env" requires the name')
    );
    expect(process.exitCode).toBe(1);
    expect(spawnMock).not.toHaveBeenCalled();
  });
});
