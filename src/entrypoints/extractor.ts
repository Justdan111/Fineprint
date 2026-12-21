// Injected into helper tabs with chrome.scripting.executeScript({ files }) to read a
// page after its JavaScript has rendered it. WXT returns main()'s value to the caller.
import { defineUnlistedScript } from "wxt/utils/define-unlisted-script";
import { extractFromDocument } from "../core/extract";

export default defineUnlistedScript(() => extractFromDocument(document));
