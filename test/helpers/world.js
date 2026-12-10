// -----------------------------------------------------------------------------
// A complete test world: the SDK's fake Gladys, a fake Cudy router on a fake
// network and a manual clock, with the integration wired on top through
// registerHandlers. No timer runs unless `timers: true` (with node:test mock
// timers): the tests read the router with `world.hub.pollAll()`.
// (Adapted from guim31/gladys-speedport.)
// -----------------------------------------------------------------------------

import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../../src/app.js';
import { FakeCudy, createNetwork } from './fakeCudy.js';

// The integration logs every change; keep the test output readable.
process.env.LOG_LEVEL ??= 'silent';

export const HOST = '192.0.2.1';
export const PASSWORD = 'secret-Cudy-pw';

/** A manual clock, shared by the hub and the tests. */
export function createClock(start = Date.UTC(2026, 11, 1, 9, 0, 0)) {
  const clock = {
    time: start,
    now: () => clock.time,
    advance(ms) {
      clock.time += ms;
    },
  };
  return clock;
}

export const baseConfig = (extra = {}) => ({
  host: HOST,
  username: 'admin',
  password: PASSWORD,
  language: 'en',
  ...extra,
});

/**
 * @param {object} [options]
 * @param {FakeCudy} [options.device] the router at HOST
 * @param {object} [options.deviceOptions] options of the default router
 * @param {object} [options.config] raw integration config
 * @param {Array} [options.devices] devices already created in Gladys
 */
export async function createWorld({
  clock = createClock(),
  device,
  deviceOptions = {},
  config = baseConfig(),
  devices = [],
  connect = true,
  timings = {},
  timers = false,
} = {}) {
  const router = device ?? new FakeCudy({ password: PASSWORD, ...deviceOptions });
  const network = createNetwork({ [HOST]: router });
  const gladys = createFakeGladys({ config, devices });
  const app = registerHandlers(gladys, {
    seams: { request: network.request },
    timers,
    timings,
    now: clock.now,
  });
  if (connect) {
    await gladys.connect();
    await app.ready;
  }
  return { gladys, fake: gladys.fake, network, router, app, hub: app.hub, clock };
}

/** Add discovered devices in Gladys, as the user would (all of them by default). */
export async function createAll(world, filter = () => true) {
  for (const device of world.fake.discoveredDevices.filter(filter)) {
    await world.fake.deviceCreated(device);
  }
}

/** The external ids the integration builds. */
export const ids = (gladys) => ({
  router: () => gladys.externalIds('router', 'router'),
  client: (mac) => gladys.externalIds('client', mac.toLowerCase().replace(/-/g, ':')),
});

/** One reading `minutes` later. */
export async function later(world, minutes = 1) {
  world.clock.advance(minutes * 60_000);
  await world.hub.pollAll();
}

export { FakeCudy, createNetwork };
