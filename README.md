# 🎬 Cinescape — Your Cinema. Your Universe.

[![Live Demo](https://img.shields.io/badge/Live_Demo-000000?style=flat&logo=vercel&logoColor=white)](https://cinescape-films.vercel.app/)
![React](https://img.shields.io/badge/React_18-20232A?style=flat&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-38B2AC?style=flat&logo=tailwind-css&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase-Authentication_&_Firestore-FFFFFF?style=flat&logo=firebase&logoColor=orange)

**Cinescape** is a cinema discovery and tracking app for film and series fans. Explore titles and screen talent, build personal collections, keep a viewing history, and share your taste with the Cinescape community. The interface is responsive and built around a cinematic dark theme.

---

## ✨ Features

### Discover films, series, and talent

- Browse films, series, anime, animation, trending titles, upcoming releases, and top-rated picks with TMDB data.
- Search Films, Series, Talents, and Cinescape Members from the Navbar or Search Results. The Navbar panel keeps the same tab icons as the search page.
- Save a title straight from a Navbar search row: toggle **Watchlist**, **History** (mark watched or remove), and **Favorites**, or open **Manage list** to add the title to a custom My List.
- Find members by display-name or username words, including partial matches. Search still works when the Firestore search index is missing or still building.
- Explore title details, cast and crew, reviews, and related recommendations.
- Browse interactive director and actor connections in **Director’s Cut**.

### Build your cinema profile and library

- Keep a Watchlist and viewing history, mark titles watched, rate titles, and save favorite films, series, and talents.
- Create custom **My Lists** collections, organize titles, and customize collection covers and details.
- Set each collection to **Public**, **Private**, or **Unlisted**. Public collections can be discovered and liked by other members; unlisted collections are shared by link.
- View your viewing statistics, including genre trends, screen time, runtime breakdowns, and favorite directors.
- Personalize your profile with a scene, profile links, favorites, ratings, and Top Five selections for films, series, and talents.

### Connect with the CineCircle

- Browse the community **Activity** Feed with Everyone and Following views.
- Open the **Members** section to see your CineCircle (followers and following), then discover members with **For You**, **All**, and **Popular**.
- Every member card shows a profile picture, name, username, and member-since year, including members who set their profile to **Private**. A private member card shows a lock badge instead of a Follow button.
- Use **For You** to compare watched-title overlap and taste similarity with other public members.
- Discover public My Lists collections by Trending, Popular, and New, and find collections you have liked in your Liked Lists. Each card shows the real title count.
- Visit a member profile to see a read-only page in the same design as your own profile: scene banner, ticket portrait, stats, Top Five, social links, public lists, activity, and recently watched titles.
- Open shared collection pages to see the owner, cover art, list details, and like controls.

### Privacy

- Profiles are public by default, so signed-in members can see the profile showcase and taste-matching information.
- Change profile visibility to **Private** in **Settings → Privacy** to hide your profile and social activity from other members.
- A private member still appears in the Members directory with only a picture, name, username, and join year. The banner, stats, Top Five, lists, and activity stay hidden, and the member page shows a private notice.
- Collection visibility is managed separately for each My Lists collection. A private profile also hides its member-facing social content.

### More to explore

- Use **Watchlist Roulette** to pick your next title with an animated spin.
- Get **Daily Picks** and recommendations from your own watch history (`src/services/tasteModel.ts`).
- Install the app on a phone or desktop. It ships a web manifest, maskable icons, and an offline service worker.
- Enjoy a mobile-friendly layout across the app, with reduced-motion support on the Activity and profile pages.

---

## 🧰 Tech Stack

| Area | Technology |
| :--- | :--- |
| **Frontend** | React 18, TypeScript, Create React App (`react-scripts`) |
| **Styling and UI** | Tailwind CSS, Framer Motion, Lucide React, glass materials |
| **Design rules** | Shared design system, see [DESIGN.md](DESIGN.md) |
| **Media data** | The Movie Database (TMDB) API |
| **Authentication and data** | Firebase Authentication, Cloud Firestore |
| **Hosting** | Vercel |

---

## 🗂️ Project Structure

```text
Cinescape/
├── public/                 Static assets, app metadata, and service worker
├── screenshots/            README interface previews
├── src/
│   ├── components/         Shared interface components (FilmCard, FilmCarousel, FilmCollection, Navbar, ...)
│   ├── config/             Firebase and environment configuration
│   ├── constants/          Shared constants, including terminology and media labels
│   ├── context/            Authentication and app context
│   ├── hooks/              Reusable React hooks
│   ├── pages/              Route-level screens (FilmDetails, SeriesDetails, TalentDetails, TalentProfilePage, ...)
│   ├── services/           TMDB, Firebase, and social data services
│   ├── utils/              Shared utilities
│   ├── App.js              Application routes and layout
│   ├── index.css           Design tokens, glass materials, motion, mobile rules
│   └── index.js            React entry point
├── api/                    Vercel serverless function for Cinema Assistant
├── functions/              Shared assistant handler and Firebase function wrapper
├── DESIGN.md                Design system and interface audit
├── .env.example            Environment variable template
├── firebase.json           Firebase deployment configuration
├── firestore.rules         Firestore security rules
└── firestore.indexes.json  Firestore composite indexes
```

---

## 🎬 Terminology and Media Types

Cinescape uses three user-facing media terms across every screen, label, toast, and metadata tag:

| User-facing term | Meaning | Internal media type (TMDB and Firestore) |
| :--- | :--- | :--- |
| **Films** | Movies and feature films | `movie` |
| **Series** | Television and streaming series | `tv` |
| **Talents** | Actors, directors, writers, and other industry personalities | `person` |

- The presentation text lives in `src/constants/terminology.ts` (`MEDIA_LABELS`, `TERMS`, and helpers such as `mediaLabel` and `mediaCountLabel`).
- Internal identifiers stay unchanged: TMDB endpoints and payloads, Firestore collection and field names, stored media type values (`movie`, `tv`, `person`), and service contracts.
- Page URLs use the same terms: `/film/:id`, `/series/:id`, and `/talent/:id`. Old `/movie/:id` and `/tv/:id` links redirect to the new paths in the app and on Vercel.
- Terminology helpers only convert an internal type to display text. They never change stored values or API requests.
- The TMDB genre name `TV Movie` is kept as a data value from the API, not as interface copy.

### File naming conventions

- React components and pages use PascalCase and the standard terms: `FilmCard`, `FilmCarousel`, `FilmCollection`, `FilmDetails`, `SeriesDetails`, `TalentDetails`, `TalentProfilePage`, `TalentConnections`, `TopRated`.
- Hooks use camelCase with a `use` prefix; utilities and services use camelCase.
- Constants use descriptive UPPER_SNAKE_CASE where appropriate.
- Renamed files use `/film`, `/series`, and `/talent` URLs. The old `/movie` and `/tv` paths are kept as redirects in `src/App.js` and `vercel.json`, so shared links stay valid.

---

## 🚀 Local Development

1. Install Node.js and npm.
2. Install dependencies with `npm install`.
3. Copy `.env.example` to `.env` and fill in the values below.
4. Start the development server with `npm start`.
5. Create a production build with `npm run build`.

The required environment variables are:

```dotenv
REACT_APP_TMDB_API_KEY=your_tmdb_api_key
REACT_APP_FIREBASE_API_KEY=your_firebase_api_key
REACT_APP_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
REACT_APP_FIREBASE_PROJECT_ID=your_project_id
REACT_APP_FIREBASE_STORAGE_BUCKET=your_project.firebasestorage.app
REACT_APP_FIREBASE_MESSAGING_SENDER_ID=your_messaging_sender_id
REACT_APP_FIREBASE_APP_ID=your_firebase_app_id
REACT_APP_FIREBASE_MEASUREMENT_ID=your_measurement_id
```

`GENERATE_SOURCEMAP=false` is also available in `.env.example` as an optional build setting. Restart the development server after changing `.env`. Never commit `.env` or real API credentials.

The Firebase configuration is in `firebase.json`, with Firestore security rules in `firestore.rules` and composite indexes in `firestore.indexes.json`. After selecting the Firebase project in the Firebase CLI, deploy these with:

```bash
firebase deploy --only firestore:rules,firestore:indexes
```

The social features use these Firestore collections:

| Collection | Purpose |
| :--- | :--- |
| `publicProfiles/{uid}` | Public profile showcase, search fields, and taste keys. Public profiles only. |
| `memberDirectory/{uid}` | Card data for **every** member (picture, name, username, join year, visibility). This is why the All members list can show private members without reading their private profile. |
| `sharedCollections/{ownerUid}_{folderId}` | Public My Lists directory entries, with the owner name, cover, and title count. |
| `socialFeed/{eventId}` | Shared activity events, filtered by `profileVisibility`. |

`firestore.rules` restricts `memberDirectory` to signed-in readers and owner-only writes. `firestore.indexes.json` adds the `socialFeed` index on `actorUid` + `createdAt`. Deploy both files before you test the Members tab. A member gets a `memberDirectory` entry on their next sign-in or the next profile sync, so an older account can take one sign-in to appear in **All**.

---

## 🖼️ Interface Preview

### Core Experience

| **Login & Security** | **Home Dashboard** |
| :---: | :---: |
| <img src="/screenshots/login-page.png" alt="Cinescape login page" /> | <img src="/screenshots/hero-section.png" alt="Cinescape home dashboard" /> |

### User Personalization

| **Personal Profile** | **Watchlist Management** |
| :---: | :---: |
| <img src="/screenshots/profile-page.png" alt="Cinescape profile page" /> | <img src="/screenshots/watchlist.png" alt="Cinescape watchlist" /> |

### Exploration & Discovery

| **Top Rated Collection** | **Explore Cinema** |
| :---: | :---: |
| <img src="/screenshots/toprated.png" alt="Top rated titles" /> | <img src="/screenshots/explore-page.png" alt="Cinescape explore page" /> |

| **Advanced Filtering** | **Viewing History** |
| :---: | :---: |
| <img src="/screenshots/explore-page2.png" alt="Explore filters" /> | <img src="/screenshots/history.png" alt="Viewing history" /> |

---

## 👨‍💻 Author

**Abhijith Shetty** — Full Stack Developer

> “Passionate about building modern, user-friendly web applications that blend creativity with technology.”

[![LinkedIn](https://img.shields.io/badge/LinkedIn-0077B5?style=flat&logo=linkedin&logoColor=white)](https://linkedin.com/in/abhijithshetty12)
[![GitHub](https://img.shields.io/badge/GitHub-181717?style=flat&logo=github&logoColor=white)](https://github.com/abhijithshetty12)

---

## 🌟 Show Your Support

If you find Cinescape helpful or enjoy the design, give the project a ⭐ on GitHub. It helps the project reach more film and series fans.
