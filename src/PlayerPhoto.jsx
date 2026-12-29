// One player photo in a round (or square) avatar, sized so every face is the
// same size and sits in the same spot. The numbers come from src/photoCrops.js,
// written by scripts/photo-crops/build.mjs. A photo with no entry there, such
// as one uploaded since the script last ran, fills the avatar from the top the
// way every photo used to.
//
// The photos are cut out on white, so the white behind the picture is what
// shows where a zoomed-out photo does not reach the sides.

import { PHOTO_CROPS } from "./photoCrops.js";

const fileOf = (url) => String(url || "").split("/").pop().split("?")[0];

export default function PlayerPhoto({ url, size, square = false, alt = "", className = "", onError }) {
  const shape = square ? "" : "rounded-full";
  const crop = PHOTO_CROPS[fileOf(url)];
  if (!crop) {
    return (
      <img src={url} alt={alt} loading="lazy" onError={onError}
        style={{ width: size, height: size, objectFit: "cover", objectPosition: "top center" }}
        className={`${shape} flex-shrink-0 bg-gray-100 ${className}`} />
    );
  }
  return (
    <span className={`${shape} flex-shrink-0 ${className}`}
      style={{ width: size, height: size, display: "inline-block", position: "relative", overflow: "hidden", background: "#ffffff" }}>
      <img src={url} alt={alt} loading="lazy" onError={onError}
        style={{ position: "absolute", width: crop[0] + "%", left: crop[1] + "%", top: crop[2] + "%", maxWidth: "none", height: "auto" }} />
    </span>
  );
}
