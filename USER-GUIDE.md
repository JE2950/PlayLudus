# Ludus: how to use it

Ludus (or whatever you've renamed it) runs quick quiz games in class. You build sets of multiple-choice questions; pupils join a game on their own laptops with a 6-digit code and their first name, and everyone answers at their own pace. Pupils need no accounts, and nothing about them is stored online.

Every page has a **?** button in the top corner (or press the **?** key). It walks you round that page one part at a time: Back and Next, or the arrow keys, and Esc to close.

In this guide, "your site" means your Netlify address or your own domain. If you set up a `play.` address, pupils use that.

## Signing in and accounts

- **Sign in:** go to your site's `teacher.html` page (or just your domain, if you set one up) and enter your email and password.
- **Change your password:** click **Password** at the top of the page.
- **Forgotten your password?** Click **Forgotten your password?** on the sign-in page for a reset email, or ask the admin to set a new one.
- **New teachers sign themselves up:** the sign-in page has **Create an account**. A school email (one on the allowed list, which starts with ludgrove.com) waits for an admin to approve it; the admin sees it under **Teachers** in **Waiting for approval**, marked if it isn't a school email. After approval, each teacher agrees to four rules before their first set: first names and initials only, no sensitive questions, nothing shared outside school, and results kept no longer than needed.
- **Adding colleagues (admin only):** click **Teachers** at the top, enter their email, and click **Add teacher**. It suggests a starting password; give them that, their email and your site's address. On the same page you can **Set new password** for someone locked out, or **Remove** an account. **Removing a teacher also deletes their sets and folders.**

## Your library

The left-hand side of the library has:
- **My sets:** everything you've made
- **Favourites:** sets you starred. Click the star on any set card to add or remove it.
- **Unfiled:** your sets not in a folder
- **Other teachers' sets:** everyone else's, which you can view, play or host
- **My folders:** your own folders, private to you. Click **+ New folder** to add one; open a folder to rename or delete it. Deleting a folder moves its sets to Unfiled.

The **search box** finds sets by name, tag or subject (and by teacher, under Other teachers' sets). Clicking a tag or the subject label on a set searches for it.

Each set has these buttons:
- **Host live game:** run it with a class (see below)
- **Play solo:** try it yourself as a pupil would
- **View:** every question with its correct answer ticked. Untick **Show answers** if you're projecting it.
- **Edit:** your own sets only
- **Duplicate** or **Copy to my sets:** make your own editable copy
- **Export to Excel:** download the set in the import layout
- **Delete:** your own sets only

## Making a set

Sets save automatically as you type. Watch for **Saved** next to the logo.

1. Open a folder (optional) and click **+ New set**. Give it a name, The subject decides the look, mode names and music of any game played with the set. Leave **Subject** on **Work it out** and the app reads the title, tags and questions: Latin dictionary entries, macrons and Latin words make it Latin; accents and French words make it French; country names, capitals, rivers, mountains and geography words make it Geography; years, monarchs, battles and history words make it History. The box shows what it worked out, e.g. "Latin (worked out)". Choose Latin, French, Geography, History or **General** to override it. General gives the clean house look, for maths, science or anything else.
2. For each question, type the question and 2–4 answers, and tick the circle next to the right one. The **Pupil sees** preview shows exactly how it will look.
3. Add **tags**, separated by commas (e.g. `Year 7, fractions`), to find the set later.

**Pictures:** click **🖼 Add a picture** under a question to show a picture with it (a flag, a map, a diagram). The words become optional. Click **🖼** beside an answer to make that answer a picture. Pasting a picture's web address (ending .png, .jpg, .webp, .gif or .svg) into an answer box does the same, and so does putting the address in a cell of a pasted Excel row. Pictures are shrunk before they're stored, so a phone photo is fine. A guess-the-flag set is quickest as Excel rows: a flag's address in the Question column, then country names as the answers.

**Swap questions and answers:** **⇄ Swap questions and answers** turns the whole set round, so each right answer becomes the question and the old question becomes its answer. The wrong answers come from the other questions. Run it again to swap back. Questions that share a right answer are combined, so no wrong answer is ever another right one. A picture question becomes a picture answer, so "Which country is this flag?" turns into "France: which flag?".

**Maths:** wrap maths in dollar signs.

| Type this | To get |
|---|---|
| `$\frac{3}{4}$` | a fraction |
| `$x^2$` | a square |
| `$\sqrt{50}$` | a square root |
| `$3 \times 4$`, `$12 \div 3$` | × and ÷ signs |
| `$2\frac{1}{2}$` | a mixed number |

### Explaining the answer

Under each question, open **Explain the answer**. Write why the right answer is right, and beside each wrong answer what a pupil who picks it has got muddled (for example "Puer is boy. Puella ends in -a."). Pupils see it straight after answering, in live games, homework and the end-of-round review, and a wrong answer with an explanation holds the screen a little longer so there is time to read it. The second box beside each wrong answer is its **mistake type**: a short label such as gender, case or tense. Labels you have used before are offered as you type, and a class's page adds them up.

### Typed questions

Above the questions, **Answers** sets the whole set to **Multiple choice** or **Typed**. Each question also has its own button to switch. A typed question asks pupils to write the answer. Add any other spellings that should count. Marking already forgives capitals, spare spaces, missing accents, a leading "the" or "to", and numbers written another way (1,000 or 1000; 0.5, ½ or 1/2). In a live game Ludus offers three wrong answers borrowed from other questions when the game uses multiple choice, so a typed set still plays as a quiz.

### Importing lots of questions at once

Click **Import questions**:
- **Template:** **Download template** gives an Excel file with the columns set out and a sheet of examples.
- **Typed rows:** put the word *typed* in the last column and that row becomes a typed question.
- **Paste from Excel:** one question per row, in the columns *Question, Answer 1, Answer 2, Answer 3, Answer 4, Correct answer number (1–4)*. Answers 3 and 4 can be blank. Copy the rows in Excel and paste them into the box, then click **Check rows**. It lists any rows it skipped and why.
- **Paste from Quizlet:** in Quizlet, open the set and choose **⋯ → Export**. Keep the default settings (tab between term and definition, new line between rows), click **Copy text** and paste it in. Choose whether questions show the term, the definition (swapped), or both (two questions per card), and how many answers each has. Cards that share a word are combined: *domini* becomes one question whose answer is "genitive singular / nominative plural / vocative plural". The wrong answers come from other cards in the same set, so a set needs at least 4 cards for 4 answers. Click **Check cards** to see the first question before adding.
- **Upload a file:** an .xlsx or .csv in that layout, or a Blooket spreadsheet import template exactly as Blooket gives it.

Then choose **Add to the end of this set** or **Replace all questions**.

AI tools are good at writing questions in this layout. Ask for "a table with columns Question, Answer 1–4, Correct number, with maths in $…$", then paste it in.

## Running a live game

Use your laptop on the projector. **Your browser tab runs the game**, so keep it open until you've finished.

1. On a set, click **Host live game**.
2. Choose:
   - **Mode:** Classic or the fishing mode (see below)
   - **Game length:** 3–30 minutes, or until you end it
   - **Rank pupils by:** points/catch, correct answers, or accuracy. Accuracy ranks pupils with 10 or more answers above everyone else, so one lucky answer cannot win.
   - **Shuffle answer order:** on by default, so neighbours' screens don't match
3. Click **Open the lobby**. The board shows your site's address and a 6-digit code, and lobby music starts. Below them is the game's **joining link**: click **Copy link** and push it to pupils' devices from your classroom app. The link opens the join page with the code filled in, so each pupil only types his name.
4. Pupils go to your site, type the code and their first name, and their names appear on the board. Click a name to remove someone, e.g. a silly name. That laptop and that name are then blocked for the rest of the game.
5. Click **Start game** when everyone's in. The music changes to the game track.
6. During the game:
   - **❚❚ Pause** freezes the timer and every pupil's screen, for when you need eyes on you. **▶ Resume** carries on.
   - **Click a pupil's name** on the leaderboard to see every answer they've given, newest first. The same panel has **Let … join on another laptop**, for a pupil whose laptop has died: click it, and for 2 minutes he can join on a different laptop with the same name and keep his score.
   - The right-hand panel shows class accuracy and the trickiest questions so far, with the most common wrong answer for each.
   - **♪ On/Off** and the slider control the music, which plays from your laptop only.
   - **Present** (or the **P** key, in Classic mode) shows only the race, full screen, for the projector. Esc or **Back to dashboard** returns.
7. The game ends when time runs out, or when you click **End game**.
8. The results screen shows a podium, the full leaderboard and question stats. Two downloads:
   - **Download results:** a spreadsheet with four sheets: **Pupils**, **By pupil and question**, **Questions** and **Every answer**.
   - **Pupil weaknesses (CSV):** one row per pupil per question they met, with the date, set, subject, question, correct answer, times asked, right and wrong, a Result (Right, Wrong or Mixed), a Weakness flag (Yes if they got it wrong at least once) and their wrong answers. Every column has a plain heading and the file opens in Excel, so another program or an AI can read it straight in and build questions on each pupil's weak spots.

If you close the tab by accident, open **Host live game** on the same set within 3 hours and click **Resume it**. The pupils carry on where they were.

## Ways to play in homework

These games are for assignments only. Pupils can't reach them any other way: live games always use answer buttons. Once you set an assignment, each boy picks a game on the set's start screen and can switch between them as often as he likes while the code is open. Close the code and the games close with it.

Every game works through the whole set: each question comes up once, in a shuffled order, before any repeats, and questions a boy has got wrong before come round twice as often. Ten minutes of play covers far more than a dozen questions.

- **Quiz:** answer buttons.
- **Maze chase:** the question sits above a maze with an answer by each corner. Pupils steer with the arrow keys or WASD (or swipe on a tablet) to the right corner while two ghosts chase them. Caught means back to the middle.
- **Airplane:** answers fly in from the right. Pupils fly into the right one by moving the mouse, dragging a finger or using the arrow keys. Latin sets fly a sun chariot, French a hot-air balloon, everything else a biplane.
- **Whack-a-mole:** moles pop up holding answers. Pupils click the right mole or press its number.
- **Tower defence:** invaders march along a road on a painted map. Each right answer earns coins and keeps every tower firing for 8 more seconds (up to 24), so pupils have to keep answering: stop, and the towers fall silent. Pupils drag towers from the sidebar onto the stone bases (or tap a tower, then a base), and tap a tower on the map to level it up or sell it. There are five towers: a quick shooter, a splash thrower, a slower, a long-range sniper and a booster that speeds up towers near it. Each levels up to 15 and changes its look at levels 6 and 11, when it gains a new trick (more targets, a bigger blast, or damage from the slower). The Powers tab spends coins on a blast, a freeze, a firing frenzy, extra lives or double coins for the next five right answers; each recharges after use. After each wave there is a 6-second build break while the questions carry on. Longer questions and pictures earn more seconds of power, so slower reading isn't punished, and the waves ease off when a boy's last ten answers are below 60% right and press harder above 90%. If invaders get through, the wave starts again and the towers stay. Latin sets defend a Roman fort, French sets a Paris bistro, and other sets a castle. It also runs as a live game: choose **Tower defence** when you host, then one of two ways to play. **Each boy's own map**: every pupil defends his own map, and the board shows a card for each boy with his walls, wave and towers (red flash when his walls fall, green when he reaches a new wave). **One map for the class**: the map is on the board and pupils answer with ordinary answer buttons; every right answer from anyone earns 10 coins and keeps the towers firing a little longer, and the names pop up as they come in. Choose who builds: **Auto-build** (the board spends the class's coins itself; switch it off to drag towers on yourself) or **Pupils build** (every 5 right answers earns a boy a build, and a Build button on his device shows the class map so he can place a new tower or level one up). A **Powering the towers** list shows the top five, and the results page lists them too. **Present** (or P) shows either view full screen.
- **Type the answer:** pupils type the answer. Capitals, accents, macrons, a final full stop and a leading "the", "a", "an" or "to" don't matter; the right spelling shows afterwards.
- **Anagram:** pupils put the answer's jumbled letters in order.
- **Hangman:** pupils guess letters; six wrong letters and the question counts as wrong.
- **Find the match:** six answers on the screen; pupils tap the one for each question in turn. A wrong tap counts as a wrong answer.
- **Matching pairs:** a memory game with the questions and answers face down. A wrong pair just turns back over; only matched pairs count.

The word games (Type the answer, Anagram, Hangman) leave out questions with picture or maths answers.

## Gameshow quiz and Win or lose

These two game modes are paced by you. Everyone gets the same question at once; the board shows it with a timer and how many have answered. When everyone has answered or time runs out, the board shows the right answer, how many picked each, and the top five. Click **Next question** to move on, or **Show the answer now** to stop the clock early. Choose how many questions on the setup screen.

- **Gameshow quiz:** 20 seconds a question. A right answer scores 500 to 1,000 points, more for answering faster. Every fifth question is a bonus round worth double. Each pupil has three lifelines, once each per game: **50:50** hides two wrong answers, **+10 s** adds time, **Double** doubles that question's points.
- **Win or lose:** 30 seconds a question. Before the answers appear, each pupil bets 100, 250 or 500 points. Right wins the bet; wrong loses it, never below zero.

## Class quiz (no devices)

For a lesson without devices. Open a set and click **📺 Class quiz**. Choose how many questions, how long the boys get to think (or no timer) and whether to use lifelines, then click **Start the quiz**.

Each question goes up on the board with four coloured answers. The boys write their answer on whiteboards; when the timer runs out the board says **Boards up!** Agree the class answer, click it (or press 1 to 4), then click **Lock in the class's answer** (or press Enter). The board shows whether the class got it right. Press Enter again for the next question.

A right answer scores 1,000. Every fifth question is a bonus round worth double. The class has three lifelines, once each: **50:50** hides two wrong answers, **+15 s** adds thinking time, **Double** doubles that question's points. At the end the board shows the score and the questions the class got wrong; **Play the ones we got wrong** runs a quick quiz on just those. **⛶ Full screen** fills the projector; press Esc to leave it.

## Card quiz (paper cards and your phone)

For a class without devices that still gets each pupil's answer. Each pupil holds a printed card; a school iPad or your phone reads the whole room and the board runs the game. Music plays as in live games, with the same mute and volume, and a chime marks **Cards up!**.

1. **Print the cards:** under **Other tools** in the library, click **🃏 Card quiz**, choose how many and click **Print the cards**. Print on matt white card or paper, two to a page, or choose **Big: one to a page** for a big room or the sports hall. Don't laminate: shine stops the camera reading them.
2. **Start:** open a set and click **🃏 Card quiz**. Choose the number of questions and the thinking time. Open your class list to put names to cards: each pupil keeps the same card number for good, shown beside his name on the Class lists page and under **Card numbers** on the board. A new pupil takes the lowest free number. Without a class list the board shows card numbers.
3. **Pair the iPad:** scan the code on the board with a school iPad's camera (a phone works too) and tap **Start the camera**. The board says **Scanner connected**, and the iPad stays awake while it scans. **1×, 2×, 3×** on the iPad zoom in for the back of the room. Before the first lesson, **Check the scanner** shows every card the iPad reads, with its letter, so you can test the room. For a small group round a table, **Use this computer's camera** instead.
4. **Play:** each question goes up with answers A to D. When the board says **Cards up!**, pupils turn their card so their letter is at the top and hold it up. Pan the iPad slowly across the room; each pupil's name turns blue on the board when his card is read, without showing his answer, and **Still waiting for** lists the names not yet read. A pupil who changes his mind can turn his card again before you show the answer. Press **Enter** to show the answer and the leaderboard, and **Enter** again for the next question.

A right answer scores 1,000, plus 100 for each answer in a row (up to 400), and every fifth question is a bonus round worth double. At the end the board shows the podium, the class's accuracy and the trickiest questions. **Save to the class list** records the game in the class list file like a live game, **Play the ones we got wrong** runs those questions again, and **Download the answers** gives a spreadsheet of every pupil's answers.

**Privacy:** names stay on your laptop. The iPad only sees card numbers, and the readings pass through the live-game service without being stored.

**Getting good readings:** stand two to five metres from the cards and pan section by section in a big room. Pupils hold the card flat and still, with fingers on the white edge. Good light helps; avoid a window behind the pupils.

## Spin the wheel and Open the box

Open a set and click **🎡 Wheel and boxes** to pick questions for the class on the projector. **Wheel** spins to a random question; **Show the answer** reveals it, and that question comes off the wheel. **Boxes** shows a numbered box for each question; click one to open it. **⛶ Full screen** fills the projector.

## Teams

In the host settings, choose **2 teams**, **3 teams** or **4 teams**. Pupils go into the smallest team as they join; **Shuffle teams** in the lobby mixes them up again. Each pupil's points (or treasure) count towards his team. The board shows the team totals above the leaderboard, each pupil sees his team on his screen, and the results and download include a **Teams** sheet. Team names follow the subject: Romani, Graeci, Galli and Carthaginienses for Latin; Les Bleus, Les Rouges, Les Verts and Les Jaunes for French; Explorers, Navigators, Pioneers and Voyagers for Geography; Normans, Saxons, Tudors and Victorians for History.

## The runner and the treasures

- **Classic mode:** a character runs across the top of each pupil's screen. A right answer gives him a burst of speed; a wrong one trips him over. Latin sets give a man or woman in a toga, a gladiator, or now and then a charioteer. French sets give a mime, a chef with a frying pan or a peasant in a garlic necklace. Geography sets give an explorer, a mountaineer, a polar explorer, a jungle explorer or a geologist, and now and then a Land Rover or a camel. History sets give a Norman knight, a Viking, a Tudor lady, a Cavalier, a suffragette or a First World War Tommy, and now and then a knight on horseback or a penny-farthing. On the board, the top six pupils (or the teams) race each other, placed by their scores. On phones the runner stays off, so the question and answers fit on one screen.
- **Fishing mode with a subject set:** each right answer brings up a treasure instead of a fish, worth denarii (Latin), francs (French) or pounds (Geography and History): from rusty swords, garlic bulbs and soggy maps up to the Golden Fleece, the Great Golden Cheese, the Golden Globe and the Crown Jewels. In History the fishing game is called Mudlarking, after the people who search the Thames foreshore, and its bonus is Low Tide.
- **The characters** are pictures in `assets/runners` (see the note there). Replace a file to change a character.

## Worksheets

Open a set and click **🖨 Worksheets** to print it as a paper sheet. Choose one of six kinds:

- **Match up:** two columns; pupils write the letter of the matching answer in each box.
- **Crossword:** the questions are the clues and the answers go in the grid.
- **Gap fill:** each question with a line for the answer, and a word bank if you tick it. If a question already has a gap, such as `J’___ un frère` or `…`, the line goes in that gap.
- **Word search:** the answers are hidden in the grid, with the questions as clues. Tick **Words can run backwards** for a harder grid.
- **Anagrams:** each answer with its letters jumbled.
- **Multiple choice:** each question with its answers, labelled a to d.

Pupils only ever write single words. A dictionary entry such as `rēx, rēgis` uses its first word, `rēx`, and anything longer is left out. For a usual vocab set, sheets start English into Latin (or French): the English is the clue and the pupils write, find or match the Latin. **Which way round** shows a pair from your set for each option, so you can see which word they write. Choose how many questions to include (fewer than the set picks them at random). The preview shows exactly what will print. **New layout** shuffles the order and the grid, and **Print** prints it, with the answers on a separate page unless you untick that box. Choose Save as PDF in the print box to keep a copy.

Crosswords and word searches drop accents and macrons from the grid and leave out answers that are pictures, numbers or maths. Gap fills and anagrams leave out picture answers. The page tells you how many questions it left out and why. Sheets take the subject's look, like the posters.

### Weakness sheets after a live game

On the results screen, click **🖨 Weakness sheets**. Each boy gets a page in the subject's look, with the name he joined with at the top and the questions he got wrong, each with a line to write the answer (or the choices to circle, if the answers are pictures). Choose **Every question he got wrong** or **Only questions still wrong at his last try**. The answers for every boy go on the last page unless you untick that box. Click **Print or save as PDF**, then choose Save as PDF in the print box for one file with a page per boy, ready to print and hand out. Boys with nothing to practise get no page; the panel names them.

### Revision homework from mistakes

On a live game's results screen, click **📝 Revision homework from mistakes**. Ludus makes a new set of every question anyone got wrong, the most-missed first, and a homework code for it, due in a week. The code shows on the results screen; the set (tagged Revision) and the assignment appear in your library, where you can edit the questions, change the due date or print slips. The same button sits on an assignment's results page and works from the pupils' homework plays.

## Classes and the review schedule

Click **Classes** at the top and add one for each group you teach. Then choose the class on a live game's setup screen, or in the **Class** box when you set homework. Ludus saves only the class's totals for each question (how many answered, how many were right, and how often each wrong answer was picked). It never saves a pupil's name against a class.

Each question the class meets goes into one of five boxes and comes back after a growing gap: the next day, then 3, 7, 14 and 30 days. When a question is due, 80% or more of the class right moves it up a box, 50 to 79% moves it down one, and under 50% sends it back to the start. Getting it right before it is due doesn't move it up, because early practice doesn't count as spacing. Homework plays count once they are two hours old, day by day, when you open the class.

A class's page shows:

- **Due for review:** how many questions are due now, and how many fall due each day this week. **Review in class** fills the class's review set with everything due, mixed across sets, shakiest first, and opens it ready to host. **Review as homework** makes a dated set with a code due in a week. Both feed the schedule again.
- **Where the questions are:** how many sit in each box, from New or shaky to Secure. Pick a set above it to see that set alone.
- **Common mistakes:** how often each mistake type was made.
- **Where the wrong answers went:** the questions the class finds hardest, with how its answers split across the options.

Archive a class at the end of the year to take it out of the lists; Delete removes it and its schedule. Run `supabase/classes.sql` once in the Supabase SQL editor to switch classes on.

## Assignments and revision folders

Pupils can also play on their own, outside lessons, and you see how they get on.

- **Set an assignment:** click **Assign** on a set. Choose the title pupils see, the mode, how long each round lasts, and a due date if you want one. Click **Create code**.
- **Share a revision folder:** open one of your folders and click **Share for revision**. Pupils choose from every set in the folder, including sets you add later.
- **Give pupils the code:** each assignment has a 5-character code (letters and numbers), a QR code and a direct link. **Print poster** gives one large A4 sheet for the board; **Print slips** gives eight to cut out.
- **What pupils do:** go to the site (or scan the QR code), type the code, then their first name and the first letter of their surname. They can play as many times as they like. Before each round they see their best score and the questions they keep getting wrong, and those questions come up twice as often.
- **Results:** click **Assignments** at the top, then an assignment. You see each pupil's plays, best score, accuracy and number of questions to practise; click a name to list those questions. **Pupil weaknesses (CSV)** downloads one row per pupil per question, in the same layout as the live-game download. Click **Refresh** for the latest plays.
- **Close** stops pupils opening the code (reopen it any time). **Delete** removes the code and every saved play.

A pupil who types his name two ways ("Hugo B" and "Hugh B") shows up twice, so tell the class to use the same first name each time.

## Game modes and scoring

Both modes reward accuracy: a wrong answer resets the pupil's streak and pauses them for 2 seconds while the right answer is shown.

| | Classic (Certamen in Latin, Le Concours in French) | Fishing mode (Piscatus, La Pêche) |
|---|---|---|
| A right answer gives | 100 points × streak multiplier | A fish of random rarity and weight |
| Streaks | ×1 (1–2 in a row), ×1.5 (3–4), ×2 (5–7), ×3 (8+) | Raise the lure level (1–4), which roughly doubles the chance of a rare fish |
| Luck | None | Some: a lucky Legendary can shake up the leaderboard |
| Leaderboard default | Points | Total kg caught |
| Extra | None | About every 3 minutes, a 30-second double-weight event (in games of 5 minutes or more) |

Fish come in five tiers: Common, Uncommon, Rare, Epic and Legendary. To take luck out of the result, rank by correct answers or accuracy instead.

## More live modes

Every mode asks the same questions and only rewards right answers. Choose one under **Choose the game**; its rules and options appear below it.

- **Whack-a-Mole:** after each right answer, moles pop up for a few seconds for bonus points.
- **Tower Climb:** each right answer adds floors (more on a streak). A wrong answer knocks the top floor off.
- **Grand Prix:** each right answer drives the car 1 km, more on a streak. The game ends when everyone reaches the finish (20 km by default) or time runs out.
- **Gold Rush:** each right answer opens one of three chests: gold, a big find, a double, +25%, an empty chest, a leaky one, or a steal from another pupil. Turn steals off in the options.
- **Snowball Fight:** scored like Classic. Every 3 right in a row earns a snowball. A pupil can throw one to freeze another for 5 seconds, and a pupil who has just been hit is safe for 20 seconds. Both times are options. You can stop all throws from the board.
- **Factory:** right answers earn builds. Pupils place machines on 8 bays; each machine earns money every few seconds, upgrades double its output, and extra machines of the same kind add 25%. A wrong answer jams the factory for 5 seconds.
- **Code Breakers:** pupils choose a password at the start. Each right answer opens one of three packets: secrets, a ×1.25 or ×1.5 multiplier, nothing, or a hack. A hack shows three passwords; guessing a rival's takes 20% of his secrets (an option). A wrong guess crosses that password off. A hacked pupil answers one question right to reboot.

**Present** (or the P key) fills the projector with the mode: its board, the leaders in big type and the latest steals and hacks, on a painted background for each mode. Esc comes back to the dashboard.

## Typed answers and challenges

Under **Answers** in the setup, **Pupils type every answer** turns any set into typed answers for that game. Tick **Pupils can challenge a typed answer marked wrong** and a pupil can send his answer to you. Challenges appear beside the leaderboard: **Accept** credits him, **Accept for everyone** adds the answer to the accepted list for the rest of the game, and **Reject** leaves the marking as it was.

## Class lists

Class lists keep each pupil's full name and his record across games in a file on your computer, never online. Open **Class lists** from the top of the library to make one, see the class's chart, pupils flagged as falling behind, each pupil's history and the trickiest questions.

When you host, open the class list in the lobby. Pupils then pick their name from the list as they join. Each pupil starts with up to five questions due for his own review (or all of them, or none), unscored, before the main game. At the end, **Save to class list** records the game in the file. Without a list, **To-review file** downloads the same review information for next time. Chrome and Edge save straight back to the file; other browsers download a new copy.

## What pupils see

- They join at your site with the code and a first name. Names pass through a profanity filter, and two pupils can't use the same name at once.
- Each question appears when they click **Show question** or **Next question**. Questions come in a shuffled order and repeat until time runs out.
- After each answer they see straight away whether they were right, with the right answer highlighted.
- When they join, the page changes from the house look to the subject's look. Latin sets label the answers I to IV; the number keys 1 to 4 still work.
- If their laptop refreshes or drops out, they rejoin automatically with their score. Moving to a different laptop needs the teacher's say-so (see above).
- At the end they see their position, accuracy and best streak, plus each question they got wrong with the right answer.

## Look

Ludus uses a clean Apple-style look on its main pages: system font, white cards with soft shadows and pill buttons. Light and dark modes follow the device; the round button at the bottom left (top right on a phone) switches them and remembers the choice on that device. Subject games keep their own looks. Sets marked General, or with no subject, play in this look too.

## The demo

`playludus.co.uk/demo.html` is a three-minute guided demo for showing Ludus to other teachers or schools. Visitors make nothing and sign in to nothing: they watch a set being written, join a Roman live quiz against a pretend class, play French Whack-a-mole and a castle tower defence, browse the eight live modes, type answers to maths questions and challenge one, then see the teacher's view built from their own answers, the research and the privacy points. To open it, click the Ludus logo on any page and type **demo**, or type **DEMO** as the game code on the join page. The same file works offline, so it can go on a memory stick or into an email.

## The research behind it

Each tour (the **?** button) has a **Why it works** note on the steps that describe a learning feature, with a sentence on what the evidence says and a link to the study: retrieval practice, spacing, feedback and explanations, diagnostic wrong answers, typed recall, mixed review, difficulty, pictures, mastery, and the evidence on game elements and rewards that is why Ludus has no shop.

## Pupil data

**Live games:** pupils' names, answers and scores are held only on the teacher's laptop, and are never saved online. The browser keeps the last game for up to 3 hours so a closed tab can be reopened, then wipes it. They pass through the live-game service in transit without being stored. The only data stored online is teacher accounts and the question sets and folders teachers make. Download the results before closing the tab if you want to keep them.

**Assignments and revision folders:** each play is saved online in the Supabase project (London): the pupil's first name and surname initial as typed, the score, and each answer. Nothing else is stored. Classes hold class totals per question and no names. Class lists with full names are files on the teacher's computer and are never uploaded. Deleting an assignment deletes its plays, and every play is deleted automatically a year after it happens (run `supabase/cleanup.sql` once in the Supabase SQL editor to switch this on).

## Le Petit Bistro (French restaurant game)

A French game that runs on the same site and the same join system as the quizzes. Open it from **Games → Le Petit Bistro** in the teacher library, or share the link **playludus.co.uk/bistro** with a colleague.

- **Solo and tutorials:** anyone with the link can play Service classique or Mode arcade on one device, and each mode has a step-by-step tutorial. No sign-in needed.
- **Class games:** on the Mode arcade screen, click **Ouvrir une partie de classe**. This needs a Ludus teacher sign-in, like hosting a quiz. Pupils join at playludus.co.uk with the code and their first name (or scan the QR code), and Ludus sends them to the bistro.
  - **Brigades:** the whole class. Each pupil runs a kitchen on their own device (Mode arcade or Service classique) and their team's takings add up on the board. Choose the team size and the length.
  - **Cuisines partagées:** the class splits into kitchens of 2 to 4 chefs. Each kitchen shares one map across its chefs' devices, every kitchen shows on the board, and the board ranks them at the end. Four teams of three works well.
- Music plays from the board only. Pupils hear their own customers' orders on their device.
- Live traffic: the Supabase Pro plan allows 500 live messages a second. Brigades uses about 10 for a class of 30, and each shared kitchen about 30, so a class of 30 in shared kitchens of three (10 kitchens) uses about 300. Keep the board's tab open while a game runs.

## Officina Scribarum (Latin scribes' workshop)

The Latin partner to the bistro, built on the CE Level 1 sentences, grammar tables and vocabulary from Fuga Romana. Open it from **Games → Officina Scribarum**, or share **playludus.co.uk/officina**.

- **Officium (desk):** citizens queue at the scribe's desk. Translate a sentence, choose the right form to fill a gap, parse a highlighted word, or put scrambled Latin back in order. A wrong answer shows the correct one with the English.
- **Officina (arcade):** messages arrive in English at the top. Take a wax tablet, collect the right Latin words from the shelves (some shelves hold wrong forms), seal the tablet on a seal desk and hand it to the messenger.
- **Gradus:** Ch 2–22, Ch 2–46 or the whole of Level 1. The board on the right shows the grammar table for each topic in play.
- Each mode has a tutorial. Class games work as in the bistro (Turmae and shared workshops), with the same sign-in and join code.
- Text only: no Latin audio. Music uses the Ludus Latin tracks.
