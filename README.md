<img src="assets/icon.svg" width="64" height="64" alt="">

# Shithead

The card game with a loser and no winner, for two to six people, each on their own phone. It runs at [shithead.nicolas-mahn.de](https://shithead.nicolas-mahn.de): open a table, send the link, and bots take the seats that stay empty.

## The rules that differ

The app explains all rules in German (the menu at the table). Every family plays this game differently, so these are the ones to know before changing something:

- A 2 resets the pile and a 10 burns it, at every table. Both go on everything, also on a 7.
- A 3 is invisible, only a 7 or lower goes on a 7, and an 8 makes one player miss their turn. A 3 on an 8 passes it on, so the next player misses their turn, too. Jacks can turn the direction around, but only if the table wants it. Each table switches these on or off.
- Four equal cards are a bomb and burn the pile. Four at once go on everything, and equal cards on top of the pile count towards the four. Open cards can complete a bomb even while there are cards in hand or in the stock. If the table wants it, a bomb goes at any time, and whoever threw it plays next.
- The last cards in hand may be played together with open cards of the same rank.
- Whoever takes the pile is done, and the next player plays.
- The lowest card in any hand begins, not counting the ones that go on everything (2, 10 and an invisible 3). The table names it, as people do when they find out who has it.
- Six players use two decks.
- After 100 moves per player, piles burn instead of being taken. The rules alone allow rounds without an end, where nobody has a choice and the same cards go around forever.

## How it is built

| Folder       | What it does                                                                        |
| ------------ | ----------------------------------------------------------------------------------- |
| `src/game`   | The rules as pure functions, and the bots. Knows nothing about network or screen.   |
| `src/server` | Tables, seats and connections. Deals the cards and judges every move.               |
| `src/web`    | The React interface. Uses the same rule checks to explain a move before it is made. |
| `src/shared` | The messages between the two.                                                       |

ESLint enforces these borders. The browser only ever receives what its player may see (`viewFor`), and the bots decide from the same view. No player can look at a face-down card, not even its owner. Whoever is out sees all cards, unless the table switched that off.

Phones lose their connection all the time. The browser keeps what a player asked for and sends it again after every reconnect, until the server says that it has dealt with it. Every player's wishes are numbered, so none counts twice, however late it arrives.

A reaction is the opposite of a wish: it goes to whoever is at the table at that moment and is never stored or sent again, so it never shows up after a reconnect. The server allows each player one at a time.

Each table is a small JSON file in `DATA_DIR`, so games survive a restart. Tables nobody used for 14 days are deleted. Whoever leaves a table can come back to their seat, unless somebody else has taken it: the browser keeps a secret token for each table in `localStorage`. When the saved shape changes, raise `FORMAT` in `src/server/store.ts`.

## Working on it

```sh
npm install
npm run dev        # http://127.0.0.1:5200
npm run check      # types, lint, formatting
npm test           # rules, whole games between bots, how strong they are, and the server over real connections
npm run test:e2e   # the interface in a browser
```

Every pull request gets a comment with the changed lines that no test reached, in the rules, the server and the interface. It does not block a merge, and a line that was reached is not proven right. To see it before pushing, with [uv](https://docs.astral.sh/uv/):

```sh
npm run coverage unit
npm run coverage browsers
uvx diff-cover coverage/*/lcov.info --compare-branch origin/main
```

ESLint also refuses functions with more than 20 branches. Four were there before and carry an exception.

Every merge to `main` goes live once its checks have passed. `gh workflow run CI --ref <branch>` puts a branch live to try it there, until the next merge. The game shares the web server with other sites and costs nothing extra. Its address is one small file in the [devops](https://github.com/NicolasMahn/devops) repository, which owns that server's Caddy.
