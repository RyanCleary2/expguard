# ExpGuard

A React Native (Expo) app that tracks pantry items and their expiration dates, so food gets used before it goes bad.

- **Track items:** scan a barcode (UPCitemdb / Open Food Facts lookup) or enter items manually, with expiration dates and storage location.
- **See what's expiring:** the home screen highlights items expiring today and within 7 days.
- **AI recipes:** pick pantry items and Google Gemini suggests recipe ideas, then a full recipe. Missing ingredients can be added to the shopping list.
- **Analytics:** spending by category and items that expired before they were used.

## Architecture

| Part | Tech |
|---|---|
| App | Expo / React Native, TypeScript, Expo Router |
| Auth & data | Firebase Authentication, Cloud Firestore (`users/{uid}/items`, `shopping`, `recipes`) |
| AI | Cloud Functions (`functions/`) calling Gemini 2.5 Flash |

The app never talks to Gemini directly. It calls two callable Cloud Functions, `recipeIdeas` and `recipeDetails`, which:

1. require a signed-in user and validate input with zod,
2. enforce a per-user limit of 50 AI calls per day (`aiUsage` collection),
3. request **structured JSON output** from Gemini and validate it, retrying once if the response is malformed,
4. log every call to the `aiCalls` collection with latency, attempts, and token usage.

The Gemini API key is stored in Firebase Secret Manager, so it isn't bundled into the app.

## Getting started

```bash
npm install
cp .env.example .env   # then fill in the Firebase values
npx expo start
```

## Cloud Functions

Requires the [Firebase CLI](https://firebase.google.com/docs/cli) and the Blaze (pay-as-you-go) plan.

```bash
cd functions
npm install
npm test                                       # unit tests, no API key needed
firebase functions:secrets:set GEMINI_API_KEY  # paste your key from Google AI Studio
npm run deploy
```

To run functions locally, put `GEMINI_API_KEY=...` in `functions/.secret.local` (git-ignored), run `npm run serve`, and set `EXPO_PUBLIC_FUNCTIONS_EMULATOR_HOST` in `.env`.

## Checks

CI (GitHub Actions) runs on every push and pull request:

- app: `npx tsc --noEmit` and `npm run lint`
- functions: type check and `npm test`
