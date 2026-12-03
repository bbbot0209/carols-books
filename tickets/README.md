# How to put Show Tickets online

About 15 minutes. It's free, and you only do it once. At the end, the app has its own web address you can open on your iPhone or computer.

**The steps**

1. Unzip the file
2. Make a free GitHub account
3. Make a new repository (a folder on GitHub)
4. Upload the app files
5. Turn on GitHub Pages
6. Open your site
7. Put it on your iPhone home screen
8. Back up now and then

Also: A quick tour of the app · Updating later · Using it with no website at all · If something goes wrong

## Step 1: Unzip the file

- **Mac:** double-click `show-tickets.zip`. A folder called `show-tickets` appears next to it.
- **Windows:** right-click `show-tickets.zip`, choose **Extract All…**, then **Extract**.

Open the `show-tickets` folder. Inside are nine files: `index.html`, `app.js`, `style.css`, `icon.png`, `version.txt`, `xlsx.mini.min.js` (opens Excel files), `LICENSE-xlsx.txt`, `README.md` and `HOW-TO-PUT-IT-ONLINE.html`. You'll upload all of them.

Keep this folder open. You'll drag these files in step 4.

## Step 2: Make a free GitHub account

1. Go to `https://github.com/signup`.
2. Enter your email, a password, and a **username**. Follow the prompts (there's a short puzzle and a code sent to your email).
3. If it asks about plans, pick the **Free** one.

> Your username becomes part of your web address, so pick something simple, like `janesmith`. Write it down.

## Step 3: Make a new repository

A "repository" is just a folder on GitHub.

1. Sign in at `https://github.com`.
2. In the **upper-right corner**, click the **+** button, then click **New repository**.
3. In **Repository name**, type `show-tickets`
4. For visibility, choose **Public**. (Free accounts need Public for the website to work. Your ticket data is never uploaded. It stays in your own browser.)
5. Leave everything else as it is, and click **Create repository** at the bottom.

(1) name it `show-tickets`, (2) choose Public, (3) click Create repository. Your screen may look a little different, but the words are the same.

## Step 4: Upload the app files

1. You're now on your new, empty repository page. Near the top, in the line that says *"Get started by creating a new file or uploading an existing file"*, click **uploading an existing file**.
   Don't see it? Click **Add file** (above the list of files), then **Upload files**.
2. Go to your unzipped `show-tickets` folder. Open it, and select **all the files inside it**:
   - Mac: click one file, then press **Command ⌘ + A**
   - Windows: click one file, then press **Ctrl + A**
3. **Drag the selected files** onto the GitHub page, into the box that says *"Drag files here"*. Drag the files, not the folder.
4. Wait until every file is listed under the box.
5. Scroll down. Leave **Commit directly to the main branch** selected, then click the green **Commit changes** button.

(2) drag all the files into the box, (3) click Commit changes.

> Afterwards, the repository page should list `index.html`, `app.js`, `style.css` and the other files directly. If you only see one folder called `show-tickets`, you dragged the folder. Upload again, this time dragging the files from inside it.

## Step 5: Turn on GitHub Pages

1. On your repository page, under the repository name, click **Settings** (it has a gear icon). If you don't see it, click the **···** menu first, then **Settings**.
2. In the list on the left, under *"Code, planning, and automation"*, click **Pages**.
3. Under **Build and deployment**, under **Source**, choose **Deploy from a branch**.
4. Under **Branch**, click the button that says **None** and choose **main**. Leave the folder next to it as **/ (root)**.
5. Click **Save**.

(1) Settings, (2) Pages, (3) Deploy from a branch, (4) main and / (root), (5) Save.

## Step 6: Open your site

Wait about 1–2 minutes. (Now and then it takes up to 10.) Then open this address, with **your** username in place of USERNAME:

`https://USERNAME.github.io/show-tickets/`

For example, if your username is `janesmith`, the address is `https://janesmith.github.io/show-tickets/`

> Not there yet? Wait a minute and refresh the page. In **Settings** → **Pages**, a line near the top shows the address once your site is live, with a **Visit site** button.

## Step 7: Put it on your iPhone home screen

1. Open the address from step 6 in **Safari** on the iPhone.
2. Tap the **Share** button (a square with an arrow pointing up). Depending on your iPhone, it's at the bottom of the screen, or behind the **···** button.
3. Scroll down and tap **Add to Home Screen**, then tap **Add**.

(1) Share, (2) Add to Home Screen. The Show Tickets icon then appears with your apps.

## Step 8: Back up now and then

Your shows and tickets are saved **only in the browser on the device you use**, not on GitHub and not in the cloud. If the phone is lost, or the browser's website data is cleared, they're gone unless you have a backup.

1. In the app, tap **More** at the bottom.
2. Tap **Back up (download file)**. A small file such as `show-tickets-backup-2027-01-16.json` is saved (on an iPhone it goes to the Files app, in Downloads).
3. Keep a copy somewhere safe. Emailing it to yourself works fine.

To bring the data back, or to move it to another device: open the app there, tap **More** → **Restore from file**, and pick the backup file. The app also shows a gentle reminder when it's been a while.

> Each device and browser keeps its own separate copy. Tickets entered on the iPhone don't show up on the computer by themselves. Use Back up and Restore to move them.

## A quick tour of the app

- **Shows:** tap **Add a show** for each performance (name, date, time, theatre, address, prices). The time starts at 2:00 PM; change it if the show is at another time. As you type the name, well-known shows are suggested, including shows playing now; you can also type a star's name (for example Billy Crystal) to find the show they are in. Tap one to fill in the theatre and address. For a local show, start typing the theatre: theatres you've used before, and theatres on the map, are suggested. You can always type everything yourself. **Duplicate** copies a show for another date.
- **Prices:** a show can have several prices, such as $45 Balcony and $90 Orchestra. Each ticket picks one, or **Other** for a different amount. The show page totals each price. Fill in **Tickets available** to set how many there are at a price (leave it blank for no limit); the show page then says how many are left. When a price is sold out, no more buyers can be added at it (you can put them on the waitlist instead), and an **Email: sold out** box lets you tell the waitlist, everyone with a ticket, or everyone in People, with the prices that are still available.
- **Adding people:** inside a show, tap **+ Add** and choose **Buyer**, **Waitlist** or **Wants to sell**. Start typing a name. If that person is already known, tap their name and the email fills in.
- **Quick taps:** each ticket has Paid, Printed and Given out buttons. New buyers start as Not yet paid and Not yet given out; one tap changes each. The totals at the top update straight away.
- **Want to sell:** choose **+ Add** → **Wants to sell** and tap whose ticket it is (or **Bought elsewhere** for someone who got their ticket somewhere else). The ticket then shows the next person on the waitlist who wants that price. Tap their name to open an offer email.
- **Import people:** on **People** (or **More**), tap **Import people** and pick a spreadsheet (Excel or CSV) or a contacts file (vCard, exported from Contacts). You see how many are new before anything is saved.
- **Waitlist:** at the bottom of each show. Each person can want a set price or **Any price**; a ticket for sale goes to the first person whose price matches. **Email offer** opens your own email app with a message ready. Nothing is sent until you press Send there. When they reply, tap **Accepted** (they get the ticket that's for sale, or a new one) or **Declined** (the next person moves up).
- **Print list** gives a clean black-and-white list for the door. **Copy unpaid emails** copies the addresses of everyone who still owes, so you can paste them into an email.

## Updating later

If you get a newer version of the app files:

1. Unzip the new version.
2. On your `show-tickets` repository page, click **Add file** → **Upload files**.
3. Drag all the new files in, the same way as step 4. Files with the same name are replaced.
4. Click **Commit changes**. The site updates within a few minutes.

Your saved tickets aren't touched. They live in your browser, not in these files. Making a backup first is still a good idea.

## Using it with no website at all

You can skip GitHub completely. On a computer, double-click `index.html` in the unzipped folder and the app opens in your web browser. It works the same way.

- Keep the folder in one place (for example, Documents), and always open the same `index.html`.
- Data saved this way is separate from the online version. Use Back up and Restore to move it.
- This way only works on a computer. For an iPhone, use the online version.

## If something goes wrong

- **"404 / There isn't a GitHub Pages site here."** Wait a few minutes and refresh. Check that step 5 says **main** and **/ (root)**, and that `index.html` appears directly in your repository's file list.
- **The address is spelled wrong.** It's your username, then `.github.io/`, then the repository name: `https://USERNAME.github.io/show-tickets/`
- **No "Pages" in Settings, or it asks you to upgrade.** The repository is probably Private. In **Settings** → **General**, scroll to the bottom ("Danger Zone"), click **Change visibility**, and make it Public.
- **The page looks plain, with no colors.** `style.css` didn't get uploaded. Upload it again (step 4).
- **Excel files won't import.** `xlsx.mini.min.js` didn't get uploaded. Upload it again (step 4). CSV and contacts files work without it.
- **The app forgot everything.** Make sure it's the same device, the same browser and the same address as before, and that you're not in a Private browsing window. Then restore your latest backup.

Show Tickets keeps everything on your own device. It has no accounts, no ads and no tracking.
