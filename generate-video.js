const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFileSync } = require("child_process");

// ============================================================
// Production Video Generator for Cloud Run (Bhakti-Videos-Automation)
// Mirrors LocalTest/create-video.js (minus logo overlay, which script.sh
// applies separately when creating branded.mp4).
// ============================================================
const AUDIO_PATH = path.resolve("media/audio/audio.mp3");
const IMAGES_DIR = path.resolve("media/images");
const OVERLAY_DIR = path.resolve("video-overlay-effects");
const WORK_DIR = path.resolve("segments");
const FINAL_VIDEO_PATH = path.resolve("final-video.mp4");
const IMAGE_ENDPOINT = process.env.IMAGE_ENDPOINT;

const FPS = 30;
const OUT_W = 720;
const OUT_H = 1280;
const SUPER_W = 1440; // 2x supersampling for smooth Ken Burns motion
const SUPER_H = 2560;
const OVERLAY_OPACITY = 0.40; // 40% screen-blend overlay transparency

// ============================================================
// 18 Smooth Supersampled Ken Burns / Camera Motion Effects
// ============================================================
const MOTIONS = {
  fast: [
    {
      name: "fast_punch_in",
      expr: (frames) =>
        `zoompan=z='1.02+0.28*(on/${frames})':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${OUT_W}x${OUT_H}:fps=${FPS}`,
    },
    {
      name: "fast_pull_out",
      expr: (frames) =>
        `zoompan=z='1.30-0.28*(on/${frames})':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${OUT_W}x${OUT_H}:fps=${FPS}`,
    },
    {
      name: "fast_snap_left",
      expr: (frames) =>
        `zoompan=z='1.22':x='(iw-iw/zoom)*(1-on/${frames})':y='ih/2-(ih/zoom/2)':d=${frames}:s=${OUT_W}x${OUT_H}:fps=${FPS}`,
    },
    {
      name: "fast_snap_right",
      expr: (frames) =>
        `zoompan=z='1.22':x='(iw-iw/zoom)*(on/${frames})':y='ih/2-(ih/zoom/2)':d=${frames}:s=${OUT_W}x${OUT_H}:fps=${FPS}`,
    },
    {
      name: "fast_tilt_up",
      expr: (frames) =>
        `zoompan=z='1.22':x='iw/2-(iw/zoom/2)':y='(ih-ih/zoom)*(1-on/${frames})':d=${frames}:s=${OUT_W}x${OUT_H}:fps=${FPS}`,
    },
    {
      name: "fast_tilt_down",
      expr: (frames) =>
        `zoompan=z='1.22':x='iw/2-(iw/zoom/2)':y='(ih-ih/zoom)*(on/${frames})':d=${frames}:s=${OUT_W}x${OUT_H}:fps=${FPS}`,
    },
  ],
  medium: [
    {
      name: "zoom_in_center",
      expr: (frames) =>
        `zoompan=z='1.00+0.20*(on/${frames})':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${OUT_W}x${OUT_H}:fps=${FPS}`,
    },
    {
      name: "zoom_out_center",
      expr: (frames) =>
        `zoompan=z='1.20-0.20*(on/${frames})':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${OUT_W}x${OUT_H}:fps=${FPS}`,
    },
    {
      name: "zoom_in_top_focus",
      expr: (frames) =>
        `zoompan=z='1.02+0.22*(on/${frames})':x='iw/2-(iw/zoom/2)':y='(ih-ih/zoom)*0.22':d=${frames}:s=${OUT_W}x${OUT_H}:fps=${FPS}`,
    },
    {
      name: "diag_tl_to_br",
      expr: (frames) =>
        `zoompan=z='1.18':x='(iw-iw/zoom)*(on/${frames})':y='(ih-ih/zoom)*(on/${frames})':d=${frames}:s=${OUT_W}x${OUT_H}:fps=${FPS}`,
    },
    {
      name: "diag_br_to_tl",
      expr: (frames) =>
        `zoompan=z='1.18':x='(iw-iw/zoom)*(1-on/${frames})':y='(ih-ih/zoom)*(1-on/${frames})':d=${frames}:s=${OUT_W}x${OUT_H}:fps=${FPS}`,
    },
    {
      name: "diag_tr_to_bl",
      expr: (frames) =>
        `zoompan=z='1.18':x='(iw-iw/zoom)*(1-on/${frames})':y='(ih-ih/zoom)*(on/${frames})':d=${frames}:s=${OUT_W}x${OUT_H}:fps=${FPS}`,
    },
  ],
  slow: [
    {
      name: "slow_zoom_in_divine",
      expr: (frames) =>
        `zoompan=z='1.00+0.16*(on/${frames})':x='iw/2-(iw/zoom/2)':y='(ih-ih/zoom)*0.30':d=${frames}:s=${OUT_W}x${OUT_H}:fps=${FPS}`,
    },
    {
      name: "slow_zoom_out_reveal",
      expr: (frames) =>
        `zoompan=z='1.18-0.16*(on/${frames})':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${OUT_W}x${OUT_H}:fps=${FPS}`,
    },
    {
      name: "slow_pan_left_to_right",
      expr: (frames) =>
        `zoompan=z='1.14':x='(iw-iw/zoom)*(on/${frames})':y='ih/2-(ih/zoom/2)':d=${frames}:s=${OUT_W}x${OUT_H}:fps=${FPS}`,
    },
    {
      name: "slow_pan_right_to_left",
      expr: (frames) =>
        `zoompan=z='1.14':x='(iw-iw/zoom)*(1-on/${frames})':y='ih/2-(ih/zoom/2)':d=${frames}:s=${OUT_W}x${OUT_H}:fps=${FPS}`,
    },
    {
      name: "slow_tilt_up",
      expr: (frames) =>
        `zoompan=z='1.14':x='iw/2-(iw/zoom/2)':y='(ih-ih/zoom)*(1-on/${frames})':d=${frames}:s=${OUT_W}x${OUT_H}:fps=${FPS}`,
    },
    {
      name: "slow_tilt_down",
      expr: (frames) =>
        `zoompan=z='1.14':x='iw/2-(iw/zoom/2)':y='(ih-ih/zoom)*(on/${frames})':d=${frames}:s=${OUT_W}x${OUT_H}:fps=${FPS}`,
    },
  ],
};

// ============================================================
// 44 Universal FFmpeg xfade Transitions (FFmpeg 5.1+ compatible)
// ============================================================
const TRANSITIONS = {
  fast: [
    "fadewhite",
    "slideup",
    "slidedown",
    "slideleft",
    "slideright",
    "wipeup",
    "wipedown",
    "wipeleft",
    "wiperight",
    "squeezeh",
    "squeezev",
    "zoomin",
    "hlslice",
    "hrslice",
    "vuslice",
    "vdslice",
    "pixelize",
    "fadefast",
  ],
  medium: [
    "circlecrop",
    "rectcrop",
    "circleopen",
    "circleclose",
    "vertopen",
    "vertclose",
    "horzopen",
    "horzclose",
    "smoothup",
    "smoothdown",
    "smoothleft",
    "smoothright",
    "diagtl",
    "diagtr",
    "diagbl",
    "diagbr",
    "wipetl",
    "wipetr",
    "wipebl",
    "wipebr",
    "radial",
  ],
  slow: [
    "dissolve",
    "fade",
    "fadeslow",
    "hblur",
    "distance",
    "fadeblack",
    "fadegrays",
    "circleopen",
    "circleclose",
    "radial",
    "smoothup",
    "smoothdown",
  ],
};

function pickFrom(arr, avoid) {
  const filtered = avoid ? arr.filter((x) => x !== avoid) : arr;
  const pool = filtered.length ? filtered : arr;
  return pool[Math.floor(Math.random() * pool.length)];
}

function randRange(min, max) {
  return min + Math.random() * (max - min);
}

function getMediaDuration(mediaPath) {
  const out = execFileSync(
    "ffprobe",
    ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", mediaPath],
    { encoding: "utf8" }
  ).trim();
  const dur = parseFloat(out);
  if (!Number.isFinite(dur) || dur <= 0) {
    throw new Error(`Could not determine duration for ${mediaPath}`);
  }
  return dur;
}

function buildTimeline(targetDuration) {
  const segments = [];
  let covered = 0;
  let lastTransition = null;
  let lastMotion = null;

  const videoRhythm = pickFrom(["energetic_bursts", "cinematic_mix", "devotional_wave"]);
  let fastBurstRemaining = 0;

  while (covered < targetDuration - 0.15) {
    let tier;
    if (videoRhythm === "energetic_bursts") {
      if (fastBurstRemaining > 0) {
        tier = "fast";
        fastBurstRemaining--;
      } else if (segments.length > 0 && Math.random() < 0.45) {
        tier = "fast";
        fastBurstRemaining = 2;
      } else {
        tier = Math.random() < 0.55 ? "medium" : "slow";
      }
    } else {
      const r = Math.random();
      tier = r < 0.35 ? "fast" : r < 0.72 ? "medium" : "slow";
    }

    let segDur;
    let transDur;
    if (tier === "fast") {
      segDur = Number(randRange(1.5, 2.2).toFixed(2));
      transDur = Number(randRange(0.28, 0.38).toFixed(2));
    } else if (tier === "medium") {
      segDur = Number(randRange(2.5, 3.4).toFixed(2));
      transDur = Number(randRange(0.42, 0.58).toFixed(2));
    } else {
      segDur = Number(randRange(3.6, 4.6).toFixed(2));
      transDur = Number(randRange(0.55, 0.75).toFixed(2));
    }

    const motion = pickFrom(MOTIONS[tier], lastMotion);
    lastMotion = motion.name;

    const transition = pickFrom(TRANSITIONS[tier], lastTransition);
    lastTransition = transition;

    if (segments.length === 0) {
      segments.push({ tier, segDur, transDur: 0, transition: null, motion });
      covered = segDur;
    } else {
      const effectiveGain = segDur - transDur;
      if (covered + effectiveGain >= targetDuration) {
        const neededSegDur = Math.max(transDur + 0.8, Number((targetDuration - covered + transDur).toFixed(2)));
        segments.push({ tier, segDur: neededSegDur, transDur, transition, motion });
        covered += neededSegDur - transDur;
        break;
      }
      segments.push({ tier, segDur, transDur, transition, motion });
      covered += effectiveGain;
    }
  }

  return { videoRhythm, segments, estimatedDuration: Number(covered.toFixed(2)) };
}

async function downloadUniqueImage(outPath, state) {
  let chosenBuf = null;
  let chosenHash = null;
  let chosenName = "";

  // Retry across multiple fetches comparing both filename (x-image-name) and SHA-256 hash
  // so no image repeats within the video until all unique images in the pool are exhausted.
  for (let attempt = 1; attempt <= 8; attempt++) {
    const res = await fetch(IMAGE_ENDPOINT, {
      headers: {
        "x-exclude-images": JSON.stringify([...state.usedNames]),
        ...(state.lastName ? { "x-last-image": state.lastName } : {}),
      },
    });
    if (!res.ok) {
      throw new Error(`Image fetch failed (${res.status}) from ${IMAGE_ENDPOINT}`);
    }
    const imgName = (res.headers.get("x-image-name") || "").trim();
    const buf = Buffer.from(await res.arrayBuffer());
    const hash = crypto.createHash("sha256").update(buf).digest("hex");

    chosenBuf = buf;
    chosenHash = hash;
    chosenName = imgName;

    const seenHash = state.usedHashes.has(hash);
    const seenName = Boolean(imgName && state.usedNames.has(imgName));
    if (!seenHash && !seenName) {
      break;
    }

    // Also record the duplicate filename/hash so the next attempt excludes it on the worker
    if (imgName) state.usedNames.add(imgName);
    state.usedHashes.add(hash);

    // If all attempts returned already-used images (folder has fewer unique images than segments),
    // start a fresh cycle while still avoiding an immediate back-to-back repeat.
    if (attempt === 4) {
      state.usedNames.clear();
      state.usedHashes.clear();
      if (state.lastName) state.usedNames.add(state.lastName);
      if (state.lastHash) state.usedHashes.add(state.lastHash);
    }
  }

  fs.writeFileSync(outPath, chosenBuf);
  if (chosenName) state.usedNames.add(chosenName);
  state.usedHashes.add(chosenHash);
  state.lastName = chosenName || state.lastName;
  state.lastHash = chosenHash;
  return chosenName || chosenHash.slice(0, 12);
}

function renderSegment(imagePath, seg, outPath) {
  const frames = Math.max(24, Math.round(seg.segDur * FPS));
  const filter = [
    `[0:v]split=2[bg_raw][fg_raw]`,
    `[bg_raw]scale=${SUPER_W}:${SUPER_H}:force_original_aspect_ratio=increase,crop=${SUPER_W}:${SUPER_H},gblur=sigma=38,eq=brightness=-0.12:saturation=1.20[bg]`,
    `[fg_raw]scale=${SUPER_W}:${SUPER_H}:force_original_aspect_ratio=decrease[fg]`,
    `[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1,${seg.motion.expr(frames)},eq=contrast=1.05:saturation=1.10,vignette=angle=PI/7,format=yuv420p[vout]`,
  ].join(";");

  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-loglevel", "error",
      "-i", imagePath,
      "-filter_complex", filter,
      "-map", "[vout]",
      "-t", seg.segDur.toFixed(2),
      "-r", String(FPS),
      "-c:v", "libx264",
      "-preset", "veryfast",
      "-crf", "16",
      "-pix_fmt", "yuv420p",
      outPath,
    ],
    { stdio: "inherit" }
  );
}

function pickOverlayVideo() {
  if (!fs.existsSync(OVERLAY_DIR)) return null;
  const overlays = fs
    .readdirSync(OVERLAY_DIR, { withFileTypes: true })
    .filter((e) => e.isFile() && /\.(mp4|mov|webm)$/i.test(e.name))
    .map((e) => path.join(OVERLAY_DIR, e.name));

  if (!overlays.length) return null;

  // ~70% chance to apply a random overlay, ~30% chance clean without overlay
  if (Math.random() > 0.70) {
    return null;
  }
  return pickFrom(overlays);
}

function preparePingPongOverlay(overlayPath, totalAudioDur, tmpDir) {
  if (!overlayPath || !fs.existsSync(overlayPath)) return null;
  const ovDur = getMediaDuration(overlayPath);
  if (ovDur >= totalAudioDur) {
    return overlayPath;
  }

  // Normal + reversed concatenated once so -stream_loop -1 plays normal -> reversed -> normal -> reversed
  const pingPongPath = path.join(tmpDir, "overlay_pingpong.mp4");
  const filter = [
    `[0:v]fps=${FPS},scale=${OUT_W}:${OUT_H}:force_original_aspect_ratio=increase,crop=${OUT_W}:${OUT_H},setsar=1,setpts=PTS-STARTPTS,split=2[fwd][rev_in]`,
    `[rev_in]reverse,setpts=PTS-STARTPTS[rev]`,
    `[fwd][rev]concat=n=2:v=1:a=0,format=yuv420p[vpp]`,
  ].join(";");

  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-loglevel", "error",
      "-i", overlayPath,
      "-filter_complex", filter,
      "-map", "[vpp]",
      "-an",
      "-r", String(FPS),
      "-c:v", "libx264",
      "-preset", "veryfast",
      "-crf", "16",
      "-pix_fmt", "yuv420p",
      pingPongPath,
    ],
    { stdio: "inherit" }
  );
  return pingPongPath;
}

function combineWithXfade(segmentFiles, segmentsMeta, audioPath, totalAudioDur, overlayPath, tmpDir) {
  const inputArgs = [];
  for (const f of segmentFiles) {
    inputArgs.push("-i", f);
  }
  const audioIdx = segmentFiles.length;
  inputArgs.push("-i", audioPath);

  let overlayIdx = -1;
  const effectiveOverlayPath = preparePingPongOverlay(overlayPath, totalAudioDur, tmpDir);
  if (effectiveOverlayPath && fs.existsSync(effectiveOverlayPath)) {
    overlayIdx = audioIdx + 1;
    inputArgs.push("-stream_loop", "-1", "-i", effectiveOverlayPath);
  }

  const filterSteps = [];
  for (let i = 0; i < segmentFiles.length; i++) {
    filterSteps.push(`[${i}:v]setpts=PTS-STARTPTS,fps=${FPS},settb=1/${FPS}[v${i}]`);
  }

  let currentLabel = "v0";
  let timelinePos = segmentsMeta[0].segDur;

  for (let i = 1; i < segmentFiles.length; i++) {
    const seg = segmentsMeta[i];
    const offset = Math.max(0.1, Number((timelinePos - seg.transDur).toFixed(3)));
    const nextLabel = i === segmentFiles.length - 1 ? "vx" : `xf${i}`;
    filterSteps.push(
      `[${currentLabel}][v${i}]xfade=transition=${seg.transition}:duration=${seg.transDur.toFixed(2)}:offset=${offset.toFixed(3)}[${nextLabel}]`
    );
    currentLabel = nextLabel;
    timelinePos = offset + seg.segDur;
  }

  if (overlayIdx !== -1) {
    filterSteps.push(
      `[${currentLabel}]trim=duration=${totalAudioDur.toFixed(2)},setpts=PTS-STARTPTS,format=gbrp[base_rgb]`
    );
    filterSteps.push(
      `[${overlayIdx}:v]trim=duration=${totalAudioDur.toFixed(2)},setpts=PTS-STARTPTS,fps=${FPS},scale=${OUT_W}:${OUT_H}:force_original_aspect_ratio=increase,crop=${OUT_W}:${OUT_H},setsar=1,format=gbrp[ov_rgb]`
    );
    filterSteps.push(
      `[base_rgb][ov_rgb]blend=all_mode=screen:all_opacity=${OVERLAY_OPACITY.toFixed(2)}:shortest=1,format=yuv420p[vov]`
    );
    currentLabel = "vov";
  }

  const fadeOutStart = Math.max(0.5, Number((totalAudioDur - 1.0).toFixed(2)));
  filterSteps.push(
    `[${currentLabel}]fade=t=in:st=0:d=0.6,fade=t=out:st=${fadeOutStart}:d=0.9,format=yuv420p[vfinal]`
  );

  const filterScriptPath = path.join(tmpDir, "filter_complex.txt");
  fs.writeFileSync(filterScriptPath, filterSteps.join(";\n"), "utf8");

  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-loglevel", "error",
      ...inputArgs,
      "-filter_complex_script", filterScriptPath,
      "-map", "[vfinal]",
      "-map", `${audioIdx}:a:0`,
      "-t", totalAudioDur.toFixed(2),
      "-c:v", "libx264",
      "-preset", "medium",
      "-crf", "21",
      "-pix_fmt", "yuv420p",
      "-c:a", "aac",
      "-b:a", "192k",
      "-movflags", "+faststart",
      FINAL_VIDEO_PATH,
    ],
    { stdio: "inherit" }
  );
}

async function run() {
  if (!IMAGE_ENDPOINT) {
    throw new Error("IMAGE_ENDPOINT environment variable is not set");
  }
  if (!fs.existsSync(AUDIO_PATH)) {
    throw new Error(`Audio file missing: ${AUDIO_PATH}`);
  }

  fs.mkdirSync(IMAGES_DIR, { recursive: true });
  fs.mkdirSync(WORK_DIR, { recursive: true });

  const audioDur = getMediaDuration(AUDIO_PATH);
  const { videoRhythm, segments, estimatedDuration } = buildTimeline(audioDur);
  const overlayPath = pickOverlayVideo();

  console.log(`⏱️ Audio Duration: ${audioDur.toFixed(2)}s`);
  console.log(`⚡ Rhythm: ${videoRhythm} | ${segments.length} segments (~${estimatedDuration}s)`);
  console.log(`✨ Overlay: ${overlayPath ? `${path.basename(overlayPath)} (ping-pong screen @ ${Math.round(OVERLAY_OPACITY * 100)}%)` : "none (clean)"}`);

  const segFiles = [];
  const imageState = {
    usedNames: new Set(),
    usedHashes: new Set(),
    lastName: "",
    lastHash: "",
  };

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const imgPath = path.join(IMAGES_DIR, `img${i + 1}.jpg`);
    await downloadUniqueImage(imgPath, imageState);

    const segFile = path.join(WORK_DIR, `seg_${String(i).padStart(2, "0")}.mp4`);
    const transLabel = seg.transition ? ` -> xfade:${seg.transition} (${seg.transDur}s)` : " (start)";
    console.log(
      `   [${String(i + 1).padStart(2, "0")}/${segments.length}] ${seg.tier.padEnd(6)} ${seg.segDur.toFixed(2)}s | ${seg.motion.name.padEnd(22)}${transLabel}`
    );
    renderSegment(imgPath, seg, segFile);
    segFiles.push(segFile);
  }

  console.log(`🎞️ Compositing ${segments.length - 1} xfade transitions${overlayPath ? " + overlay" : ""} + audio...`);
  combineWithXfade(segFiles, segments, AUDIO_PATH, audioDur, overlayPath, WORK_DIR);
  console.log("✅ final-video.mp4 generated successfully.");
}

run().catch((err) => {
  console.error("❌ Video generation failed:", err);
  process.exit(1);
});
