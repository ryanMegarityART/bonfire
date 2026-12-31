import type { TvFixture } from "./client";
import { FIRE_CSS, FIRE_HTML } from "./fire-markup";
import { TV_SCRIPT } from "./script.generated";

/** Lucide's music note, as the phones show for a song without a picture. */
const NOTE =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23b8b3b3' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='8' cy='18' r='4'/%3E%3Cpath d='M12 18V2l7 4'/%3E%3C/svg%3E\")";

/*
 * The TV page's HTML and CSS, served whole by the /tv route: no React, no Tailwind and no web fonts, so it
 * renders on TV browsers years older than the rest of the app supports (see docs/tv.md).
 *
 * CSS for old Chromium: flexbox without `gap`, no `aspect-ratio`, no `inset`, no `:focus-visible`, no
 * `@layer`, no colour functions newer than rgba. Sizes follow the screen height (1rem is 2.2vh, 24px on a
 * 1080p screen), so 1920x1080 and 1280x720 look the same and text reads from three metres. Everything
 * keeps 5% clear of each edge for TVs that crop.
 */
const CSS = `
*{box-sizing:border-box;margin:0;padding:0}
[hidden]{display:none!important}
html{font-size:2.2222vh;background:#121212;color:#f0eeee;
  font-family:"Samsung One","LG Smart UI",Roboto,"Segoe UI",Helvetica,Arial,sans-serif;
  -webkit-font-smoothing:antialiased;overflow:hidden}
body{height:100vh;overflow:hidden;line-height:1.35}
img{display:block}
.screen{display:-webkit-box;display:-webkit-flex;display:flex;height:100vh;padding:5vh 5vw}
.brand{display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;
  font-size:1.3rem;font-weight:700}
.brand img{width:1.9rem;height:1.9rem;margin-right:.5rem}
.muted{color:#b8b3b3}
.qr-box{background:#fff;border-radius:1rem;padding:1rem}
.qr-box img{width:100%;height:100%}

/* Waiting for the phone */
.pair{-webkit-align-items:center;align-items:center;-webkit-justify-content:center;justify-content:center}
.pair-live{display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center}
.pair .qr-box{width:62vh;height:62vh;-webkit-flex:none;flex:none}
.pair-text{margin-left:5vw;max-width:48vw}
.pair .brand{margin-bottom:2.4rem}
.pair h1{font-size:2.8rem;line-height:1.1;letter-spacing:-.02em;margin-bottom:1.2rem}
.lead{font-size:1.35rem;color:#b8b3b3;margin-bottom:.35rem}
.lead b{color:#f0eeee}
.code{font-size:5.6rem;font-weight:800;letter-spacing:.06em;line-height:1.05;margin:.6rem 0 1.4rem;
  font-variant-numeric:tabular-nums;white-space:nowrap}
.waiting{display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;
  font-size:1.2rem;margin-bottom:2rem}
.dot{width:.8rem;height:.8rem;border-radius:50%;background:#ff6b6b;margin-right:.7rem;
  -webkit-animation:pulse 2s ease-in-out infinite;animation:pulse 2s ease-in-out infinite}
@-webkit-keyframes pulse{50%{opacity:.25}}
@keyframes pulse{50%{opacity:.25}}
.quiet{font-size:1rem;color:#b8b3b3;margin-top:.3rem}
.note{font-size:1.2rem;background:#2d2d2d;border:1px solid #3b3838;border-radius:.6rem;
  padding:.8rem 1.1rem;margin-bottom:1.6rem}

/* Playing */
.stage{width:60%;-webkit-flex:none;flex:none;display:-webkit-flex;display:flex;
  -webkit-flex-direction:column;flex-direction:column}
.frame{position:relative;width:100%;padding-top:56.25%;background:#000;border-radius:.8rem;overflow:hidden}
.player{position:absolute;top:0;left:0;width:100%;height:100%}
.player iframe{width:100%;height:100%;border:0}
.placeholder{display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;
  -webkit-justify-content:center;justify-content:center;height:100%;font-size:1.3rem;color:#b8b3b3}
.now{margin-top:1.4rem;min-height:0}
.label{font-size:1rem;font-weight:700;text-transform:uppercase;letter-spacing:.12em;color:#ff8e8e;
  margin-bottom:.3rem}
.now h1{font-size:2.1rem;line-height:1.15;letter-spacing:-.015em;overflow:hidden;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.now .by{font-size:1.3rem;color:#b8b3b3;margin-top:.3rem;white-space:nowrap;overflow:hidden;
  text-overflow:ellipsis}
.tap{display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;margin-top:1.2rem}
.tap p{font-size:1.1rem;color:#b8b3b3;margin-left:1.2rem;max-width:22rem}
.button{font:inherit;font-size:1.5rem;font-weight:800;color:#210808;background:#ff6b6b;border:0;
  border-radius:.8rem;padding:.9rem 1.8rem;cursor:pointer;white-space:nowrap;-webkit-flex:none;flex:none}
.button:focus,.small-button:focus{outline:.22rem solid #6aa9f0;outline-offset:.3rem}
.small-button{font:inherit;font-size:1.05rem;font-weight:700;color:#f0eeee;background:#2d2d2d;
  border:1px solid #3b3838;border-radius:.6rem;padding:.5rem 1rem;cursor:pointer;margin-top:1rem;
  -webkit-align-self:flex-start;align-self:flex-start}
.status{font-size:1.2rem;color:#ff9b9b;margin-top:.8rem}
.status:empty{margin:0}
.side{-webkit-flex:1;flex:1;margin-left:4%;min-width:0;display:-webkit-flex;display:flex;
  -webkit-flex-direction:column;flex-direction:column}
.side-head{display:-webkit-flex;display:flex;-webkit-justify-content:space-between;
  justify-content:space-between;-webkit-align-items:center;align-items:center;margin-bottom:1.6rem}
#guests{font-size:1.1rem;color:#b8b3b3;-webkit-flex:1;flex:1;text-align:right}
.side-head .small-button{margin:0 0 0 1rem;max-width:14rem;white-space:normal;text-align:left}
.join{display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;
  background:#1e1e1e;border:1px solid #3b3838;border-radius:.8rem;padding:1rem;margin-bottom:1.8rem}
.join .qr-box{width:10rem;height:10rem;padding:.4rem;border-radius:.5rem;-webkit-flex:none;flex:none}
.join-text{margin-left:1.1rem;min-width:0}
.join-text p:first-child{font-size:1.15rem;font-weight:700;line-height:1.25}
.join .code{font-size:2.3rem;margin:.3rem 0 0;letter-spacing:.06em}
.side h2{font-size:1.4rem;margin-bottom:.6rem}
.queue{list-style:none}
.queue li{display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;padding:.55rem 0;border-top:1px solid #3b3838}
.queue .song{display:block;font-size:1.2rem;font-weight:700;white-space:nowrap;overflow:hidden;
  text-overflow:ellipsis}
.queue .by{display:-webkit-flex;display:flex;font-size:1rem;color:#b8b3b3;white-space:nowrap}
.queue .artist{min-width:0;overflow:hidden;text-overflow:ellipsis}
.queue .adder{-webkit-flex:none;flex:none;max-width:70%;overflow:hidden;text-overflow:ellipsis}
.row-text{-webkit-flex:1;flex:1;min-width:0}
/* 16:9 and as tall as the two lines beside it. The note shows until the picture does, or in its place. */
.cover{width:5.2rem;height:2.925rem;margin-right:.9rem;-webkit-flex:none;flex:none;overflow:hidden;
  border-radius:.4rem;background:#2d2d2d ${NOTE} center/1.3rem no-repeat}
.cover img{width:100%;height:100%;object-fit:cover}
.more{font-size:1.05rem;color:#b8b3b3;padding-top:.55rem;border-top:1px solid #3b3838}
.more:empty{border:0;padding:0}
.connection{font-size:1.1rem;color:#ff9b9b;margin-top:auto;padding-top:1rem}
#pair-idle .button{margin-top:1.6rem}
@media (prefers-reduced-motion:reduce){.dot{-webkit-animation:none;animation:none}}
${FIRE_CSS}`;

const LOGO = '<img src="/bonfire_logo_only_transparent.png" alt="">';

const BODY = `
<main id="pair" class="screen pair">
  <div id="pair-live" class="pair-live">
    <div class="qr-box"><img id="pair-qr" alt="QR code for the host to link this screen"></div>
    <div class="pair-text">
      <p class="brand">${LOGO}Bonfire</p>
      <p id="pair-note" class="note" role="status" hidden></p>
      <h1>Play your party on this screen</h1>
      <p class="lead"><b>For the host:</b> scan this with the phone that runs your party.</p>
      <p class="lead">Or in Bonfire on that phone, tap <b>Play on a TV</b> and type</p>
      <p id="pair-code" class="code">&nbsp;</p>
      <p class="waiting"><span class="dot" aria-hidden="true"></span><span id="pair-status" role="status">Getting a code…</span></p>
      <p class="quiet">Guests: wait for the party&rsquo;s own code, which shows here once the music starts.</p>
      <p class="quiet">No party yet? Scanning starts one. The code changes every 10 minutes.</p>
      <p class="quiet">Have YouTube Premium? Sign in to YouTube in this browser first.</p>
      <button id="new-code" class="small-button" type="button">Show a new code</button>
    </div>
  </div>
  <div id="pair-idle" class="pair-text" hidden>
    <p class="brand">${LOGO}Bonfire</p>
    <h1>Bonfire is resting</h1>
    <p class="lead">Nobody linked this screen for an hour, so it stopped showing a code.</p>
    <button id="wake-button" class="button" type="button">Press OK to show a code</button>
  </div>
</main>
<main id="play" class="screen play" hidden>
  ${FIRE_HTML}
  <div class="stage">
    <div class="frame"><div id="player" class="player"><p class="placeholder">The music starts here</p></div></div>
    <div id="now" class="now">
      <p id="now-label" class="label" hidden>Now playing</p>
      <h1 id="now-title"></h1>
      <p id="now-by" class="by"></p>
      <div id="tap" class="tap" hidden>
        <button id="tap-button" class="button" type="button">Press OK to start the sound</button>
        <p>This TV waits for one press before it plays sound.</p>
      </div>
      <p id="status" class="status" role="alert"></p>
    </div>
  </div>
  <aside class="side">
    <div class="side-head"><p class="brand">${LOGO}Bonfire</p><p id="guests"></p><button id="new-code-play" class="small-button" type="button">Show a new code</button></div>
    <div class="join">
      <div class="qr-box"><img id="join-qr" alt="QR code to join this party"></div>
      <div class="join-text"><p>Scan to add songs and vote</p><p id="join-code" class="code"></p></div>
    </div>
    <h2>Up next</h2>
    <ol id="queue" class="queue"></ol>
    <p id="queue-more" class="more"></p>
    <p id="connection" class="connection" role="status"></p>
  </aside>
</main>`;

/** Escapes "<" so text inside a script element cannot close it. */
const scriptSafe = (text: string) => text.replace(/</g, "\\u003c");

/** The whole /tv page; with `fixture`, a made-up state for QA screenshots instead of a live one. */
export function tvPage(fixture?: TvFixture): string {
  // Inline, so the page is one request.
  const script =
    (fixture
      ? `window.bonfireTvFixture=${scriptSafe(JSON.stringify(fixture))};`
      : "") + TV_SCRIPT.replace(/<\//g, "<\\/");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#121212">
<title>Bonfire on the TV</title>
<link rel="icon" href="/favicon.ico">
<style>${CSS}</style>
</head>
<body>${BODY}
<script>${script}</script>
</body>
</html>
`;
}
