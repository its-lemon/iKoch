import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/space-grotesk";
import { continueRender, delayRender } from "remotion";

const handle = delayRender("Loading Lemix fonts");

Promise.all([
  document.fonts.load('700 120px "Space Grotesk Variable"'),
  document.fonts.load('500 40px "Space Grotesk Variable"'),
  document.fonts.load('400 24px "Inter Variable"'),
  document.fonts.load('600 24px "Inter Variable"'),
  document.fonts.load('700 24px "Inter Variable"'),
  document.fonts.load('600 20px "JetBrains Mono Variable"'),
  document.fonts.load('700 20px "JetBrains Mono Variable"'),
])
  .then(() => document.fonts.ready)
  .then(() => continueRender(handle))
  .catch((err) => {
    console.error("Failed to load fonts", err);
    continueRender(handle);
  });
