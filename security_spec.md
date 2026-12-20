# HabitFlow Firestore Security Spec

## Data Invariants
1. **Strict Ownership**: Every document under `users/{userId}` and its subcollections (`habits`, `logs`, `tasks`, `timeBlocks`) is accessible exclusively to the authenticated, email-verified user whose `request.auth.uid == userId`.
2. **No Cross-User Listing**: `users` collection listing is denied. Every subcollection `allow list` explicitly checks `resource.data.userId == request.auth.uid`.
3. **Referential Integrity**: A `HabitLog` cannot be created unless its `habitId` references an existing document in `users/{userId}/habits/{habitId}`. Subcollection creates require `existsAfter(/databases/$(database)/documents/users/$(userId))`.
4. **Temporal & Immutability Integrity**: `createdAt` must equal `request.time` on creation and never change on update. `updatedAt` must equal `request.time` on create and update. `uid`, `id`, and `userId` are immutable.
5. **Strict Schema Enforcement**: Every `create` checks `hasAll` and `hasOnly`; every `update` uses action-based `affectedKeys().hasOnly(...)` wrapped by the entity validation helper.

## Dirty Dozen Adversarial Payloads
1. **Unverified email write**: Create `users/{uid}` with `request.auth.token.email_verified == false` -> DENIED.
2. **Cross-user profile read**: `get /users/otherUid` as `userA` -> DENIED.
3. **User collection enumeration**: `list /users` as `userA` -> DENIED.
4. **Shadow field injection on profile**: Create `users/{uid}` with extra field `isAdmin: true` -> DENIED.
5. **UID spoofing on habit**: Create `users/userA/habits/h1` with `userId: "userB"` -> DENIED.
6. **ID poisoning**: Create `users/userA/habits/bad..id$!` -> DENIED.
7. **Oversized string DoS**: Create habit with `name` of 500 characters (> 100) -> DENIED.
8. **Invalid color/time pattern**: Create habit with `color: "javascript:alert(1)"` -> DENIED.
9. **Orphaned log creation**: Create `users/userA/logs/l1` pointing to nonexistent `habitId: "missing"` -> DENIED.
10. **Log tampering**: Update existing `users/userA/logs/l1` to inflate `earnedPoints: 9999` -> DENIED.
11. **Backdated timestamp**: Create task with client-provided `createdAt` instead of `request.time` -> DENIED.
12. **Type poisoning on update**: Update habit `streak` to a string `"999"` -> DENIED.
