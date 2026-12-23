# Kids Wardrobe

A simple website for parents to keep track of children's clothes.

## Set up login (once)
1. Create a project at supabase.com, in an EU region.
2. Open SQL Editor, paste all of `setup.sql`, and press Run.
3. Open Authentication, then URL Configuration. Set "Site URL" to your GitHub Pages
   address, for example `https://yourname.github.io/kids-wardrobe/`, and add the same
   address under "Redirect URLs".
4. Copy the Project URL and publishable key (Connect button) into `config.js`.
   Never use the secret or service_role key.
5. Commit and push. Open the GitHub Pages address and choose "Sign up", using the
   same email as your Supabase account.

Email limits: Supabase's built-in email only reaches members of your Supabase team,
and only a few per hour. Before other families use the app, set up your own email
service (custom SMTP) under Authentication.

## Run it in VS Code
Open the folder, install "Live Server", right-click `index.html`, "Open with Live Server".
Email links only return to addresses listed under "Redirect URLs".

## Publish with GitHub Pages
Settings, then Pages, "Deploy from a branch", branch `main`, folder `/ (root)`.

## Good to know
- Both parents log in with the same email and password.
- If both edit the same item at once, the last save wins.
- A free Supabase project can pause after a week without use. Restart it in the dashboard.
- A backup file contains your family's details. Never upload it to GitHub.
