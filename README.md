# Evenly

A personal budget tracker for your phone. Set a monthly budget, log what you spend and receive, and see what you can still spend today.

- **Home** shows what is left as a level that drops through the month. The Today mark is where an even spender would be tonight.
- **Activity** shows spending by day, week or month, with a category breakdown. **All months** lists every past month and how it ended.
- **Plan** holds the budget, the day your month starts, monthly bills, category limits, and backups.

## Your data

Each person's entries are stored only in their own browser. There is no account, server or tracking, and nothing is saved to this repository. Clearing browser data deletes the entries, so use **Plan > Back up** now and then.

On iPhone, add the page to the Home Screen before entering anything. Safari and the Home Screen app keep separate storage.

## Development

Plain HTML, CSS and JavaScript with no build step. GitHub Pages serves the `main` branch as it is.

    npm start   # local server
    npm test    # budget calculations

Typeface: [Anek Latin](https://github.com/EkType/Anek) (SIL Open Font License, see `fonts/OFL.txt`). Icons: [Lucide](https://lucide.dev) (ISC licence).
