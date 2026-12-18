# zTrivia

Trivia games and spaced-repetition flashcards for the family, built on one shared question bank.
It's an installable web app (PWA) that runs on Cloudflare Pages, with a D1 database for sync.

## How it works

- **The app** (`public/`) is plain HTML, CSS and JavaScript, with no build step. It keeps all data on the device in IndexedDB, so it works offline. A service worker caches the app itself.
- **Sync** (`public/store.js`): changes go into an outbox and are sent to `/api/sync` when online. Other devices' changes are pulled by timestamp. Each record is last-write-wins.
- **The API** (`functions/api/`) runs as Cloudflare Pages Functions. A single `records` table stores JSON by kind (`questions`, `players`, `cards`, `games`). The table is created automatically on the first request.
- **Sign-in** is a shared family passphrase, stored in the `FAMILY_PASSPHRASE` secret. Each device asks for it once.
- **Starter deck**: if the database has never held questions, the first device to sync loads `public/starter.json` (100 questions).

## Voice mode

In both the game and flashcard setup screens, you can pick **Voice, hands-free**. `public/voice.js` handles it entirely in the browser:

- **Reading aloud** uses the browser's `speechSynthesis`. It works on iPhone, iPad, Android and desktop browsers.
- **Listening** uses the browser's `SpeechRecognition`. It's available in Safari (iOS 14.5 and later) and in Chrome or Edge. Firefox doesn't support it. When it's unavailable, questions are still read aloud and players type their answers. The browser's speech service may send audio to Apple or Google for recognition.
- **Matching** is Jeopardy-strict. It ignores case, accents, punctuation, articles and a leading "what is" or "who is", turns spoken numbers into digits ("nineteen sixty nine" becomes 1969), and allows a typo or small mispronunciation in each word. It does not allow leaving words out: every word of the answer must be there, in order (joining words such as "of" are optional), with at most one extra word after it. Numbers and words of three letters or fewer must be exact. Short forms such as a surname count only when they're in the question's **Also accept** list.
- **Commands:** "repeat", "skip" and "pause". In flashcards, after the answer you say "again", "hard", "good" or "easy". If you stay silent, it picks Good for a right answer and Again for a wrong one.
- If the app mishears a right answer, tap **Count it as right**.

To test matching, run `node test/voice.test.cjs`.

## Crossword

The **Crossword** tab builds a crossword from the current question set: each question is a clue and its answer goes in the grid. Answers with numbers, under 3 letters, or longer than the grid are left out. Sizes: small (about 8 clues, up to 11x11), medium (12, 13x13), large (18, 15x15). Everything runs in the browser (`public/crossword.js`); the puzzle in progress is kept on the device so you can leave and come back.

- **On the grid:** tap a square and type; tap it again to switch across/down. A word turns green once it's right. Hint gives one letter, Reveal word fills it in, Check puzzle marks wrong letters in red. The microphone button takes a spoken answer (Jeopardy-strict matching, same as games) or a spelled one ("B A C H"), with "Count it as right" when the matcher is too strict.
- **Audio, hands-free:** each clue is read aloud with spoken cues: number and direction, letter count (word lengths for multi-word answers), and the letters already in place from crossing words. A rising tone means "speak now"; other tones mean right, wrong, and hint. Say the answer or spell it, or say "hint", "reveal", "skip", "back", "repeat", "pause", or a clue such as "5 down". After three wrong tries it moves on and comes back later.
- Clues that were revealed or needed a letter hint go into the chosen solvers' flashcards, like missed game questions.
- Test: `npm test` also runs `test/crossword.test.cjs` (grid rules, numbering, spoken commands).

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
| cards | `<playerId>~<questionId>` | `pid`, `qid`, `e` (ease), `i` (interval in days), `d` (due time in ms), `r` (reps), `l` (lapses) |
| games | random | `at`, `cat`, `diff`, `players[]` {`id`, `name`, `score`, `right`, `total`} |

## Deploy (Cloudflare dashboard, one time)

1. **D1 database:** go to Workers & Pages, then D1, then Create, and name it `family-trivia`.
2. **Pages project:** go to Workers & Pages, then Create, then Pages, then Connect to Git, and pick this repo. Set the framework preset to None, leave the build command empty, and set the build output directory to `public`.
3. **Settings, then Bindings:** add a D1 database binding with the variable name `DB` pointing to `family-trivia`.
4. **Settings, then Variables and secrets:** add `FAMILY_PASSPHRASE` as a secret. Use a long phrase that's easy to remember.
5. Redeploy from the Deployments tab, then open the site and enter the passphrase.
6. **Custom domains:** in the Pages project, add `virtue.nalaspace.com`. Because nalaspace.com's DNS is on the same Cloudflare account, the CNAME record and certificate are created for you (allow a few minutes).
7. (Optional) Link to `https://virtue.nalaspace.com` from the nalaspace.com family site.

After that, every push to `main` deploys automatically.

## Install on phones

- **iPhone or iPad:** open the site in Safari, tap Share, then Add to Home Screen.
- **Android:** open it in Chrome, then use the menu and tap Install app.

## Local development

```
npm install
npm run dev   # http://localhost:8788, passphrase: dev-passphrase
```

## Backups

On the Players tab, Download a backup saves everything as JSON. You can also export from D1 in the Cloudflare dashboard.
