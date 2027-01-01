# The how-to video

A 26-second video of a party, made from the real app: the TV shows a code, the host's phone scans it and
starts a party, a friend's phone scans the TV to add a song and votes it up, and it plays next. Four
captions say what happens, so it works with the sound off (it has no sound). It loops.

The home page has **See how it works**, and a host's page offers it once to a browser that has never seen
the offer; on a phone it stays under **More**. It opens in a dialog (on the host's phone, in a sheet under
the player) and loads nothing until then: muted, and with reduced motion it waits on
its poster for Play. The captions are listed under it as text, and are also a WebVTT track.

![Stills](video/stills.jpg)

## Files (all in `public/video`, served by the app)

| File                               | What                                                                                      |
| ---------------------------------- | ----------------------------------------------------------------------------------------- |
| `how-it-works-wide.{mp4,webm,jpg}` | 1920x1080, for laptops and TVs; the JPEG is the poster                                    |
| `how-it-works-tall.{mp4,webm,jpg}` | 1080x1920, for phones held upright                                                        |
| `how-it-works.vtt`                 | the captions as text                                                                      |
| `bonfire-loop.{mp4,webm,jpg}`      | 7.2 s silent loop (voting to the next song), 1920x1080, for elsewhere such as a portfolio |

MP4 is H.264, WebM is VP9; each file stays under 2 MB (H.264 steps its quality down until it fits; VP9
aims at the size in two passes).

## Making it again: `npm run video`

Needs ffmpeg (with libx264 and libvpx) on the PATH. It takes a few minutes.

1. **Capture** (`scripts/video/make.video.ts`): Playwright runs the dev server with YouTube faked, opens a
   TV (1920x1080) and two phones (412x915), and plays a party: the real `/tv`, `/link`, host and room pages.
   Songs are made up (`DEMO_SONGS` in `src/server/youtube/fake.ts`), covers are plain drawn skies
   (`scripts/video/covers.ts`), and the fake player shows the cover where the video would play. No real
   artist, artwork, YouTube logo or music appears. Each step is photographed, with what the film needs
   measured on the page: where each queue row is before and after the vote, how far a page scrolled, and
   the colour of what plays on the TV. Just before each photo, the address the host's page shows ("or type
   the code at …") is changed from the dev server's (`localhost` and a port) to the real one,
   `bonfire-one-taupe.vercel.app`: capture only, the app is unchanged.
2. **Script** (`scripts/video/story.ts`): when each photo shows and how it arrives, the captions (the same
   words the app lists under the video), and the camera's path. Change words, timing or camera here;
   `VIDEO_RENDER_ONLY=1 npm run video` films the last capture again.
3. **Film** (`scripts/video/stage.ts`, `render.ts`): an HTML stage draws the photos in a TV and two
   labelled phones in a firelit room, the TV casting the colour of what plays on the room and the phones.
   The camera moves in on the screen that matters (the phone scanning, "Add", the vote, the TV's
   queue) and out again. No two pictures are ever mixed: a new page slides or rises in, the TV wipes,
   a scroll moves the page, the voted song is cut out and climbs the list, and the end returns to the
   start through black. A finger's taps and a camera view while a phone scans are drawn on top. It is
   filmed frame by frame at 30 fps (`timeline.ts` says what each frame shows) and encoded with ffmpeg.

It also writes `docs/video/stills.jpg` and, for the 3D version, each screen alone with its timeline:
`video-out/screens/` for the whole video and `video-out/screens-loop/` for the short loop.

Options: `VIDEO_SKIP_SCREENS=1` skips the per-screen recordings, `VIDEO_LAYOUTS=wide` makes only the wide
video, `VIDEO_KEEP_FRAMES=1` keeps the PNG frames in `video-out/frames`, `VIDEO_CAPTURE_ONLY=1` stops
after the photos.

## The 3D version (Blender)

`scripts/video/blender/scene.py` builds the same video as a 3D scene: a TV on a cabinet and two phones in
a dim room lit by a flickering fire and by the TV's own light (coloured by what plays), their screens
playing `video-out/screens/*.mp4` frame for frame. The captions and the camera's path are the same as the
flat video's, read from `timeline.json`: for each view the camera stands in front of that screen, far
enough that it fills the same share of the picture, and focuses on it. Written for Blender 5.3; it has
not been run yet.

```sh
npm run video                                   # makes video-out/screens first
blender -b -P scripts/video/blender/scene.py -- --shape wide --still 528      # one frame, to compare
blender -b -P scripts/video/blender/scene.py -- --shape wide                  # every frame (EEVEE, GPU)
blender -b -P scripts/video/blender/scene.py -- --shape tall --engine cycles --frames 0-120
blender -b -P scripts/video/blender/scene.py -- --screens video-out/screens-loop --out video-out/blender/loop
```

Frames land in `video-out/blender/<shape>/00000.png` onwards. Positions, lens, lights and caption size
are constants at the top of the script. To encode like the flat video (for the MP4 raise `-crf` if it is
over 2 MB; the WebM's 557k fills about 1.8 MB of a 26-second video):

```sh
ffmpeg -framerate 30 -i video-out/blender/wide/%05d.png -c:v libx264 -preset veryslow -crf 22 \
  -pix_fmt yuv420p -movflags +faststart -an public/video/how-it-works-wide.mp4
for pass in 1 2; do ffmpeg -y -framerate 30 -i video-out/blender/wide/%05d.png -c:v libvpx-vp9 -b:v 557k \
  -pass $pass -deadline good -cpu-used 1 -row-mt 1 -pix_fmt yuv420p -an public/video/how-it-works-wide.webm; done
ffmpeg -i video-out/blender/wide/00528.png -q:v 3 public/video/how-it-works-wide.jpg
```
