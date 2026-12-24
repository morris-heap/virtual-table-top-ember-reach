### 2026-12-24 — Friends and their chats on one page (VTTER-342)

**In short:** Rules unchanged. The open chat sits beside the friends list, and the list says what was said last and how much is new.

**Decision:** Product rules for the companion app.

1. **One page.** On a computer the list stays beside the open chat. On a phone the list comes first, and a friend opens their chat.
   `/friends/<player ID>/chat` still opens that chat.
2. **Each friend's row** shows whether they are online, the last message and how many are new. The Friends page opens no chat by itself,
   because opening one marks it as read.
3. **Above the chat:** *Go to the table* for a Game you share, then what the friend shared with you (Mythoi, Sagas, adventures).
4. **Adding a friend is one box.** A player ID sends the request. Anything else is looked up as a whole display name, still only among
   players who allow it. Your own player ID is there to copy.
5. **Remove** is in the "…" menu and still asks first. Requests for you come first, and the ones you sent stay listed with *Cancel*.
6. **The last message is shown to mutual friends only**, like being online, and only its first line's worth is sent. The friend items keep the
   message's id, never its text, so the 90 days of [chat between friends](2026-11-26-chat-between-friends.md) still hold.

**Why:** Talking to someone or joining their table took several screens. Cameron approved the mock-ups on 2026-12-23.

**Affects:** app/ (Friends page and chat), api/ (`last` and `unreadCount` on `GET /friends`), [ADR 0010](../adr/0010-friend-chat.md).
No rules text.
