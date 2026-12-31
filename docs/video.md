# The how-to video

A 26-second video of a party, made from the real app: the TV shows a code, the host's phone scans it and
starts a party, a friend's phone scans the TV to add a song and votes it up, and it plays next. Four
captions say what happens, so it works with the sound off (it has no sound). It loops.

The home page has **See how it works**, and a host's page offers it once to a browser that has never seen
the offer. It opens in a dialog and loads nothing until then: muted, and with reduced motion it waits on
its poster for Play. The captions are listed under it as text, and are also a WebVTT track.

![Stills](video/stills.jpg)

## Files (all in `public/video`, served by the app)

| File                               | What                                                                                      |
| ---------------------------------- | ----------------------------------------------------------------------------------------- |
| `how-it-works-wide.{mp4,webm,jpg}` | 1920x1080, for laptops and TVs; the JPEG is the poster                                    |
| `how-it-works-tall.{mp4,webm,jpg}` | 1080x1920, for phones held upright                                                        |
| `how-it-works.vtt`                 | the captions as text                                                                      |
| `bonfire-loop.{mp4,webm,jpg}`      | 7.5 s silent loop (voting to the next song), 1920x1080, for elsewhere such as a portfolio |

MP4 is H.264, WebM is VP9; each file stays under 2 MB (the script lowers quality until it fits).

## Making it again: `npm run video`

Needs ffmpeg (with libx264 and libvpx) on the PATH. It takes a few minutes.

1. **Capture** (`scripts/video/make.video.ts`): Playwright runs the dev server with YouTube faked, opens a
   TV (1920x1080) and two phones (412x915), and plays a party: the real `/tv`, `/link`, host and room pages.
   Songs are made up (`DEMO_SONGS` in `src/server/youtube/fake.ts`), covers are plain drawn skies
   (`scripts/video/covers.ts`), and the fake player shows the cover where the video would play. No real
   artist, artwork, YouTube logo or music appears. Each step is photographed.
2. **Script** (`scripts/video/story.ts`): when each photo shows, the captions, and which screen the eye
   is on. Change words and timing here; `VIDEO_RENDER_ONLY=1 npm run video` films the last capture again.
3. **Film** (`scripts/video/stage.ts`, `render.ts`): an HTML stage draws the photos in a plain TV and two
   phones, labelled, with fades, a finger's taps, a camera view while a phone scans, and the caption. It is
   filmed frame by frame at 30 fps (`timeline.ts` says what each frame shows) and encoded with ffmpeg.

It also writes `docs/video/stills.jpg` and, for the 3D version, each screen alone
(`video-out/screens/{tv,host,guest}.mp4`) with `timeline.json`.

Options: `VIDEO_SKIP_SCREENS=1` skips the per-screen recordings, `VIDEO_KEEP_FRAMES=1` keeps the PNG
frames in `video-out/frames`, `VIDEO_CAPTURE_ONLY=1` stops after the photos.

The address the host's page shows ("or type the code at …") is the dev server's, `localhost` and a port.
Next's dev server refuses other host names, so the video keeps it.

## The 3D version (Blender)

`scripts/video/blender/scene.py` builds the same video as a 3D scene: a TV on a cabinet and two phones in
a dim, warm room, their screens playing `video-out/screens/*.mp4` frame for frame, with the same
captions, a slow camera sway that loops, and focus that follows the screen the eye should be on.
Written for Blender 5.3; it has not been run yet.

```sh
npm run video                                   # makes video-out/screens first
blender -b -P scripts/video/blender/scene.py -- --shape wide --still 470      # one frame, to compare
blender -b -P scripts/video/blender/scene.py -- --shape wide                  # every frame (EEVEE, GPU)
blender -b -P scripts/video/blender/scene.py -- --shape tall --engine cycles --frames 0-120
blender -b -P scripts/video/blender/scene.py -- --shape wide --loop --out video-out/blender/loop
```

Frames land in `video-out/blender/<shape>/00000.png` onwards. Positions, lens, lights and caption size
are constants at the top of the script. To encode like the flat video (lower the quality, raise `-crf`,
if a file is over 2 MB):

```sh
ffmpeg -framerate 30 -i video-out/blender/wide/%05d.png -c:v libx264 -preset veryslow -crf 22 \
  -pix_fmt yuv420p -movflags +faststart -an public/video/how-it-works-wide.mp4
ffmpeg -framerate 30 -i video-out/blender/wide/%05d.png -c:v libvpx-vp9 -b:v 0 -crf 34 \
  -deadline good -cpu-used 1 -row-mt 1 -pix_fmt yuv420p -an public/video/how-it-works-wide.webm
ffmpeg -i video-out/blender/wide/00477.png -q:v 3 public/video/how-it-works-wide.jpg
```
