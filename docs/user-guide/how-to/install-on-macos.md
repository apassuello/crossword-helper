# Install Crossword Helper

## Goal

Install Crossword Helper and everything it depends on from its GitHub repository, then open the web app
in your browser. You need to be able to open Terminal and paste commands. The steps are the same on a Mac and on
Linux. Windows is not supported.

## Prerequisites

- **Python 3.10 or later.** On a Mac, install it from [python.org](https://www.python.org/downloads/). The app also
  runs on 3.9, but the optional [theme assistant](use-the-theme-assistant.md) does not, and 3.9 is the version that Apple's
  own developer tools install. On a Mac without those tools, the first use of `python3` opens a dialog that offers to
  install them. [?] *The dialog was not seen: the Mac this page was checked on already has the tools.*
- **On Linux**, install your distribution's `python3` and `python3-venv` packages, for example
  `sudo apt install python3 python3-venv`. [?] *The steps below were run on Linux when this page was first written, but this
  command was not.*
- **Node.js 18 or later (LTS).** Install it from [nodejs.org](https://nodejs.org/). `npm` comes with it.
- An internet connection: the setup step downloads Python and JavaScript packages.

Check what you have:

```bash
python3 --version
node --version
npm --version
```

## Steps

### 1. Get the code

Either clone the repository:

```bash
git clone https://github.com/apassuello/crossword-helper.git
cd crossword-helper
```

or use **Download ZIP** on the GitHub page, extract it, then in Terminal change into the extracted folder (`cd`
followed by the folder's path). If the next step answers `permission denied`, run `chmod +x setup.sh` once and
try again.

### 2. Run the setup script

```bash
./setup.sh
```

The script checks your Python and Node versions, then creates a virtual environment in `venv/`, installs
the Python packages from `requirements.txt` into it, installs the JavaScript packages with `npm ci`, and
builds the web interface into `frontend/dist/`. The packages go into `venv/` and `node_modules/` inside the
project folder, not into your system Python or global Node packages.

When it works, the output looks like this (your version numbers may differ, and the build prints some warnings that you can ignore). After
`=== Setup complete ===` the script prints a few more lines repeating how to start the app:

```text
=== Crossword Helper Setup ===

[ok] Python 3.12
[ok] Node.js v26.7.0

Creating Python virtual environment...
[ok] Virtual environment created at venv/

Installing Python dependencies...
[ok] Python dependencies installed

Installing Node.js dependencies...
[ok] Node.js dependencies installed

Building frontend...
...
[ok] Frontend built to frontend/dist/

=== Setup complete ===
```

If a line starts with `Missing:`, install the tool it names (the message includes the download address) and
run `./setup.sh` again. The script stops before it creates anything when a tool is missing.

### 3. Start the app

```bash
source venv/bin/activate
python3 run.py
```

The terminal prints a line ending in `Running on http://localhost:5000` and keeps running. Leave it open.

### 4. Open it in your browser

Go to <http://localhost:5000>.

![The web app on first start](../images/app-overview.png)

*What you should see: the app with an empty 15×15 grid and online in the top bar. The numbered boxes are explained in the user guide's overview.*

If `run.py` instead prints `Port 5000 is in use. Start with PORT=<other> python3 run.py`, another program
holds the port. Start on a different one and open that address instead:

```bash
PORT=5001 python3 run.py
```

Then open <http://localhost:5001>. Use that port wherever this guide says `localhost:5000`, and start the app the
same way every time. [?] *On macOS the AirPlay Receiver service can hold port 5000; this is stated in a code
comment in `run.py` and was not seen while this page was checked.*

### 5. Stop and restart later

Press `Ctrl+C` in the terminal to stop the app. To start it again, from the project folder (put `PORT=5001`
before `python3` if you used another port):

```bash
source venv/bin/activate
python3 run.py
```

### 6. Optional: the theme assistant

A chat with Claude, Anthropic's AI model, can help with the theme, the black squares and the order of the fill. It needs a package and a
key of its own, and Anthropic bills its answers to you. [Use the theme assistant](use-the-theme-assistant.md) has the steps. Nothing
else in the app needs it.

### 7. Optional: your own word lists

The app comes with word lists, and one of them is ticked from the start, so you can build a puzzle at once. To add words of your own,
see [Use your own word lists](use-your-own-word-lists.md).

## Final Result

With the app running, the status label in the top bar reads **online**. You can also check from a second
Terminal window (replace `5000` with your port if you started on another):

```bash
curl http://localhost:5000/api/health
```

```text
{"architecture":"cli-backend","components":{"api_server":"ok","cli_adapter":"ok"},"status":"healthy","version":"2.0.0"}
```

## Update to a newer version

Fetch the new code (`git pull` in a clone, or download a fresh ZIP) and run `./setup.sh` again. The script
can be repeated: on a second run it reports `Virtual environment already exists` and reinstalls the
packages. Then start the app again.

Word lists you uploaded are in `data/wordlists/custom/` inside the project folder. An update in place keeps them. A fresh
ZIP in a new folder starts without them, so copy that folder across. Saved grids are in your browser and are not affected.

### If you use the theme assistant

Update its package too. `./setup.sh` does not do it:

```bash
source venv/bin/activate
pip install -r requirements-assistant.txt
```

### If `git pull` stops because of `metadata.json`

The message is `Your local changes to the following files would be overwritten by merge`, and it names
`data/wordlists/metadata.json`. The cause is a word list you uploaded: the app notes each upload in that file. Put the file
back as it was, then pull again:

```bash
git checkout -- data/wordlists/metadata.json
git pull
```

Your lists stay, and the app still offers them. Only what the app noted about each upload is lost, such as the file it came
from and the date.

## Next Steps

- Build your first puzzle: [Your first crossword](../tutorials/first-crossword.md).
- Something went wrong: [Troubleshoot common problems](troubleshoot.md).
