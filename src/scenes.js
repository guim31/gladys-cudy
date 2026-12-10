// -----------------------------------------------------------------------------
// Scene action handlers (manifest `scene_actions`, Gladys 5.1+). Read-only:
// `read_router` reads the router at once and hands its values to the next
// steps of the scene (number of devices, Internet, public address, operator,
// signal). A router that cannot be read throws an ActionFailure (red in
// Gladys), so that the scene does not go on with stale values.
// -----------------------------------------------------------------------------

export const SCENE_ACTIONS = {
  async read_router(hub) {
    return hub.sceneOutputs();
  },
};
