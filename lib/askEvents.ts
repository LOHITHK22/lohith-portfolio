// The header's "Ask Lohith" button opens the assistant, which is loaded separately (ExperienceExtras).
// A click that lands before the assistant has loaded is remembered and replayed when it mounts.
export const OPEN_ASK_EVENT = "open-ask-lohith";

type AskWindow = Window & { __lkAskPending?: boolean };

export function openAsk() {
  (window as AskWindow).__lkAskPending = true;
  window.dispatchEvent(new Event(OPEN_ASK_EVENT));
}

/** True once if a request arrived before the assistant mounted. */
export function takePendingAsk() {
  const w = window as AskWindow;
  const pending = w.__lkAskPending === true;
  w.__lkAskPending = false;
  return pending;
}
