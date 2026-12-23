# VeloTube Firestore Security Specification

## Data Invariants
1. Every document under `/users/{userId}` and its subcollections belongs exclusively to the authenticated, email-verified user whose `request.auth.uid == userId` and `data.ownerId == request.auth.uid`.
2. Subcollection documents (`subscriptions`, `playlists`, `history`) cannot be created unless the parent `/users/{userId}/profiles/{profileId}` document already exists (Master Gate).
3. All document IDs (`userId`, `profileId`, `channelId`, `playlistId`, `videoId`) must match `^[a-zA-Z0-9_\-]+$` with strict size limits.
4. All strings and arrays have hard upper bounds to prevent Denial-of-Wallet payloads.
5. `ownerId`, `profileId`, and `createdAt` are immutable after creation; timestamps must match `request.time`.

## Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Reading `/users/u1/profiles/p1` with `auth == null`.
2. **Cross-User Read**: User `u2` attempting `get` or `list` on `/users/u1/profiles`.
3. **Identity Spoofing on Create**: User `u1` creating `/users/u1/profiles/p1` with `ownerId: "u2"`.
4. **Unverified Email Write**: User with `email_verified: false` attempting to create a profile.
5. **Shadow Ghost Field Injection**: Creating a profile with extra key `isAdmin: true` or `tier: "pro"`.
6. **ID Poisoning**: Creating a profile with a 500-character document ID containing spaces or `$`.
7. **Orphaned Subcollection Write**: Creating `/users/u1/profiles/nonexistent/subscriptions/UC123` when parent profile does not exist.
8. **Immutable Field Tampering**: Updating a profile to alter `ownerId` or `createdAt`.
9. **Client Timestamp Forgery**: Creating a profile with a backdated `createdAt` instead of `request.time`.
10. **Oversized String Payload**: Updating `name` with a 5,000-character string.
11. **Unbounded Array Injection**: Setting `sponsorCategories` with 50 items or `items` in playlist with 500 items.
12. **Type Poisoning**: Updating `defaultSpeed` to `"fast"` (string) or `sponsorBlockEnabled` to `1` (number).
