# zTrivia

Trivia games and spaced-repetition flashcards for the family, built on one shared question bank.
It's an installable web app (PWA) that runs on Cloudflare Pages, with a D1 database for sync.

## How it works

- **The app** (`public/`) is plain HTML, CSS and JavaScript, with no build step. It keeps all data on the device in IndexedDB, so it works offline. A service worker caches the app itself.
- **Sync** (`public/store.js`): changes go into an outbox and are sent to `/api/sync` when online. Other devices' changes are pulled by timestamp. Each record is last-write-wins.
- **The API** (`functions/api/`) runs as Cloudflare Pages Functions. A single `records` table stores JSON by kind (`questions`, `sets`, `players`, `cards`, `games`, `reviews`). The table is created automatically on the first request.
- **Sign-in** goes through zhome (home.nalaspace.com): there's no zTrivia password. See "zhome" below.
- **Starter deck**: if the database has never held questions, the first device to sync loads `public/starter.json` (100 questions).

## Long-term retention

The flashcards aim at remembering things months and years from now, not at in-session scores.

- **Scheduler:** `public/fsrs.js` is FSRS-6 (the scheduler Anki uses), with its default weights. Each card is scheduled for the day its predicted recall odds drop to 90%. Days roll over at 4 AM local time, so drills are built for once a day. `test/fsrs.test.cjs` checks it against reference runs of py-fsrs.
- **Grading:** when a player types or says an answer, the answer checker decides right or wrong. Right answers then pick Hard, Good or Easy; wrong answers can only be Again, unless the player taps "Count it as right". Recalling silently and flipping still allows all four grades.
- **Games count too:** every game answer (phone, pass-and-play or TV) is logged as a review: right is Good, wrong is Again.
- **Review log:** every attempt is saved in `reviews`, with the scheduler's prediction at the time. The Retention page uses it to show recall when cards came back, the forgetting curve by gap (actual vs predicted), how long each card is predicted to last, and predicted recall a year out. Once each player has roughly 1,000 reviews, the log can be used to fit personal FSRS weights.

## Voice mode

In both the game and flashcard setup screens, you can pick **Voice, hands-free**. `public/voice.js` handles it entirely in the browser:

- **Reading aloud** uses the browser's `speechSynthesis`. It works on iPhone, iPad, Android and desktop browsers.
- **Listening** uses the browser's `SpeechRecognition`. It's available in Safari (iOS 14.5 and later) and in Chrome or Edge. Firefox doesn't support it. When it's unavailable, questions are still read aloud and players type their answers. The browser's speech service may send audio to Apple or Google for recognition.
- **Matching** is Jeopardy-strict. It ignores case, accents, punctuation, articles and a leading "what is" or "who is", turns spoken numbers into digits ("nineteen sixty nine" becomes 1969), and allows a typo or small mispronunciation in each word. It does not allow leaving words out: every word of the answer must be there, in order (joining words such as "of" are optional), with at most one extra word after it. Numbers and words of three letters or fewer must be exact. Short forms such as a surname count only when they're in the question's **Also accept** list.
- **Commands:** "repeat", "skip" and "pause". In flashcards, after a right answer you say "hard", "good" or "easy" (silence means Good). After a wrong one, say "count it" if the checker misheard you; otherwise it is Again.
- If the app mishears a right answer, tap **Count it as right**.

To test matching, run `node test/voice.test.cjs`.

## Crossword

The **Crossword** tab builds a crossword from the current question set: each question is a clue and its answer goes in the grid. Answers with numbers, under 3 letters, or longer than the grid are left out. Sizes: small (about 8 clues, up to 11x11), medium (12, 13x13), large (18, 15x15). Everything runs in the browser (`public/crossword.js`); the puzzle in progress is kept on the device so you can leave and come back.

- **On the grid:** tap a square and type; tap it again to switch across/down. A word turns green once it's right. Hint gives one letter, Reveal word fills it in, Check puzzle marks wrong letters in red. The microphone button takes a spoken answer (Jeopardy-strict matching, same as games) or a spelled one ("B A C H"), with "Count it as right" when the matcher is too strict.
- **Audio, hands-free:** each clue is read aloud with spoken cues: number and direction, letter count (word lengths for multi-word answers), and the letters already in place from crossing words. A rising tone means "speak now"; other tones mean right, wrong, and hint. Say the answer or spell it, or say "hint", "reveal", "skip", "back", "repeat", "pause", or a clue such as "5 down". After three wrong tries it moves on and comes back later.
- Clues that were revealed or needed a letter hint go into the chosen solvers' flashcards, like missed game questions.
- A clue that names another answer (say, "Which wolf swallows Odin?") never shares a grid with that answer, so one clue can't give away another.
- Test: `npm test` also runs `test/crossword.test.cjs` (grid rules, numbering, spoken commands).

### Built-in question sets

Besides the General Knowledge starter deck, the app ships 13 sets (about 14,400 questions) that load by themselves: once for the whole family, on whichever device syncs first. Everyone else gets them through normal sync.

**Written for crosswords** (short, single-name answers that cross well):

| Set | Questions | Categories |
| --- | --- | --- |
| World Geography | 62 | Capitals, Rivers & Lakes, Mountains & Deserts, Seas & Islands |
| Words & Wordplay | 69 | Vocabulary, Foreign Phrases, Word Origins |
| Myth & Legend | 59 | Greek & Roman, Norse, Egyptian & Near East, Arthurian & Folklore |
| Science & Nature | 62 | Chemistry, Human Body, Animals, Space |
| Books & Authors | 80 | Characters, Novels, Authors, Poetry & Drama |
| Art & Music | 77 | Painting & Sculpture, Classical Music, Instruments & Terms, Architecture |

**Classic Jeopardy! clues**, 2,000 per set, from [jwolle1/jeopardy_clue_dataset](https://github.com/jwolle1/jeopardy_clue_dataset) (seasons 1 to 42): Geography, History, Science & Nature, Literature, Art & Classical Music, Words & Language, and Religion, Myth & Philosophy. `tools/jeopardy_import.py` keeps straight-knowledge board categories only, and drops clues that need a picture or sound, say "now" or "current", or have multi-part answers. Short clues get their board category in front ("Greek Mythology: Hilltop home of the gods"). Difficulty comes from the dollar value. About 85 percent of the answers fit a crossword. The clues are Jeopardy!'s copyright, so keep the app private to the family.

- Files: `public/packs/index.json` lists the sets; each is `public/packs/<id>.json` with fixed question ids (`pk-geo-001`, `jx-geo-0001`), so loading twice changes nothing.
- To change a set, edit its file (or rerun the import), raise its `v` in both the file and `index.json`, and deploy. Its questions update everywhere on the next load; a reworded question starts fresh in everyone's flashcards. A set the family deleted stays deleted.
- To add a set, add its file and an entry in `index.json`.
- Test: `node test/packs.test.cjs` checks the index, ids, that answers accept themselves, that every crossword-written answer fits a grid, and that each set and category makes full crosswords.

### Family-only sets: Our Trips and Places We've Been

Two more sets come from the family travel Log sheet and are never in `public/`: **Our Trips** (29 categories, one per trip Zach and Ambreen took together, named like "Savannah (Oct 2026)") and **Places We've Been** (31 general categories about the places, with no answers shared with the trip set inside a category). Pick a set and then the trip or place as the crossword category; each one fills a Large puzzle.

- Source: `private/src/*.txt`, one line per question, `clue | answer | alt;alt | diff`, under `## T | Category` (trip) or `## P | Category` (place) headers. A diff of `9` keeps a line as a draft that is not built.
- Build: `node tools/build_my_packs.cjs` writes `private/packs/` (`--report` prints Large crossword fill per category, `--overlaps` lists answers shared across categories). Raise `v` in the script to push edits to devices.
- Served only at `/api/packs` and `/api/packs/<id>` (`functions/api/packs/[[path]].js`), behind the family passphrase; `seedPacks()` loads them after sign-in alongside the public sets.
- Test: `node test/mypacks.test.cjs`.

Crossword grids now place words in random order rather than longest first, which packs noticeably more clues into Large puzzles.

## Game extras (2 or more players)

These apply when players take turns. **Anyone, by voice** games (below) already open every question to everyone, so they skip toss-ups, bonuses, steals and lightning rounds.

- **Toss-ups:** every 5th regular question is open to everyone. On a shared device, whoever knows it taps their name and answers. On a TV game, each phone gets a **Buzz in** button and the first buzz answers. A wrong answer passes it to whoever hasn't tried yet, and **Nobody knows** reveals the answer. Whoever gets it right scores its normal points and wins a **bonus question** just for them, worth double. Bonus questions are extra, so they don't use up anyone's turns.
- **Steals:** if the bonus question is missed, the other players get one try to steal it (tap your name, or buzz in on a TV game) for its normal points.
- **Lightning round:** when a player falls 10 or more points behind the leader, they get a 60-second lightning round before the next question: as many questions as they can answer, each right answer scoring its points, with **Pass** to skip. Each player gets at most one per game. On a TV game it's played on that player's phone.
- **Rivalries:** the Players page shows head-to-head records for every pair who have played each other, plus each player's best and current win streaks, high score, toss-ups won, steals and lightning points.

Toss-ups, bonuses and lightning rounds use spare questions from the chosen set and category, so they're skipped when the set runs out.

## Anyone can answer: telling voices apart

In a voice game with two or more players, **Who answers?** offers **Anyone, by voice**. Every question goes to everyone around one phone or tablet, and whoever says the right answer first gets the points. A wrong answer locks that player out of the question, and the others can still answer. If nobody gets it, it goes into everyone's flashcards.

- **Setting up voices:** on the Players page, each player taps **Set up voice** and reads three short lines (about 15 seconds). **Test: who's talking?** shows who the app thinks is speaking. Voiceprints are kept in this device's local storage only. They're never synced or uploaded, so set them up on the device you play on.
- **How it tells voices apart:** `public/speaker.js` records the microphone while the browser's speech recogniser listens (on Chrome it hands the recogniser the same microphone track). It keeps the parts with speech, computes Kaldi-style 80-bin filterbank features, and runs a speaker-recognition model, [CAM++](https://github.com/modelscope/3D-Speaker) trained on VoxCeleb (Apache-2.0), with [onnxruntime-web](https://github.com/microsoft/onnxruntime) (MIT) in WebAssembly. The result is a 512-number voiceprint, matched to the closest enrolled player by cosine similarity. It's only trusted when it's at least 0.30 and leads the next player by 0.08. Otherwise the app asks "Who said that?", and players tap or say their name.
- **Getting better over time:** a confident match, or one a player corrected, is added to that player's voiceprint (the last 8 are kept).
- **Mistakes:** after a correct answer, **Wrong person?** moves the points to whoever really said it.
- **Files:** the model is `public/models/campplus-int8.onnx` (the sherpa-onnx export of `3dspeaker_speech_campplus_sv_en_voxceleb_16k`, weights quantised to 8 bits, 9 MB). The runtime is in `public/vendor/ort/` (onnxruntime-web 1.31.1, wasm-only build). Both download the first time someone sets up a voice or starts such a game. The service worker keeps them in a separate cache (`ft-voice-1`) so app updates don't download them again.
- **Limits:** short answers ("Paris") carry less voice than a sentence, and the app asks more often when two players sound alike. Some browsers can't record and recognise speech at the same time. When that happens the app stops recording and asks who answered every time.

## TV mode (TV screen, phones as microphones)

1. On the TV (for example Silk on a Fire TV Stick), open the site, then go to **Play**, then **Play on a TV**, then **Open a TV game**. The TV shows a 4-letter join code. A remote works: the arrow keys move between buttons and Select presses them.
2. Each player opens the app on their phone, goes to **Play**, then **Join a TV game**, enters the code and picks who they are.
3. Start the game from the TV or from any phone. The TV shows each question and reads it aloud, or the current player's phone reads it if you pick "Read aloud on: Player's phone" in case the TV browser can't speak. The current player answers by speaking into their phone, or by tapping.

How it works: `functions/api/room/[[path]].js` stores each room's state and events in two small D1 tables (`rooms` and `room_events`). The TV is in charge of the game. It publishes the state, and the phones check it about once a second. Phones send their answers as events, and the TV checks for those every 0.6 seconds while waiting for an answer. Rooms are deleted after a day. Results and missed questions are saved like any other game.

## Data model

| Kind | Id | Fields |
| --- | --- | --- |
| sets | random or `gk` (starter) | `name`, `note`, `at` |
| questions | random or `s001`… | `q`, `a`, `alt[]` (also accept), `set` (set id, default `gk`), `type` (always `short`: free recall, no multiple choice), `cat`, `diff` (1 to 3), `tags[]`, `note`, `v` (starter deck version; 1e9 once edited by hand), `at` |
| players | random | `name`, `color`, `at` |
| cards | `<playerId>~<questionId>` | `pid`, `qid`, `st` (0 new, 1 learning, 2 review, 3 relearning), `s` (stability: days until recall odds fall to 90%), `df` (difficulty 1 to 10), `step`, `last` (last review, ms), `d` (due, ms), `iv` (days scheduled), `r` (reviews), `l` (lapses). Older cards with `e`/`i` from the SM-2 scheduler are converted when next reviewed. |
| reviews | random | One per attempt at one card. `pid`, `qid`, `at`, `g` (0 Again, 1 Hard, 2 Good, 3 Easy), `ok` (answer checker verdict, `null` if recalled silently), `src` (`drill`, `game`, `tv`), and the card before the review: `st`, `el` (days since last review), `p` (predicted recall odds), `s` (stability). |
| games | random | `at`, `cat`, `diff`, `players[]` {`id`, `name`, `score`, `right`, `total`} |

## Deploy (Cloudflare dashboard, one time)

1. **D1 database:** go to Workers & Pages, then D1, then Create, and name it `family-trivia`.
2. **Pages project:** go to Workers & Pages, then Create, then Pages, then Connect to Git, and pick this repo. Set the framework preset to None, leave the build command empty, and set the build output directory to `public`.
3. **Settings, then Bindings:** add a D1 database binding with the variable name `DB` pointing to `family-trivia`.
4. **Secret:** run `set-trivia-sso.cmd` in zhome's folder. It sets `ZHOME_SSO_SECRET` in this project and in zhome.
5. Redeploy from the Deployments tab, then open the site. It sends you to home.nalaspace.com to sign in.
6. **Custom domains:** in the Pages project, add `virtue.nalaspace.com`. Because nalaspace.com's DNS is on the same Cloudflare account, the CNAME record and certificate are created for you (allow a few minutes).

After that, every push to `main` deploys automatically.

## Install on phones

- **iPhone or iPad:** open the site in Safari, tap Share, then Add to Home Screen.
- **Android:** open it in Chrome, then use the menu and tap Install app.

## Local development

```
npm install
npm run dev   # sign-in expects zhome running locally on :8788 with ZHOME_SSO_SECRET=dev-secret
npm test      # answer matching and FSRS scheduler
```

## Backups

On the Players tab, Download a backup saves everything as JSON. You can also export from D1 in the Cloudflare dashboard.

## zhome (home.nalaspace.com)

zTrivia has no login of its own. Everyone signs in with their zhome account, and zhome's Virtue page shows a zTrivia card (flashcards due per player, last game).

- **Sign-in round trip** (`functions/_middleware.js`, `lib/sso.js`, `functions/api/auth/`): a visitor without a session is sent to `/api/auth/start`, then to zhome's `/sso/ztrivia` (zhome asks them to log in if needed). zhome sends them back to `/api/auth/callback` with a 2-minute token signed with the shared `ZHOME_SSO_SECRET`; zTrivia swaps it for its own 30-day HttpOnly cookie, `zt_session`. Everything except the round trip, the manifest, icons and the service worker needs that cookie.
- **Shared secret:** `ZHOME_SSO_SECRET` must be the same in both Cloudflare projects (`trivia-dev` and `zhome`). `set-trivia-sso.cmd` in zhome's folder makes one and sets it in both. Redeploy both afterwards. Optional variable `ZHOME_URL` (default `https://home.nalaspace.com`).
- **Summary for zhome:** `GET /api/summary` (`functions/api/summary.js`) returns each player's due cards, learned cards and recent reviews plus the last game. zhome's server calls it with `Authorization: Bearer <ZHOME_SSO_SECRET>`.
- **Who's signed in:** `GET /api/me` returns the zhome username.
- **Deep link:** `#flashcards/<player id>` opens flashcards with that player picked.
- **Signing out:** "Sign out this device" clears zTrivia's data and cookie on that device. While still signed in to zhome, the next visit signs straight back in.
- **TV mode:** the Fire TV browser has to sign in to zhome once too.
- `FAMILY_PASSPHRASE` is no longer used and can be deleted from the Cloudflare project.
