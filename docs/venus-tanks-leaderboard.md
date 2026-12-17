# Venus Tanks: global leaderboard (Firebase Firestore)

The leaderboard uses its own free Firebase project (Spark plan, no credit card needed).
The game talks to Firestore over its REST API: no SDK, no server code and **no API key**.

The page only needs the project ID:

```js
leaderboard: { projectId: 'tanks-e62c8' }
```

The project ID is a public name, like a domain, and does not grant any access.
The Firestore security rules alone decide what a visitor may do: read the scores and add plausible new ones.
Nobody can change or delete scores from the browser.
Without a project ID the game still runs, but scores stay in the browser.

Never put API keys, tokens or service account files into this repository.

## Setup

1. Go to https://console.firebase.google.com and create a project. Google Analytics is not needed.
2. **Build > Firestore Database > Create database**. Pick a location close to your players (for example `eur3`) and start in **production mode**.
3. **Firestore Database > Rules**: replace everything with the contents of `venus-tanks-firestore.rules` and click **Publish**.
4. Copy the **Project ID** from **Project settings > General** into the page config shown above.

You don't need to register a web app or create an API key.

## Good to know

- Free quota: 50,000 reads and 20,000 writes per day. Opening the leaderboard costs 10 reads.
- To delete a fake score, remove the document in the Firebase console (collections `venus_tanks_solo` and `venus_tanks_coop`).
