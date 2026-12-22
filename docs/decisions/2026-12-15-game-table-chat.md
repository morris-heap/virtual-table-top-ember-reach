### 2026-12-15 — Table chat for every member of a Game (VTTER-88)

**In short:** Amends 11-26 *Chat between friends*. One thread per Game in the table log, members only (through the member pointer, one 404 otherwise), friends or not. Friend chat's limits: plain text, 1000 characters, rate limited, expires by `ttl`. The GM can hide a message. Leaves the API as id, mine, author name, text, time. Friend chat unchanged. No voice or video.

**Decision:** Product rules for the companion app. No change to the d20 rules. This **amends
[Chat between friends](2026-11-26-chat-between-friends.md)** (2026-11-26), where only two friends could chat.

1. **Every member of a Game can chat at its table**, friends or not. The chat is one thread per Game, shown in the table
   log alongside roll cards ([VTTER-88](https://morris-heap.atlassian.net/browse/VTTER-88)).
2. **Only members can read or write it.** Every call goes through the caller's member pointer; anyone else gets the same
   404 as any other Game read. Leaving or being removed from a Game stops access at once.
3. **The same limits as friend chat:** plain text up to 1000 characters, no formatting, links or uploads, shown as text and
   never as markup; a rate limit per sender; kept for a set time, then deleted by the table's `ttl`. The numbers live in
   `data/chat.json`.
4. **The GM can hide a message** from the table. There is still no edit, report or block (leaving the Game is the escape
   hatch).
5. **A message leaves the API** as only its id, whether it is yours, the author's display name, the text and when it was
   sent. Never a Cognito `sub` or a partition key.
6. **Friend chat is unchanged.** Two friends still have their private thread on the Friends list.
7. **Scope lock holds** (2026-11-25): text at the table. No voice, no video, no channels, no bots, no file sharing.

**Why:**
- Players at an online table need to talk, and seeing the talk next to the dice keeps the session in one place.
- ADR 0010 left chat per Game out only because a Game's members aren't all friends and it needed its own access rule.
  Membership is that rule: the GM chose who sits at the table, and every Game read already checks it.
- Reusing friend chat's limits and store keeps the abuse and cost caps that were already reviewed.

**Affects:** api/ (a Game thread, read and written through the member pointer), app/ (the table log), data/chat.json,
docs/adr/0010-friend-chat.md, VTTER-88. No rules text and no game numbers.
