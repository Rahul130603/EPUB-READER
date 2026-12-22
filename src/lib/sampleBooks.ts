import JSZip from 'jszip';
import type { LibraryBookRecord } from '../types/epub';
import { parseEpubFile } from './epubParser';

/** Helper to generate a minimal valid WAV file with soft ambient tones for SMIL Read-Aloud demo */
function createDemoAudioWav(durationSec = 20): Uint8Array {
  const sampleRate = 22050;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  // Soft pentatonic chime pulse per 4-second sentence segment
  const freqs = [261.63, 293.66, 329.63, 392.0, 440.0];
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const segIdx = Math.min(freqs.length - 1, Math.floor(t / 4));
    const localT = t % 4;
    const env = Math.exp(-localT * 1.15) * Math.min(1, localT * 18);
    const f = freqs[segIdx];
    const sample =
      (Math.sin(2 * Math.PI * f * t) * 0.6 +
        Math.sin(2 * Math.PI * f * 1.5 * t) * 0.25 +
        Math.sin(2 * Math.PI * f * 2 * t) * 0.15) *
      env *
      0.24;
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, sample)) * 32767, true);
  }
  return new Uint8Array(buffer);
}

function makeCoverSvgDataUrl(title: string, subtitle: string, bg: string, accent: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600" viewBox="0 0 400 600">
    <rect width="400" height="600" fill="${bg}"/>
    <circle cx="320" cy="120" r="140" fill="${accent}" opacity="0.24"/>
    <circle cx="70" cy="520" r="110" fill="${accent}" opacity="0.16"/>
    <rect x="34" y="34" width="332" height="532" fill="none" stroke="#f5f0e6" stroke-opacity="0.25" stroke-width="1.5"/>
    <text x="52" y="92" fill="#f5f0e6" opacity="0.72" font-family="sans-serif" font-size="13" letter-spacing="3">${subtitle.toUpperCase()}</text>
    <line x1="52" y1="114" x2="128" y2="114" stroke="${accent}" stroke-width="3"/>
    <text x="52" y="290" fill="#f8f4ec" font-family="Georgia, serif" font-size="38" font-weight="600">${title
      .split(' ')
      .slice(0, 2)
      .join(' ')}</text>
    <text x="52" y="340" fill="#f8f4ec" font-family="Georgia, serif" font-size="34" opacity="0.9">${title
      .split(' ')
      .slice(2)
      .join(' ')}</text>
    <text x="52" y="528" fill="#f5f0e6" opacity="0.65" font-family="sans-serif" font-size="12" letter-spacing="2">LEAFMARK DEMO EDITION</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

async function createReflowableDemo(): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`
  );
  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id1">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="id1">vellum-demo-reflowable</dc:identifier>
    <dc:title>Quiet Architecture of Pages</dc:title>
    <dc:creator>Meera Sundaram</dc:creator>
    <dc:language>en</dc:language>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch2" href="ch2.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine>
    <itemref idref="ch1"/>
    <itemref idref="ch2"/>
  </spine>
</package>`
  );
  zip.file(
    'OEBPS/nav.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head><title>Contents</title></head>
<body><nav epub:type="toc"><ol>
  <li><a href="ch1.xhtml">I. Margins as Breathing Room</a></li>
  <li><a href="ch2.xhtml">II. எழுத்தின் அமைதி (Tamil Edition)</a></li>
</ol></nav></body></html>`
  );
  zip.file(
    'OEBPS/ch1.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><head><title>I. Margins as Breathing Room</title></head>
<body>
  <h1>I. Margins as Breathing Room</h1>
  <p>Before a single word settles onto paper, the margin decides how fast a reader breathes. Wide margins slow the eye, inviting pause, memory, and the quiet pleasure of noticing a sentence twice.</p>
  <blockquote>“A good book interface does not shout for attention. It behaves like warm linen light across a wooden table.”</blockquote>
  <p>In reflowable EPUBs, text yields gracefully to the reader. Try opening the floating dock below and tapping <strong>Aa</strong> to adjust size, line height, column width, or switch between <em>Botanical Press</em> (day) and <em>Nocturne Brass</em> (night).</p>
  <p>Every reading surface carries a subtle tactile grain so your eyes never stare into sterile white pixels. Progress is remembered automatically right in your browser using IndexedDB.</p>
  <p>In the next chapter, we switch to Tamil prose — demonstrating native <strong>Noto Serif Tamil</strong> typesetting alongside crisp chapter navigation and bookmarks.</p>
</body></html>`
  );
  zip.file(
    'OEBPS/ch2.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><head><title>II. எழுத்தின் அமைதி</title></head>
<body>
  <h1>II. எழுத்தின் அமைதி</h1>
  <p>வாசிப்பு என்பது கண்களால் வார்த்தைகளைப் பார்ப்பது மட்டுமல்ல; அது ஒரு அமைதியான உரையாடல். ஒரு நல்ல மின்னூல் வாசிப்பான், வாசகருக்கும் கதைக்கும் இடையில் எந்தத் தடையும் இல்லாமல் மறைந்து விட வேண்டும்.</p>
  <blockquote>“நல்ல எழுத்துருவும் சரியான இடைவெளியும் ஒரு பக்கத்திற்கு உயிரைக் கொடுக்கின்றன.”</blockquote>
  <p>கீழே உள்ள <strong>Aa</strong> மெனுவைத் திறந்து <em>Tamil</em> எழுத்துருவைத் தேர்ந்தெடுத்துப் பாருங்கள். தமிழ் வரிகள் மிகவும் தெளிவாகவும் மென்மையாகவும் வாசிக்கக் கூடிய வகையில் வடிவமைக்கப்பட்டுள்ளன.</p>
</body></html>`
  );
  return zip.generateAsync({ type: 'arraybuffer' });
}

async function createFixedLayoutDemo(): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`
  );
  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id2">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="id2">vellum-demo-fxl</dc:identifier>
    <dc:title>Solstice Visual Zine</dc:title>
    <dc:creator>Karthik Rao</dc:creator>
    <dc:language>en</dc:language>
    <meta property="rendition:layout">pre-paginated</meta>
    <meta property="rendition:spread">both</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="p1" href="page1.xhtml" media-type="application/xhtml+xml"/>
    <item id="p2" href="page2.xhtml" media-type="application/xhtml+xml"/>
    <item id="p3" href="page3.xhtml" media-type="application/xhtml+xml"/>
    <item id="p4" href="page4.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine>
    <itemref idref="p1"/>
    <itemref idref="p2"/>
    <itemref idref="p3"/>
    <itemref idref="p4"/>
  </spine>
</package>`
  );
  zip.file(
    'OEBPS/nav.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head><title>Pages</title></head>
<body><nav epub:type="toc"><ol>
  <li><a href="page1.xhtml">Plate 01 — Dawn Horizon</a></li>
  <li><a href="page2.xhtml">Plate 02 — Courtyard Study</a></li>
  <li><a href="page3.xhtml">Plate 03 — Terracotta Roofs</a></li>
  <li><a href="page4.xhtml">Plate 04 — Evening Tide</a></li>
</ol></nav></body></html>`
  );

  const plates = [
    {
      num: '01',
      title: 'Dawn Horizon',
      bg: '#f2ece1',
      c1: '#c2593a',
      c2: '#e6b85c',
      caption: 'Fixed-Layout plate: exact geometry preserved across screens.',
    },
    {
      num: '02',
      title: 'Courtyard Study',
      bg: '#dce0d2',
      c1: '#3d5a52',
      c2: '#c2593a',
      caption: 'Use Spread toggle in the dock for 2-page comic/magazine reading.',
    },
    {
      num: '03',
      title: 'Terracotta Roofs',
      bg: '#ede2d5',
      c1: '#a44a3f',
      c2: '#586f5b',
      caption: 'Try RTL / LTR direction toggle for Japanese Manga workflows.',
    },
    {
      num: '04',
      title: 'Evening Tide',
      bg: '#1c2420',
      c1: '#c8a252',
      c2: '#5e8e82',
      caption: 'Zoom in / out smoothly on the Light-Table backdrop.',
    },
  ];

  plates.forEach((p, idx) => {
    const isDark = idx === 3;
    const fg = isDark ? '#e8e1d3' : '#1e261f';
    zip.file(
      `OEBPS/page${idx + 1}.xhtml`,
      `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta name="viewport" content="width=600, height=800"/>
  <title>Plate ${p.num} — ${p.title}</title>
  <style>
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: ${p.bg}; color: ${fg}; font-family: Georgia, serif; }
    .frame { position: relative; width: 100%; height: 100%; display: flex; flex-direction: column; justify-content: space-between; padding: 44px; box-sizing: border-box; }
    .top { display: flex; justify-content: space-between; font-family: sans-serif; font-size: 12px; letter-spacing: 0.16em; text-transform: uppercase; opacity: 0.72; }
    .art { flex: 1; display: flex; align-items: center; justify-content: center; }
    .meta h1 { margin: 0 0 8px; font-size: 30px; font-weight: 600; }
    .meta p { margin: 0; font-family: sans-serif; font-size: 13px; opacity: 0.76; line-height: 1.5; }
  </style>
</head>
<body>
  <div class="frame">
    <div class="top"><span>Solstice Zine</span><span>Plate ${p.num} / 04</span></div>
    <div class="art">
      <svg viewBox="0 0 360 360" width="320" height="320">
        <circle cx="180" cy="180" r="140" fill="${p.c2}" opacity="0.32"/>
        <rect x="60" y="90" width="240" height="180" rx="8" fill="none" stroke="${fg}" stroke-width="2" opacity="0.4"/>
        <circle cx="${130 + idx * 28}" cy="${160 + (idx % 2) * 32}" r="66" fill="${p.c1}"/>
        <path d="M 40 270 Q 180 ${150 + idx * 20} 320 270 Z" fill="${fg}" opacity="0.18"/>
      </svg>
    </div>
    <div class="meta">
      <h1>${p.title}</h1>
      <p>${p.caption}</p>
    </div>
  </div>
</body></html>`
    );
  });

  return zip.generateAsync({ type: 'arraybuffer' });
}

async function createMediaOverlayDemo(): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`
  );
  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id3">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="id3">vellum-demo-media</dc:identifier>
    <dc:title>Echoes in the Courtyard</dc:title>
    <dc:creator>Ananya Krishnan</dc:creator>
    <dc:language>en</dc:language>
    <meta property="media:duration">00:00:20</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml" media-overlay="ch1-smil"/>
    <item id="ch1-smil" href="ch1.smil" media-type="application/smil+xml"/>
    <item id="audio1" href="audio/chime.wav" media-type="audio/wav"/>
  </manifest>
  <spine>
    <itemref idref="ch1"/>
  </spine>
</package>`
  );
  zip.file(
    'OEBPS/nav.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head><title>Contents</title></head>
<body><nav epub:type="toc"><ol>
  <li><a href="ch1.xhtml">Synchronized Reading Room</a></li>
</ol></nav></body></html>`
  );
  zip.file(
    'OEBPS/ch1.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Synchronized Reading Room</title></head>
<body>
  <h1>Echoes in the Courtyard</h1>
  <p id="s1">Press play in the floating acoustic dock below to begin synchronized Read-Aloud playback with live ink-sweep highlighting.</p>
  <p id="s2">Each soft chime marks a new SMIL clip segment inside the EPUB 3 media overlay file — just like narrated audiobooks and storybooks.</p>
  <p id="s3">You can tap any sentence directly to jump the audio playback straight to that exact timestamp.</p>
  <p id="s4">Speed controls in the dock let you listen comfortably at 0.75x, 1.0x, 1.25x, 1.5x, or 2.0x.</p>
  <p id="s5">When a real EPUB 3 book with recorded narration is imported, Leafmark automatically switches to this Listening Room mode.</p>
</body></html>`
  );
  zip.file(
    'OEBPS/ch1.smil',
    `<?xml version="1.0" encoding="UTF-8"?>
<smil xmlns="http://www.w3.org/ns/SMIL" version="3.0">
  <body>
    <seq id="seq1">
      <par id="par1"><text src="ch1.xhtml#s1"/><audio src="audio/chime.wav" clipBegin="0s" clipEnd="4s"/></par>
      <par id="par2"><text src="ch1.xhtml#s2"/><audio src="audio/chime.wav" clipBegin="4s" clipEnd="8s"/></par>
      <par id="par3"><text src="ch1.xhtml#s3"/><audio src="audio/chime.wav" clipBegin="8s" clipEnd="12s"/></par>
      <par id="par4"><text src="ch1.xhtml#s4"/><audio src="audio/chime.wav" clipBegin="12s" clipEnd="16s"/></par>
      <par id="par5"><text src="ch1.xhtml#s5"/><audio src="audio/chime.wav" clipBegin="16s" clipEnd="20s"/></par>
    </seq>
  </body>
</smil>`
  );
  zip.file('OEBPS/audio/chime.wav', createDemoAudioWav(20));

  return zip.generateAsync({ type: 'arraybuffer' });
}

async function createInteractiveDemo(): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`
  );
  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id4">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="id4">vellum-demo-interactive</dc:identifier>
    <dc:title>Field Guide to Waveforms</dc:title>
    <dc:creator>Vikram Dev</dc:creator>
    <dc:language>en</dc:language>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="ch1" href="interactive.xhtml" media-type="application/xhtml+xml" properties="scripted mathml"/>
  </manifest>
  <spine>
    <itemref idref="ch1"/>
  </spine>
</package>`
  );
  zip.file(
    'OEBPS/nav.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head><title>Contents</title></head>
<body><nav epub:type="toc"><ol>
  <li><a href="interactive.xhtml">Live Sine Wave Lab &amp; Quiz</a></li>
</ol></nav></body></html>`
  );
  zip.file(
    'OEBPS/interactive.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
  <title>Live Sine Wave Lab</title>
  <style>
    body { margin: 0; padding: 36px; font-family: Georgia, serif; background: #f7f4ec; color: #1e261f; }
    h1 { margin: 0 0 8px; font-size: 28px; }
    p.lead { font-family: system-ui, sans-serif; color: #546055; margin: 0 0 24px; font-size: 14px; }
    .lab { background: #fff; border: 1px solid rgba(30,38,31,0.14); border-radius: 12px; padding: 20px; margin-bottom: 24px; }
    .controls { display: flex; gap: 24px; align-items: center; margin-top: 14px; font-family: system-ui, sans-serif; font-size: 13px; flex-wrap: wrap; }
    input[type="range"] { accent-color: #c2593a; }
    .formula { display: inline-block; padding: 8px 14px; background: #edeae0; border-radius: 8px; margin: 12px 0; font-size: 16px; }
    .quiz { background: #edeae0; border-radius: 12px; padding: 18px 20px; font-family: system-ui, sans-serif; font-size: 14px; }
    .quiz button { margin: 8px 8px 0 0; padding: 8px 14px; border-radius: 999px; border: 1px solid #1e261f; background: transparent; cursor: pointer; font-weight: 500; }
    .quiz button:hover { background: #1e261f; color: #fff; }
    #feedback { margin-top: 10px; font-weight: 600; color: #3d5a52; }
  </style>
</head>
<body>
  <h1>Interactive Waveforms Lab</h1>
  <p class="lead">Sandboxed EPUB 3 Exhibit Mode — live JavaScript, SVG visualization, MathML, and an interactive quiz.</p>
  <div class="lab">
    <svg id="waveSvg" viewBox="0 0 640 180" width="100%" height="180" style="background:#1e261f;border-radius:8px;">
      <line x1="0" y1="90" x2="640" y2="90" stroke="#e8e1d3" stroke-opacity="0.2" stroke-dasharray="4 4"/>
      <path id="wavePath" fill="none" stroke="#c8a252" stroke-width="3" stroke-linecap="round"/>
    </svg>
    <div class="controls">
      <label>Frequency: <strong id="freqVal">3</strong> Hz<br/><input id="freq" type="range" min="1" max="9" step="0.5" value="3"/></label>
      <label>Amplitude: <strong id="ampVal">58</strong> px<br/><input id="amp" type="range" min="12" max="76" step="2" value="58"/></label>
      <div class="formula">
        <math xmlns="http://www.w3.org/1998/Math/MathML">
          <mi>y</mi><mo>=</mo><mi>A</mi><mo>&#x22C5;</mo><mi>sin</mi><mo>(</mo><mn>2</mn><mi>&#x03C0;</mi><mi>f</mi><mi>x</mi><mo>)</mo>
        </math>
      </div>
    </div>
  </div>
  <div class="quiz">
    <strong>Quick Check:</strong> Which parameter changes the vertical height of the wave?
    <div>
      <button type="button" onclick="check(false)">Frequency (f)</button>
      <button type="button" onclick="check(true)">Amplitude (A)</button>
      <button type="button" onclick="check(false)">Phase shift</button>
    </div>
    <div id="feedback"></div>
  </div>
  <script>
    const path = document.getElementById('wavePath');
    const freqEl = document.getElementById('freq');
    const ampEl = document.getElementById('amp');
    const freqVal = document.getElementById('freqVal');
    const ampVal = document.getElementById('ampVal');
    function draw() {
      const f = parseFloat(freqEl.value);
      const a = parseFloat(ampEl.value);
      freqVal.textContent = f;
      ampVal.textContent = a;
      let d = '';
      for (let x = 0; x <= 640; x += 4) {
        const y = 90 + Math.sin((x / 640) * Math.PI * 2 * f) * a;
        d += (x === 0 ? 'M' : 'L') + x + ' ' + y.toFixed(1) + ' ';
      }
      path.setAttribute('d', d);
    }
    freqEl.addEventListener('input', draw);
    ampEl.addEventListener('input', draw);
    draw();
    window.check = function(ok) {
      document.getElementById('feedback').textContent = ok
        ? 'Correct! Amplitude (A) scales the vertical height of the wave.'
        : 'Not quite — try adjusting the Amplitude slider above to watch the height change.';
    };
  </script>
</body></html>`
  );
  return zip.generateAsync({ type: 'arraybuffer' });
}

export async function generateDemoLibrary(): Promise<LibraryBookRecord[]> {
  const specs = [
    {
      id: 'demo-reflowable',
      build: createReflowableDemo,
      cover: makeCoverSvgDataUrl('Quiet Architecture of Pages', 'Reflowable EPUB', '#3d5a52', '#c8a252'),
      progress: 28,
    },
    {
      id: 'demo-fxl',
      build: createFixedLayoutDemo,
      cover: makeCoverSvgDataUrl('Solstice Visual Zine', 'Fixed-Layout FXL', '#9e4730', '#e6b85c'),
      progress: 50,
    },
    {
      id: 'demo-media',
      build: createMediaOverlayDemo,
      cover: makeCoverSvgDataUrl('Echoes in the Courtyard', 'Read-Aloud SMIL', '#2e525c', '#c8a252'),
      progress: 15,
    },
    {
      id: 'demo-interactive',
      build: createInteractiveDemo,
      cover: makeCoverSvgDataUrl('Field Guide to Waveforms', 'Interactive EPUB 3', '#7f5539', '#5e8e82'),
      progress: 0,
    },
  ];

  const records: LibraryBookRecord[] = [];
  const now = Date.now();

  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    const buffer = await s.build();
    const parsed = await parseEpubFile(buffer);
    parsed.blobUrls.forEach((u) => URL.revokeObjectURL(u));

    records.push({
      id: s.id,
      title: parsed.metadata.title,
      author: parsed.metadata.author,
      language: parsed.metadata.language,
      epubType: parsed.primaryType,
      detectedTypes: parsed.detectedTypes,
      coverDataUrl: s.cover,
      accentColor: parsed.accentColor,
      chapterCount: parsed.chapters.length,
      lastChapterIndex: 0,
      lastScrollRatio: 0,
      progressPercent: s.progress,
      bookmarks: [],
      addedAt: now - i * 1000,
      lastReadAt: now - i * 1000,
      fileSize: buffer.byteLength,
      isDemo: true,
      data: buffer,
    });
  }

  return records;
}
