// Local sandbox only. No staging auth paths or fixture credentials ship in dist.
import { build, preview } from "vite";
import {
  url,
  key,
  user,
  goal,
  circle,
  call,
  group,
  action,
} from "../tests/local/stack.mjs";
const host = "127.0.0.1";
const options = {
  configFile: false,
  envFile: false,
  build: { outDir: "work/stage", emptyOutDir: true },
};
await build({
  ...options,
  define: {
    "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(url),
    "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(key),
    "import.meta.env.VITE_LOCAL_DEMO": '"false"',
  },
});
const people = [];
for (const name of ["Raz", "Nir", "Maya"]) {
  const u = await user(name);
  await call(u);
  people.push(u);
}
const [raz, nir, maya] = people;
const club = await circle(raz, [nir, maya], "Our week");
await circle(raz, [maya], "Book club");
const run = await goal(nir, club);
const response = await call(nir, action(run.proof));
const post = response.social.groups.find((g) => g.id === club.id).posts[0].key;
for (const [u, text] of [
  [maya, "That last kilometre looked tough!"],
  [raz, "Under six minutes per km!"],
  [nir, "The hills nearly got me."],
]) {
  await call(u, group("comment", { group: club.id, post, text }));
}
await call(maya, group("like", { group: club.id, post, on: true }));
await call(
  raz,
  group("reply", {
    group: club.id,
    post,
    to: nir.id,
    text: "How did your knee feel?",
  }),
);
await call(
  nir,
  group("reply", {
    group: club.id,
    post,
    to: raz.id,
    text: "Good! Thanks for checking in.",
  }),
);
await goal(raz, club, true, "Gym");
for (const [i, person] of people.entries()) {
  const port = 5270 + i,
    authority = host + ":" + port;
  await preview({
    ...options,
    preview: { host, port, strictPort: true, cors: false },
    plugins: [
      {
        name: "loopback-persona",
        configurePreviewServer(server) {
          server.middlewares.use(async (req, res, next) => {
            if (req.headers.host !== authority) {
              res.writeHead(403).end();
              return;
            }
            if (!["/play", "/local-session"].includes(req.url)) return next();
            res.setHeader("Cache-Control", "no-store");
            res.setHeader("X-Frame-Options", "DENY");
            if (req.url === "/play") {
              res.setHeader("Content-Type", "text/html; charset=utf-8");
              res.end(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Commit local staging</title><body style="background:#111310;color:#D8F878;font:18px system-ui;padding:5vw"><p>Opening Commit as ${person.name}…</p><script>
 fetch('/local-session',{method:'POST'}).then(r=>r.json()).then(s=>{if(!s.access_token)throw Error();localStorage.setItem('sb-127-auth-token',JSON.stringify(s));location.replace('/#reviews')}).catch(()=>document.querySelector('p').textContent='Local sign-in failed. Reload to retry.')
 </script></body>`);
              return;
            }
            if (
              req.method !== "POST" ||
              req.headers.origin !== "http://" + authority
            ) {
              res.writeHead(403).end();
              return;
            }
            try {
              const session = await person.login();
              res.setHeader("Content-Type", "application/json");
              res.end(JSON.stringify(session));
            } catch {
              res.writeHead(503).end();
            }
          });
        },
      },
    ],
  });
  console.log(person.name, "http://" + authority + "/play");
}
