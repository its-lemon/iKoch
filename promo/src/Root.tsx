import React from "react";
import { Composition } from "remotion";
import { LemixPromo, PROMO_DURATION, PROMO_FPS } from "./LemixPromo";

export const RemotionRoot: React.FC = () => (
  <Composition
    id="LemixPromo"
    component={LemixPromo}
    durationInFrames={PROMO_DURATION}
    fps={PROMO_FPS}
    width={1920}
    height={1080}
  />
);
