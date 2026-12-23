// -----------------------------------------------------------------------------
// Scene actions (manifest `scene_actions`, Gladys 5.1+).
//
// `answer_shortcut`: the text the shortcut gets back (the `text` of its JSON
// answer), for example what Siri says. It answers the oldest shortcut still
// waiting (one sent with `wait`), of the given name if one is given. Scene
// variables are resolved by Gladys in the text: "It is
// {{0.0.last_value}} °C in the living room".
// -----------------------------------------------------------------------------

export const SCENE_ACTIONS = {
  async answer_shortcut(hub, { fields = {} }) {
    return hub.answer(fields);
  },
};
