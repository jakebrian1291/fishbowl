# Fishbowl

A party game for one room of people, played in the phone browser. One lobby, two teams, three rounds: Taboo, Charades, Password.

## Play

Needs Node 20 or newer (https://nodejs.org). In Terminal, from this folder:

    npm install                 # first time only, and only if there's no node_modules folder
    caffeinate -i npm start

On a Mac the laptop's page opens by itself. Otherwise go to http://localhost:3000/host. Phones on the same Wi-Fi scan the QR code, type a name, pick a fish and play.

The laptop isn't a player. It shows the QR code, timer and scores, and runs the game. The first phone to join has the same controls, so nobody has to walk over to the laptop.

One game runs at a time. Stopping the server ends it.

## Rules it follows

- Names and fish are one per player.
- Everyone writes 10 words. Nobody can repeat a word within their own list, but different lists can share words. At least 2 players per team.
- 60 seconds a turn, teams alternate, and clue givers rotate.
- Each person's 10 words stay together as one list. The clue giver works through a list one word at a time, tapping Got it for each, and goes straight on to another list until time runs out.
- If the scores end level there's a tiebreaker. Each team gets a new list of 10 words picked at random from everyone's lists, with Taboo rules, and the faster team wins. The second team's clock is the first team's time. If neither finishes in 3 minutes, more words wins; if that's level too, there are two new lists.
- The host, the clue giver and the people guessing can pause the clock. The host's **Override** menu can change the time left, the score, who gets a list, who goes next, teams and turn length. It shows lists by round and number, never their words.
- **What is this?** on the clue giver's phone stops the clock and asks whoever wrote the word, on either team. Only the clue giver sees the answer, then taps Resume.
- The clue giver can end their own turn early.
- Anyone but the clue giver can call a foul, once per turn. The clock stops until everyone but the clue giver has voted. It passes with at least half the votes, if one of them is from the clue giver's own team, and ends the turn. The host can count the votes early if someone is missing.
- The next round starts only when every list has been finished for a point.
- Hardcore mode, which the host can switch on before the game starts, mixes everyone's words and deals them into new random lists of 10 at the start of every round. No mixed list has the same word twice.
- A finished list is worth 1 point. Single words score nothing.
- No skips. An unfinished list goes back in the bowl with all 10 words.
- The words on a list come up in a random order, shuffled again each time it's drawn.
- Every draw is random among the lists not finished this round, so a list that just went back can come straight up again.
- Emptying the bowl ends the turn and the round. No time carries over. All the lists go back in and the other team starts the next round.

`TURN_SECONDS=30 npm start` changes the timer. `npm test` checks the rules, which live in `game.js`.

## On the big screen

- **TV mode** (bottom right of the laptop's page) goes full screen and sizes everything for a TV. Press Esc to leave.
- Each team has its own bowl. The unfinished lists sit in the bowl of the team that's up.
- The clock and water turn red for the last 15 seconds.
- Players who aren't giving clues can send reactions from their phones.
- Teams pick their own name and color on the Teams screen.
- A foul brings the shark up from the deep, closer with every foul vote.
- Between rounds the water drains away before the next wave.
- Each guessed word flashes on the big screen, then drops off the bottom.
