# Venus Tanks: global leaderboard (Firebase Firestore)

The leaderboard uses its own free Firebase project (Spark plan, no credit card needed).
The game talks to Firestore over its REST API: no SDK and no server code.

## Setup (about 5 minutes)

1. Go to https://console.firebase.google.com and create a project, for example `venus-tanks`.
   Google Analytics is not needed.
2. **Build > Firestore Database > Create database**: pick a location close to your players (e.g. `eur3`), start in **production mode**.
3. **Firestore Database > Rules**: replace everything with the contents of `venus-tanks-firestore.rules` and click **Publish**.
4. **Project settings (gear icon) > General**: copy the **Project ID**. If there is no **Web API Key** yet, add a web app (`</>` icon) and copy its `apiKey`.
5. Put both values into `index.html`:

   ```js
   leaderboard: { projectId: 'venus-tanks-xxxxx', apiKey: 'AIza...' }
   ```

## Good to know

- The API key is public by design. Access is controlled by the rules: anyone can read the scores and add plausible new ones, but nobody can change or delete them.
- Optionally, restrict the key to your domain in Google Cloud console > APIs & Services > Credentials (HTTP referrers).
- Free quota: 50,000 reads and 20,000 writes per day. Opening the leaderboard costs 10 reads.
- To delete a fake score, remove the document in the Firebase console (collections `venus_tanks_solo` and `venus_tanks_coop`).
