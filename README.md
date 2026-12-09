# Hearts

A phone game of Hearts for 3, 4 or 5 players. Friends join from a texted link, empty seats are played by the computer, and the game master sends the final scores to the Hearts Championship Google Sheet.

It works the same way as the Golf game: one web page, with Firebase keeping everyone's phones in sync. It uses the Golf game's Firebase project, so there's nothing new to set up there.

## Playing

1. Open the page, type your name, tap **Create game**. You're the game master.
2. Tap **Invite players → Text it** to text the link (or read out the 4-letter room code).
3. In **Game master settings** choose:
   - **Players:** 3, 4 or 5
   - **Play to:** 50, 100 or 150
   - **Jack of ♦ = −10:** on or off
4. Tap **Start game**. Any empty seats are played by the computer.

Tap a card to pick it up, then tap it again to play it.

Tap **Menu** (in a game) or **Main menu** (in the lobby) to go back to the main menu. Your seat is kept: open the page again and tap **Back to game**, or join with the room code using the same name, and you sit back down in your old spot, even from a different phone. While a player is away the game waits for their turn. If the game master leaves, the game pauses until they come back. In the lobby, the game master can tap ✕ to remove someone.

### Rules used

- Pass 3 cards each hand. 4 players: left, right, across, no pass. 3 players: left, right, no pass. 5 players: left, right, 2 left, 2 right, no pass.
- The lowest club leads the first trick (2♣, or 3♣ with 3 or 5 players). You must follow suit. No hearts or Q♠ on the first trick unless you have nothing else. Hearts can't be led until one has been played.
- Each heart is 1 point, Q♠ is 13. Take all of them (shoot the moon) and you choose: everyone else gets +26, or you take 26 off your own score. The computer picks for itself.
- Jack of Diamonds option: whoever takes the J♦ gets −10.
- Quick finish: between tricks, if no points are left (hearts, Q♠, and the J♦ when that option is on), or whoever leads holds the top remaining card in every suit they have, the game shows it for a moment and ends the hand. The score is the same as if it had been played out.
- The game ends when someone reaches the target. Lowest score wins, and a tie means everyone tied wins.
- **3 players:** 2♣ removed, 17 cards each. **5 players:** 2♣ and 2♦ removed, 10 cards each.

## Computer players

The game master picks **Easy**, **Medium**, **Hard** or **Expert** in the lobby. This applies to every computer seat, online or offline.

| Level | How it plays |
|---|---|
| **Easy** | Makes mistakes, mostly passes hearts, and is slow to notice (or misses) someone shooting the moon. |
| **Medium** | Solid play with the odd slip. Empties a one-card club or diamond suit when passing. Notices a moon attempt partway through and tries to stop it. |
| **Expert** | Thinks ahead. Before each card it pictures a few hundred ways the unseen cards could be split between the other players, using only deals that fit what it knows (who has run out of which suit, the cards it passed you, how many cards everyone has left). It plays each of its options out in every one and picks the card that does best on average. Its moon defense and timing come from that look-ahead rather than fixed rules. It passes like Hard, and takes up to about a second per card. |
| **Hard** | Remembers every card played and who has run out of which suit. Passes with a plan: an unprotected Q♠, high spades, then emptying out clubs or diamonds so it can throw away anything when they're led. Spots a moon early, keeps a high heart to stop it, and takes a point itself or gives one to someone else. |

On **Hard**, each computer picks a game plan at the start of every hand from the cards it's dealt. The one with the best moon hand plays aggressively and goes for it; one holding the Q♠ or lots of hearts saves its points for whoever is winning the game; the rest play careful. The game never shows which computer is doing what.

Computers only use what a player at the table could know: the cards played, who has taken points, who has shown out of a suit, and the scores. They never see anyone's hand.

## Offline

- **Play offline vs computer** on the main menu starts a game on your phone alone, against computer players. No signal is needed and it uses the same rules and settings (3/4/5 players, play to 50/100/150, Jack of ♦).
- An offline game is saved on the phone. If you leave it or the app closes, tap **Continue offline game**.
- Finished offline games go into **Google Sheet & past games**, so you can export them to the sheet once you have signal.
- After you've opened the game once with signal, it opens with no signal too. Tip: on iPhone tap **Share → Add to Home Screen** (Android: **⋮ → Add to Home screen**) so it works like an app.
- Playing with friends still needs signal on every phone.

## Google Sheet (one-time setup)

The sheet is rebuilt so each export just adds rows. Your old layout (a column per player) and the wins table are kept, but they're now calculated automatically.

| Tab | What's in it |
|---|---|
| **Games** | The log, with one row per player per game: Game ID, Date, Players, Player, Score, Won, Play to, J♦ −10, Hands. The app adds rows here. |
| **Score Grid** | The original layout: one row per game, one column per player, plus the date and player count. |
| **Standings** | Wins, games played, win %, wins and games at 3, 4 and 5 players, and average score for each player. Sorted by wins. |

Steps:

1. Open your Google Sheet (or a new, empty one) and go to **Extensions → Apps Script**.
2. Delete what's in the editor, paste in all of [`google-sheet/Code.gs`](google-sheet/Code.gs), and save.
3. Pick **setup** in the function menu and tap **Run**. Approve the permissions it asks for. This creates the three tabs and loads all 26 games from the 2025 championship sheet.
4. **Deploy → New deployment →** gear icon **→ Web app**. Set *Execute as* to **Me** and *Who has access* to **Anyone**, then tap **Deploy**.
5. Copy the **Web app URL** (it ends in `/exec`).
6. In the Hearts app, tap **Google Sheet & past games** on the main screen, paste the URL, and tap **Save**.

When a game ends, the game master taps **Export to Google Sheet**. Check that the names match the sheet's spelling (the name boxes suggest names already in the sheet), then tap **Send**. Computer players are left out unless you tick the box. If a game is sent twice, the sheet ignores the second copy. If there's no signal, send it later from **Google Sheet & past games**. **Copy rows** copies the rows so you can paste them into the Games tab yourself.

## Hosting

The game is a static page (`index.html` and `rules.js`). To put it online with GitHub Pages: repo **Settings → Pages →** Source: *Deploy from a branch*, Branch: **main** / **(root)**, Save. After a minute it is live at https://preston93lane.github.io/Hearts/. It has to be served over https, not opened as a file.

## Files

- `index.html`: the app (screens, multiplayer, offline play, export)
- `sw.js`, `manifest.webmanifest`, `icon.svg`: let the app open with no signal and go on your home screen
- `rules.js`: the rules, scoring and computer players
- `google-sheet/Code.gs`: the Apps Script for the spreadsheet
- `test/rules.test.js`: rules tests (`npm test`)
