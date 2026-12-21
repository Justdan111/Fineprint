import { defineBackground } from "wxt/utils/define-background";
import { listen } from "../../adapters/messaging";
import { GET_STATE, handle } from "../../core/messages";

export default defineBackground({
  type: "module",
  main() {
    void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
    listen("background", [handle(GET_STATE, () => ({ scan: null, result: null }))]);
  },
});
