// Pictures taken inside the room: the home page banner (wide + phone) and the link-preview card → public/room3d/.
// Needs the dev server: npm run dev, then  node room/hero.mjs
import { execFileSync } from 'node:child_process';
import { tmpdir, homedir } from 'node:os';
import { join } from 'node:path';
import { launch } from './chrome.mjs';

const OUT = new URL('../public/room3d/', import.meta.url).pathname;
const FF = process.env.FFMPEG || join(homedir(), 'myFolder/Programming/dana-bday-2026/bin/ffmpeg');
const ON = 'power:1,powerT:1,neon:1,neonT:1,lamp:1,lampT:1,fade:1,snow:0,time:26';
const shots = [
  { name: 'hero.webp', w: 1600, h: 640, view: "eye:[0.05,1.12,1.75],target:[0.05,1.1,-1.6],fov:37" },
  { name: 'hero-s.webp', w: 900, h: 765, view: "eye:[0,1.16,1.9],target:[0,1.12,-1.6],fov:40" },
  { name: 'og.jpg', w: 1200, h: 630, view: "eye:[0.05,1.14,1.8],target:[0.05,1.1,-1.6],fov:38" },
];
for (const s of shots) {
  const b = await launch({ width: s.w, height: s.h });
  await b.goto('http://localhost:5173/privacy.html', 600);
  await b.eval(`document.head.innerHTML='<link rel=stylesheet href="/src/styles/theme.css">'; document.body.innerHTML='<canvas id=c style="position:fixed;inset:0;width:100vw;height:100vh"></canvas>'; document.body.style.margin=0;
    await import('/src/styles/theme.css'); const m = await import('/src/room/engine.js'); window.room = await m.createRoom(document.getElementById('c'), {}); room.fly('sofa', { cut: true, ${s.view} }); room.still({ ${ON} });`);
  const png = join(tmpdir(), 'room-shot.png'); await b.shot(png); b.close();
  execFileSync(FF, ['-loglevel', 'error', '-y', '-i', png, ...(s.name.endsWith('webp') ? ['-quality', '82'] : ['-q:v', '3']), OUT + s.name]);
  console.log(s.name);
}
process.exit(0);
