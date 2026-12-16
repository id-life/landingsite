// The laptop deck's popup and its host, fetched by one import() (SubscribePopup) so they arrive as one chunk group. As
// two import()s, the modules both use (jotai, the popup's atoms, the analytics and newsletter clients) were
// downloaded twice when the popup opened by itself on /news and the episodes, once in each group's chunks.
export { default as Host } from './SubscribePopupHost';
export { default as Popup } from './SubscribeStrip';
