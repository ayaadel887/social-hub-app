# Social App API

TypeScript/Express API for account authentication and user profiles, backed by MongoDB.

## Setup

1. Install Node.js 20+ and MongoDB.
2. Copy `.env.example` to `.env`; set a random `JWT_ACCESS_SECRET` of at least 32 characters and your MongoDB URI.
3. Configure SMTP for email verification and password-reset codes. Set `GOOGLE_CLIENT_ID` to enable Google sign-in.
4. Run `npm install`, `npm run dev`. The service listens on port 3000 by default.
5. Run `npm run build` to type-check and compile into `dist/`; `npm start` starts the compiled service.

## Project structure

```text
src/
  features/
    auth/
      models/
      services/
      auth.routes.ts
    users/
      models/
      users.routes.ts
  shared/
    config/
    middleware/
  app.ts
  server.ts
```

Feature-specific routes, data models, and services live together under `src/features/<feature>`. Cross-feature infrastructure such as environment configuration and authentication/error middleware lives in `src/shared`.

## Auth endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/auth/register` | Register with `email`, `username`, `name`, and `password`; sends an email code |
| POST | `/api/auth/verify-email` | Verify with `email` and six-digit `code` |
| POST | `/api/auth/resend-verification` | Send a new verification code |
| POST | `/api/auth/login` | Sign in with `email` and `password`; returns an access token and refresh token |
| POST | `/api/auth/google` | Sign in with a Google `idToken` |
| POST | `/api/auth/refresh` | Rotate a `refreshToken` and return a new token pair |
| POST | `/api/auth/logout` | Revoke the supplied `refreshToken` |
| POST | `/api/auth/logout-all` | Revoke all sessions (Bearer access token required) |
| POST | `/api/auth/forgot-password` | Request a password-reset code with `email` |
| POST | `/api/auth/reset-password` | Reset with `email`, `code`, and `newPassword` |

Use `Authorization: Bearer <accessToken>` for protected endpoints. Refresh tokens are one-time-use and should be stored securely by the client. Password reset invalidates all existing refresh sessions.

## User endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/users/me` | Retrieve the signed-in user's profile |
| PATCH | `/api/users/me` | Update `name`, `username`, `bio`, `avatarUrl`, and/or `isPrivate` |
| GET | `/api/users/search?q=...` | Search public profile fields; supports `page` and `limit` |
| GET | `/api/users/suggestions?limit=10` | Suggest users based on followed users, with recent-user fallback |
| GET | `/api/users/:userId` | Retrieve a profile and accepted follower/following counts |
| POST | `/api/users/:userId/follow` | Follow a public profile or request access to a private one |
| DELETE | `/api/users/:userId/follow` | Unfollow or cancel a follow request |
| GET | `/api/users/follow-requests` | List pending requests for the signed-in user's private profile |
| POST | `/api/users/follow-requests/:followerId/accept` | Accept a follow request |
| DELETE | `/api/users/follow-requests/:followerId` | Reject a follow request |

All `/api/users` routes require a Bearer access token. Private profiles are visible only to their owner and accepted followers. Search, suggestions, and counters expose profile metadata, not private account content.
# social-hub-app
