# 🎒 College Lost & Found System

A web portal for college students to report lost items, report found items, and search for belongings on campus. Built with Node.js, Express and MongoDB.

> **Status:** Work in progress. The lost/found item API is working; the authentication and claim system is partly built (see [Project Status](#project-status)).

## Features

- Report a **lost item** (name, description, location, date, contact)
- Report a **found item** with the same details
- Browse and search lost and found items
- Student dashboard
- Login page
- Auth and claim system (in progress): student registration, JWT login, roles (Student / Security / Admin) and verification-question based item claims

## Tech Stack

| Layer    | Technology                          |
|----------|-------------------------------------|
| Frontend | HTML, CSS, JavaScript               |
| Backend  | Node.js, Express 5                  |
| Database | MongoDB with Mongoose               |
| Auth     | JWT, bcryptjs (in progress)         |

## Project Structure

```
├── index.html        # Home page
├── login.html        # Login page
├── dashboard.html    # Student dashboard
├── report.html       # Choose to report lost or found item
├── lost.html         # Report lost item form
├── found.html        # Report found item form
├── search.html       # Search lost & found items
├── style.css         # Shared styles
├── server.js         # Express server + Lost/Found API
├── authroutes.js     # Auth routes (placeholder responses)
├── authcontroller.js # Register / login / profile logic
├── auth.js           # JWT middleware (protect, isAdmin, isSecurity, isStudent)
├── user.js           # User model
├── claim.js          # Claim model
└── package.json
```

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) 18 or newer
- A MongoDB database (local or [MongoDB Atlas](https://www.mongodb.com/atlas))

### Installation

```bash
# 1. Clone the repository
git clone <your-repo-url>
cd <repo-folder>

# 2. Install dependencies
npm install

# 3. Create a .env file in the project root
```

Add this to `.env`:

```env
MONGO_URI=mongodb://localhost:27017/lost-and-found
PORT=5000
JWT_SECRET=change_this_to_a_long_random_string
```

```bash
# 4. Start the server
npm start
```

The API runs at `http://localhost:5000`. Open `index.html` in your browser (or use a tool like VS Code Live Server) to view the frontend.

## API Reference

Base URL: `http://localhost:5000`

| Method | Endpoint     | Description            |
|--------|--------------|------------------------|
| GET    | `/`          | Health check           |
| POST   | `/api/lost`  | Submit a lost item     |
| GET    | `/api/lost`  | List lost items        |
| POST   | `/api/found` | Submit a found item    |
| GET    | `/api/found` | List found items       |

### Example request body (POST `/api/lost` or `/api/found`)

```json
{
  "name": "Black Wallet",
  "description": "Leather wallet with college ID inside",
  "location": "Library, 2nd floor",
  "date": "2026-12-01",
  "contact": "9876543210"
}
```

All five fields are required.

### Planned auth endpoints

| Method | Endpoint             | Description          |
|--------|----------------------|----------------------|
| POST   | `/api/auth/register` | Student registration |
| POST   | `/api/auth/login`    | Login, returns JWT   |
| GET    | `/api/auth/profile`  | Get logged-in user   |
| POST   | `/api/auth/logout`   | Logout               |

## Project Status

- [x] Lost and found item API (create and list)
- [x] Frontend pages (home, login, dashboard, report, search)
- [x] User and Claim data models
- [ ] Connect auth routes/controller/middleware to `server.js` (currently not mounted; they also expect a `models/` folder, so imports need updating)
- [ ] Connect frontend forms to the API (`script.js` is empty)
- [ ] Claim workflow (student answers verification questions, security approves or rejects)
- [ ] Replace the hardcoded dashboard numbers with real data

## Contributing

1. Fork the repository
2. Create a branch: `git checkout -b feature/my-feature`
3. Commit your changes and open a pull request

## License

Add a license of your choice (for example MIT).
