import React from "react";
import { Image } from "react-native";
import { useTheme } from "../theme/theme";

const DARK_LOGO = require("../../assets/dark-logo.png");
const WHITE_LOGO = require("../../assets/white-logo.png");

export default function BrandLogo({ height, size = 64 }) {
  const { theme } = useTheme();
  const isDarkTheme = theme.mode === "dark";
  const asset = isDarkTheme ? WHITE_LOGO : DARK_LOGO;

  const h =
    typeof height === "number"
      ? height
      : typeof size === "number"
      ? size >= 80
        ? 72
        : size
      : 64;

  const resolved = Image.resolveAssetSource(asset);
  const aspectRatio =
    resolved?.width && resolved?.height ? resolved.width / resolved.height : 2.25;
  const w = Math.round(h * aspectRatio);

  return (
    <Image
      source={asset}
      style={{ width: w, height: h }}
      resizeMode="contain"
      accessibilityLabel="Requin Convo"
      accessibilityRole="image"
    />
  );
}
